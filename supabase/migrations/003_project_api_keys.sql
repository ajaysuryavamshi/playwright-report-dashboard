-- Per-project hashed ingestion API keys
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

create table if not exists public.project_api_keys (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  name text not null,
  key_hash text not null unique,
  key_prefix text not null,
  last_used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_project_api_keys_active_hash
  on public.project_api_keys (key_hash)
  where revoked_at is null;

create index if not exists idx_project_api_keys_project_created
  on public.project_api_keys (project_id, created_at desc);

-- Enable RLS; server-side routes access this table using SUPABASE_SERVICE_ROLE_KEY.
alter table public.project_api_keys enable row level security;
