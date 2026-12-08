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
| `server.ts`               | Boot: verify the Storage bucket (fail fast), listen, start the schedule sync loop                                      |
| `app.ts`                  | Middleware order: `trust proxy`, helmet, CORS (`CORS_ORIGIN`, single origin), JSON (2 MB), morgan, `/api` rate limit, `/health` + `/api/health`, routes, 404, error handler |
| `config/`                 | `env.ts` (zod-validated env, exits on invalid), `firebase.ts` (`db`, `bucket`, `FieldValue`, `verifyStorageBucket`), `openai.ts`, `scheduler.ts` (sync loop) |
| `routes/`                 | One file per area, mounted in `routes/index.ts`. Wiring only: middleware, zod validation, controller                                                 |
| `controllers/`            | Thin: read `req.user!.userId`, params and query, call a service, set the status code. Wrapped in `asyncHandler`                                        |
| `services/`               | Business logic and all Firestore/Storage/OpenAI access                                                                                                 |
| `models/`                 | zod schemas for request bodies and the inferred input types                                                                                            |
| `middleware/`             | `auth.ts` (`requireAuth`), `requireSuperAdmin.ts`, `rateLimit.ts` (general 900/15 min per account or 300 per address without a session; sign-in 10/15 min per email and address plus 100/15 min per address), `aiLimit.ts` (AI allowance per account, see AI), `upload.ts`, `validate.ts`, `errorHandler.ts` |
| `utils/`                  | `AppError`, `jwt`, `password`, caches (`userCache`, `statsCache`), `userQueue`, `accountStatus`, `noteMarkup`, `referralCode`, `colorPalette`          |

All errors use one JSON shape, `{ error: { code, message, details? } }`: `AppError` for expected failures, `VALIDATION_ERROR` (400) for zod, `INTERNAL_ERROR` (500) otherwise (with a `debug` message outside production).

### Auth

- `POST /api/auth/register` needs a referral code. In one Firestore transaction it validates and redeems the code (`referralCodes`, `redemptions`), claims the email (`emailClaims`) and creates the user, so two sign-ups cannot take the same last use or address.
- `POST /api/auth/login` returns a JWT (`JWT_SECRET`, lifetime `JWT_EXPIRES_IN`, default 7d) carrying `userId`, `email` and the exact issue time `issuedMs`. The client sends it as `Authorization: Bearer <token>` and keeps it in `localStorage` (`study.token`).
- `requireAuth` runs on every route except `/api/auth/*` and the reading of a shared note (`GET /api/shared/:token`, `optionalAuth`). It calls `accountStatus(userId)` (in-memory, 5 minute TTL, cleared at once by admin actions) and rejects: unknown account (401), disabled (403 `ACCOUNT_DISABLED`), or token issued at or before `sessionsValidFrom` (401 `SESSION_ENDED`). A password reset or disable sets `sessionsValidFrom`, ending all earlier sessions.
- `requireSuperAdmin` (on `/api/admin`) re-reads the user document every request and requires `role === "superadmin"` and not disabled. The first superadmin is set by hand in the Firebase console. Every admin action is written to `adminAudit`.

### Study time and statistics

- The client sends heartbeats to `POST /api/activity` (`activity.service.ts`). Each carries an id so a resend is counted once. Heartbeats are capped at 900 s, and a gap over 20 min starts a new `studySessions` record. Time is attributed to note, subject and test (subject resolved server side, scoped by user).
- A user's heartbeat writes and statistics reads run through `inUserQueue`, so a statistics answer reflects exactly the updates before it; answers are stamped (`nextStamp`) and the client adds its not-yet-acknowledged time on top (`frontend/src/lib/statsOverlay.ts`).
- Statistics answers are cached 2 minutes per user (`statsCache.ts`) and cleared by any change to notes, subjects, tests, attempts, quizzes or chats.

### Schedule sync

`config/scheduler.ts` checks hourly (first run 10 s after boot) and syncs every connected calendar last synced over 23 h ago (`icsSync.service.ts`, `node-ical`). Window: 3 days back, 14 days ahead; imported lessons older than 28 days are deleted. Times are rendered in `Europe/Bratislava` regardless of server timezone. Regular weekly `classes` fill days with no imported lessons.

### AI

