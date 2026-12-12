# Development

Requires a current Node and npm (the lockfiles install cleanly with Node 22+; **Unknown**: the minimum supported version, no `engines` field or `.nvmrc` exists). There is no root `package.json`: run everything inside `backend/` or `frontend/`.

## Setup

1. Firebase console: create a project, enable Firestore and Cloud Storage, generate a service account key.
2. Save the key as `backend/serviceAccountKey.json` (gitignored).
3. Copy `backend/.env.example` to `backend/.env` and set `JWT_SECRET` (a long random string) and `FIREBASE_STORAGE_BUCKET`. `OPENAI_API_KEY` is optional.
- `ALERT_WEBHOOK_MAJOR_URL`, `ALERT_WEBHOOK_MINOR_URL`, `ALERT_WEBHOOK_ADMIN_URL` (optional): where the superadmin's alerts go, by importance (a Discord or Slack incoming webhook URL, or an ntfy.sh topic URL). `ALERT_WEBHOOK_URL` is used for any of them left empty. Without any, alerts show only in the app.
4. Install and run, in two terminals:

```bash
cd backend && npm ci && npm run dev
```

```bash
cd frontend && npm ci && npm run dev
```

5. Open http://localhost:5173. Sign-up needs a referral code, and codes are created by a superadmin, so for a fresh database create a user and set `role` to `superadmin` in the Firebase console (the first one cannot be created through the app), then create codes in the admin panel (`/admin`).

## Commands

| Task      | Backend (`backend/`)                          | Frontend (`frontend/`)                          |
| --------- | --------------------------------------------- | ----------------------------------------------- |
| Dev       | `npm run dev` (`tsx watch src/server.ts`)     | `npm run dev` (Vite)                            |
| Typecheck | `npm run typecheck` (`tsc --noEmit`)          | `npx tsc -b`                                    |
| Lint      | none                                          | `npm run lint` (oxlint, `.oxlintrc.json`)       |
| Build     | `npm run build` (`tsc -p tsconfig.json`)      | `npm run build` (`tsc -b && vite build`)        |
| Run build | `npm start`                                   | `npm run preview`                               |

Verified on a clean install: backend typecheck passes; frontend typecheck passes; frontend lint passes with warnings only (`only-export-components` in `ui/button.tsx` and the rich editor schema nodes, `react(refs)` in `TestAttemptPage.tsx`, `exhaustive-deps` in `SchedulePage.tsx`). Do not add new warnings.

## Environment variables

Backend (`backend/src/config/env.ts`, template `backend/.env.example`):

| Variable                        | Default                  | Notes                                                                 |
| ------------------------------- | ------------------------ | --------------------------------------------------------------------- |
| `PORT`                          | `3000`                   |                                                                       |
| `NODE_ENV`                      | `development`            | `production` hides error debug text and uses combined logs            |
| `JWT_SECRET`                    | required, min 10 chars   | Use a long random string                                              |
| `JWT_EXPIRES_IN`                | `7d`                     |                                                                       |
| `CORS_ORIGIN`                   | `http://localhost:5173`  | One exact origin                                                      |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | `./serviceAccountKey.json` | `/etc/secrets/serviceAccountKey.json` wins if that file exists (Render) |
| `FIREBASE_STORAGE_BUCKET`       | required                 | Checked at boot                                                       |
| `OPENAI_API_KEY`                | unset                    | Unset disables AI                                                     |
| `OPENAI_MODEL_DEFAULT` / `_ADVANCED` | `gpt-4o-mini` / `gpt-4o` |                                                                  |

Frontend: `VITE_API_URL` (optional). Leave unset in dev. In production set it to the Render URL (a trailing `/api` is stripped). `VITE_BUILD_ID` is set by `vite.config.ts` from Netlify's `COMMIT_REF`.

Secrets (`JWT_SECRET`, the service account key, `OPENAI_API_KEY`) live only in `backend/.env`, the key file, and the Render dashboard. Never paste values into docs or commits.

## Local development vs production

- **Local:** the backend reads the service account key from disk and talks to your real Firebase project (no emulator setup exists), so local runs read and write real data.
- **Production:** Render injects env vars (`render.yaml`: `JWT_SECRET`, `CORS_ORIGIN`, `FIREBASE_STORAGE_BUCKET`, `OPENAI_API_KEY` are set in the dashboard, `sync: false`); the key is a Secret File at `/etc/secrets/serviceAccountKey.json`.
- The backend keeps in-memory caches (accounts, subjects, tests, statistics, AI results) and runs the schedule sync in-process. It assumes **a single instance**; scaling out would need these moved out of process.
- `/_geo` exists only on Netlify. Under `npm run dev` the request falls through to the SPA page, so the starting language comes from the browser's languages instead (see `docs/I18N.md`). To test Slovak locally, pick it on the sign-in page or in Settings.
- Render's free tier sleeps and wakes; the schedule sync waits until 23 h since the last sync so a wake-up does not resync.

## Verification

There are no automated tests and no CI. After a change:

1. Typecheck both apps; lint the frontend.
2. Build the app you changed.
3. For backend logic, exercise the endpoint against a Firebase project you are allowed to write to, or state clearly that it is unverified. Pay particular attention to Firestore query and transaction behaviour.
4. For UI changes, view at ~390 px and ~1440 px, in dark (default) and light, and check the Back button closes any overlay you added.

## Deploy

- **Render** (`render.yaml`): service `study-backend`, `rootDir: backend`, build `npm ci --include=dev && npm run build`, start `npm start`, `NODE_ENV=production`. `/api/health` and `/health` return `{ status, aiEnabled }`.
- **Netlify** (`netlify.toml`): base `frontend`, build `npm run build`, publish `dist`, SPA fallback, builds skipped when nothing under `frontend/` changed. Set `VITE_API_URL` in the Netlify environment, and set the backend's `CORS_ORIGIN` to the Netlify site origin. The edge function `frontend/netlify/edge-functions/geo.ts` (path `/_geo`, declared in the file, not in `netlify.toml`) reports the visitor's country for the starting language; Netlify deploys it from that folder automatically.

## Keeping docs accurate

Update the matching file in `docs/` (and `CLAUDE.md` if a rule or command changes) in the same change that alters architecture, features, commands, env vars or decisions.
