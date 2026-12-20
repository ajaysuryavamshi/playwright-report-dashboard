import { NextRequest, NextResponse } from "next/server";
import { verifyIngestKey } from "@/lib/api-auth";
import { stripAnsi } from "@/lib/playwright-parser";
import { redactSecrets } from "@/lib/redact";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  BATCH_EVENTS_MAX_BODY_BYTES,
  batchEventsSchema,
  parseJsonBody,
} from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type CounterRow = {
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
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

  const parsed = await parseJsonBody(
    request,
    batchEventsSchema,
    BATCH_EVENTS_MAX_BODY_BYTES
  );
  if (!parsed.ok) {
    return parsed.response;
  }

  let passedDelta = 0;
  let failedDelta = 0;
  let flakyDelta = 0;
  let skippedDelta = 0;

  const rows = parsed.data.events.map((event) => {
    if (event.status === "passed") passedDelta += 1;
    else if (event.status === "failed") failedDelta += 1;
    else if (event.status === "flaky") flakyDelta += 1;
    else skippedDelta += 1;

    return {
      run_id: id,
      spec_file: event.specFile,
      test_title: event.testTitle,
      browser: event.browser,
      status: event.status,
      retry_count: event.retryCount,
      duration_ms: event.durationMs,
      error_message: stripAnsi(event.errorMessage),
      stack_trace: stripAnsi(event.stackTrace),
      shard_index: event.shardIndex ?? null,
      metadata: event.metadata ?? {},
      worker_index: event.workerIndex ?? null,
      started_at: event.startedAt ?? null,
      api_logs: redactSecrets(event.apiLogs ?? []),
    };
  });

  const { error: insertError } = await supabase
    .from("test_results")
    .insert(rows);

  if (insertError) {
    return NextResponse.json(
      { error: `Failed to insert test results: ${insertError.message}` },
      { status: 500 }
    );
  }

  const { data: updatedCounters, error: counterError } = await supabase.rpc(
    "increment_run_counters",
    {
      p_run_id: id,
      p_passed: passedDelta,
      p_failed: failedDelta,
      p_flaky: flakyDelta,
      p_skipped: skippedDelta,
    }
  );

  if (counterError) {
    return NextResponse.json({ error: counterError.message }, { status: 500 });
  }

  const counts = (
    Array.isArray(updatedCounters) ? updatedCounters[0] : updatedCounters
  ) as CounterRow | undefined;

  return NextResponse.json(
    {
      inserted: rows.length,
      counts: counts ?? {
        passed: passedDelta,
        failed: failedDelta,
        flaky: flakyDelta,
        skipped: skippedDelta,
      },
    },
    { status: 201 }
  );
}
