"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Clock,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Layers,
  User,
} from "lucide-react";
import { PassRateBar } from "@/components/PassRateBar";
import { RunResultsClient } from "@/components/RunResultsClient";
import { StatusBadge } from "@/components/StatusBadge";
import {
  formatDuration,
  formatPassRate,
  formatTimestamp,
} from "@/lib/format";
import type {
  ArtifactWithUrl,
  ProjectRow,
  RunRow,
  RunWithDetails,
  TestResultRow,
} from "@/lib/types";

interface LiveRunDetailClientProps {
  initialRun: RunWithDetails;
}

interface RunApiResponse {
  run: RunRow & { project: ProjectRow | null };
  testResults: TestResultRow[];
  artifacts?: ArtifactWithUrl[];
}

const POLL_INTERVAL_MS = 3000;

export function LiveRunDetailClient({ initialRun }: LiveRunDetailClientProps) {
  const [run, setRun] = useState<RunWithDetails>(initialRun);

  useEffect(() => {
    setRun(initialRun);
  }, [initialRun]);

  useEffect(() => {
    if (run.status !== "running") return;

    let cancelled = false;
    let inFlight = false;
    const controller = new AbortController();

    async function poll() {
      if (cancelled || inFlight) return;
      inFlight = true;
      try {
        const response = await fetch(
          `/api/runs/${encodeURIComponent(run.id)}?t=${Date.now()}`,
          {
            cache: "no-store",
            signal: controller.signal,
          }
        );
        if (!response.ok) return;
        const payload = (await response.json()) as RunApiResponse;
        if (cancelled || !payload?.run) return;
        setRun({
          ...payload.run,
          test_results: Array.isArray(payload.testResults)
            ? payload.testResults
            : [],
          artifacts: Array.isArray(payload.artifacts) ? payload.artifacts : [],
        });
      } catch {
        // Ignore transient polling failures or abort errors.
      } finally {
        inFlight = false;
      }
    }

    const intervalId = window.setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      controller.abort();
      window.clearInterval(intervalId);
    };
  }, [run.id, run.status]);

  const isRunning = run.status === "running";
  const completedCount = run.passed + run.failed + run.flaky + run.skipped;
  const passRate = formatPassRate(run.passed, run.flaky, run.total);
  const backHref = run.project
    ? `/projects/${encodeURIComponent(run.project.slug)}`
    : "/";
  const backLabel = run.project
    ? `Back to ${run.project.name}`
    : "Back to projects";

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          href={backHref}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-950"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {backLabel}
        </Link>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
                {run.project?.name ?? "Playwright Run"}
              </h1>
              <StatusBadge status={run.status} />
              {isRunning && (
                <span className="text-xs text-blue-600">
                  Live · updating every 3s
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-zinc-500">
              <span className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2 py-0.5 font-mono text-zinc-700">
                <Layers className="h-3 w-3" />
                {run.env}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-zinc-700">
                <GitBranch className="h-3 w-3 text-zinc-400" />
                {run.branch}
              </span>
              <span className="inline-flex items-center gap-1">
                <Clock className="h-3 w-3 text-zinc-400" />
                {formatTimestamp(run.started_at)}
              </span>
              <span className="font-mono text-zinc-400">
                ID: {run.id.slice(0, 8)}
              </span>
              {run.commit_sha && (
                <span
                  className="inline-flex items-center gap-1 rounded bg-zinc-100 px-2 py-0.5 font-mono text-zinc-700"
                  title={run.commit_sha}
                >
                  <GitCommitHorizontal className="h-3 w-3 text-zinc-400" />
                  {run.commit_sha.slice(0, 7)}
                </span>
              )}
              {run.triggered_by && (
                <span className="inline-flex items-center gap-1 text-zinc-600">
                  <User className="h-3 w-3 text-zinc-400" />
                  by {run.triggered_by}
                </span>
              )}
              {run.ci_run_url && /^https?:\/\//i.test(run.ci_run_url) && (
                <a
                  href={run.ci_run_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2.5 py-0.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-950"
                >
                  View CI Log
                  <ExternalLink className="h-3 w-3 text-zinc-400" />
                </a>
              )}
              {run.allure_report_url &&
                /^https?:\/\//i.test(run.allure_report_url) && (
                  <a
                    href={run.allure_report_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100 hover:text-amber-950"
                  >
                    Allure Report
                    <ExternalLink className="h-3 w-3 text-amber-600" />
                  </a>
                )}
            </div>
          </div>
        </div>
      </div>

      {/* KPI Summary Bar */}
      <section
        aria-label="Run summary"
        className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs"
      >
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-7">
          <div>
            <div className="text-xs font-medium text-zinc-500">Pass Rate</div>
            <div className="tabular-nums mt-1 text-2xl font-semibold tracking-tight text-zinc-950">
              {passRate}%
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-zinc-500">Total</div>
            <div className="tabular-nums mt-1 text-2xl font-semibold tracking-tight text-zinc-950">
              {run.total}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-emerald-700">Passed</div>
            <div className="tabular-nums mt-1 text-2xl font-semibold tracking-tight text-emerald-600">
              {run.passed}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-rose-700">Failures</div>
            <div className="tabular-nums mt-1 text-2xl font-semibold tracking-tight text-rose-600">
              {run.failed}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-amber-700">Flaky</div>
            <div className="tabular-nums mt-1 text-2xl font-semibold tracking-tight text-amber-600">
              {run.flaky}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-zinc-500">Skipped</div>
            <div className="tabular-nums mt-1 text-2xl font-semibold tracking-tight text-zinc-500">
              {run.skipped}
            </div>
          </div>
          <div>
            <div className="text-xs font-medium text-zinc-500">Duration</div>
            <div className="tabular-nums mt-1 font-mono text-2xl font-semibold tracking-tight text-zinc-950">
              {isRunning && run.duration_ms === 0
                ? "…"
                : formatDuration(run.duration_ms)}
            </div>
          </div>
        </div>

        <div className="mt-4 space-y-1.5">
          <PassRateBar
            total={run.total}
            passed={run.passed}
            flaky={run.flaky}
            failed={run.failed}
            skipped={run.skipped}
            heightClass="h-2"
          />
          {isRunning && (
            <p className="tabular-nums text-[11px] text-zinc-500">
              {completedCount} of {run.total} test
              {run.total === 1 ? "" : "s"} reported so far
            </p>
          )}
        </div>
      </section>

      <RunResultsClient
        results={run.test_results}
        artifacts={run.artifacts}
        runContext={{
          projectName: run.project?.name ?? "Playwright Run",
          runId: run.id,
          env: run.env,
          branch: run.branch,
          commitSha: run.commit_sha,
          triggeredBy: run.triggered_by,
          ciRunUrl: run.ci_run_url,
          jiraBaseUrl: run.project?.jira_base_url ?? null,
        }}
      />
    </div>
  );
}
