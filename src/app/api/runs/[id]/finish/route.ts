import { NextRequest, NextResponse } from "next/server";
import { verifyIngestKey } from "@/lib/api-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { finishRunSchema, parseJsonBody } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type FinishShardRow = {
  id: string;
  status: string;
  duration_ms: number;
  shard_total: number;
  shards_finished: number;
};

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await verifyIngestKey(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 }
    );
  }

  const { id } = await context.params;

  const { data: runRecord, error: runLookupError } = await supabase
    .from("runs")
    .select("id, project_id")
    .eq("id", id)
    .maybeSingle();

  if (runLookupError) {
    if (runLookupError.code === "22P02") {
      return NextResponse.json({ error: "Run not found." }, { status: 404 });
    }
    return NextResponse.json(
      { error: runLookupError.message },
      { status: 500 }
    );
  }

  if (!runRecord) {
    return NextResponse.json({ error: "Run not found." }, { status: 404 });
  }

  if (!auth.isMaster && runRecord.project_id !== auth.projectId) {
    return NextResponse.json(
      { error: "Forbidden: API key is not authorized for this run's project" },
      { status: 403 }
    );
  }

  const parsed = await parseJsonBody(request, finishRunSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { data: updatedRows, error: finishError } = await supabase.rpc(
    "finish_run_shard",
    {
      p_run_id: id,
      p_status: parsed.data.status,
      p_duration_ms: parsed.data.durationMs,
      p_shard_index: parsed.data.shardIndex ?? null,
      p_shard_total: parsed.data.shardTotal ?? null,
    }
  );

  if (finishError) {
    return NextResponse.json({ error: finishError.message }, { status: 500 });
  }

  const updated = (Array.isArray(updatedRows) ? updatedRows[0] : updatedRows) as
    | FinishShardRow
    | undefined;

  if (!updated) {
    return NextResponse.json({ error: "Run not found." }, { status: 404 });
  }

  return NextResponse.json({
    runId: updated.id,
    status: updated.status,
    durationMs: updated.duration_ms,
    shardTotal: updated.shard_total,
    shardsFinished: updated.shards_finished,
  });
}
