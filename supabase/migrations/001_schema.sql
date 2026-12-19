-- Multi-Project Playwright Report Dashboard schema
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

create extension if not exists pgcrypto;

create table if not exists public.projects (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  env text not null default 'default',
  branch text not null default 'main',
  status text not null check (status in ('passed', 'failed')),
  total integer not null default 0,
  passed integer not null default 0,
  failed integer not null default 0,
  flaky integer not null default 0,
  skipped integer not null default 0,
  duration_ms integer not null default 0,
  started_at timestamptz not null default now()
);

create table if not exists public.test_results (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.runs(id) on delete cascade,
  spec_file text not null,
  test_title text not null,
  browser text not null default 'unknown',
  status text not null check (status in ('passed', 'failed', 'flaky', 'skipped')),
  retry_count integer not null default 0,
  duration_ms integer not null default 0,
  error_message text,
  stack_trace text
);

create index if not exists idx_runs_project_started
  on public.runs (project_id, started_at desc);

create index if not exists idx_runs_started
  on public.runs (started_at desc);

create index if not exists idx_test_results_run
  on public.test_results (run_id);

create index if not exists idx_test_results_run_status
  on public.test_results (run_id, status);

-- Enable RLS; server-side routes access these tables using SUPABASE_SERVICE_ROLE_KEY.
alter table public.projects enable row level security;
alter table public.runs enable row level security;
alter table public.test_results enable row level security;
