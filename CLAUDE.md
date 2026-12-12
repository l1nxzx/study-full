# Study (repo folder: `study-full`)

A personal study dashboard: notes (rich Markdown editor, notebook reader), a school schedule imported from an iCal feed, tasks and exams, AI helpers (summaries, explanations, quizzes, flashcards, chat, rewriting), AI-written and graded tests, and study-time statistics. Accounts are created with referral codes issued by a superadmin. Mobile (installed PWA) is a first-class target.

> Facts below were verified against the code. Anything unverified is marked **Unknown**. If this file disagrees with the code, trust the code and fix this file.

## Stack and layout

```
frontend/   React 19 + Vite 8 + TypeScript + Tailwind 4 + react-router 7 + TanStack Query 5 + Tiptap 3   :5173
backend/    Express 5 + TypeScript (CommonJS) + firebase-admin (Firestore + Storage) + zod 4 + openai          :3000
```

There is no root `package.json` and no shared-types package. Each app has its own `package.json`, lockfile and `.env.example`. API types are declared separately in `frontend/src/types/index.ts` and in `backend/src/types` and `backend/src/models/*.model.ts` (zod schemas); **keep them in step by hand**.

- The browser talks only to `/api` (Vite proxy to `localhost:3000` in dev, or `VITE_API_URL` in production). **Firebase is reached from `backend/` only.**
- Backend layering: `routes/` (wiring plus zod validation via `validateBody`) -> `controllers/` (thin, read `req.user!.userId`) -> `services/` (business logic, all Firestore access) -> `models/` (zod schemas). Middleware: `auth.ts` (`requireAuth`), `requireSuperAdmin.ts`, `rateLimit.ts`, `aiLimit.ts`, `upload.ts`, `validate.ts`, `errorHandler.ts`.
- Frontend: `pages/` (routes, lazy-loaded except the bottom-bar sections), `components/{ui,layout,shared,notes,tasks,stats}`, `api/` (one axios module per backend area, all through `api/client.ts`), `hooks/` (TanStack Query hooks and contexts), `lib/` (pure helpers, rich editor schema, offline ledger, theme).
- Hosting: backend on Render (`render.yaml`), frontend on Netlify (`netlify.toml`, SPA fallback only; it does **not** proxy `/api`).

## Commands

There is no root runner. Run each from its folder.

| Task               | Backend (`backend/`)                                  | Frontend (`frontend/`)                          |
| ------------------ | ----------------------------------------------------- | ----------------------------------------------- |
| Install            | `npm ci`                                              | `npm ci`                                        |
| Dev                | `npm run dev` (`tsx watch src/server.ts`, port 3000)  | `npm run dev` (Vite, port 5173)                 |
| Typecheck          | `npm run typecheck`                                   | `npx tsc -b` (also run by `npm run build`)      |
| Lint               | none configured                                       | `npm run lint` (oxlint; existing warnings only) |
| Build              | `npm run build` (`tsc` to `dist/`)                    | `npm run build` (`tsc -b && vite build`)        |
| Start (production) | `npm start` (`node dist/server.js`)                   | `npm run preview`                               |
| Tests              | **none exist**                                        | **none exist**                                  |

Run typecheck in both apps after any change, and the frontend lint. Run builds before calling something deployable. Report failures with their output, do not hide them. There is no formatter or CI configuration (`.github/` does not exist); match the surrounding code style.

## Secrets and environments

- Backend config is validated by zod in `backend/src/config/env.ts` (the process exits on invalid config). Template: `backend/.env.example`. Never write real values into docs, code, or commits.
- Secret files, all gitignored: `backend/.env`, `backend/serviceAccountKey.json` (Firebase). Never `git add` them, never print their contents. The frontend has no secrets; its only env var is optional `VITE_API_URL`.
- **Local dev uses the real Firebase project** if `serviceAccountKey.json` is present (there is no emulator setup), so local runs touch real data. Production uses Render env vars plus the key as a Render Secret File at `/etc/secrets/serviceAccountKey.json` (picked up automatically).
- `OPENAI_API_KEY` is optional; without it AI features are disabled (`/api/health` reports `aiEnabled`).

## Rules that must survive any change

