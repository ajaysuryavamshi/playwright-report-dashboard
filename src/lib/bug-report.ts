import { stripAnsiCodes, type FailureExplanation } from "./failure-explainer";
import { formatDuration } from "./format";
import { getJiraUrl } from "./jira";
import type { ArtifactKind, TestMetadata, TestStatus } from "./types";

export type BugReportFormat = "markdown" | "jira";

export interface BugReportArtifact {
  kind: ArtifactKind | string;
  fileName: string;
  url: string;
}

export interface BugReportInput {
  projectName: string;
  runId: string;
  runUrl: string;
  env: string;
  branch: string;
  commitSha?: string | null;
  triggeredBy?: string | null;
  ciRunUrl?: string | null;
  testTitle: string;
  specFile: string;
  browser: string;
  status: TestStatus | string;
  retryCount: number;
  durationMs: number;
  errorMessage?: string | null;
  stackTrace?: string | null;
  explanation: FailureExplanation;
  artifacts?: BugReportArtifact[];
  metadata?: TestMetadata | null;
  jiraBaseUrl?: string | null;
}

export interface ExpectedVsActual {
  expected: string | null;
  received: string | null;
}

const MAX_TITLE_LENGTH = 90;
const MAX_ERROR_LINES = 20;
const MAX_STACK_LINES = 25;
const MAX_BLOCK_CHARS = 2500;

