import { NextRequest, NextResponse } from "next/server";
import { verifyAdminAuth } from "@/lib/auth";
import { deleteProjectBySlug } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> }
) {
  const authError = await verifyAdminAuth(request);
  if (authError) {
    return authError;
  }

  const { slug } = await context.params;
  const decodedSlug = decodeURIComponent(slug);
  const result = await deleteProjectBySlug(decodedSlug);

  if (!result.configured) {
    return NextResponse.json(
      {
        configured: false,
        error: "Supabase environment variables are not configured.",
      },
      { status: 503 }
    );
  }

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  if (!result.data.deleted) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  return NextResponse.json({
    deleted: true,
    id: result.data.id,
    slug: result.data.slug,
    artifactsRemoved: result.data.artifactsRemoved,
  });
}
