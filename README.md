# Playwright Report Dashboard

A minimal multi-project Playwright report dashboard built with Next.js (App Router, TypeScript), Tailwind CSS, and Supabase (Postgres). Ready to deploy on Vercel.

## Setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy environment variables:

   ```bash
   cp .env.example .env.local
   ```

   Fill in:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY` (server-side only — never prefix with `NEXT_PUBLIC_`)
   - `INGEST_API_KEY` (server-side secret required in the `x-api-key` header)

3. Apply the database migrations in `supabase/migrations/` (`001_schema.sql` through `006_artifacts.sql`) in the Supabase SQL Editor.
   - Ensure the Supabase Storage bucket `playwright-artifacts` exists and is set to **private** (created automatically by `006_artifacts.sql` if permissions allow, or via **Supabase Dashboard → Storage → New bucket**).

4. Start locally:

   ```bash
   npm run dev
   ```

   If Supabase env vars are not set, the dashboard renders a clean setup empty state instead of crashing.

## Uploading a Playwright Report

Upload the bundled sample fixture:

```bash
DASHBOARD_URL=http://localhost:3000 \
INGEST_API_KEY=your-secret-ingest-key \
PROJECT_SLUG=web-app \
PROJECT_NAME="Web App" \
ENV=staging \
BRANCH=main \
node scripts/upload-report.mjs scripts/sample-report.json
```

## API Endpoints

- `POST /api/runs/ingest` — Protected by `x-api-key` matching `INGEST_API_KEY`. Accepts `{ projectSlug, projectName, env, branch, report }` and returns `{ runId, status }`.
- `GET /api/projects` — Lists all projects with their latest run summary.
- `GET /api/runs/[id]` — Returns the run summary and all associated `test_results`.

## Deploy to Vercel

1. Push this repository to GitHub.
2. Import it in Vercel (**Add New Project**).
3. Add `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `INGEST_API_KEY` under **Settings → Environment Variables**.
4. Deploy and point `DASHBOARD_URL` in your CI workflow to your `.vercel.app` URL.
