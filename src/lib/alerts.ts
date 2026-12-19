import { formatPassRate } from "@/lib/format";

export interface FailureAlertRun {
  id: string;
  projectName: string;
  branch: string;
  env: string;
  status: string;
  total: number;
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
  commit_sha?: string | null;
  triggered_by?: string | null;
}

const DEFAULT_ALERT_BRANCHES = "main,master,qa";
const WEBHOOK_TIMEOUT_MS = 5000;

function parseAlertBranches(): Set<string> {
  const raw = process.env.ALERT_BRANCHES ?? DEFAULT_ALERT_BRANCHES;
  return new Set(
    raw
      .split(",")
      .map((branch) => branch.trim().toLowerCase())
      .filter(Boolean)
  );
}

/**
 * Sends a failure notification to `process.env.ALERT_WEBHOOK_URL` for runs
 * matching `process.env.ALERT_BRANCHES` (default: main,master,qa).
 * Safe for Slack, Discord, and Microsoft Teams incoming webhooks.
 * Never throws so webhook failures cannot disrupt run completion.
 */
export async function sendFailureAlert(run: FailureAlertRun): Promise<void> {
  const webhookUrl = process.env.ALERT_WEBHOOK_URL?.trim();
  if (!webhookUrl) return;
  if (run.status !== "failed") return;

  const allowedBranches = parseAlertBranches();
  if (!allowedBranches.has(run.branch.toLowerCase())) return;

  const passRate = formatPassRate(run.passed, run.flaky, run.total);
  const baseUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  const runUrl = `${baseUrl}/runs/${run.id}`;

  const lines = [
    `Playwright Run Failed: ${run.projectName} (${run.branch} · ${run.env})`,
    `Pass rate: ${passRate}% | Passed: ${run.passed} | Failed: ${run.failed} | Skipped: ${run.skipped}`,
  ];

  const metaParts: string[] = [];
  if (run.commit_sha) {
    metaParts.push(`Commit: ${run.commit_sha.slice(0, 7)}`);
  }
  if (run.triggered_by) {
    metaParts.push(`Triggered by: ${run.triggered_by}`);
  }
  if (metaParts.length > 0) {
    lines.push(metaParts.join(" | "));
  }

  lines.push(`Report: ${runUrl}`);

  const message = lines.join("\n").slice(0, 1900);

  try {
    await fetch(webhookUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      // `text` is read by Slack/Teams webhooks; `content` is read by Discord.
      body: JSON.stringify({
        text: message,
        content: message,
      }),
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
    });
  } catch (error) {
    console.warn(
      "[alerts] Failed to deliver failure webhook:",
      error instanceof Error ? error.message : String(error)
    );
  }
}
