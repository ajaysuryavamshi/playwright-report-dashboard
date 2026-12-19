import { timingSafeEqual } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { isValidBasicAuth } from "@/lib/basic-auth";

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

/**
 * Defense-in-depth auth check for destructive run deletion requests.
 * Allows either a valid `x-api-key` matching `INGEST_API_KEY` or valid HTTP
 * Basic Auth matching `DASHBOARD_USERNAME` (default "admin") and
 * `DASHBOARD_PASSWORD`. Always rejects when neither secret authorizes the request.
 */
export function verifyDeleteRunAuth(request: NextRequest): NextResponse | null {
  const ingestApiKey = process.env.INGEST_API_KEY?.trim();
  if (
    ingestApiKey &&
    isValidApiKey(request.headers.get("x-api-key"), ingestApiKey)
  ) {
    return null;
  }

  const dashboardPassword = process.env.DASHBOARD_PASSWORD;
  if (dashboardPassword) {
    const dashboardUsername = process.env.DASHBOARD_USERNAME || "admin";
    if (
      isValidBasicAuth(
        request.headers.get("authorization"),
        dashboardUsername,
        dashboardPassword
      )
    ) {
      return null;
    }
  }

  return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
}

/**
 * Auth check for administrative endpoints (e.g., project API key management).
 * Allows either a valid master `x-api-key` matching `INGEST_API_KEY` or valid
 * HTTP Basic Auth matching `DASHBOARD_USERNAME` and `DASHBOARD_PASSWORD`.
 */
export const verifyAdminAuth = verifyDeleteRunAuth;
