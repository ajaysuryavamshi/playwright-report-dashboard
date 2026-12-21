import { NextRequest, NextResponse } from "next/server";
import { generateProjectApiKey } from "@/lib/api-auth";
import { verifyAdminAuth } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { createProjectApiKeySchema, parseJsonBody } from "@/lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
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

  const { slug } = await context.params;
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

  const { data: keys, error: keysError } = await supabase
    .from("project_api_keys")
    .select("id, name, key_prefix, last_used_at, revoked_at, created_at")
    .eq("project_id", project.id)
    .order("created_at", { ascending: false });

  if (keysError) {
    return NextResponse.json({ error: keysError.message }, { status: 500 });
  }

  return NextResponse.json(
    { keys: keys ?? [] },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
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

  const { slug } = await context.params;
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

  const parsed = await parseJsonBody(request, createProjectApiKeySchema);
  if (!parsed.ok) {
    return parsed.response;
  }

  const { rawKey, keyHash, keyPrefix } = generateProjectApiKey();

  const { data: created, error: insertError } = await supabase
    .from("project_api_keys")
    .insert({
      project_id: project.id,
      name: parsed.data.name,
      key_hash: keyHash,
      key_prefix: keyPrefix,
    })
    .select("id, name, key_prefix, last_used_at, revoked_at, created_at")
    .single();

  if (insertError || !created) {
    return NextResponse.json(
      { error: insertError?.message ?? "Failed to create API key." },
      { status: 500 }
    );
  }

  return NextResponse.json(
    {
      key: created,
      rawKey,
    },
    {
      status: 201,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
