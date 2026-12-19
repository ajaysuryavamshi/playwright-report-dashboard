import type { RunStatus, TestStatus } from "./types";

export interface ParsedTestResult {
  spec_file: string;
  test_title: string;
  browser: string;
  status: TestStatus;
  retry_count: number;
  duration_ms: number;
  error_message: string | null;
  stack_trace: string | null;
}

export interface ParsedPlaywrightReport {
  status: RunStatus;
  total: number;
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
  duration_ms: number;
  started_at: string;
  test_results: ParsedTestResult[];
}

interface PlaywrightError {
  message?: string;
  stack?: string;
  value?: string;
}

interface PlaywrightAttempt {
  status?: string;
  duration?: number;
  retry?: number;
  error?: PlaywrightError;
  errors?: PlaywrightError[];
}

interface PlaywrightTest {
  projectName?: string;
  projectId?: string;
  status?: string;
  expectedStatus?: string;
  results?: PlaywrightAttempt[];
}

interface PlaywrightSpec {
  title?: string;
  file?: string;
  ok?: boolean;
  tests?: PlaywrightTest[];
}

interface PlaywrightSuite {
  title?: string;
  file?: string;
  suites?: PlaywrightSuite[];
  specs?: PlaywrightSpec[];
}

export interface PlaywrightReport {
  stats?: {
    startTime?: string;
    duration?: number;
    expected?: number;
    unexpected?: number;
    flaky?: number;
    skipped?: number;
  };
  suites?: PlaywrightSuite[];
}

