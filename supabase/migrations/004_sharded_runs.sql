-- Sharded CI runs & atomic batched ingestion counters
-- Run this migration in your Supabase SQL Editor or via Supabase CLI.

alter table public.runs
  add column if not exists run_key text,
  add column if not exists shard_total integer not null default 1,
  add column if not exists shards_finished integer not null default 0,
  add column if not exists started_shards integer[] not null default '{}',
  add column if not exists finished_shards integer[] not null default '{}',
  add column if not exists failed_shard boolean not null default false;

create unique index if not exists idx_runs_project_run_key
  on public.runs (project_id, run_key)
  where run_key is not null;

alter table public.test_results
  add column if not exists shard_index integer;

-- Atomically create or join a sharded run identified by (project_id, run_key).
-- Prevents double-counting total when a shard retries /api/runs/start.
create or replace function public.start_or_join_sharded_run(
  p_project_id uuid,
  p_run_key text,
  p_env text,
  p_branch text,
  p_total integer,
  p_shard_index integer,
  p_shard_total integer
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
    end
  returning public.runs.id into v_run_id;

  return v_run_id;
end;
$$;

-- Atomically increment run counters by batch totals so concurrent shards never lose counts.
create or replace function public.increment_run_counters(
  p_run_id uuid,
  p_passed integer,
  p_failed integer,
  p_flaky integer,
  p_skipped integer
)
returns table (
  passed integer,
  failed integer,
  flaky integer,
  skipped integer
)
language plpgsql
as $$
begin
  return query
  update public.runs
  set
    passed = public.runs.passed + greatest(coalesce(p_passed, 0), 0),
    failed = public.runs.failed + greatest(coalesce(p_failed, 0), 0),
    flaky = public.runs.flaky + greatest(coalesce(p_flaky, 0), 0),
    skipped = public.runs.skipped + greatest(coalesce(p_skipped, 0), 0)
  where public.runs.id = p_run_id
  returning
    public.runs.passed,
    public.runs.failed,
    public.runs.flaky,
    public.runs.skipped;
end;
$$;

-- Atomically record a finished shard and transition run status only once all shards finish.
create or replace function public.finish_run_shard(
  p_run_id uuid,
  p_status text,
  p_duration_ms integer,
  p_shard_index integer,
  p_shard_total integer
)
returns table (
  id uuid,
  status text,
  duration_ms integer,
  shard_total integer,
  shards_finished integer
)
language plpgsql
as $$
declare
  v_safe_shard_total integer := greatest(coalesce(p_shard_total, 1), 1);
  v_safe_duration integer := greatest(coalesce(p_duration_ms, 0), 0);
begin
  return query
  update public.runs
  set
    shard_total = greatest(public.runs.shard_total, v_safe_shard_total),
    shards_finished = case
      when p_shard_index is not null and p_shard_index = any(public.runs.finished_shards)
        then public.runs.shards_finished
      else public.runs.shards_finished + 1
    end,
    finished_shards = case
      when p_shard_index is not null and not (p_shard_index = any(public.runs.finished_shards))
        then array_append(public.runs.finished_shards, p_shard_index)
      else public.runs.finished_shards
    end,
    failed_shard = public.runs.failed_shard or (p_status = 'failed'),
    duration_ms = greatest(public.runs.duration_ms, v_safe_duration),
    status = case
      when (
        case
          when p_shard_index is not null and p_shard_index = any(public.runs.finished_shards)
            then public.runs.shards_finished
          else public.runs.shards_finished + 1
        end
      ) >= greatest(public.runs.shard_total, v_safe_shard_total)
        then case
          when public.runs.failed_shard or p_status = 'failed' or public.runs.status = 'failed'
            then 'failed'
          else 'passed'
        end
      else 'running'
    end
  where public.runs.id = p_run_id
  returning
    public.runs.id,
    public.runs.status,
    public.runs.duration_ms,
    public.runs.shard_total,
    public.runs.shards_finished;
end;
$$;

revoke all on function public.start_or_join_sharded_run(uuid, text, text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.start_or_join_sharded_run(uuid, text, text, text, integer, integer, integer) to service_role;

revoke all on function public.increment_run_counters(uuid, integer, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.increment_run_counters(uuid, integer, integer, integer, integer) to service_role;

revoke all on function public.finish_run_shard(uuid, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.finish_run_shard(uuid, text, integer, integer, integer) to service_role;
