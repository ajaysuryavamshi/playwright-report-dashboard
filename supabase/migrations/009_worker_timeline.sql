-- Worker index and start timestamp for execution timeline visualization
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

alter table public.test_results
  add column if not exists worker_index integer,
  add column if not exists started_at timestamptz;

create index if not exists idx_test_results_run_started
  on public.test_results (run_id, started_at);
