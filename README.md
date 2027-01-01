# aiyo-web-app

React web client for AIYO Property, ported 1:1 from `aiyo-desktop-app`
(sign in, projects, site intake, service requests). Read AGENTS.md before making changes.

## Backend

The app talks to the local Supabase pilot at `http://127.0.0.1:54321`.
Start it first — either the engine launcher:

```bash
python3 ../aiyo-engine/scripts/dev/dev_up.py --check-only
```

or `npm run pilot` in `aiyo-desktop-app`. Then copy `.env.example`
to `.env.local` and fill in `VITE_LOCAL_PUBLISHABLE_KEY` (the local
stack's `ANON_KEY`, or reuse the desktop app's `.env.local`). Never
place an administrator key in a frontend environment variable.

Use synthetic test accounts and documents. Input files are limited to
6 MB per file. Requested design services are captured for review only.
The app cannot issue designs, take payments or remove accounts.

Migrations live only in `aiyo-database`. `npm run test:integration` reads them from `../aiyo-database`,
or from the folder named in `AIYO_DATABASE_DIR`.

## Develop

```bash
npm install
npm run dev      # http://127.0.0.1:5173 — open it in a browser
npm test         # production build + served-page smoke test
npm run preview  # serve the production build locally
```

## Deploy

The repository builds on Vercel with zero config (framework preset:
Vite, build `vite build`, output `dist`). Import the repo in the
Vercel dashboard or run `vercel` from this directory.

Note: while the backend is the local pilot, a public deployment only
serves the page — visitors' browsers cannot reach your `127.0.0.1`
database. Before going live, provision a hosted Supabase project, set
`VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`, and extend the
`connect-src` Content-Security-Policy in `index.html` to the new host.
