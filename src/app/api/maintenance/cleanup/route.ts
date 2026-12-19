import { NextRequest, NextResponse } from "next/server";
import { isTimingSafeEqual } from "@/lib/api-auth";
import { getSupabaseAdmin } from "@/lib/supabase";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_RETENTION_DAYS = 90;
const DEFAULT_STALE_MINUTES = 120;

function isAuthorized(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const authHeader = request.headers.get("authorization");
  if (cronSecret && authHeader) {
    const match = authHeader.trim().match(/^Bearer\s+(\S+)$/i);
    if (match && isTimingSafeEqual(match[1], cronSecret)) {
      return true;
    }
  }

  const ingestApiKey = process.env.INGEST_API_KEY?.trim();
  const providedApiKey = request.headers.get("x-api-key")?.trim() ?? null;
  if (ingestApiKey && isTimingSafeEqual(providedApiKey, ingestApiKey)) {
    return true;
  }

  return false;
}

async function runCleanup(request: NextRequest) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return NextResponse.json(
      { error: "Supabase environment variables are not configured." },
      { status: 503 }
    );
  }

  const { data, error } = await supabase.rpc("cleanup_playwright_runs", {
    retention_days: DEFAULT_RETENTION_DAYS,
    stale_minutes: DEFAULT_STALE_MINUTES,
  });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const result = (data ?? { aborted_runs: 0, deleted_runs: 0 }) as {
    aborted_runs: number;
    deleted_runs: number;
  };

  return NextResponse.json(
    {
      aborted_runs: result.aborted_runs ?? 0,
      deleted_runs: result.deleted_runs ?? 0,
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}

export async function GET(request: NextRequest) {
  return runCleanup(request);
}

export async function POST(request: NextRequest) {
  return runCleanup(request);
}
