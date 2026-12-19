import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const timestamp = new Date().toISOString();
  const supabase = getSupabaseAdmin();

  if (!supabase) {
    return NextResponse.json(
      {
        status: "error",
        db: "unreachable",
        error: "Supabase environment variables are not configured.",
        timestamp,
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store, max-age=0" },
      }
    );
  }

  const { error } = await supabase.from("projects").select("id").limit(1);

  if (error) {
    return NextResponse.json(
      {
        status: "error",
        db: "unreachable",
        error: error.message,
        timestamp,
      },
      {
        status: 503,
        headers: { "Cache-Control": "no-store, max-age=0" },
      }
    );
  }

  return NextResponse.json(
    {
      status: "ok",
      db: "connected",
      timestamp,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, max-age=0" },
    }
  );
}
