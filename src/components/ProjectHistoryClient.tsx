"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  AlertCircle,
  ArrowRight,
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  Loader2,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { PassRateBar } from "@/components/PassRateBar";
import { StatusBadge } from "@/components/StatusBadge";
import {
  formatDuration,
  formatPassRate,
  formatRelativeTime,
  formatTimestamp,
} from "@/lib/format";
import type { RunRow } from "@/lib/types";

interface ProjectHistoryClientProps {
  initialRuns: RunRow[];
  isAdmin?: boolean;
}

interface TrendPoint {
  id: string;
  label: string;
  timestamp: string;
  passRate: number;
  status: string;
  env: string;
  branch: string;
  passed: number;
  failed: number;
  flaky: number;
  total: number;
}

export function ProjectHistoryClient({
  initialRuns,
  isAdmin = false,
}: ProjectHistoryClientProps) {
  const router = useRouter();
  const [runs, setRuns] = useState<RunRow[]>(initialRuns);
  const [selectedEnv, setSelectedEnv] = useState("all");
  const [selectedBranch, setSelectedBranch] = useState("all");
  const [runToDelete, setRunToDelete] = useState<RunRow | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setRuns(initialRuns);
  }, [initialRuns]);

  useEffect(() => {
    if (!runToDelete || isDeleting) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setRunToDelete(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [runToDelete, isDeleting]);

  const envs = useMemo(() => {
    const set = new Set<string>();
    for (const run of runs) {
      if (run.env) set.add(run.env);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [runs]);

  const branches = useMemo(() => {
    const set = new Set<string>();
    for (const run of runs) {
      if (run.branch) set.add(run.branch);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [runs]);

  const filteredRuns = useMemo(() => {
    return runs.filter((run) => {
      if (selectedEnv !== "all" && run.env !== selectedEnv) return false;
      if (selectedBranch !== "all" && run.branch !== selectedBranch) {
        return false;
      }
      return true;
    });
  }, [runs, selectedEnv, selectedBranch]);

  // Chart displays oldest -> newest over the last 20 completed filtered runs.
  const trendData = useMemo<TrendPoint[]>(() => {
    return filteredRuns
      .filter((run) => run.status !== "running" && run.status !== "aborted")
      .slice(0, 20)
      .reverse()
      .map((run) => {
        const date = new Date(run.started_at);
        const label = Number.isNaN(date.getTime())
          ? "—"
          : date.toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
            });
        return {
          id: run.id,
          label,
          timestamp: formatTimestamp(run.started_at),
          passRate: formatPassRate(run.passed, run.flaky, run.total),
          status: run.status,
          env: run.env,
          branch: run.branch,
          passed: run.passed,
          failed: run.failed,
          flaky: run.flaky,
          total: run.total,
        };
      });
  }, [filteredRuns]);

  const hasActiveFilters = selectedEnv !== "all" || selectedBranch !== "all";

  function clearFilters() {
    setSelectedEnv("all");
    setSelectedBranch("all");
  }

  async function confirmDelete() {
    if (!runToDelete) return;
    setIsDeleting(true);
    setDeleteError(null);

    try {
      const response = await fetch(`/api/runs/${encodeURIComponent(runToDelete.id)}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        let message = "Failed to delete run.";
        try {
          const payload = (await response.json()) as { error?: string };
          if (payload?.error) message = payload.error;
        } catch {
          // ignore JSON parse error
        }
        setDeleteError(message);
        setIsDeleting(false);
        return;
      }

      setRuns((prev) => prev.filter((item) => item.id !== runToDelete.id));
      setRunToDelete(null);
      router.refresh();
    } catch {
      setDeleteError("Network error while deleting run.");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Compact Pass-Rate Trend Chart */}
      <section className="rounded-xl border border-zinc-200 bg-white p-5 shadow-xs">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold text-zinc-950">
              <TrendingUp className="h-4 w-4 text-zinc-500" />
              Pass-Rate Trend
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Last {trendData.length} completed run
              {trendData.length === 1 ? "" : "s"}
              {hasActiveFilters ? " matching active filters" : ""}
            </p>
          </div>
          {trendData.length >= 2 && (
            <div className="text-right">
              <span className="tabular-nums font-mono text-sm font-semibold text-zinc-950">
                {trendData[trendData.length - 1].passRate}%
              </span>
              <span className="ml-1.5 text-xs text-zinc-500">latest</span>
            </div>
          )}
        </div>

        {trendData.length === 0 ? (
          <div className="flex h-36 items-center justify-center rounded-lg border border-dashed border-zinc-200 bg-zinc-50/70 px-4 text-center text-xs text-zinc-500">
            No runs match the selected environment and branch filters.
          </div>
        ) : trendData.length === 1 ? (
          <div className="flex h-36 flex-col items-center justify-center rounded-lg border border-dashed border-zinc-200 bg-zinc-50/70 px-4 text-center">
            <p className="text-xs font-medium text-zinc-700">
              Only 1 run recorded so far ({trendData[0].passRate}% pass rate).
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Upload at least 2 runs to visualize the pass-rate trend over time.
            </p>
          </div>
        ) : (
          <div className="h-48 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={trendData}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="passRateFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.22} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  stroke="#f4f4f5"
                  strokeDasharray="3 3"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "#71717a", fontSize: 11 }}
                  tickLine={false}
                  axisLine={{ stroke: "#e4e4e7" }}
                  minTickGap={20}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 50, 100]}
                  tickFormatter={(value: number) => `${value}%`}
                  tick={{ fill: "#71717a", fontSize: 11 }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const point = payload[0].payload as TrendPoint;
                    return (
                      <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-md">
                        <div className="font-semibold text-zinc-950">
                          {point.passRate}% pass rate
                        </div>
                        <div className="mt-0.5 text-zinc-500">
                          {point.timestamp}
                        </div>
                        <div className="mt-1.5 flex items-center gap-2 font-mono text-[11px] text-zinc-600">
                          <span>{point.env}</span>
                          <span>·</span>
                          <span className="max-w-[120px] truncate">
                            {point.branch}
                          </span>
                        </div>
                        <div className="tabular-nums mt-1 font-mono text-[11px] text-zinc-700">
                          {point.passed}p / {point.failed}f / {point.flaky}fl
                        </div>
                      </div>
                    );
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="passRate"
                  stroke="#059669"
                  strokeWidth={2}
                  fill="url(#passRateFill)"
                  dot={{ r: 3, fill: "#059669", strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: "#059669", stroke: "#fff", strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedEnv}
            onChange={(event) => setSelectedEnv(event.target.value)}
            aria-label="Filter runs by environment"
            className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 shadow-xs focus:border-zinc-400 focus:ring-2 focus:ring-zinc-950/5 focus:outline-none"
          >
            <option value="all">Env: All</option>
            {envs.map((env) => (
              <option key={env} value={env}>
                Env: {env}
              </option>
            ))}
          </select>

          <select
            value={selectedBranch}
            onChange={(event) => setSelectedBranch(event.target.value)}
            aria-label="Filter runs by branch"
            className="h-9 max-w-[220px] rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 shadow-xs focus:border-zinc-400 focus:ring-2 focus:ring-zinc-950/5 focus:outline-none"
          >
            <option value="all">Branch: All</option>
            {branches.map((branch) => (
              <option key={branch} value={branch}>
                Branch: {branch}
              </option>
            ))}
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
            >
              <X className="h-3.5 w-3.5" />
              Clear
            </button>
          )}
        </div>

        <span className="text-xs text-zinc-500">
          Showing {filteredRuns.length} of {runs.length} run
          {runs.length === 1 ? "" : "s"}
        </span>
      </div>

      {deleteError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-800"
        >
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            {deleteError}
          </span>
          <button
            type="button"
            onClick={() => setDeleteError(null)}
            className="rounded p-0.5 hover:bg-rose-100"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Runs Table */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-left text-sm">
            <thead className="bg-zinc-50/80 text-xs font-medium text-zinc-500">
              <tr>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Environment</th>
                <th className="px-4 py-3">Branch</th>
                <th className="min-w-[160px] px-4 py-3">Pass Rate</th>
                <th className="px-4 py-3 text-right">Results</th>
                <th className="px-4 py-3 text-right">Duration</th>
                <th className="px-4 py-3 text-right">Started</th>
                <th className="min-w-[120px] px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {filteredRuns.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-10 text-center text-sm text-zinc-500"
                  >
                    {runs.length === 0
                      ? "No runs remain for this project."
                      : "No runs match the selected environment or branch."}
                  </td>
                </tr>
              ) : (
                filteredRuns.map((run) => {
                  const passRate = formatPassRate(
                    run.passed,
                    run.flaky,
                    run.total
                  );
                  return (
                    <tr
                      key={run.id}
                      role="link"
                      tabIndex={0}
                      onClick={() => router.push(`/runs/${run.id}`)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          router.push(`/runs/${run.id}`);
                        }
                      }}
                      className="group cursor-pointer transition-colors hover:bg-zinc-50 focus:bg-zinc-50 focus:outline-none"
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/runs/${run.id}`}
                          onClick={(event) => event.stopPropagation()}
                          className="inline-flex"
                        >
                          <StatusBadge status={run.status} compact />
                        </Link>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex rounded bg-zinc-100 px-2 py-0.5 font-mono text-xs text-zinc-700">
                          {run.env}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-col gap-0.5">
                          <span className="inline-flex max-w-[180px] items-center gap-1 font-mono text-xs text-zinc-700">
                            <GitBranch className="h-3 w-3 shrink-0 text-zinc-400" />
                            <span className="truncate">{run.branch}</span>
                          </span>
                          {(run.commit_sha || run.triggered_by) && (
                            <span
                              className="inline-flex max-w-[200px] items-center gap-1.5 text-[11px] text-zinc-500"
                              title={[
                                run.commit_sha ? `Commit ${run.commit_sha}` : null,
                                run.triggered_by ? `by ${run.triggered_by}` : null,
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            >
                              {run.commit_sha && (
                                <span className="inline-flex items-center gap-0.5 font-mono">
                                  <GitCommitHorizontal className="h-3 w-3 text-zinc-400" />
                                  {run.commit_sha.slice(0, 7)}
                                </span>
                              )}
                              {run.triggered_by && (
                                <span className="truncate">
                                  by {run.triggered_by}
                                </span>
                              )}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="w-24 shrink-0">
                            <PassRateBar
                              total={run.total}
                              passed={run.passed}
                              flaky={run.flaky}
                              failed={run.failed}
                              skipped={run.skipped}
                            />
                          </div>
                          <span className="tabular-nums font-mono text-xs font-medium text-zinc-800">
                            {passRate}%
                          </span>
                        </div>
                      </td>
                      <td className="tabular-nums px-4 py-3 text-right font-mono text-xs whitespace-nowrap">
                        <span className="text-emerald-700">{run.passed}p</span>
                        <span className="mx-1 text-zinc-300">/</span>
                        <span
                          className={
                            run.failed > 0
                              ? "font-semibold text-rose-700"
                              : "text-zinc-500"
                          }
                        >
                          {run.failed}f
                        </span>
                        <span className="mx-1 text-zinc-300">/</span>
                        <span
                          className={
                            run.flaky > 0 ? "text-amber-700" : "text-zinc-500"
                          }
                        >
                          {run.flaky}fl
                        </span>
                        <span className="mx-1 text-zinc-300">/</span>
                        <span className="text-zinc-500">{run.skipped}s</span>
                      </td>
                      <td className="tabular-nums px-4 py-3 text-right font-mono text-xs text-zinc-600 whitespace-nowrap">
                        {formatDuration(run.duration_ms)}
                      </td>
                      <td
                        className="px-4 py-3 text-right text-xs text-zinc-500 whitespace-nowrap"
                        title={formatTimestamp(run.started_at)}
                      >
                        {formatRelativeTime(run.started_at)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          {run.allure_report_url &&
                            /^https?:\/\//i.test(run.allure_report_url) && (
                              <a
                                href={run.allure_report_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(event) => event.stopPropagation()}
                                title="Open Allure Report"
                                aria-label={`Open Allure Report for run ${run.id}`}
                                className="inline-flex h-7 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 text-[11px] font-medium text-amber-800 transition-colors hover:bg-amber-100 hover:text-amber-950"
                              >
                                Allure
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          {run.ci_run_url && /^https?:\/\//i.test(run.ci_run_url) && (
                            <a
                              href={run.ci_run_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(event) => event.stopPropagation()}
                              title="View CI Log"
                              aria-label={`View CI Log for run ${run.id}`}
                              className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
                            >
                              CI Log
                              <ExternalLink className="h-3 w-3" />
                            </a>
                          )}
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={(event) => {
                                event.stopPropagation();
                                setDeleteError(null);
                                setRunToDelete(run);
                              }}
                              aria-label={`Delete run from ${formatTimestamp(run.started_at)}`}
                              title="Delete run"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <Link
                            href={`/runs/${run.id}`}
                            onClick={(event) => event.stopPropagation()}
                            aria-label={`View run ${run.id}`}
                            title="View run details"
                            className="inline-flex h-7 w-7 items-center justify-center rounded-md text-zinc-400 transition-colors hover:bg-zinc-200/70 hover:text-zinc-950"
                          >
                            <ArrowRight className="h-4 w-4" />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {runToDelete && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-run-title"
        >
          <button
            type="button"
            aria-label="Cancel deletion"
            disabled={isDeleting}
            onClick={() => setRunToDelete(null)}
            className="fixed inset-0 bg-zinc-950/35 backdrop-blur-[1px]"
          />

          <div className="relative z-10 w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600">
                <Trash2 className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3
                  id="delete-run-title"
                  className="text-base font-semibold text-zinc-950"
                >
                  Delete this run?
                </h3>
                <p className="mt-1 text-sm text-zinc-600">
                  This permanently removes the run from{" "}
                  <span className="font-mono text-xs text-zinc-800">
                    {runToDelete.env}
                  </span>{" "}
                  /{" "}
                  <span className="font-mono text-xs text-zinc-800">
                    {runToDelete.branch}
                  </span>{" "}
                  ({formatTimestamp(runToDelete.started_at)}) and all{" "}
                  <strong className="font-semibold text-zinc-950">
                    {runToDelete.total}
                  </strong>{" "}
                  associated test results.
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setRunToDelete(null)}
                className="inline-flex h-9 items-center rounded-lg border border-zinc-200 bg-white px-3.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={confirmDelete}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 text-xs font-medium text-white transition-colors hover:bg-rose-700 disabled:opacity-60"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Deleting...
                  </>
                ) : (
                  <>
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete run
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
