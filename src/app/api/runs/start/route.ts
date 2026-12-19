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

  const { projectSlug, projectName, env, branch, total } = parsed.data;
  const normalizedSlug = projectSlug.toLowerCase();
  const displayName = projectName || projectSlug;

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

  const { data: run, error: runError } = await supabase
    .from("runs")
    .insert({
      project_id: projectId,
      env: env || "default",
      branch: branch || "main",
      status: "running",
      total,
      passed: 0,
      failed: 0,
      flaky: 0,
      skipped: 0,
      duration_ms: 0,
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
