import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";

function isValidApiKey(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Validates the `x-api-key` header against `process.env.INGEST_API_KEY`.
 * Returns an error NextResponse if missing/invalid, or null when authorized.
 */
export function verifyIngestApiKey(request: NextRequest): NextResponse | null {
  const expectedKey = process.env.INGEST_API_KEY?.trim();
  if (!expectedKey) {
    return NextResponse.json(
      { error: "INGEST_API_KEY is not configured on the server." },
      { status: 503 }
    );
  }

  const providedKey = request.headers.get("x-api-key");
  if (!isValidApiKey(providedKey, expectedKey)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return null;
}
