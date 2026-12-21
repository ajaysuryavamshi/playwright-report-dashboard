import { timingSafeEqual } from "crypto";
import { cookies, headers } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  authenticateBasicAuthHeader,
  getSessionFromRequest,
  verifySessionToken,
  type SessionUser,
} from "@/lib/session";

function isValidApiKey(provided: string | null, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Reads the currently signed-in session user in Server Components.
 * Matches middleware behavior by checking the signed cookie first and
 * falling back to HTTP Basic Auth if present.
 */
export async function getCurrentSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    const sessionUser = await verifySessionToken(token);
    if (sessionUser) {
      return sessionUser;
    }
  }

  const headerStore = await headers();
  return authenticateBasicAuthHeader(headerStore.get("authorization"));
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
 * Auth check for destructive/admin endpoints (deleting runs, managing project API keys).
 * Allows either:
 *  - a valid master `x-api-key` matching `INGEST_API_KEY`
 *  - an authenticated session cookie or HTTP Basic Auth belonging to an `admin` role user
 * Returns 401 if unauthenticated, 403 if authenticated with non-admin role, or null when allowed.
 */
export async function verifyAdminAuth(
  request: NextRequest
): Promise<NextResponse | null> {
  const ingestApiKey = process.env.INGEST_API_KEY?.trim();
  if (
    ingestApiKey &&
    isValidApiKey(request.headers.get("x-api-key"), ingestApiKey)
  ) {
    return null;
  }

  const sessionUser = await getSessionFromRequest(request);
  if (!sessionUser) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (sessionUser.role !== "admin") {
    return NextResponse.json(
      { error: "Forbidden: Admin role is required for this action." },
      { status: 403 }
    );
  }

  return null;
}

export const verifyDeleteRunAuth = verifyAdminAuth;
