import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { verifyIngestApiKey } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FinishRunSchema = z.object({
  status: z.enum(["passed", "failed"]),
  durationMs: z.number().finite().min(0).default(0),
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

  const parsed = FinishRunSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid finish payload.", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { data: updated, error: updateError } = await supabase
    .from("runs")
    .update({
      status: parsed.data.status,
      duration_ms: Math.round(parsed.data.durationMs),
    })
    .eq("id", id)
    .select("id, status, duration_ms")
    .maybeSingle();

  if (updateError) {
    if (updateError.code === "22P02") {
      return NextResponse.json({ error: "Run not found." }, { status: 404 });
    }
    return NextResponse.json({ error: updateError.message }, { status: 500 });
  }

  if (!updated) {
    return NextResponse.json({ error: "Run not found." }, { status: 404 });
  }

  return NextResponse.json({
    runId: updated.id,
    status: updated.status,
    durationMs: updated.duration_ms,
  });
}
