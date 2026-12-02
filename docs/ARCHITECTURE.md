# Architecture

## Overview

```
Browser (React SPA / PWA) --/api (axios, Bearer token)--> Express API --firebase-admin--> Firestore + Cloud Storage
                                                              |
                                                              +--> OpenAI (optional, server-side only)
                                                              +--> school iCal feed (hourly check, daily sync per user)
```

- Dev: Vite (`frontend/vite.config.ts`, port 5173) proxies `/api` to `http://localhost:3000`.
- Prod: the frontend is static on Netlify (SPA fallback to `/index.html`, see `netlify.toml` and `frontend/public/_redirects`). `netlify.toml` does **not** proxy `/api`: the build must set `VITE_API_URL` to the Render URL, and the backend's `CORS_ORIGIN` must be the exact Netlify origin.
- There is no shared package. API shapes live in `backend/src/models/*.model.ts` (zod request schemas) and `backend/src/services/*` (responses), mirrored by hand in `frontend/src/types/index.ts`.

## Backend (`backend/src`)

| Dir / file                | Role                                                                                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server.ts`               | Boot: verify the Storage bucket (fail fast), listen, start the schedule sync loop, run the one-off study cleanup                                      |
| `app.ts`                  | Middleware order: `trust proxy`, helmet, CORS (`CORS_ORIGIN`, single origin), JSON (2 MB), morgan, `/api` rate limit, `/health` + `/api/health`, routes, 404, error handler |
| `config/`                 | `env.ts` (zod-validated env, exits on invalid), `firebase.ts` (`db`, `bucket`, `FieldValue`, `verifyStorageBucket`), `openai.ts`, `scheduler.ts` (sync loop) |
| `routes/`                 | One file per area, mounted in `routes/index.ts`. Wiring only: middleware, zod validation, controller                                                 |
| `controllers/`            | Thin: read `req.user!.userId`, params and query, call a service, set the status code. Wrapped in `asyncHandler`                                        |
| `services/`               | Business logic and all Firestore/Storage/OpenAI access                                                                                                 |
| `models/`                 | zod schemas for request bodies and the inferred input types                                                                                            |
| `middleware/`             | `auth.ts` (`requireAuth`), `requireSuperAdmin.ts`, `rateLimit.ts` (general 600/15 min, auth 20/15 min, AI 20/10 min), `upload.ts`, `validate.ts`, `errorHandler.ts` |
| `utils/`                  | `AppError`, `jwt`, `password`, caches (`userCache`, `statsCache`), `userQueue`, `accountStatus`, `noteMarkup`, `referralCode`, `colorPalette`          |

All errors use one JSON shape, `{ error: { code, message, details? } }`: `AppError` for expected failures, `VALIDATION_ERROR` (400) for zod, `INTERNAL_ERROR` (500) otherwise (with a `debug` message outside production).

### Auth

- `POST /api/auth/register` needs a referral code. In one Firestore transaction it validates and redeems the code (`referralCodes`, `redemptions`), claims the email (`emailClaims`) and creates the user, so two sign-ups cannot take the same last use or address.
- `POST /api/auth/login` returns a JWT (`JWT_SECRET`, lifetime `JWT_EXPIRES_IN`, default 7d) carrying `userId`, `email` and the exact issue time `issuedMs`. The client sends it as `Authorization: Bearer <token>` and keeps it in `localStorage` (`study.token`).
- `requireAuth` runs on every route except `/api/auth/*`. It calls `accountStatus(userId)` (in-memory, 5 minute TTL, cleared at once by admin actions) and rejects: unknown account (401), disabled (403 `ACCOUNT_DISABLED`), or token issued at or before `sessionsValidFrom` (401 `SESSION_ENDED`). A password reset or disable sets `sessionsValidFrom`, ending all earlier sessions.
- `requireSuperAdmin` (on `/api/admin`) re-reads the user document every request and requires `role === "superadmin"` and not disabled. The first superadmin is set by hand in the Firebase console. Every admin action is written to `adminAudit`.

### Study time and statistics

- The client sends heartbeats to `POST /api/activity` (`activity.service.ts`). Each carries an id so a resend is counted once. Heartbeats are capped at 900 s, and a gap over 20 min starts a new `studySessions` record. Time is attributed to note, subject and test (subject resolved server side, scoped by user).
- A user's heartbeat writes and statistics reads run through `inUserQueue`, so a statistics answer reflects exactly the updates before it; answers are stamped (`nextStamp`) and the client adds its not-yet-acknowledged time on top (`frontend/src/lib/statsOverlay.ts`).
- Statistics answers are cached 2 minutes per user (`statsCache.ts`) and cleared by any change to notes, subjects, tests, attempts, quizzes or chats.

### Schedule sync

`config/scheduler.ts` checks hourly (first run 10 s after boot) and syncs every connected calendar last synced over 23 h ago (`icsSync.service.ts`, `node-ical`). Window: 3 days back, 14 days ahead; imported lessons older than 28 days are deleted. Times are rendered in `Europe/Bratislava` regardless of server timezone. Regular weekly `classes` fill days with no imported lessons.

### AI

`openai.service.ts` holds every prompt: summary, explain, quiz, flashcards, ask, chat, rewrite, test generation and grading. Models come from `OPENAI_MODEL_DEFAULT` / `OPENAI_MODEL_ADVANCED`. Routes under `/api/ai` and test submit/regrade use `aiRateLimiter`; deterministic results are cached in memory (`aiCache.service.ts`). Tests are written in the background after the request returns (stored first as "being written", marked failed after a timeout, e.g. a restart). Test planning (`testPlan.ts`) decides question count, mix and points in code before the AI writes anything.

### Files

Note attachments (`POST /api/notes/:id/attachments`, max 5 files, 20 MB each; JPEG, PNG, WebP, HEIC/HEIF, PDF) go through multer in memory. Images are rotated, resized (max 2000 px) and re-encoded with `sharp`; PDFs are stored as-is. Stored in Cloud Storage; signed URLs are regenerated on every read.

## Firestore model

All collections are top-level. User-owned documents carry `userId`; list queries filter on it.

| Collection                                          | Contents                                                                       |
| --------------------------------------------------- | ------------------------------------------------------------------------------ |
| `users`                                             | account, `role`, `disabled`, `sessionsValidFrom`, `preferences`                |
| `emailClaims`, `referralCodes`, `redemptions`       | sign-up gate (not user-owned)                                                  |
| `adminAudit`                                        | admin action log                                                               |
| `subjects`, `classes`, `classSessions`              | subjects, weekly lessons, individual lesson occurrences                        |
| `scheduleIntegrations`, `scheduleEvents`            | iCal connection and imported events                                            |
| `notes`, `attachments`                              | note Markdown (max 200,000 chars) and file metadata                            |
| `tasks`                                             | homework and exams (`dueDate` as `YYYY-MM-DD`)                                 |
| `conversations`                                     | saved AI chats (oldest messages dropped to stay under 1 MiB)                   |
| `quizAttempts`, `tests`, `testTemplates`, `testAttempts` | quizzes, generated tests, saved test set-ups, answers and grading         |
| `studySessions`, `activityDays`, `activityMeta`     | study time ledger and rollups                                                  |
| `meta`                                              | server-wide markers (e.g. `meta/studyCleanup`)                                 |

## Frontend (`frontend/src`)

| Dir                     | Role                                                                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main.tsx`, `App.tsx`   | Providers (query client with persistence, auth, toast, theme) and the router                                                                               |
| `router/`               | `createBrowserRouter`. Overview, Schedule, Notes, Tasks and Tests load with the app; all other pages are lazy chunks, preloaded when idle. `ProtectedRoute` guards the app |
| `pages/`                | One component per route (see `docs/FEATURES.md`)                                                                                                           |
| `components/ui`         | Primitives on Radix + `class-variance-authority`                                                                                                           |
| `components/layout`     | `AppLayout`, `Sidebar`, `MobileNav`, `PageHeader`, `BackButton`, `SearchDialog`, `PullToRefresh`                                                           |
| `components/shared`     | `EmptyState`, `ConfirmDialog`, `SubjectSwatch`, `PressMenu`, `MoreMenu`, `StartupScreen`                                                                   |
| `components/notes`      | Editors (Tiptap rich editor and Markdown), renderer, AI review banner, attachments                                                                         |
| `components/tasks`, `components/stats` | Task rows, form and calendar; charts and statistics                                                                                         |
| `api/`                  | One axios module per backend area, all through `api/client.ts` (adds the Bearer token, signs out on 401 or `ACCOUNT_DISABLED`)                             |
| `hooks/`                | TanStack Query hooks per resource, plus contexts (`useAuth`, `useToast`, `useShell`, `useAiPanel`)                                                         |
| `lib/`                  | Pure helpers: `nav.ts` (the one list of top-level sections), `studyLedger.ts`, `statsOverlay.ts`, `richEditor/` (Tiptap schema and Markdown conversion), `remark*` plugins, `preferences.ts`, `themeColor.ts`, `closeOnBack.ts` |

Server state is TanStack Query only. The cache is persisted to IndexedDB for a week (`lib/queryClient.ts`), excluded for `search` and `system`, busted by `VITE_BUILD_ID` on each deploy, and deleted on sign-out. The PWA service worker (`vite-plugin-pwa`, `registerType: "prompt"`) caches the app shell; the manifest is `public/manifest.webmanifest`.

Notes are stored as Markdown. The rich editor converts to and from Markdown (`lib/richEditor/markdownToTiptap.ts`, `tiptapToMarkdown.ts`) with custom nodes and marks for callouts, math (KaTeX), highlights and AI-added text.
