import { NextRequest, NextResponse } from "next/server";
import { isValidBasicAuth } from "@/lib/basic-auth";

const BYPASSED_EXACT_PATHS = new Set([
  "/api/runs/start",
  "/api/runs/ingest",
  "/api/maintenance/cleanup",
  "/api/health",
  "/favicon.ico",
]);

const BYPASSED_RUN_ACTION_PATTERN = /^\/api\/runs\/[^/]+\/(event|events|finish|artifacts)$/;

function isBypassedPath(pathname: string): boolean {
  if (BYPASSED_EXACT_PATHS.has(pathname)) {
    return true;
  }

  if (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/_next/image/")
  ) {
    return true;
  }

  return BYPASSED_RUN_ACTION_PATTERN.test(pathname);
}

function unauthorizedResponse(): NextResponse {
  return new NextResponse("Unauthorized", {
    status: 401,
    headers: {
      "WWW-Authenticate": 'Basic realm="Playwright Report Dashboard"',
    },
  });
}

export function middleware(request: NextRequest) {
  const dashboardPassword = process.env.DASHBOARD_PASSWORD;
  if (!dashboardPassword) {
    return NextResponse.next();
  }

  if (isBypassedPath(request.nextUrl.pathname)) {
    return NextResponse.next();
  }

  const dashboardUsername = process.env.DASHBOARD_USERNAME || "admin";
  const authHeader = request.headers.get("authorization");

  if (!isValidBasicAuth(authHeader, dashboardUsername, dashboardPassword)) {
    return unauthorizedResponse();
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
