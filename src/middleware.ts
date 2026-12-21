import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest, sanitizeNextPath } from "@/lib/session";

const BYPASSED_EXACT_PATHS = new Set([
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/me",
  "/api/runs/start",
  "/api/runs/ingest",
  "/api/maintenance/cleanup",
  "/api/health",
  "/favicon.ico",
]);

const BYPASSED_RUN_ACTION_PATTERN =
  /^\/api\/runs\/[^/]+\/(event|events|finish|artifacts)$/;

const RUN_DETAIL_PATTERN = /^\/api\/runs\/[^/]+$/;
const PROJECT_DETAIL_PATTERN = /^\/api\/projects\/[^/]+$/;
const PROJECT_KEYS_PATTERN = /^\/api\/projects\/[^/]+\/keys(\/[^/]+)?$/;

function isApiKeyHandledByRoute(method: string, pathname: string): boolean {
  if (
    method === "DELETE" &&
    (RUN_DETAIL_PATTERN.test(pathname) || PROJECT_DETAIL_PATTERN.test(pathname))
  ) {
    return true;
  }
  return PROJECT_KEYS_PATTERN.test(pathname);
}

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

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (isBypassedPath(pathname)) {
    return NextResponse.next();
  }

  // Allow API routes that perform their own x-api-key verification inside the route handler.
  if (
    request.headers.has("x-api-key") &&
    isApiKeyHandledByRoute(request.method, pathname)
  ) {
    return NextResponse.next();
  }

  const sessionUser = await getSessionFromRequest(request);

  if (pathname === "/login") {
    if (sessionUser) {
      const nextTarget = sanitizeNextPath(request.nextUrl.searchParams.get("next"));
      return NextResponse.redirect(new URL(nextTarget, request.url));
    }
    return NextResponse.next();
  }

  if (!sessionUser) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Unauthorized" },
        {
          status: 401,
          headers: { "Cache-Control": "no-store, max-age=0" },
        }
      );
    }

    const loginUrl = new URL("/login", request.url);
    const fullTarget = `${pathname}${search}`;
    if (fullTarget && fullTarget !== "/") {
      loginUrl.searchParams.set("next", fullTarget);
    }
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
