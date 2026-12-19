-- Live execution metrics migration
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

-- Allow 'running' status in addition to 'passed' and 'failed'.
alter table public.runs
  drop constraint if exists runs_status_check;

alter table public.runs
  add constraint runs_status_check
  check (status in ('running', 'passed', 'failed'));

-- Enable Supabase Realtime on runs and test_results.
alter publication supabase_realtime add table public.runs;
alter publication supabase_realtime add table public.test_results;