// Removes ANSI terminal color/formatting escape sequences from Playwright error strings.
const ANSI_PATTERN = /\u001b\[[0-9;]*m/g;

export function stripAnsi(value: string | undefined | null): string | null {
  if (!value) return null;
  const cleaned = value.replace(ANSI_PATTERN, "").trim();
  return cleaned.length > 0 ? cleaned : null;
}

function resolveStatus(test: PlaywrightTest): TestStatus {
  switch (test.status) {
    case "flaky":
      return "flaky";
    case "skipped":
      return "skipped";
    case "unexpected":
      return "failed";
    case "expected":
      return "passed";
    default:
      break;
  }

  const attempts = test.results ?? [];
  if (attempts.length === 0) {
    return "skipped";
  }

  const statuses = attempts.map((a) => a.status ?? "");
  const lastStatus = statuses[statuses.length - 1];
  const expectedStatus = test.expectedStatus ?? "passed";

  if (statuses.every((s) => s === "skipped" || s === "")) {
    return "skipped";
  }

  if (lastStatus === expectedStatus || lastStatus === "passed") {
    const hadFailure = statuses.slice(0, -1).some(
      (s) => s === "failed" || s === "timedOut" || s === "interrupted"
    );
    return hadFailure ? "flaky" : "passed";
  }

  if (lastStatus === "skipped") {
    return "skipped";
  }

  return "failed";
}

function extractError(attempts: PlaywrightAttempt[]): {
  error_message: string | null;
  stack_trace: string | null;
} {
  // Prefer the last attempt containing error info (captures final failure for failed runs
  // and the failing retry attempt for flaky runs).
  for (let i = attempts.length - 1; i >= 0; i -= 1) {
    const attempt = attempts[i];
    const errors: PlaywrightError[] = [];

    if (attempt.error) {
      errors.push(attempt.error);
    }
    if (Array.isArray(attempt.errors)) {
      for (const err of attempt.errors) {
        if (err && err !== attempt.error) {
          errors.push(err);
        }
      }
    }

    if (errors.length === 0) continue;

    const messages = errors
      .map((e) => stripAnsi(e.message ?? e.value))
      .filter((m): m is string => Boolean(m));
    const stacks = errors
      .map((e) => stripAnsi(e.stack))
      .filter((s): s is string => Boolean(s));

    if (messages.length > 0 || stacks.length > 0) {
      return {
        error_message: messages.length > 0 ? messages.join("\n\n") : null,
        stack_trace: stacks.length > 0 ? stacks.join("\n\n") : null,
      };
    }
  }

  return { error_message: null, stack_trace: null };
}

function walkSuites(
  suites: PlaywrightSuite[],
  parentFile: string,
  titlePath: string[],
  out: ParsedTestResult[]
) {
  for (const suite of suites) {
    const currentFile = suite.file || parentFile;
    const rawTitle = suite.title?.trim() ?? "";
    const isFileTitle =
      rawTitle.length > 0 &&
      (rawTitle === currentFile ||
        rawTitle === suite.file ||
        currentFile.endsWith(`/${rawTitle}`));

    const nextTitlePath =
      rawTitle.length > 0 && !isFileTitle ? [...titlePath, rawTitle] : titlePath;

    if (Array.isArray(suite.specs)) {
      for (const spec of suite.specs) {
        const specFile = spec.file || currentFile || "unknown";
        const specTitle = spec.title?.trim() || "Untitled test";
        const fullTitle =
          nextTitlePath.length > 0
            ? `${nextTitlePath.join(" › ")} › ${specTitle}`
            : specTitle;

        const tests = Array.isArray(spec.tests) ? spec.tests : [];
        if (tests.length === 0) {
          out.push({
            spec_file: specFile,
            test_title: fullTitle,
            browser: "unknown",
            status: spec.ok === false ? "failed" : "skipped",
            retry_count: 0,
            duration_ms: 0,
            error_message: null,
            stack_trace: null,
          });
          continue;
        }

        for (const test of tests) {
          const attempts = Array.isArray(test.results) ? test.results : [];
          const maxRetryField = attempts.reduce(
            (max, attempt) => Math.max(max, attempt.retry ?? 0),
            0
          );
          const retryCount = Math.max(
            maxRetryField,
            attempts.length > 0 ? attempts.length - 1 : 0
          );
          const durationMs = Math.max(
            0,
            Math.round(
              attempts.reduce((sum, attempt) => sum + (attempt.duration ?? 0), 0)
            )
          );
          const { error_message, stack_trace } = extractError(attempts);

          out.push({
            spec_file: specFile,
            test_title: fullTitle,
            browser: test.projectName || test.projectId || "unknown",
            status: resolveStatus(test),
            retry_count: retryCount,
            duration_ms: durationMs,
            error_message,
            stack_trace,
          });
        }
      }
    }

    if (Array.isArray(suite.suites)) {
      walkSuites(suite.suites, currentFile, nextTitlePath, out);
    }
  }
}

export function parsePlaywrightReport(
  report: PlaywrightReport
): ParsedPlaywrightReport {
  const testResults: ParsedTestResult[] = [];

  if (Array.isArray(report.suites)) {
    walkSuites(report.suites, "", [], testResults);
  }

  let passed = 0;
  let failed = 0;
  let flaky = 0;
  let skipped = 0;

  for (const row of testResults) {
    if (row.status === "passed") passed += 1;
    else if (row.status === "failed") failed += 1;
    else if (row.status === "flaky") flaky += 1;
    else skipped += 1;
  }

  const total = testResults.length;
  const status: RunStatus = failed > 0 ? "failed" : "passed";

  const statsDuration = report.stats?.duration;
  const duration_ms =
    typeof statsDuration === "number" && Number.isFinite(statsDuration) && statsDuration >= 0
      ? Math.round(statsDuration)
      : testResults.reduce((sum, row) => sum + row.duration_ms, 0);

  let started_at = new Date().toISOString();
  if (report.stats?.startTime) {
    const parsedDate = new Date(report.stats.startTime);
    if (!Number.isNaN(parsedDate.getTime())) {
      started_at = parsedDate.toISOString();
    }
  }

  return {
    status,
    total,
    passed,
    failed,
    flaky,
    skipped,
    duration_ms,
    started_at,
    test_results: testResults,
  };
}
