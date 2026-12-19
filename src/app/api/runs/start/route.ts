import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyIngestApiKey } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const StartRunSchema = z.object({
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
  total: z.number().int().min(0).default(0),
});

export async function POST(request: NextRequest) {
  const authError = verifyIngestApiKey(request);
  if (authError) return authError;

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

  const parsed = StartRunSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid start payload.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { projectSlug, projectName, env, branch, total } = parsed.data;
  const normalizedSlug = projectSlug.toLowerCase();
  const displayName = projectName || projectSlug;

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
