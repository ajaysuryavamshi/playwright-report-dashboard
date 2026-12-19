import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { verifyIngestKey } from "@/lib/api-auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { createArtifactSchema, parseJsonBody } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ARTIFACTS_BUCKET = "playwright-artifacts";

function sanitizeFileName(rawFileName: string): string {
  const baseName = rawFileName.split(/[\\/]/).pop() ?? "";
  const cleaned = baseName
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 120);
  return cleaned || "artifact";
}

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

  const parsed = await parseJsonBody(request, createArtifactSchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const {
    testResultId,
    testTitle,
    browser,
    kind,
    fileName,
    contentType,
    sizeBytes,
  } = parsed.data;

  if (testResultId) {
    const { data: testResult, error: testResultError } = await supabase
      .from("test_results")
      .select("id")
      .eq("id", testResultId)
      .eq("run_id", id)
      .maybeSingle();

    if (testResultError) {
      if (testResultError.code === "22P02") {
        return NextResponse.json(
          { error: "Test result not found for this run." },
          { status: 404 }
        );
      }
      return NextResponse.json(
        { error: testResultError.message },
        { status: 500 }
      );
    }

    if (!testResult) {
      return NextResponse.json(
        { error: "Test result not found for this run." },
        { status: 404 }
      );
    }
  }

  const sanitizedFileName = sanitizeFileName(fileName);
  const storagePath = `${id}/${randomUUID()}-${sanitizedFileName}`;

  const { data: signedData, error: signedUrlError } = await supabase.storage
    .from(ARTIFACTS_BUCKET)
    .createSignedUploadUrl(storagePath);

  if (signedUrlError || !signedData?.signedUrl) {
    return NextResponse.json(
      {
        error:
          signedUrlError?.message ??
          "Failed to create signed upload URL. Ensure private bucket 'playwright-artifacts' exists.",
      },
      { status: 500 }
    );
  }

  const { data: inserted, error: insertError } = await supabase
    .from("artifacts")
    .insert({
      run_id: id,
      test_result_id: testResultId ?? null,
      test_title: testTitle,
      browser,
      kind,
      storage_path: storagePath,
      content_type: contentType,
      size_bytes: sizeBytes,
    })
    .select("id")
    .single();

  if (insertError || !inserted) {
    return NextResponse.json(
      { error: insertError?.message ?? "Failed to register artifact." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      artifactId: inserted.id,
      uploadUrl: signedData.signedUrl,
      storagePath,
    },
    { status: 201 }
  );
}
