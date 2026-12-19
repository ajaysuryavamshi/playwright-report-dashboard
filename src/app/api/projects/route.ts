import { NextResponse } from "next/server";
import { getProjectsWithLatestRun } from "@/lib/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const result = await getProjectsWithLatestRun();

  if (!result.configured) {
    return NextResponse.json({
      configured: false,
      projects: [],
    });
  }

  if (result.error) {
    return NextResponse.json({ error: result.error }, { status: 500 });
  }

  return NextResponse.json({
    configured: true,
    projects: result.data,
  });
}
