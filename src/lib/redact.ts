const SENSITIVE_KEY_PATTERN =
  /password|passwd|secret|token|authorization|cookie|set-cookie|api[-_]?key|otp|pin|cvv|ssn|client[-_]?secret/i;

const BEARER_TOKEN_PATTERN = /Bearer\s+[^\s"',}]+/gi;
const JWT_PATTERN = /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g;

const MAX_STRING_LENGTH = 10_000;
const TRUNCATION_SUFFIX = "...[truncated]";
const REDACTED_VALUE = "***REDACTED***";
const REDACTED_JWT = "***REDACTED_JWT***";

function redactString(value: string): string {
  const masked = value
    .replace(BEARER_TOKEN_PATTERN, `Bearer ${REDACTED_VALUE}`)
    .replace(JWT_PATTERN, REDACTED_JWT);

  if (masked.length > MAX_STRING_LENGTH) {
    return `${masked.slice(0, MAX_STRING_LENGTH)}${TRUNCATION_SUFFIX}`;
  }
  return masked;
}

function redactRecursive(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === "string") {
    return redactString(value);
  }

  if (value === null || typeof value !== "object") {
    return value;
  }

  if (seen.has(value)) {
    return "[Circular]";
  }
  seen.add(value);

  try {
    if (Array.isArray(value)) {
      return value.map((item) => redactRecursive(item, seen));
    }

    const result: Record<string, unknown> = {};
    for (const [key, entryValue] of Object.entries(
      value as Record<string, unknown>
    )) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        result[key] = REDACTED_VALUE;
      } else {
        result[key] = redactRecursive(entryValue, seen);
      }
    }
    return result;
  } finally {
    seen.delete(value);
  }
}

export function redactSecrets<T>(input: T): T {
  return redactRecursive(input, new WeakSet<object>()) as T;
}
