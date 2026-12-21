import { constantTimeEqual } from "@/lib/basic-auth";

export type UserRole = "admin" | "user";

export interface SessionUser {
  username: string;
  role: UserRole;
}

interface AccountRecord extends SessionUser {
  password: string;
}

interface SessionPayload extends SessionUser {
  exp: number;
}

export const SESSION_COOKIE_NAME = "prd_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

const FALLBACK_SESSION_SECRET = "playwright-report-dashboard-session-v1";
const encoder = new TextEncoder();
const decoder = new TextDecoder();

/**
 * Returns the configured dashboard accounts.
 * Admin defaults to admin / admin123 and User defaults to user / user123.
 */
export function getConfiguredAccounts(): AccountRecord[] {
  const adminUsername =
    process.env.DASHBOARD_USERNAME?.trim() ||
    process.env.ADMIN_USERNAME?.trim() ||
    "admin";
  const adminPassword =
    process.env.DASHBOARD_PASSWORD?.trim() ||
    process.env.ADMIN_PASSWORD?.trim() ||
    "admin123";

  const userUsername =
    process.env.DASHBOARD_USER_USERNAME?.trim() ||
    process.env.USER_USERNAME?.trim() ||
    "user";
  const userPassword =
    process.env.DASHBOARD_USER_PASSWORD?.trim() ||
    process.env.USER_PASSWORD?.trim() ||
    "user123";

  return [
    { username: adminUsername, password: adminPassword, role: "admin" },
    { username: userUsername, password: userPassword, role: "user" },
  ];
}

/**
 * Validates username & password against all configured accounts in constant time.
 */
export function authenticateCredentials(
  username: string,
  password: string
): SessionUser | null {
  const normalizedUsername = username.trim();
  if (!normalizedUsername || !password) return null;

  let matchedUser: SessionUser | null = null;
  for (const account of getConfiguredAccounts()) {
    const usernameMatches = constantTimeEqual(
      normalizedUsername,
      account.username
    );
    const passwordMatches = constantTimeEqual(password, account.password);
    if (usernameMatches && passwordMatches) {
      matchedUser = { username: account.username, role: account.role };
    }
  }

  return matchedUser;
}

/**
 * Validates an HTTP Basic Auth header against configured accounts.
 * Kept for backwards compatibility with curl/script clients.
 */
export function authenticateBasicAuthHeader(
  authHeader: string | null
): SessionUser | null {
  if (!authHeader) return null;

  const match = authHeader.trim().match(/^Basic\s+(\S+)$/i);
  if (!match) return null;

  let decoded: string;
  try {
    const binary = atob(match[1]);
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    decoded = decoder.decode(bytes);
  } catch {
    return null;
  }

  const separatorIndex = decoded.indexOf(":");
  if (separatorIndex === -1) return null;

  const username = decoded.slice(0, separatorIndex);
  const password = decoded.slice(separatorIndex + 1);

  return authenticateCredentials(username, password);
}

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.INGEST_API_KEY?.trim() ||
    process.env.DASHBOARD_PASSWORD?.trim() ||
    FALLBACK_SESSION_SECRET
  );
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(
      normalized.length + ((4 - (normalized.length % 4)) % 4),
      "="
    );
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(getSessionSecret()),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

/**
 * Creates an HMAC-SHA256 signed session token (Edge + Node compatible).
 */
export async function createSessionToken(user: SessionUser): Promise<string> {
  const payload: SessionPayload = {
    username: user.username,
    role: user.role,
    exp: Date.now() + SESSION_MAX_AGE_SECONDS * 1000,
  };
  const payloadB64 = bytesToBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey();
  const signature = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(payloadB64)
  );
  const sigB64 = bytesToBase64Url(new Uint8Array(signature));
  return `${payloadB64}.${sigB64}`;
}

/**
 * Verifies a signed session token and returns the user if valid and unexpired.
 */
export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionUser | null> {
  if (!token) return null;

  const dotIndex = token.indexOf(".");
  if (dotIndex <= 0 || dotIndex !== token.lastIndexOf(".")) {
    return null;
  }

  const payloadB64 = token.slice(0, dotIndex);
  const sigB64 = token.slice(dotIndex + 1);
  if (!payloadB64 || !sigB64) return null;

  const sigBytes = base64UrlToBytes(sigB64);
  if (!sigBytes) return null;

  try {
    const key = await importHmacKey();
    const isValid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes as BufferSource,
      encoder.encode(payloadB64)
    );
    if (!isValid) return null;

    const payloadBytes = base64UrlToBytes(payloadB64);
    if (!payloadBytes) return null;

    const parsed = JSON.parse(decoder.decode(payloadBytes)) as Partial<SessionPayload>;
    if (
      typeof parsed.username !== "string" ||
      !parsed.username ||
      (parsed.role !== "admin" && parsed.role !== "user") ||
      typeof parsed.exp !== "number" ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }

    return {
      username: parsed.username,
      role: parsed.role,
    };
  } catch {
    return null;
  }
}

export function extractCookieValue(
  cookieHeader: string | null,
  name: string
): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIndex = part.indexOf("=");
    if (eqIndex === -1) continue;
    const key = part.slice(0, eqIndex).trim();
    if (key === name) {
      const value = part.slice(eqIndex + 1).trim();
      try {
        return decodeURIComponent(value);
      } catch {
        return value;
      }
    }
  }
  return null;
}

/**
 * Resolves the authenticated session user from a Request via signed cookie
 * first, then falls back to HTTP Basic Auth for CLI/API clients.
 */
export async function getSessionFromRequest(
  request: Request
): Promise<SessionUser | null> {
  const cookieToken = extractCookieValue(
    request.headers.get("cookie"),
    SESSION_COOKIE_NAME
  );
  if (cookieToken) {
    const sessionUser = await verifySessionToken(cookieToken);
    if (sessionUser) {
      return sessionUser;
    }
  }

  return authenticateBasicAuthHeader(request.headers.get("authorization"));
}

/**
 * Determines whether cookies should be marked Secure based on request protocol.
 * Ensures cookies work reliably on both http://localhost and https:// deployments.
 */
export function shouldUseSecureCookie(request: Request): boolean {
  const forwardedProto = request.headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0].trim().toLowerCase() === "https";
  }

  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Prevents open redirects by allowing only safe relative paths.
 */
export function sanitizeNextPath(nextPath: string | null | undefined): string {
  if (!nextPath) return "/";
  const trimmed = nextPath.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.startsWith("/\\") ||
    trimmed === "/login" ||
    trimmed.startsWith("/login?")
  ) {
    return "/";
  }
  return trimmed;
}
