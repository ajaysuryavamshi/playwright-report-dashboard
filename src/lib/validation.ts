import { NextResponse } from "next/server";
import { z } from "zod";

export const PROJECT_SLUG_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;
export const DEFAULT_MAX_BODY_BYTES = 256 * 1024;
export const BATCH_EVENTS_MAX_BODY_BYTES = 1024 * 1024;
export const INGEST_REPORT_MAX_BODY_BYTES = 10 * 1024 * 1024;

const optionalHttpUrlSchema = (fieldName: string) =>
  z
    .string()
    .trim()
    .max(500)
    .url(`${fieldName} must be a valid URL`)
    .refine(
      (value) => /^https?:\/\//i.test(value),
      `${fieldName} must start with http:// or https://`
    )
    .optional();

export const startRunSchema = z.object({
  projectSlug: z
    .string()
    .trim()
    .min(1, "projectSlug is required")
    .max(100)
    .regex(
      PROJECT_SLUG_REGEX,
      "projectSlug may only contain letters, numbers, dots, underscores, and hyphens"
    ),
  projectName: z.string().trim().min(1).max(150).optional(),
  env: z.string().trim().min(1).max(50).optional(),
  branch: z.string().trim().min(1).max(100).optional(),
  total: z.number().int().min(0).max(50000).default(0),
  runKey: z.string().trim().min(1).max(150).optional(),
  shardIndex: z.number().int().min(1).optional(),
  shardTotal: z.number().int().min(1).default(1).optional(),
  commitSha: z.string().trim().min(1).max(64).optional(),
  triggeredBy: z.string().trim().min(1).max(120).optional(),
  ciRunUrl: optionalHttpUrlSchema("ciRunUrl"),
  allureReportUrl: optionalHttpUrlSchema("allureReportUrl"),
});

export const testMetadataSchema = z
  .object({
    owner: z.string().trim().max(100).optional(),
    priority: z.string().trim().max(20).optional(), // e.g. P0, P1, P2, P3
    severity: z.string().trim().max(30).optional(), // e.g. Blocker, Critical, Major, Minor
    feature: z.string().trim().max(100).optional(),
    story: z.string().trim().max(100).optional(), // e.g. PROJ-101
    epic: z.string().trim().max(100).optional(), // e.g. PROJ-12
    issue: z.string().trim().max(100).optional(), // e.g. BUG-901
  })
  .partial();

export const apiLogEntrySchema = z.object({
  method: z.string().max(16),
  url: z.string().max(2000),
  status: z.number().int().min(0).max(599).nullable().optional(),
  durationMs: z.number().int().min(0).max(3600000).optional(),
  requestHeaders: z.record(z.string(), z.unknown()).optional(),
  requestBody: z.unknown().optional(),
  responseHeaders: z.record(z.string(), z.unknown()).optional(),
  responseBody: z.unknown().optional(),
});

export const runEventSchema = z.object({
  specFile: z.string().trim().min(1, "specFile is required").max(300),
  testTitle: z.string().trim().min(1, "testTitle is required").max(500),
  browser: z.string().trim().min(1).max(80).default("unknown"),
  status: z.enum(["passed", "failed", "flaky", "skipped"]),
  retryCount: z.number().int().min(0).max(20).default(0),
  durationMs: z.number().int().min(0).max(36000000).default(0),
  errorMessage: z.string().max(10000).nullable().optional(),
  stackTrace: z.string().max(50000).nullable().optional(),
  metadata: testMetadataSchema.optional(),
  workerIndex: z.number().int().min(0).max(1000).optional(),
  startedAt: z.string().datetime({ offset: true }).optional(),
  apiLogs: z.array(apiLogEntrySchema).max(50).optional(),
});

export const batchEventsSchema = z.object({
  events: z
    .array(
      runEventSchema.extend({
        shardIndex: z.number().int().min(1).optional(),
      })
    )
    .min(1, "events must contain at least 1 event")
    .max(100, "events may contain at most 100 events"),
});