`openai.service.ts` holds every prompt: summary, explain, quiz, flashcards, ask, chat, rewrite, test generation and grading. Models come from `OPENAI_MODEL_DEFAULT` / `OPENAI_MODEL_ADVANCED`. Every route that calls the AI uses `aiLimit(units)` (`middleware/aiLimit.ts`), after `requireAuth` and validation: a burst limit per account in memory (15 units per 10 minutes) and a daily allowance in Firestore (60 units per day, the day in `Europe/Bratislava`, counted in a transaction on `aiUsage/<userId>_<day>`). The superadmin (`role: "superadmin"` on the user document, read through `accountStatus`, cached up to 5 minutes) gets 300 per 10 minutes and 3000 per day. Writing a test costs 2 to 15 units and grading 1 to 6, worked out per request by `testPlan.ts` (`testWritingCredits`, `gradingCredits`; `aiLimit` also takes a function of the request): one unit stands for about 7,500 tokens, a test is priced by its number of questions and their format, difficulty, kind of thinking and how many notes it reads (a usual 18-question test is 5), grading by the written answers it has to read (1 per six); multiple choice is marked in code, and a request that works out to 0 units is not counted. A rewrite costs 2, everything else 1. A request is counted when it is let through, so failed and cached answers count too. Limits are in `AI_LIMITS`. Refusals are 429 `AI_RATE_LIMITED` or `AI_DAILY_LIMIT`. `GET /api/ai/usage` reports what is left (read-only): today's use and when it resets, the 10-minute window and when it starts freeing up, and the last 14 days (read directly by document id, no query); the app shows it as credits in the assistant panel, on the new test page and when handing in a test (`components/ai-panel/AiAllowance.tsx`), and in Settings as bars for today and the 10-minute window, a 14-day chart and what each action uses (`components/settings/AiAllowanceSection.tsx`), read again after every AI request (`api/client.ts` sends an `AI_USED_EVENT`); deterministic results are cached in memory (`aiCache.service.ts`). Tests are written in the background after the request returns (stored first as "being written", marked failed after a timeout, e.g. a restart). Test planning (`testPlan.ts`) decides question count (worked out from the settings unless the student sets `questionCount`), the split into written and multiple-choice questions (`choiceQuestions`), the mix and points in code before the AI writes anything. Multiple-choice questions are stored with their four options and the index of the correct one, which stays on the server until the attempt is graded; their options are shuffled after writing.

### Files

Note attachments (`POST /api/notes/:id/attachments`, max 5 files, 20 MB each; JPEG, PNG, WebP, HEIC/HEIF, PDF) go through multer in memory. Images are rotated, resized (max 2000 px) and re-encoded with `sharp`; PDFs are stored as-is. Stored in Cloud Storage.

