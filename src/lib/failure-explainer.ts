export interface FailureExplanation {
  category: string; // e.g. 'Strict Mode Violation', 'Timeout', 'Assertion Mismatch', 'Browser Launch', 'Network Error', 'Element Obscured', 'Unknown'
  summary: string;  // Short, plain-English 1-sentence explanation of what broke
  hint: string;     // Actionable "What to check first" tip
  badgeColor: "red" | "amber" | "orange" | "purple" | "slate";
}

interface FailureRule {
  matches: (text: string) => boolean;
  explanation: FailureExplanation;
}

// Strips ANSI escape sequences (colors, formatting, cursor/line controls).
const ANSI_ESCAPE_PATTERN = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;

export function stripAnsiCodes(value: string | null | undefined): string {
  if (!value) return "";
  return value.replace(ANSI_ESCAPE_PATTERN, "");
}

// Ordered most-specific to most-general.
const FAILURE_RULES: FailureRule[] = [
  {
    matches: (text) =>
      /strict mode violation/i.test(text) || /resolved to \d+ elements/i.test(text),
    explanation: {
      category: "Strict Mode Violation",
      summary:
        "The locator matched multiple elements on the page when Playwright requires exactly one.",
      hint: "Refine the locator (e.g., exact: true, .filter({ hasText }), .first(), or .nth()).",
      badgeColor: "purple",
    },
  },
  {
    matches: (text) =>
      /browserType\.launch/i.test(text) ||
      /Executable doesn't exist/i.test(text) ||
      /Failed to launch/i.test(text),
    explanation: {
      category: "Browser Launch",
      summary: "Playwright could not start the browser binary.",
      hint: "Run `npx playwright install` or check for missing OS dependencies in CI.",
      badgeColor: "red",
    },
  },
  {
    matches: (text) => /Test timeout of \d+ms exceeded/i.test(text),
    explanation: {
      category: "Test Timeout",
      summary: "The entire test took longer than its configured timeout.",
      hint: "Inspect the slowest step, check for slow network/API responses, or increase the test timeout if justified.",
      badgeColor: "amber",
    },
  },
  {
    matches: (text) =>
      /waiting for locator/i.test(text) || /Timeout \d+ms exceeded/i.test(text),
    explanation: {
      category: "Locator Timeout",
      summary:
        "Playwright waited for an element or state that never appeared in time.",
      hint: "Verify the selector, confirm the page or modal finished loading, or check for a conditional UI change.",
      badgeColor: "amber",
    },
  },
  {
    matches: (text) =>
      /intercepts pointer events/i.test(text) ||
      /not visible/i.test(text) ||
      /not enabled/i.test(text),
    explanation: {
      category: "Element Obscured",
      summary:
        "Another element (like a sticky header, overlay, or modal) blocked the action, or the element wasn't ready.",
      hint: "Dismiss any overlay or cookie banner, scroll the element into view, or wait for the animation/loading spinner to finish.",
      badgeColor: "orange",
    },
  },
  {
    matches: (text) =>
      /expect\(.*\)\.(toBe|toEqual|toHaveText|toContain|toHaveURL|toBeVisible|toHaveCount)/.test(
        text
      ),
    explanation: {
      category: "Assertion Mismatch",
      summary:
        "The actual page or API value did not match what the test expected.",
      hint: "Compare Expected vs. Received below—this is usually a real app regression, copy change, or stale test data.",
      badgeColor: "red",
    },
  },
  {
    matches: (text) => /Cannot read properties of (null|undefined)/i.test(text),
    explanation: {
      category: "Null Reference",
      summary:
        "Code tried to read a property on a missing value (often an API response, fixture, or page object field).",
      hint: "Check the stack trace line and verify the preceding API call or locator returned data.",
      badgeColor: "purple",
    },
  },
  {
    matches: (text) =>
      /ERR_CONNECTION_REFUSED/i.test(text) ||
      /net::ERR_/i.test(text) ||
      /ECONNREFUSED/i.test(text) ||
      /status code 5\d\d/i.test(text),
    explanation: {
      category: "Network Error",
      summary:
        "The request could not reach the target server or received a server error.",
      hint: "Verify the target environment is up, check VPN/base URL, and inspect backend logs.",
      badgeColor: "orange",
    },
  },
];

function getFirstCleanLine(text: string): string | null {
  const line = text
    .split(/\r?\n/)
    .map((entry) => entry.trim())
    .find((entry) => entry.length > 0);
  return line ?? null;
}

export function explainFailure(
  errorMessage?: string | null,
  stackTrace?: string | null
): FailureExplanation {
  const cleanMessage = stripAnsiCodes(errorMessage);
  const cleanStack = stripAnsiCodes(stackTrace);
  const combined = [cleanMessage, cleanStack].filter(Boolean).join("\n");

  if (combined) {
    for (const rule of FAILURE_RULES) {
      if (rule.matches(combined)) {
        return rule.explanation;
      }
    }
  }

  const fallbackSummary =
    getFirstCleanLine(cleanMessage) ??
    getFirstCleanLine(cleanStack) ??
    "An unexpected test failure occurred.";

  return {
    category: "Unknown",
    summary: fallbackSummary,
    hint: "Review the raw stack trace and failure screenshot/trace below.",
    badgeColor: "slate",
  };
}
