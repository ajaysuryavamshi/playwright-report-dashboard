import { NextRequest, NextResponse } from "next/server";
import { verifyAdminAuth } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ slug: string; keyId: string }> }
) {
  const authError = await verifyAdminAuth(request);
  if (authError) return authError;

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 }
    );
  }

  const { slug, keyId } = await context.params;
  const normalizedSlug = slug.toLowerCase();

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id")
    .eq("slug", normalizedSlug)
    .maybeSingle();

  if (projectError) {
    return NextResponse.json({ error: projectError.message }, { status: 500 });
  }

  if (!project) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const { data: revoked, error: revokeError } = await supabase
    .from("project_api_keys")
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", keyId)
    .eq("project_id", project.id)
    .select("id, name, key_prefix, last_used_at, revoked_at, created_at")
    .maybeSingle();

  if (revokeError) {
    if (revokeError.code === "22P02") {
      return NextResponse.json({ error: "API key not found." }, { status: 404 });
    }
    return NextResponse.json({ error: revokeError.message }, { status: 500 });
  }

  if (!revoked) {
    return NextResponse.json({ error: "API key not found." }, { status: 404 });
  }

  return NextResponse.json({
    revoked: true,
    key: revoked,
  });
}
