import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { getSupabaseAdmin } from "@/lib/supabase";

const KEY_PREFIX_HEADER = "prh_";
const KEY_PREFIX_DISPLAY_LENGTH = 8;

export type VerifyIngestKeyResult =
  | { ok: true; isMaster: true }
  | {
      ok: true;
      isMaster: false;
      projectId: string;
      projectSlug: string;
      keyId: string;
    }
  | { ok: false; status: 401 | 403 | 500 | 503; error: string };

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

export function generateProjectApiKey(): {
  rawKey: string;
  keyHash: string;
  keyPrefix: string;
} {
  const rawKey = `${KEY_PREFIX_HEADER}${randomBytes(32).toString("hex")}`;
  return {
    rawKey,
    keyHash: hashApiKey(rawKey),
    keyPrefix: rawKey.slice(0, KEY_PREFIX_DISPLAY_LENGTH),
  };
}

export function isTimingSafeEqual(
  provided: string | null,
  expected: string
): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Verifies an ingestion `x-api-key` against the master `INGEST_API_KEY` or a
 * non-revoked hashed key in `project_api_keys`. When `projectSlug` is supplied,
 * project-scoped keys are rejected with 403 if they belong to a different project.
 */
export async function verifyIngestKey(
  request: Request,
  projectSlug?: string
): Promise<VerifyIngestKeyResult> {
  const rawKey = request.headers.get("x-api-key")?.trim();
  if (!rawKey) {
    return { ok: false, status: 401, error: "Missing x-api-key" };
  }

  const masterKey = process.env.INGEST_API_KEY?.trim();
  if (masterKey && isTimingSafeEqual(rawKey, masterKey)) {
    return { ok: true, isMaster: true };
  }

  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return {
      ok: false,
      status: 503,
      error: "Supabase environment variables are not configured.",
    };
  }

  const keyHash = hashApiKey(rawKey);
  const { data, error } = await supabase
    .from("project_api_keys")
    .select("id, project_id, projects!inner(slug)")
    .eq("key_hash", keyHash)
    .is("revoked_at", null)
    .maybeSingle();

  if (error) {
    return { ok: false, status: 500, error: "Failed to verify API key." };
  }

  if (!data) {
    return { ok: false, status: 401, error: "Invalid API key" };
  }

  const joinedProject = Array.isArray(data.projects)
    ? data.projects[0]
    : data.projects;
  const keyProjectSlug = joinedProject?.slug;

  if (!keyProjectSlug) {
    return { ok: false, status: 401, error: "Invalid API key" };
  }

  if (
    projectSlug &&
    keyProjectSlug.toLowerCase() !== projectSlug.toLowerCase()
  ) {
    return {
      ok: false,
      status: 403,
      error: "Forbidden: API key is not authorized for this project",
    };
  }

  // Fire-and-forget usage tracking; never block ingestion on this update.
  void supabase
    .from("project_api_keys")
    .update({ last_used_at: new Date().toISOString() })
    .eq("id", data.id)
    .then(
      () => undefined,
      () => undefined
    );

  return {
    ok: true,
    isMaster: false,
    projectId: data.project_id,
    projectSlug: keyProjectSlug,
    keyId: data.id,
  };
}