Each attachment has a `purpose` (a form field on upload): `source` (an original photo or PDF the note was made from, listed under "Source files"; older files have no field and count as `source`) or `figure` (a picture placed in the note's text; images only; transparency is kept as PNG, other images become JPEG; `width` and `height` are stored). Signed URLs are renewed on every read, and their expiry is rounded to midnight UTC so a link is the same all day and the browser can cache the picture. When a note's text is saved, `figure` pictures its Markdown no longer mentions are deleted (`pruneUnusedFigureImages`), except ones uploaded in the last hour, which may belong to an unsaved edit.

### Live saving of notes

Editing a saved note never asks you to press Save. Both editors (Markdown and details, and Format visually) save as you work through `frontend/src/hooks/useAutosave.ts`:

- Changes are collected and sent after about a second of stillness (`delay`), or after 6 seconds at most while typing goes on (`maxWait`). A pick from a list (subject, date, class session) is sent after 250 ms. A value equal to the one last saved is not sent, and only the fields that changed are (the Markdown editor), so a burst of typing is a handful of requests.
- One request is on its way at a time; changes made meanwhile go in the next one straight after. A failed save is retried with growing pauses (2 s up to 30 s) and the text stays in the editor; the status shows "Not saved yet. Trying again." with a Retry link. A note that can't be saved yet (empty title, no subject) says why and sends nothing.
- It flushes at once when the tab is hidden, the page closes, the editor is left (Done, the Back button, navigating elsewhere), and the browser warns before closing a tab with something unsaved.
- **The visual editor's Done closes at once.** It reads the text first, then saving carries on in the background: a save already on its way finishes and the rest follows straight after. The note page loads the note again only once that has been stored (and says so if it fails; it keeps retrying). Changes are measured against the editor's own Markdown of the note as opened (`tiptapToMarkdown` can differ from the stored text in spacing), so opening and closing without a change sends nothing; the closing request with `&prune=1` is sent only when there is something to save or a picture was taken out (`finalNeeded` in `useAutosave`).
- **Place kept.** Opening the visual editor (Edit menu or the blank-space menu) and closing it keep the place being read (`lib/scrollAnchor.ts`): the first block at the top of the screen and its height there, found again among the other view's blocks (`.study-prose` and `.ProseMirror` show the same blocks in the same order), below the editor's pinned toolbar.
- The requests are `PATCH /api/notes/:id?autosave=1`: the server answers with what it stored instead of reloading the note with its files, and does not tidy up pictures. The last request, as an editor closes, adds `&prune=1` so pictures the text no longer uses are deleted once. The page's cache is updated first (`useAutosaveNote`), and any load of the note still on its way is dropped, so it can't bring back older text.
- Creating a new note keeps an explicit Create button: there is nothing to save to yet.

### Figures (drawings and pictures in notes)

A figure is a fenced block in the note's Markdown whose language is `figure`: settings (`align`, `width`, `caption`, `alt`, and optional `text-size`, `arrow-size`, `text-color`, `arrow-color`), label lines (`Nucleus -> 100,82`), then one `<svg>` (a drawing) or `image: <attachment id>` (an uploaded picture). `frontend/src/lib/figure/spec.ts` is the one place that reads and writes the block; `docs/DECISIONS.md` explains the choices.

- **Reading:** `lib/remarkFigures.ts` turns the block into an `aiFigure` element; `MarkdownRenderer` renders it with `components/notes/figure/Figure.tsx`. The SVG is parsed by `lib/figure/svg.ts` into a tree of allowed elements and attributes and rendered as React elements, never as markup. Pictures resolve through `NoteAssetsProvider` (the note's attachments), so the Markdown never holds an address.
- **Labels:** drawn by the figure component, not by the SVG. Labels sit in columns beside the drawing, each column as wide as its longest label (measured on a canvas; longer labels wrap), at the height of the part they name and pushed apart where they would touch; arrows are drawn over the figure. Label text size, arrow thickness and the colour of each are per-figure settings (`lib/figure/colors.ts`: theme colours by name, or a #hex). Anchors are SVG coordinates, percentages of the drawing, or a `#id` of an element (its middle).
- **Layout:** CSS in `index.css` from the figure's `data-align` and `--fig-w`. `left`/`right` float; `center`/`full` clear floats; below 40rem every figure takes the full width on a row of its own; the notebook reader never floats.
- **Narrow screens (below 48rem, `STACK_QUERY` in `Figure.tsx`):** label columns would squeeze the drawing, so a labelled figure is stacked: the drawing takes the full width of the figure, labels naming its upper half sit in rows above it and the rest in rows below, each centred over its part where it fits (pushed along, or to the next row out, where it would touch another), with the arrow running down or up to the part. Wider screens keep the label columns.
- **Editing:** `lib/richEditor/schema/figureNode.tsx` is an atom node (attributes mirror the spec). Converters in `markdownToTiptap.ts` and `tiptapToMarkdown.ts` read and write the block losslessly. The figure's own toolbar (on hover or when selected) sets the position, opens a panel for label and arrow size and colour (`FigureStyleControls`), and a corner handle drags the width (committed once when released; the drag listens on the window and ends on any release, a move with no button held, window blur or Escape, which cancels; a full-width figure made narrower becomes centred). `FigureEditDialog` edits the same things plus caption and labels (click the preview to place one), and has a **Figure code** box that holds the whole figure (settings, labels and drawing) in step with the controls: pasting a complete block, with or without its fences, replaces everything; pasting just an `<svg>` replaces only the drawing (`unfence`, `hasFigureSettings` in `spec.ts`). A ```figure block pasted into the visual editor's text becomes a figure. Pictures are added from the editor toolbar, by paste or drop in the visual editor, and from the Markdown editor's Picture button.
- **Server:** `backend/src/utils/figures.ts` replaces figures by a line of words (caption and label names) for quizzes, tests, summaries, chat and search, so SVG code never reaches the AI or the search results. For AI rewrite, figures are swapped for `[[FIGURE n]]` placeholders and put back afterwards; one the AI drops is appended at the end.

### Sharing notes

`services/sharing.service.ts`. A note's sharing lives on the note: `shareToken` (random, made the first time it is shared; the link is `/s/<token>`), `linkAccess` (`restricted` or `anyone`), `sharedWith` (`[{ email, role: viewer | editor }]`) and `sharedEmails` (the same addresses, for the `array-contains` query behind "Shared with you"). Access is worked out on every request from the note (`roleFor`): the owner by `userId`, listed people by the email in their token, anyone else as a viewer only if `linkAccess` is `anyone`. So removing someone or restricting the link takes effect at once.

- `GET/PUT /api/notes/:id/sharing` (owner): read or replace the list and the link settings. `POST /api/notes/:id/sharing/publish` publishes the note as it is now as the next version.
- **Versions.** `linkVersion` is `live` (default: the link shows the note as it is now) or `published`: viewers, visitors and the assistant (for viewers) see the last published version, a copy kept in `noteSnapshots/<noteId>` (title, date, Markdown, version number). `published` on the note holds `{ version, publishedAt, sourceUpdatedMs }`; the owner's dialog shows unpublished changes when the note's `updatedAt` is later. Publishing again replaces the copy and adds one to the version at the same link; switching to `published` for the first time publishes version 1. Editors and the owner always work on the live note. Pictures the published version uses are kept when the live text drops them (`updateNote` prunes against both texts), and the copy is deleted with the note.
- `GET /api/shared/:token` uses `optionalAuth` (a valid session sets `req.user`; no or a bad token means a visitor). Refusals are 403 `SIGN_IN_REQUIRED` (visitor, restricted) or `NO_ACCESS` (signed in, not listed), never 401, so the client does not sign anyone out; the axios client also leaves `/s/` pages alone on a 401. Non-owners get only `figure` attachments, and the owner's email only if they were listed by email.
- `PATCH /api/shared/:token` (editors, same `?autosave=1&prune=1` as notes) and `POST /api/shared/:token/attachments` (figure pictures, stored with the owner's files) write through `updateNote`/`addAttachment` with the owner's `userId`. `GET /api/shared` lists notes shared with the caller's email.
- **Version history.** Only for notes that have been shared (`services/noteVersions.service.ts`, `noteVersions` collection): the note as it was when first shared (`before-sharing`, never removed), the text before each new editing session (`edit`: a different person than the last, or the same after 30 minutes; `updateNote` records `lastEditedBy` and `lastEditedAt` on the note), and the text before a restore (`before-restore`). The newest 40 besides the first are kept. Owner only: `GET /api/notes/:id/versions`, `GET .../versions/:versionId`, `POST .../versions/:versionId/restore`. Pictures a kept version shows are not pruned. The note page says "Edited by <email>" when an editor made the last change, which opens the history, a page of its own at `/notes/:id/history` (`pages/NoteHistoryPage.tsx`). Each entry shows the changes its author made compared with the entry before it (`lib/textDiff.ts`: a line diff with a word diff inside edited lines, unchanged stretches folded, figures compared as one line of caption and labels plus a fingerprint), or reads as the note; the author can be blocked from there.
- **Blocking.** `blockedEmails` on the note: `roleFor` refuses a blocked person before anything else, so they lose access at once, also through an open link (while signed in), and `updateSharing` refuses to list them (400 `EMAIL_BLOCKED`). `POST /api/notes/:id/sharing/block` removes and blocks in one step; unblocking is the PUT with a shorter `blocked` list. The share dialog lists them under More settings.
- **Study time on shared notes.** On `/shared/:token` the tracker counts reading as `notes` (or the assistant's area) on the shared note's id, like your own notes; no subject is attached (it's the owner's). Statistics name a shared note in your list (`savedNotes`) like your own and link to it by its token; once removed from the list its time stays in the totals and per-session lists say "A note no longer available" without a link. The notes count counts only your own.
- **Copying.** `allowCopy` (default true): when false, viewers get the text with selection, copy, cut, drag, the context menu and printing turned off on the page (`NoteBody` in `SharedNotePage.tsx`). A deterrent only: the text is still sent to the browser. The app blocks selecting text outside notes (`index.css`, `copyable` set by `App.tsx` on `/notes` pages), so the shared note's text carries `copyable` itself when copying is allowed.
- **Added to my notes.** A signed-in person can add a shared note to their list: `savedNotes/<userId>_<noteId>` (`token`, the title when added). It is a bookmark, not a copy. `GET /api/shared/saved` checks access for each (one `getAll` for the notes, one for owners) and returns `access: "lost"` with the stored title when the owner withdrew access or deleted the note; `PUT /api/shared/:token/saved` adds (needs access now), `DELETE /api/shared/saved/:noteId` removes (works without access). The Notes list shows them among your notes by date (under All subjects only); lost ones say so and offer Remove.
- The assistant: `getReadableNote` replaces the owner-only read in the AI controller, chat creation and quiz creation, so a signed-in viewer can study a shared note. Their chats and quizzes are theirs, with no subject. Written tests still need the user's own notes. On the frontend, `AiActiveNote.shared` hides the test links and keeps shared notes out of study-time attribution.
- Frontend: `/s/:token` is public (`SharedLinkPage`): signed in, it forwards to `/shared/:token` inside the app; otherwise it shows a read-only page of its own. Sign-in and sign-up take `?next=` (same-site paths only, `lib/nextPath.ts`) to come back.

## Firestore model

All collections are top-level. User-owned documents carry `userId`; list queries filter on it.

| Collection                                          | Contents                                                                       |
| --------------------------------------------------- | ------------------------------------------------------------------------------ |
| `users`                                             | account, `role`, `disabled`, `sessionsValidFrom`, `preferences`                |
| `emailClaims`, `referralCodes`, `redemptions`       | sign-up gate (not user-owned)                                                  |
| `adminAudit`                                        | admin action log                                                               |
| `noteVersions`                                      | earlier versions of shared notes (owner `userId`, `noteId`, kind, title, text, who and when) |
| `savedNotes`                                        | shared notes a person added to their notes list (bookmarks: `userId`, `noteId`, `token`, title when added) |
| `noteSnapshots`                                     | the published version of a shared note (one per note, id = note id)            |
| `aiUsage`                                           | AI units used per account per day (`<userId>_<YYYY-MM-DD>`), written only by `aiLimit` |
| `subjects`, `classes`, `classSessions`              | subjects, weekly lessons, individual lesson occurrences                        |
| `scheduleIntegrations`, `scheduleEvents`            | iCal connection and imported events                                            |
| `notes`, `attachments`                              | note Markdown (max 200,000 chars), sharing fields (see Sharing notes), and file metadata (`purpose`, picture size) |
| `tasks`                                             | homework and exams (`dueDate` as `YYYY-MM-DD`)                                 |
| `conversations`                                     | saved AI chats (oldest messages dropped to stay under 1 MiB)                   |
| `quizAttempts`, `tests`, `testTemplates`, `testAttempts` | quizzes, generated tests, saved test set-ups, answers and grading         |
| `studySessions`, `activityDays`, `activityMeta`     | study time ledger and rollups                                                  |

## Frontend (`frontend/src`)

| Dir                     | Role                                                                                                                                                       |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `main.tsx`, `App.tsx`   | Providers (query client with persistence, auth, toast, theme) and the router                                                                               |
| `router/`               | `createBrowserRouter`. Overview, Schedule, Notes, Tasks and Tests load with the app; all other pages are lazy chunks, preloaded when idle. `ProtectedRoute` guards the app |
| `pages/`                | One component per route (see `docs/FEATURES.md`)                                                                                                           |
| `components/ui`         | Primitives on Radix + `class-variance-authority`                                                                                                           |
| `components/layout`     | `AppLayout`, `Sidebar`, `MobileNav`, `PageHeader`, `BackButton`, `SearchDialog`, `PullToRefresh`                                                           |
| `components/shared`     | `EmptyState`, `ConfirmDialog`, `SubjectSwatch`, `PressMenu`, `MoreMenu`, `StartupScreen`                                                                   |
| `components/notes`      | Editors (Tiptap rich editor and Markdown), renderer, AI review banner, attachments, `figure/` (drawings and pictures)                                      |
| `components/tasks`, `components/stats` | Task rows, form and calendar; charts and statistics                                                                                         |
| `api/`                  | One axios module per backend area, all through `api/client.ts` (adds the Bearer token, signs out on 401 or `ACCOUNT_DISABLED`)                             |
| `hooks/`                | TanStack Query hooks per resource, plus contexts (`useAuth`, `useToast`, `useShell`, `useAiPanel`)                                                         |
| `lib/`                  | Pure helpers: `nav.ts` (the one list of top-level sections), `studyLedger.ts`, `statsOverlay.ts`, `richEditor/` (Tiptap schema and Markdown conversion), `remark*` plugins, `preferences.ts`, `themeColor.ts`, `closeOnBack.ts` |

Server state is TanStack Query only. The cache is persisted to IndexedDB for a week (`lib/queryClient.ts`), excluded for `search` and `system`, busted by `VITE_BUILD_ID` on each deploy, and deleted on sign-out. The PWA service worker (`vite-plugin-pwa`, `registerType: "prompt"`) caches the app shell; the manifest is `public/manifest.webmanifest`.

Notes are stored as Markdown. The rich editor converts to and from Markdown (`lib/richEditor/markdownToTiptap.ts`, `tiptapToMarkdown.ts`) with custom nodes and marks for callouts, math (KaTeX), highlights and AI-added text.
