-- Test metadata JSONB column, Jira base URL on projects, and GIN index
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

alter table public.test_results
  add column if not exists metadata jsonb not null default '{}'::jsonb;

alter table public.projects
  add column if not exists jira_base_url text;

create index if not exists idx_test_results_metadata
  on public.test_results using gin (metadata);