function isSafeHttpUrl(url?: string | null): url is string {
  return Boolean(url && /^https?:\/\//i.test(url));
}

function truncateText(value: string, maxLength: number): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trimEnd()}…`;
}

function trimMultilineBlock(
  text: string,
  maxLines: number,
  maxChars: number
): string {
  const lines = text.trim().split(/\r?\n/);
  let truncated = false;
  let result = lines;

  if (lines.length > maxLines) {
    result = lines.slice(0, maxLines);
    truncated = true;
  }

  let joined = result.join("\n");
  if (joined.length > maxChars) {
    joined = joined.slice(0, maxChars).trimEnd();
    truncated = true;
  }

  return truncated
    ? `${joined}\n... (truncated — see full run for complete output)`
    : joined;
}

function escapeJiraLabel(label: string): string {
  return label.replace(/[\[\]|]/g, " ").replace(/\s+/g, " ").trim();
}

function sanitizeJiraCode(code: string): string {
  return code.replace(/\{code\}/gi, "{ code }");
}

function extractExpectedVsActual(
  cleanError: string
): ExpectedVsActual {
  let expected: string | null = null;
  let received: string | null = null;

  for (const rawLine of cleanError.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!expected) {
      const expectedMatch = line.match(/^Expected(?:\s+\w+)?:\s*(.+)$/i);
      if (expectedMatch) {
        expected = expectedMatch[1].trim();
        continue;
      }
    }
    if (!received) {
      const receivedMatch = line.match(/^Received(?:\s+\w+)?:\s*(.+)$/i);
      if (receivedMatch) {
        received = receivedMatch[1].trim();
      }
    }
    if (expected && received) break;
  }

  return { expected, received };
}

function capitalize(value: string): string {
  if (!value) return value;
  return `${value.charAt(0).toUpperCase()}${value.slice(1)}`;
}

export function getBugReportTitle(
  testTitle: string,
  explanation: FailureExplanation
): string {
  const category = explanation.category || "Failure";
  const shortTitle = truncateText(testTitle || "Untitled test", MAX_TITLE_LENGTH);
  return `[Playwright][${category}] ${shortTitle}`;
}

export function formatBugReport(
  input: BugReportInput,
  format: BugReportFormat
): string {
  const title = getBugReportTitle(input.testTitle, input.explanation);
  const cleanError = stripAnsiCodes(input.errorMessage).trim();
  const cleanStack = stripAnsiCodes(input.stackTrace).trim();
  const trimmedError = cleanError
    ? trimMultilineBlock(cleanError, MAX_ERROR_LINES, MAX_BLOCK_CHARS)
    : "";
  const trimmedStack = cleanStack
    ? trimMultilineBlock(cleanStack, MAX_STACK_LINES, MAX_BLOCK_CHARS)
    : "";
  const diff = extractExpectedVsActual(cleanError);
  const hasDiff = Boolean(diff.expected || diff.received);
  const durationLabel = formatDuration(input.durationMs);
  const shortCommit = input.commitSha ? input.commitSha.slice(0, 7) : null;
  const validArtifacts = (input.artifacts ?? []).filter((a) =>
    isSafeHttpUrl(a.url)
  );
  const meta = input.metadata ?? null;
  const metaPriority = meta?.priority?.trim() || null;
  const metaSeverity = meta?.severity?.trim() || null;
  const metaOwner = meta?.owner?.trim() || null;
  const metaFeature = meta?.feature?.trim() || null;
  const metaStory = meta?.story?.trim() || null;
  const metaEpic = meta?.epic?.trim() || null;
  const storyUrl = metaStory ? getJiraUrl(metaStory, input.jiraBaseUrl) : null;
  const epicUrl = metaEpic ? getJiraUrl(metaEpic, input.jiraBaseUrl) : null;

  if (format === "jira") {
    const sections: string[] = [];

    const summaryLines = [
      "h3. Summary",
      `*Title:* ${title}`,
      `*Test:* ${input.testTitle}`,
      `*Spec:* {{${input.specFile}}}`,
      `*Status:* ${input.status}`,
      `*Duration:* ${durationLabel}`,
      `*Retries:* ${input.retryCount}`,
    ];
    if (metaPriority) summaryLines.push(`*Priority:* ${metaPriority}`);
    if (metaSeverity) summaryLines.push(`*Severity:* ${metaSeverity}`);
    if (metaOwner) summaryLines.push(`*Owner:* ${metaOwner}`);
    if (metaFeature) summaryLines.push(`*Feature:* ${metaFeature}`);
    if (metaStory) {
      summaryLines.push(
        `*Story:* ${storyUrl ? `[${escapeJiraLabel(metaStory)}|${storyUrl}]` : metaStory}`
      );
    }
    if (metaEpic) {
      summaryLines.push(
        `*Epic:* ${epicUrl ? `[${escapeJiraLabel(metaEpic)}|${epicUrl}]` : metaEpic}`
      );
    }
    sections.push(summaryLines.join("\n"));

    const envLines = [
      "h3. Environment",
      `*Project:* ${input.projectName}`,
      `*Environment:* ${input.env}`,
      `*Branch:* {{${input.branch}}}`,
      `*Browser:* {{${input.browser}}}`,
    ];
    if (shortCommit) {
      envLines.push(`*Commit:* {{${shortCommit}}}`);
    }
    if (input.triggeredBy) {
      envLines.push(`*Triggered by:* ${input.triggeredBy}`);
    }
    envLines.push(`*Run ID:* {{${input.runId}}}`);
    sections.push(envLines.join("\n"));

    sections.push(
      [
        "h3. What Happened",
        `*Category:* ${input.explanation.category}`,
        input.explanation.summary,
        `*What to check first:* ${input.explanation.hint}`,
      ].join("\n")
    );

    if (hasDiff) {
      const diffLines = ["h3. Expected vs Actual"];
      if (diff.expected) diffLines.push(`*Expected:* {{${diff.expected}}}`);
      if (diff.received) diffLines.push(`*Received:* {{${diff.received}}}`);
      sections.push(diffLines.join("\n"));
    }

    if (trimmedError || trimmedStack) {
      const errorLines = ["h3. Error Details"];
      if (trimmedError) {
        errorLines.push(
          "*Error Message:*",
          `{code}\n${sanitizeJiraCode(trimmedError)}\n{code}`
        );
      }
      if (trimmedStack) {
        errorLines.push(
          "*Stack Trace:*",
          `{code}\n${sanitizeJiraCode(trimmedStack)}\n{code}`
        );
      }
      sections.push(errorLines.join("\n"));
    }

    const linkLines = ["h3. Evidence & Links"];
    if (isSafeHttpUrl(input.runUrl)) {
      linkLines.push(`* [View Run|${input.runUrl}]`);
    } else {
      linkLines.push(`* Run ID: {{${input.runId}}}`);
    }
    if (isSafeHttpUrl(input.ciRunUrl)) {
      linkLines.push(`* [View CI Log|${input.ciRunUrl}]`);
    }
    for (const artifact of validArtifacts) {
      const label = escapeJiraLabel(
        `${capitalize(artifact.kind)}: ${artifact.fileName}`
      );
      linkLines.push(`* [${label}|${artifact.url}]`);
    }
    sections.push(linkLines.join("\n"));

    return sections.join("\n\n");
  }

  // Markdown format (GitHub / GitLab / Slack / Linear)
  const sections: string[] = [];

  const summaryLines = [
    `## ${title}`,
    "",
    "### Summary",
    `- **Test:** ${input.testTitle}`,
    `- **Spec:** \`${input.specFile}\``,
    `- **Status:** ${input.status}`,
    `- **Duration:** ${durationLabel}`,
    `- **Retries:** ${input.retryCount}`,
  ];
  if (metaPriority) summaryLines.push(`- **Priority:** ${metaPriority}`);
  if (metaSeverity) summaryLines.push(`- **Severity:** ${metaSeverity}`);
  if (metaOwner) summaryLines.push(`- **Owner:** ${metaOwner}`);
  if (metaFeature) summaryLines.push(`- **Feature:** ${metaFeature}`);
  if (metaStory) {
    summaryLines.push(
      `- **Story:** ${storyUrl ? `[${metaStory}](${storyUrl})` : `\`${metaStory}\``}`
    );
  }
  if (metaEpic) {
    summaryLines.push(
      `- **Epic:** ${epicUrl ? `[${metaEpic}](${epicUrl})` : `\`${metaEpic}\``}`
    );
  }
  sections.push(summaryLines.join("\n"));

  const envLines = [
    "### Environment",
    `- **Project:** ${input.projectName}`,
    `- **Environment:** ${input.env}`,
    `- **Branch:** \`${input.branch}\``,
    `- **Browser:** \`${input.browser}\``,
  ];
  if (shortCommit) {
    envLines.push(`- **Commit:** \`${shortCommit}\``);
  }
  if (input.triggeredBy) {
    envLines.push(`- **Triggered by:** ${input.triggeredBy}`);
  }
  envLines.push(`- **Run ID:** \`${input.runId}\``);
  sections.push(envLines.join("\n"));

  sections.push(
    [
      "### What Happened",
      `**Category:** ${input.explanation.category}`,
      "",
      input.explanation.summary,
      "",
      `**What to check first:** ${input.explanation.hint}`,
    ].join("\n")
  );

  if (hasDiff) {
    const diffLines = ["### Expected vs Actual"];
    if (diff.expected) diffLines.push(`- **Expected:** \`${diff.expected}\``);
    if (diff.received) diffLines.push(`- **Received:** \`${diff.received}\``);
    sections.push(diffLines.join("\n"));
  }

  if (trimmedError || trimmedStack) {
    const errorLines = ["### Error Details"];
    if (trimmedError) {
      errorLines.push("**Error Message:**", "```text", trimmedError, "```");
    }
    if (trimmedStack) {
      errorLines.push("**Stack Trace:**", "```text", trimmedStack, "```");
    }
    sections.push(errorLines.join("\n"));
  }

  const linkLines = ["### Evidence & Links"];
  if (isSafeHttpUrl(input.runUrl)) {
    linkLines.push(`- [View Run](${input.runUrl})`);
  } else {
    linkLines.push(`- Run ID: \`${input.runId}\``);
  }
  if (isSafeHttpUrl(input.ciRunUrl)) {
    linkLines.push(`- [View CI Log](${input.ciRunUrl})`);
  }
  for (const artifact of validArtifacts) {
    linkLines.push(
      `- [${capitalize(artifact.kind)}: ${artifact.fileName}](${artifact.url})`
    );
  }
  sections.push(linkLines.join("\n"));

  return sections.join("\n\n");
}
