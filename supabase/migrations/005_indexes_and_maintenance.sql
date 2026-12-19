-- Performance indexes, 'aborted' run status, and maintenance cleanup function
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

create index if not exists idx_runs_project_started
  on public.runs (project_id, started_at desc);

create index if not exists idx_runs_status_started
  on public.runs (status, started_at)
  where status = 'running';

create index if not exists idx_test_results_run_status
  on public.test_results (run_id, status);

-- Allow 'aborted' status alongside 'running', 'passed', and 'failed'.
alter table public.runs
  drop constraint if exists runs_status_check;

alter table public.runs
  add constraint runs_status_check
  check (status in ('running', 'passed', 'failed', 'aborted'));

-- Marks stuck 'running' runs as 'aborted' and deletes runs older than retention_days.
create or replace function public.cleanup_playwright_runs(
  retention_days int default 90,
  stale_minutes int default 120
)
returns jsonb
language plpgsql
as $$
declare
  v_safe_retention_days int := greatest(coalesce(retention_days, 90), 1);
  v_safe_stale_minutes int := greatest(coalesce(stale_minutes, 120), 1);
  v_aborted_runs int := 0;
  v_deleted_runs int := 0;
begin
  update public.runs
  set status = 'aborted'
  where status = 'running'
    and started_at < now() - make_interval(mins => v_safe_stale_minutes);

  get diagnostics v_aborted_runs = row_count;

  delete from public.runs
  where started_at < now() - make_interval(days => v_safe_retention_days);

  get diagnostics v_deleted_runs = row_count;

  return jsonb_build_object(
    'aborted_runs', v_aborted_runs,
    'deleted_runs', v_deleted_runs
  );
end;
$$;

revoke all on function public.cleanup_playwright_runs(int, int) from public, anon, authenticated;
grant execute on function public.cleanup_playwright_runs(int, int) to service_role;