- **Every user-owned Firestore document carries `userId`, and every service query and read must be scoped to the caller** (`where("userId", "==", userId)` for lists, a `doc.data().userId !== userId` check for single reads). Collections are top-level (not nested under `users/{uid}`); isolation depends entirely on the service layer. A new service function that forgets this leaks data between accounts. The exceptions are sharing and classes: `services/sharing.service.ts` (`roleFor`, `getReadableNote`) is the only place that grants access to someone else's note, `getReadableTest` in `services/tests.service.ts` the only one for someone else's test, class membership comes only from `activeClassIds` in `services/classGroups.service.ts`, and which groups of a class someone is in only from `groupsOf` in `services/classQuestions.service.ts`.
- **Auth:** bcryptjs passwords, a JWT sent as `Authorization: Bearer` (stored in `localStorage` as `study.token`, not a cookie). `requireAuth` checks on every request that the account exists, is not disabled, and that the token was issued after `sessionsValidFrom`. Admin routes additionally use `requireSuperAdmin`, which reads the role from the database each time. See `docs/DECISIONS.md`.
- **A new collection (or document) that holds someone's data must be added to the lists in `backend/src/services/account.service.ts`**, so account deletion and the data download (GDPR) cover it. Devices, addresses and risk scores are collected for abuse detection (`services/detection.service.ts`); collecting anything new about people needs a line in the Privacy policy. When the Terms of use or Privacy policy (`frontend/src/i18n/*/legal.ts`) change in a way people must agree to again, bump `TERMS_VERSION` (backend `config/legal.ts`) and `LEGAL_VERSION` (`frontend/src/lib/legal.ts`) together.
- **Sign-up requires a referral code**; code redemption, email claim and account creation happen in one transaction. Keep it that way.
- Every route that takes input validates it with a zod schema from `models/` through `validateBody`/`validateQuery`. Errors are thrown as `AppError` and handled by `errorHandler`.
- **Figures (drawings and pictures in notes) are a fenced ```` ```figure ```` block**, read and written only by `frontend/src/lib/figure/spec.ts`. SVG from an AI is untrusted: it must go through the allowlist in `lib/figure/svg.ts` and be rendered as React elements, never with `dangerouslySetInnerHTML`. Keep `backend/src/utils/figures.ts` in step with the format (it keeps SVG code out of AI prompts and search). Details in `docs/ARCHITECTURE.md` and `docs/DECISIONS.md`.
- AI calls are metered: every route that reaches OpenAI must use `aiLimit(units)` (`middleware/aiLimit.ts`, after `requireAuth` and validation). It enforces a per-account burst limit and a daily allowance stored in Firestore (`aiUsage`); the superadmin's higher limits come from `role` on the user document, never from the token or the client. Keep the in-memory cache in `aiCache.service.ts`; never call OpenAI from the frontend.
- **Never ship an unsolicited design change.** Keep the quiet graphite and lilac identity, Instrument Sans plus Literata, small radii, no gamification, no card walls. Use tokens, never raw colours. Details in `docs/DESIGN_SYSTEM.md`.
- Use the `@/` alias for frontend imports. Frontend `tsconfig` has `erasableSyntaxOnly` and `verbatimModuleSyntax`: use `import type` for types, and no enums or parameter properties.
- Anything that covers the page (dialog, menu, overlay) must close on the system Back button via `useCloseOnBack`.
- **Every user-visible string goes through i18n** (`frontend/src/i18n`): English in `en/<namespace>.ts`, Slovak with the same keys in `sk/<namespace>.ts`, read with `useT()` (or `tr()` outside components, never at module scope). Dates through `lib/date.ts` or `dateLocale()`. Write Slovak as natural Slovak, following the glossary and style guide in `docs/I18N.md`. Server messages are translated in `backend/src/i18n/errors.ts`.
- No emojis in code, comments or docs.

## How to work in this repo

1. Read the relevant file in `docs/` first, then **read the actual code** before editing. Do not assume a feature works; check it.
2. Make focused changes. Reuse existing components, hooks and patterns. Do not rewrite or restyle things you were not asked to touch.
3. Ask before: major architecture changes, destructive data changes (deleting or migrating Firestore data), adding significant dependencies, or touching deploy config (`render.yaml`, `netlify.toml`).
4. There are no automated tests. For backend changes, reason carefully about Firestore behaviour (queries, indexes, transactions) and say what is unverified. For UI changes, look at it in a browser at phone (~390px) and desktop widths when possible, and avoid ports 3000 and 5173 if the user's dev servers may be running.
5. Update the matching doc in the same change when architecture, features, commands, env vars or decisions change.

## Documentation map

- `README.md`: overview, quick start, deploy walk-through.
- `docs/ARCHITECTURE.md`: data flow, backend and frontend structure, auth, Firestore model, API surface.
- `docs/FEATURES.md`: what exists, where the code is, known gaps.
- `docs/DESIGN_SYSTEM.md`: tokens, type, layout frame, components, and UI behaviour specs (assistant, tests, notebook reader, statistics).
- `docs/DEVELOPMENT.md`: setup, env vars, verification, deploy, known issues.
- `docs/DECISIONS.md`: decisions and constraints to preserve.
- `docs/I18N.md`: English and Slovak: how strings, language choice and server messages work; Slovak glossary and style.
