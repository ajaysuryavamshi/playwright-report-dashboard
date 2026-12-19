import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyIngestApiKey } from "@/lib/auth";
import { stripAnsi } from "@/lib/playwright-parser";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const RunEventSchema = z.object({
  specFile: z.string().trim().min(1, "specFile is required").max(500),
  testTitle: z.string().trim().min(1, "testTitle is required").max(1000),
  browser: z.string().trim().min(1).max(120).default("unknown"),
  status: z.enum(["passed", "failed", "flaky", "skipped"]),
  retryCount: z.number().int().min(0).default(0),
  durationMs: z.number().finite().min(0).default(0),
  errorMessage: z.string().nullable().optional(),
  stackTrace: z.string().nullable().optional(),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authError = verifyIngestApiKey(request);
  if (authError) return authError;

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 }
    );
  }

  const { id } = await context.params;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = RunEventSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid event payload.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { data: runExists, error: runLookupError } = await supabase
    .from("runs")
    .select("id")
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

  if (!runExists) {
    return NextResponse.json({ error: "Run not found." }, { status: 404 });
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
      duration_ms: Math.round(event.durationMs),
      error_message: stripAnsi(event.errorMessage),
      stack_trace: stripAnsi(event.stackTrace),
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
