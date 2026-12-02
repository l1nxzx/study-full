# Study frontend

React 19 + Vite + TypeScript + Tailwind 4 single-page app and PWA. Run it from this folder:

```bash
npm ci
npm run dev        # Vite on :5173, proxies /api to the backend on :3000
npx tsc -b         # typecheck
npm run lint       # oxlint
npm run build      # tsc -b && vite build
```

Optional `VITE_API_URL` (see `.env.example`) points a production build at the backend.

For structure, features and design rules see the repository docs: `../README.md`, `../CLAUDE.md` and `../docs/`.
