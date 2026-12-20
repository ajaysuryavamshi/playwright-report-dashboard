import { NextRequest, NextResponse } from "next/server";
import { verifyIngestKey } from "@/lib/api-auth";
import { stripAnsi } from "@/lib/playwright-parser";
import { redactSecrets } from "@/lib/redact";
import { getSupabaseAdmin } from "@/lib/supabase";
import { parseJsonBody, runEventSchema } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

  const parsed = await parseJsonBody(request, runEventSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const event = parsed.data;
  const { data: inserted, error: insertError } = await supabase
    .from("test_results")
    .insert({
      run_id: id,
      spec_file: event.specFile,
      test_title: event.testTitle,
      browser: event.browser,
      status: event.status,
      retry_count: event.retryCount,
      duration_ms: event.durationMs,
      error_message: stripAnsi(event.errorMessage),
      stack_trace: stripAnsi(event.stackTrace),
      metadata: event.metadata ?? {},
      worker_index: event.workerIndex ?? null,
      started_at: event.startedAt ?? null,
      api_logs: redactSecrets(event.apiLogs ?? []),
    })
    .select("id")
    .single();

  if (insertError || !inserted) {
    return NextResponse.json(
      { error: insertError?.message ?? "Failed to insert test result." },
      { status: 500 }
    );
  }

  // Recompute exact counts from test_results so concurrent Playwright workers
  // never lose counter updates.
  const { data: allStatuses, error: countError } = await supabase
    .from("test_results")
    .select("status")
    .eq("run_id", id);

  if (countError) {
    return NextResponse.json({ error: countError.message }, { status: 500 });
  }

  let passed = 0;
  let failed = 0;
  let flaky = 0;
  let skipped = 0;
  for (const row of allStatuses ?? []) {
    if (row.status === "passed") passed += 1;
    else if (row.status === "failed") failed += 1;
    else if (row.status === "flaky") flaky += 1;
    else skipped += 1;
  }

  const { error: updateError } = await supabase
    .from("runs")
    .update({ passed, failed, flaky, skipped })
    .eq("id", id);

  if (updateError) {
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  return NextResponse.json(
    {
      testResultId: inserted.id,
      counts: { passed, failed, flaky, skipped },
    },
    { status: 201 }
  );
}
