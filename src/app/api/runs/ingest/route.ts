import { NextRequest, NextResponse } from "next/server";
import { verifyIngestKey } from "@/lib/api-auth";
import {
  parsePlaywrightReport,
  type PlaywrightReport,
} from "@/lib/playwright-parser";
import { getSupabaseAdmin } from "@/lib/supabase";
import {
  INGEST_REPORT_MAX_BODY_BYTES,
  ingestReportSchema,
  parseJsonBody,
} from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const INSERT_CHUNK_SIZE = 500;

export async function POST(request: NextRequest) {
  const auth = await verifyIngestKey(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const parsedInput = await parseJsonBody(
    request,
    ingestReportSchema,
    INGEST_REPORT_MAX_BODY_BYTES
  );
  if (!parsedInput.ok) {
    return parsedInput.response;
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 }
    );
  }

  const { projectSlug, projectName, env, branch, report } = parsedInput.data;
  const normalizedSlug = projectSlug.toLowerCase();
  const displayName = projectName || projectSlug;
  const runEnv = env || "default";
  const runBranch = branch || "main";

  if (!auth.isMaster && auth.projectSlug.toLowerCase() !== normalizedSlug) {
    return NextResponse.json(
      { error: "Forbidden: API key is not authorized for this project" },
      { status: 403 }
    );
  }

  const parsedReport = parsePlaywrightReport(report as PlaywrightReport);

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

  const { data: run, error: runError } = await supabase
    .from("runs")
    .insert({
      project_id: projectId,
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
