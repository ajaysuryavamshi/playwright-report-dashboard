-- Failure evidence artifacts (screenshots, videos, trace.zip) via Supabase Storage
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

create table if not exists public.artifacts (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.runs(id) on delete cascade,
  test_result_id uuid references public.test_results(id) on delete cascade,
  test_title text not null,
  browser text not null default 'default',
  kind text not null check (kind in ('screenshot', 'video', 'trace', 'other')),
  storage_path text not null unique,
  content_type text not null,
  size_bytes integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_artifacts_run_id
  on public.artifacts (run_id);

create index if not exists idx_artifacts_test_result_id
  on public.artifacts (test_result_id);

-- Enable RLS; server-side routes access this table using SUPABASE_SERVICE_ROLE_KEY.
alter table public.artifacts enable row level security;

-- Create a private storage bucket for Playwright failure artifacts.
-- If your role cannot insert into storage.buckets, create the private bucket
-- "playwright-artifacts" manually in Supabase Dashboard -> Storage.
insert into storage.buckets (id, name, public)
values ('playwright-artifacts', 'playwright-artifacts', false)
on conflict (id) do nothing;
