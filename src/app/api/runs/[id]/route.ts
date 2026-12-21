import { NextRequest, NextResponse } from "next/server";
import { verifyDeleteRunAuth } from "@/lib/auth";
import { deleteRunById, getRunWithResults } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const result = await getRunWithResults(id);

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

  if (!result.data) {
    return NextResponse.json({ error: "Run not found." }, { status: 404 });
  }

  const { test_results, artifacts, ...run } = result.data;

  return NextResponse.json(
    {
      run,
      testResults: test_results,
      artifacts,
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const authError = await verifyDeleteRunAuth(request);
  if (authError) {
    return authError;
  }

  const { id } = await context.params;
  const result = await deleteRunById(id);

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

  if (!result.data) {
    return NextResponse.json({ error: "Run not found." }, { status: 404 });
  }

  return NextResponse.json({ deleted: true, id });
}
