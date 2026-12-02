# Study

A personal study dashboard: notes with a rich editor (including drawings and pictures with labelled arrows) and a notebook reader, a school schedule imported from an iCal feed, tasks and exams, an AI assistant (summaries, explanations, quizzes, flashcards, chat, rewriting), AI-written and graded tests, and study-time statistics. Installable as a phone app (PWA). Sign-up is invite-only through referral codes.

```
frontend/   React 19 + Vite + TypeScript + Tailwind 4 + TanStack Query + Tiptap   (port 5173)  -> Netlify
backend/    Express 5 + TypeScript + firebase-admin + OpenAI (optional)           (port 3000)  -> Render
```

The browser only talks to the backend's `/api`. Firestore, Cloud Storage and OpenAI are reached from `backend/` alone. Each folder has its own `package.json`, lockfile and `.env.example`; there is no root package.

## Quick start

```bash
cd backend && cp .env.example .env && npm ci && npm run dev
```

```bash
cd frontend && npm ci && npm run dev
```

Before the backend starts you need a Firebase service account key at `backend/serviceAccountKey.json`, plus `JWT_SECRET` and `FIREBASE_STORAGE_BUCKET` in `backend/.env`. Local runs use your real Firebase project. Full steps, including creating the first superadmin, are in `docs/DEVELOPMENT.md`.

## Checks

```bash
cd backend && npm run typecheck && npm run build
```

```bash
cd frontend && npx tsc -b && npm run lint && npm run build
```

There are no automated tests yet.

## Deploy

- **Backend (Render):** `render.yaml`, root `backend`. Set `JWT_SECRET`, `CORS_ORIGIN` (the exact Netlify origin), `FIREBASE_STORAGE_BUCKET` and optionally `OPENAI_API_KEY` in the dashboard, and upload the service account key as a Secret File at `/etc/secrets/serviceAccountKey.json`.
- **Frontend (Netlify):** `netlify.toml`, base `frontend`. Set `VITE_API_URL` to the Render URL.

## Documentation

| File                     | What is in it                                                         |
| ------------------------ | --------------------------------------------------------------------- |
| `CLAUDE.md`              | Rules and orientation for AI coding assistants working in this repo   |
| `docs/ARCHITECTURE.md`   | Data flow, backend and frontend structure, auth, Firestore model      |
| `docs/FEATURES.md`       | What exists, where the code is, known gaps                            |
| `docs/DESIGN_SYSTEM.md`  | Visual identity, tokens, components, UI behaviour specs               |
| `docs/DEVELOPMENT.md`    | Setup, env vars, verification, deploy                                 |
| `docs/DECISIONS.md`      | Decisions and constraints to preserve                                 |
