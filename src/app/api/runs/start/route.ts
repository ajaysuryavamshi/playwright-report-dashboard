import { NextRequest, NextResponse } from "next/server";
import { verifyIngestKey } from "@/lib/api-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { parseJsonBody, startRunSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const auth = await verifyIngestKey(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const parsed = await parseJsonBody(request, startRunSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 }
    );
  }

  const {
    projectSlug,
    projectName,
    env,
    branch,
    total,
    runKey,
    shardIndex,
    shardTotal,
    commitSha,
    triggeredBy,
    ciRunUrl,
    allureReportUrl,
  } = parsed.data;
  const normalizedSlug = projectSlug.toLowerCase();
  const displayName = projectName || projectSlug;
  const runEnv = env || "default";
  const runBranch = branch || "main";
  const safeShardTotal = Math.max(shardTotal ?? 1, 1);

  if (!auth.isMaster && auth.projectSlug.toLowerCase() !== normalizedSlug) {
    return NextResponse.json(
      { error: "Forbidden: API key is not authorized for this project" },
      { status: 403 }
    );
  }

  let projectId: string;
  if (auth.isMaster) {
    const { data: project, error: projectError } = await supabase
      .from("projects")
      .upsert(
        { slug: normalizedSlug, name: displayName },
        { onConflict: "slug" }
      )
      .select("id")
      .single();

    if (projectError || !project) {
      return NextResponse.json(
        { error: projectError?.message ?? "Failed to upsert project." },
        { status: 500 }
      );
    }
    projectId = project.id;
  } else {
    projectId = auth.projectId;
  }

  if (runKey) {
    const { data: shardedRunId, error: rpcError } = await supabase.rpc(
      "start_or_join_sharded_run",
      {
        p_project_id: projectId,
        p_run_key: runKey,
        p_env: runEnv,
        p_branch: runBranch,
        p_total: total,
        p_shard_index: shardIndex ?? null,
        p_shard_total: safeShardTotal,
        p_commit_sha: commitSha ?? null,
        p_triggered_by: triggeredBy ?? null,
        p_ci_run_url: ciRunUrl ?? null,
        p_allure_report_url: allureReportUrl ?? null,
      }
    );

    if (rpcError || !shardedRunId) {
      return NextResponse.json(
        { error: rpcError?.message ?? "Failed to start or join sharded run." },
        { status: 500 }
      );
    }

    return NextResponse.json({ runId: shardedRunId }, { status: 201 });
  }

  const { data: run, error: runError } = await supabase
    .from("runs")
    .insert({
      project_id: projectId,
      env: runEnv,
      branch: runBranch,
      status: "running",
      total,
      passed: 0,
      failed: 0,
      flaky: 0,
      skipped: 0,
      duration_ms: 0,
      shard_total: safeShardTotal,
      shards_finished: 0,
      started_shards: shardIndex != null ? [shardIndex] : [],
      commit_sha: commitSha ?? null,
      triggered_by: triggeredBy ?? null,
      ci_run_url: ciRunUrl ?? null,
      allure_report_url: allureReportUrl ?? null,
      started_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (runError || !run) {
    return NextResponse.json(
      { error: runError?.message ?? "Failed to create running run." },
      { status: 500 }
    );
  }

  return NextResponse.json({ runId: run.id }, { status: 201 });
}
