"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Clock,
  GitBranch,
  Layers,
  Search,
  X,
} from "lucide-react";
import { DeleteProjectButton } from "@/components/DeleteProjectButton";
import { PassRateBar } from "@/components/PassRateBar";
import { StatusBadge } from "@/components/StatusBadge";
import {
  formatDuration,
  formatPassRate,
  formatRelativeTime,
} from "@/lib/format";
import type { ProjectWithLatestRun, RunRow } from "@/lib/types";

interface ProjectsOverviewClientProps {
  projects: ProjectWithLatestRun[];
  runs: RunRow[];
  envs: string[];
  branches: string[];
  isAdmin?: boolean;
}

type StatusFilter = "all" | "running" | "passed" | "failed";
type SortOption = "last-run" | "lowest-pass-rate" | "name";

interface ProjectCardEntry {
  project: ProjectWithLatestRun;
  activeRun: RunRow | null;
  passRate: number | null;
}

function buildBreakdown(run: RunRow): string {
  const parts: string[] = [
    `${run.passed} passed`,
    `${run.failed} failed`,
  ];
  if (run.flaky > 0) {
    parts.push(`${run.flaky} flaky`);
  }
  parts.push(`${run.skipped} skipped`);
  return parts.join(" · ");
}

export function ProjectsOverviewClient({
  projects,
  runs,
  envs,
  branches,
  isAdmin = false,
}: ProjectsOverviewClientProps) {
  const [projectList, setProjectList] = useState<ProjectWithLatestRun[]>(projects);
  const [search, setSearch] = useState("");
  const [selectedEnv, setSelectedEnv] = useState("all");
  const [selectedBranch, setSelectedBranch] = useState("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortBy, setSortBy] = useState<SortOption>("last-run");

  useEffect(() => {
    setProjectList(projects);
  }, [projects]);

  function handleProjectDeleted(deletedSlug: string) {
    setProjectList((prev) => prev.filter((p) => p.slug !== deletedSlug));
  }

  // Index runs by project_id preserving newest-first order from the server query.
  const runsByProject = useMemo(() => {
    const map = new Map<string, RunRow[]>();
    for (const run of runs) {
      const list = map.get(run.project_id);
      if (list) list.push(run);
      else map.set(run.project_id, [run]);
    }
    return map;
  }, [runs]);

  // Apply search, env, and branch filters first so summary pill counts match.
  const baseEntries = useMemo<ProjectCardEntry[]>(() => {
    const trimmed = search.trim().toLowerCase();
    const hasEnvOrBranchFilter =
      selectedEnv !== "all" || selectedBranch !== "all";

    const entries: ProjectCardEntry[] = [];
    for (const project of projectList) {
      if (trimmed) {
        const matchesQuery =
          project.name.toLowerCase().includes(trimmed) ||
          project.slug.toLowerCase().includes(trimmed);
        if (!matchesQuery) continue;
      }

      let activeRun: RunRow | null = project.latest_run;
      if (hasEnvOrBranchFilter) {
        const projectRuns = runsByProject.get(project.id) ?? [];
        activeRun =
          projectRuns.find((run) => {
            if (selectedEnv !== "all" && run.env !== selectedEnv) return false;
            if (selectedBranch !== "all" && run.branch !== selectedBranch) {
              return false;
            }
            return true;
          }) ?? null;

        if (!activeRun) continue;
      }

      entries.push({
        project,
        activeRun,
        passRate: activeRun
          ? formatPassRate(activeRun.passed, activeRun.flaky, activeRun.total)
          : null,
      });
    }

    return entries;
  }, [projectList, runsByProject, search, selectedEnv, selectedBranch]);

  const summaryCounts = useMemo(() => {
    let running = 0;
    let passing = 0;
    let failing = 0;
    for (const entry of baseEntries) {
      if (entry.activeRun?.status === "running") running += 1;
      else if (entry.activeRun?.status === "passed") passing += 1;
      else if (entry.activeRun?.status === "failed") failing += 1;
    }
    return {
      total: baseEntries.length,
      running,
      passing,
      failing,
    };
  }, [baseEntries]);

  const visibleEntries = useMemo(() => {
    const filtered = baseEntries.filter((entry) => {
      if (statusFilter === "all") return true;
      return entry.activeRun?.status === statusFilter;
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortBy === "name") {
        return a.project.name.localeCompare(b.project.name);
      }

      if (sortBy === "lowest-pass-rate") {
        const aRate = a.passRate ?? Number.POSITIVE_INFINITY;
        const bRate = b.passRate ?? Number.POSITIVE_INFINITY;
        if (aRate !== bRate) return aRate - bRate;
        return a.project.name.localeCompare(b.project.name);
      }

      const aTime = a.activeRun
        ? new Date(a.activeRun.started_at).getTime()
        : 0;
      const bTime = b.activeRun
        ? new Date(b.activeRun.started_at).getTime()
        : 0;
      if (aTime !== bTime) return bTime - aTime;
      return a.project.name.localeCompare(b.project.name);
    });

    return sorted;
  }, [baseEntries, statusFilter, sortBy]);

  const hasActiveFilters =
    search.trim().length > 0 ||
    selectedEnv !== "all" ||
    selectedBranch !== "all" ||
    statusFilter !== "all";

  function clearFilters() {
    setSearch("");
    setSelectedEnv("all");
    setSelectedBranch("all");
    setStatusFilter("all");
  }

  return (
    <div className="space-y-6">
      {/* Header + clickable summary status pills */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Projects
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Latest Playwright test health across all connected repositories.
          </p>
        </div>

        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filter projects by status"
        >
          <button
            type="button"
            onClick={() => setStatusFilter("all")}
            aria-pressed={statusFilter === "all"}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              statusFilter === "all"
                ? "border-zinc-950 bg-zinc-950 text-white"
                : "border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-950"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                statusFilter === "all" ? "bg-zinc-300" : "bg-zinc-400"
              }`}
            />
            <span className="tabular-nums font-semibold">
              {summaryCounts.total}
            </span>
            <span>total</span>
          </button>

          {summaryCounts.running > 0 && (
            <button
              type="button"
              onClick={() =>
                setStatusFilter((prev) =>
                  prev === "running" ? "all" : "running"
                )
              }
              aria-pressed={statusFilter === "running"}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                statusFilter === "running"
                  ? "border-blue-700 bg-blue-600 text-white"
                  : "border-blue-200 bg-blue-50/70 text-blue-700 hover:border-blue-300 hover:bg-blue-50"
              }`}
            >
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${
                    statusFilter === "running" ? "bg-blue-200" : "bg-blue-400"
                  }`}
                />
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    statusFilter === "running" ? "bg-white" : "bg-blue-600"
                  }`}
                />
              </span>
              <span className="tabular-nums font-semibold">
                {summaryCounts.running}
              </span>
              <span>running</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === "passed" ? "all" : "passed"))
            }
            aria-pressed={statusFilter === "passed"}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              statusFilter === "passed"
                ? "border-emerald-700 bg-emerald-600 text-white"
                : "border-zinc-200 bg-white text-zinc-600 hover:border-emerald-300 hover:bg-emerald-50/60 hover:text-emerald-800"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                statusFilter === "passed" ? "bg-emerald-200" : "bg-emerald-500"
              }`}
            />
            <span className="tabular-nums font-semibold">
              {summaryCounts.passing}
            </span>
            <span>passing</span>
          </button>

          <button
            type="button"
            onClick={() =>
              setStatusFilter((prev) => (prev === "failed" ? "all" : "failed"))
            }
            aria-pressed={statusFilter === "failed"}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
              statusFilter === "failed"
                ? "border-rose-700 bg-rose-600 text-white"
                : "border-zinc-200 bg-white text-zinc-600 hover:border-rose-300 hover:bg-rose-50/60 hover:text-rose-800"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                statusFilter === "failed" ? "bg-rose-200" : "bg-rose-500"
              }`}
            />
            <span className="tabular-nums font-semibold">
              {summaryCounts.failing}
            </span>
            <span>failing</span>
          </button>
        </div>
      </div>

      {/* Compact Toolbar */}
      <div className="flex flex-col gap-2.5 rounded-xl border border-zinc-200 bg-white p-3 shadow-xs lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search projects by name or slug..."
            aria-label="Search projects"
            className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50/60 pr-3 pl-9 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:ring-2 focus:ring-zinc-950/5 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
            <span className="sr-only">Environment</span>
            <select
              value={selectedEnv}
              onChange={(event) => setSelectedEnv(event.target.value)}
              aria-label="Filter by environment"
              className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 focus:border-zinc-400 focus:ring-2 focus:ring-zinc-950/5 focus:outline-none"
            >
              <option value="all">Env: All</option>
              {envs.map((env) => (
                <option key={env} value={env}>
                  Env: {env}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
            <span className="sr-only">Branch</span>
            <select
              value={selectedBranch}
              onChange={(event) => setSelectedBranch(event.target.value)}
              aria-label="Filter by branch"
              className="h-9 max-w-[200px] rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 focus:border-zinc-400 focus:ring-2 focus:ring-zinc-950/5 focus:outline-none"
            >
              <option value="all">Branch: All</option>
              {branches.map((branch) => (
                <option key={branch} value={branch}>
                  Branch: {branch}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs text-zinc-500">
            <span className="sr-only">Sort projects</span>
            <select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as SortOption)}
              aria-label="Sort projects"
              className="h-9 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 focus:border-zinc-400 focus:ring-2 focus:ring-zinc-950/5 focus:outline-none"
            >
              <option value="last-run">Sort: Last Run</option>
              <option value="lowest-pass-rate">Sort: Lowest Pass Rate</option>
              <option value="name">Sort: Name</option>
            </select>
          </label>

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
      </div>

      {/* Card Grid */}
      {visibleEntries.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-12 text-center">
          <p className="text-sm font-medium text-zinc-900">
            No matching projects
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            Try adjusting your search, environment, branch, or status filter.
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-950"
            >
              Reset filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {visibleEntries.map(({ project, activeRun: run, passRate }) => {
            const cardHref = run
              ? `/runs/${run.id}`
              : `/projects/${encodeURIComponent(project.slug)}`;
            const historyHref = `/projects/${encodeURIComponent(project.slug)}`;

            return (
              <div
                key={project.id}
                className="group relative flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-5 shadow-xs transition-all hover:border-zinc-300 hover:shadow-sm"
              >
                <Link
                  href={cardHref}
                  aria-label={
                    run
                      ? `Open ${run.status === "running" ? "live " : ""}run for ${project.name}`
                      : `Open ${project.name}`
                  }
                  className="absolute inset-0 z-0 rounded-xl focus:outline-none focus:ring-2 focus:ring-zinc-950/15"
                />

                <div className="pointer-events-none">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h2
                        title={project.name}
                        className="line-clamp-2 break-words text-base font-semibold leading-snug text-zinc-950 group-hover:underline"
                      >
                        {project.name}
                      </h2>
                      <p className="mt-0.5 truncate font-mono text-xs text-zinc-500">
                        {project.slug}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {run ? (
                        <StatusBadge status={run.status} compact />
                      ) : (
                        <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[11px] font-medium text-zinc-500">
                          No runs
                        </span>
                      )}
                    </div>
                  </div>

                  {run ? (
                    <>
                      <div className="mt-5 flex items-baseline justify-between">
                        <div>
                          <div className="tabular-nums text-3xl font-semibold tracking-tight text-zinc-950">
                            {passRate}%
                          </div>
                          <div className="mt-0.5 text-xs text-zinc-500">
                            Pass rate ({run.passed + run.flaky}/{run.total})
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="tabular-nums font-mono text-sm font-semibold text-amber-700">
                            {run.flaky}
                          </div>
                          <div className="text-xs text-zinc-500">Flaky</div>
                        </div>
                      </div>

                      <div className="mt-3 space-y-1.5">
                        <PassRateBar
                          total={run.total}
                          passed={run.passed}
                          flaky={run.flaky}
                          failed={run.failed}
                          skipped={run.skipped}
                        />
                        <p className="tabular-nums text-[11px] text-zinc-500">
                          {buildBreakdown(run)}
                        </p>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                        <span className="inline-flex items-center gap-1 rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[11px] text-zinc-700">
                          <Layers className="h-3 w-3" />
                          {run.env}
                        </span>
                        <span className="inline-flex max-w-[160px] items-center gap-1 truncate font-mono text-[11px]">
                          <GitBranch className="h-3 w-3 shrink-0" />
                          <span className="truncate">{run.branch}</span>
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="mt-6 rounded-lg border border-dashed border-zinc-200 bg-zinc-50 px-3 py-5 text-center text-xs text-zinc-500">
                      Waiting for first report upload
                    </div>
                  )}
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-zinc-100 pt-3 text-xs text-zinc-500">
                  {run ? (
                    <div className="pointer-events-none flex items-center gap-3">
                      <span className="tabular-nums inline-flex items-center gap-1 font-mono">
                        <Clock className="h-3.5 w-3.5" />
                        {formatDuration(run.duration_ms)}
                      </span>
                      <span>{formatRelativeTime(run.started_at)}</span>
                    </div>
                  ) : (
                    <span className="pointer-events-none">—</span>
                  )}

                  <div className="flex items-center gap-1.5">
                    {run && (
                      <Link
                        href={historyHref}
                        className="relative z-10 rounded px-1.5 py-0.5 text-[11px] font-medium text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
                      >
                        History
                      </Link>
                    )}
                    {isAdmin && (
                      <DeleteProjectButton
                        slug={project.slug}
                        name={project.name}
                        variant="icon"
                        onDeleted={handleProjectDeleted}
                      />
                    )}
                    <ArrowRight className="pointer-events-none h-3.5 w-3.5 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-950" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
