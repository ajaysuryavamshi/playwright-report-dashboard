-- Allure Report URL column on runs and updated sharded-run RPC
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

alter table public.runs
  add column if not exists allure_report_url text;

-- Replace the 10-arg overload with an 11-arg version that preserves the first
-- non-null allure_report_url value when shards join an existing run_key.
drop function if exists public.start_or_join_sharded_run(uuid, text, text, text, integer, integer, integer, text, text, text);

create or replace function public.start_or_join_sharded_run(
  p_project_id uuid,
  p_run_key text,
  p_env text,
  p_branch text,
  p_total integer,
  p_shard_index integer,
  p_shard_total integer,
  p_commit_sha text default null,
  p_triggered_by text default null,
  p_ci_run_url text default null,
  p_allure_report_url text default null
)
returns uuid
language plpgsql
as $$
declare
  v_run_id uuid;
  v_safe_shard_total integer := greatest(coalesce(p_shard_total, 1), 1);
  v_safe_total integer := greatest(coalesce(p_total, 0), 0);
begin
  insert into public.runs (
    project_id,
    run_key,
    env,
    branch,
    status,
    total,
    passed,
    failed,
    flaky,
    skipped,
    duration_ms,
    shard_total,
    shards_finished,
    started_shards,
    finished_shards,
    failed_shard,
    commit_sha,
    triggered_by,
    ci_run_url,
    allure_report_url,
    started_at
  )
  values (
    p_project_id,
    p_run_key,
    p_env,
    p_branch,
    'running',
    v_safe_total,
    0,
    0,
    0,
    0,
    0,
    v_safe_shard_total,
    0,
    case when p_shard_index is not null then array[p_shard_index] else '{}'::integer[] end,
    '{}'::integer[],
    false,
    p_commit_sha,
    p_triggered_by,
    p_ci_run_url,
    p_allure_report_url,
    now()
  )
  on conflict (project_id, run_key) where run_key is not null
  do update set
    shard_total = greatest(public.runs.shard_total, v_safe_shard_total),
    total = case
      when p_shard_index is not null and p_shard_index = any(public.runs.started_shards)
        then public.runs.total
      else public.runs.total + v_safe_total
    end,
    started_shards = case
      when p_shard_index is not null and not (p_shard_index = any(public.runs.started_shards))
        then array_append(public.runs.started_shards, p_shard_index)
      else public.runs.started_shards
    end,
    commit_sha = coalesce(public.runs.commit_sha, p_commit_sha),
    triggered_by = coalesce(public.runs.triggered_by, p_triggered_by),
    ci_run_url = coalesce(public.runs.ci_run_url, p_ci_run_url),
    allure_report_url = coalesce(public.runs.allure_report_url, p_allure_report_url)
  returning public.runs.id into v_run_id;

  return v_run_id;
end;
$$;

revoke all on function public.start_or_join_sharded_run(uuid, text, text, text, integer, integer, integer, text, text, text, text) from public, anon, authenticated;
grant execute on function public.start_or_join_sharded_run(uuid, text, text, text, integer, integer, integer, text, text, text, text) to service_role;
