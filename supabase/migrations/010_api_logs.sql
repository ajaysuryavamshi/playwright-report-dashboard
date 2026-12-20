-- Auto-captured API logs per test result (stored with secrets masked)
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

alter table public.test_results
  add column if not exists api_logs jsonb not null default '[]'::jsonb;
