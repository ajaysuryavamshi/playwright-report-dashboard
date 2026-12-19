import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  parsePlaywrightReport,
  type PlaywrightReport,
} from "@/lib/playwright-parser";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IngestPayloadSchema = z.object({
  projectSlug: z
    .string()
    .trim()
    .min(1, "projectSlug is required")
    .max(100)
    .regex(
      /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/,
      "projectSlug may only contain letters, numbers, dots, underscores, and hyphens"
    ),
  projectName: z.string().trim().min(1).max(160).optional(),
  env: z.string().trim().min(1).max(64).optional(),
  branch: z.string().trim().min(1).max(200).optional(),
  report: z
    .object({
      stats: z
        .object({
          startTime: z.string().optional(),
          duration: z.number().optional(),
          expected: z.number().optional(),
          unexpected: z.number().optional(),
          flaky: z.number().optional(),
          skipped: z.number().optional(),
        })
        .passthrough()
        .optional(),
      suites: z.array(z.unknown()).optional(),
    })
    .passthrough(),
});

const INSERT_CHUNK_SIZE = 500;

function isValidApiKey(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const expectedKey = process.env.INGEST_API_KEY?.trim();
  if (!expectedKey) {
    return NextResponse.json(
      { error: "INGEST_API_KEY is not configured on the server." },
      { status: 503 }
    );
  }

  const providedKey = request.headers.get("x-api-key");
  if (!isValidApiKey(providedKey, expectedKey)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsedInput = IngestPayloadSchema.safeParse(rawBody);
  if (!parsedInput.success) {
    return NextResponse.json(
      {
        error: "Invalid ingest payload.",
        details: parsedInput.error.flatten(),
      },
      { status: 400 }
    );
  }

  const { projectSlug, projectName, env, branch, report } = parsedInput.data;
  const normalizedSlug = projectSlug.toLowerCase();
  const displayName = projectName || projectSlug;
  const runEnv = env || "default";
  const runBranch = branch || "main";

  const parsedReport = parsePlaywrightReport(report as PlaywrightReport);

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

  const { data: run, error: runError } = await supabase
    .from("runs")
    .insert({
      project_id: project.id,
      env: runEnv,
      branch: runBranch,
      status: parsedReport.status,
      total: parsedReport.total,
      passed: parsedReport.passed,
      failed: parsedReport.failed,
      flaky: parsedReport.flaky,
      skipped: parsedReport.skipped,
      duration_ms: parsedReport.duration_ms,
      started_at: parsedReport.started_at,
    })
    .select("id, status")
    .single();

  if (runError || !run) {
    return NextResponse.json(
      { error: runError?.message ?? "Failed to insert run." },
      { status: 500 }
    );
  }

  if (parsedReport.test_results.length > 0) {
    const rows = parsedReport.test_results.map((result) => ({
      run_id: run.id,
      spec_file: result.spec_file,
      test_title: result.test_title,
      browser: result.browser,
      status: result.status,
      retry_count: result.retry_count,
      duration_ms: result.duration_ms,
      error_message: result.error_message,
      stack_trace: result.stack_trace,
    }));

    for (let i = 0; i < rows.length; i += INSERT_CHUNK_SIZE) {
      const chunk = rows.slice(i, i + INSERT_CHUNK_SIZE);
      const { error: resultsError } = await supabase
        .from("test_results")
        .insert(chunk);

      if (resultsError) {
        // Best-effort cleanup so failed ingestion does not leave an orphan run.
        await supabase.from("runs").delete().eq("id", run.id);
        return NextResponse.json(
          { error: `Failed to insert test results: ${resultsError.message}` },
          { status: 500 }
        );
      }
    }
  }

  return NextResponse.json(
    {
      runId: run.id,
      status: run.status,
    },
    { status: 201 }
  );
}
