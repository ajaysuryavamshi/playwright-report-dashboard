import { Database, Terminal, UploadCloud, AlertCircle } from "lucide-react";

interface EmptyStateProps {
  variant: "unconfigured" | "no-projects" | "error";
  message?: string;
}

export function EmptyState({ variant, message }: EmptyStateProps) {
  if (variant === "error") {
    return (
      <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-8 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-rose-200 bg-white text-rose-600 shadow-xs">
          <AlertCircle className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-base font-semibold text-zinc-950">
          Unable to load reports
        </h2>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-zinc-600">
          {message || "An unexpected database error occurred. Check your Supabase schema and credentials."}
        </p>
      </div>
    );
  }

  if (variant === "unconfigured") {
    return (
      <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-8 sm:p-10">
        <div className="mx-auto max-w-xl">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700">
            <Database className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-semibold tracking-tight text-zinc-950">
            Connect Supabase to get started
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">
            No Supabase environment variables were detected. Add them to{" "}
            <code className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-xs text-zinc-900">
              .env.local
            </code>{" "}
            (or Vercel Project Settings) and run the SQL migration to start collecting Playwright reports.
          </p>

          <div className="mt-6 space-y-3">
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-700">
                <Terminal className="h-3.5 w-3.5" />
                1. Environment variables
              </div>
              <pre className="mt-2 overflow-x-auto font-mono text-xs leading-6 text-zinc-800">
{`NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
INGEST_API_KEY=your-secret-ingest-key`}
              </pre>
            </div>

            <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
              <div className="flex items-center gap-2 text-xs font-medium text-zinc-700">
                <Database className="h-3.5 w-3.5" />
                2. Apply database schema
              </div>
              <p className="mt-1.5 text-xs text-zinc-600">
                Execute{" "}
                <code className="rounded bg-white px-1.5 py-0.5 font-mono text-zinc-900 ring-1 ring-zinc-200">
                  supabase/migrations/001_schema.sql
                </code>{" "}
                in the Supabase SQL Editor.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-8 sm:p-10">
      <div className="mx-auto max-w-xl text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700">
          <UploadCloud className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-lg font-semibold tracking-tight text-zinc-950">
          No Playwright runs uploaded yet
        </h2>
        <p className="mt-1.5 text-sm text-zinc-600">
          Send your first report using the sample uploader script to populate this dashboard.
        </p>
        <div className="mt-5 rounded-lg border border-zinc-200 bg-zinc-950 px-4 py-3 text-left">
          <pre className="overflow-x-auto font-mono text-xs leading-6 text-zinc-100">
{`DASHBOARD_URL=http://localhost:3000 \\
INGEST_API_KEY=your-secret-ingest-key \\
PROJECT_SLUG=web-app \\
node scripts/upload-report.mjs scripts/sample-report.json`}
          </pre>
        </div>
      </div>
    </div>
  );
}