export const finishRunSchema = z.object({
  status: z.enum(["passed", "failed"]),
  durationMs: z.number().int().min(0).max(86400000).default(0),
  shardIndex: z.number().int().min(1).optional(),
  shardTotal: z.number().int().min(1).optional(),
  allureReportUrl: optionalHttpUrlSchema("allureReportUrl"),
});

export const ingestReportSchema = z.object({
  projectSlug: z
    .string()
    .trim()
    .min(1, "projectSlug is required")
    .max(100)
    .regex(
      PROJECT_SLUG_REGEX,
      "projectSlug may only contain letters, numbers, dots, underscores, and hyphens"
    ),
  projectName: z.string().trim().min(1).max(150).optional(),
  env: z.string().trim().min(1).max(50).optional(),
  branch: z.string().trim().min(1).max(100).optional(),
  report: z
    .object({
      stats: z
        .object({
          startTime: z.string().max(100).optional(),
          duration: z.number().finite().min(0).max(86400000).optional(),
          expected: z.number().int().min(0).max(50000).optional(),
          unexpected: z.number().int().min(0).max(50000).optional(),
          flaky: z.number().int().min(0).max(50000).optional(),
          skipped: z.number().int().min(0).max(50000).optional(),
        })
        .passthrough()
        .optional(),
      suites: z.array(z.unknown()).max(10000).optional(),
    })
    .passthrough(),
});

export const createProjectApiKeySchema = z.object({
  name: z.string().trim().min(1, "name is required").max(100),
});

export const createArtifactSchema = z.object({
  testResultId: z.string().uuid().optional(),
  testTitle: z.string().trim().min(1, "testTitle is required").max(500),
  browser: z.string().trim().min(1).max(80).default("default"),
  kind: z.enum(["screenshot", "video", "trace", "other"]),
  fileName: z.string().trim().min(1, "fileName is required").max(255),
  contentType: z.string().trim().min(1, "contentType is required").max(150),
  sizeBytes: z
    .number()
    .int()
    .min(0)
    .max(500 * 1024 * 1024)
    .default(0),
});

export type ParseJsonBodyResult<T> =
  | { ok: true; data: T }
  | { ok: false; response: NextResponse };

async function readTextWithLimit(
  request: Request,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false; response: NextResponse }> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: `Payload Too Large (max ${maxBytes} bytes).` },
          { status: 413 }
        ),
      };
    }
  }

  if (!request.body) {
    return { ok: true, text: "" };
  }

  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const chunks: string[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;

      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return {
          ok: false,
          response: NextResponse.json(
            { error: `Payload Too Large (max ${maxBytes} bytes).` },
            { status: 413 }
          ),
        };
      }

      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
  } finally {
    reader.releaseLock();
  }

  return { ok: true, text: chunks.join("") };
}

/**
 * Reads a JSON request body up to `maxBytes` (rejecting oversized bodies with 413)
 * and validates it against a Zod schema (rejecting invalid input with 400).
 */
export async function parseJsonBody<TSchema extends z.ZodTypeAny>(
  request: Request,
  schema: TSchema,
  maxBytes: number = DEFAULT_MAX_BODY_BYTES
): Promise<ParseJsonBodyResult<z.infer<TSchema>>> {
  const bodyResult = await readTextWithLimit(request, maxBytes);
  if (!bodyResult.ok) {
    return bodyResult;
  }

  if (!bodyResult.text.trim()) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      ),
    };
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(bodyResult.text);
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Invalid JSON request body." },
        { status: 400 }
      ),
    };
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: "Invalid request payload.",
          issues: parsed.error.issues.map((issue) => ({
            path: issue.path.join("."),
            message: issue.message,
            code: issue.code,
          })),
        },
        { status: 400 }
      ),
    };
  }

  return { ok: true, data: parsed.data as z.infer<TSchema> };
}
