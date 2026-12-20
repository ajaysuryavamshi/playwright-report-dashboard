"use client";

import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Clock, Gauge, Layers } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDuration } from "@/lib/format";
import type { TestResultRow, TestStatus } from "@/lib/types";

interface PerformanceInsightsProps {
  results: TestResultRow[];
  onSelectTest: (test: TestResultRow) => void;
}

interface TimelineEntry {
  test: TestResultRow;
  startMs: number;
  durationMs: number;
}

interface WorkerLane {
  workerIndex: number;
  entries: TimelineEntry[];
}

const STATUS_BAR_CLASSES: Record<TestStatus, string> = {
  passed: "bg-emerald-500/80",
  failed: "bg-rose-500/80",
  flaky: "bg-amber-400/90",
  skipped: "bg-slate-400/70",
};

const STATUS_BLOCK_CLASSES: Record<TestStatus, string> = {
  passed: "bg-emerald-500 hover:bg-emerald-600 focus-visible:ring-emerald-500",
  failed: "bg-rose-500 hover:bg-rose-600 focus-visible:ring-rose-500",
  flaky: "bg-amber-400 hover:bg-amber-500 focus-visible:ring-amber-500",
  skipped: "bg-slate-400 hover:bg-slate-500 focus-visible:ring-slate-500",
};

const STATUS_LABELS: Record<TestStatus, string> = {
  passed: "Passed",
  failed: "Failed",
  flaky: "Flaky",
  skipped: "Skipped",
};

export function PerformanceInsights({
  results,
  onSelectTest,
}: PerformanceInsightsProps) {
  const [open, setOpen] = useState(false);
  const [hoveredTest, setHoveredTest] = useState<TestResultRow | null>(null);

  const slowestTests = useMemo(() => {
    return [...results]
      .sort((a, b) => {
        if (b.duration_ms !== a.duration_ms) {
          return b.duration_ms - a.duration_ms;
        }
        return a.test_title.localeCompare(b.test_title);
      })
      .slice(0, 10);
  }, [results]);

  const maxDurationMs = useMemo(
    () => Math.max(slowestTests[0]?.duration_ms ?? 0, 1),
    [slowestTests]
  );

  const timeline = useMemo(() => {
    const validEntries: TimelineEntry[] = [];
    for (const test of results) {
      if (
        test.worker_index === null ||
        test.worker_index === undefined ||
        !test.started_at
      ) {
        continue;
      }
      const startMs = Date.parse(test.started_at);
      if (!Number.isFinite(startMs)) continue;
      validEntries.push({
        test,
        startMs,
        durationMs: Math.max(test.duration_ms, 0),
      });
    }

    if (validEntries.length === 0) {
      return null;
    }

    let runStartMs = validEntries[0].startMs;
    let runEndMs = validEntries[0].startMs + validEntries[0].durationMs;
    const laneMap = new Map<number, TimelineEntry[]>();

    for (const entry of validEntries) {
      const workerIndex = entry.test.worker_index as number;
      if (entry.startMs < runStartMs) runStartMs = entry.startMs;
      const entryEndMs = entry.startMs + entry.durationMs;
      if (entryEndMs > runEndMs) runEndMs = entryEndMs;

      const list = laneMap.get(workerIndex);
      if (list) list.push(entry);
      else laneMap.set(workerIndex, [entry]);
    }

    const lanes: WorkerLane[] = Array.from(laneMap.entries())
      .sort(([a], [b]) => a - b)
      .map(([workerIndex, entries]) => ({
        workerIndex,
        entries: entries.sort((a, b) => a.startMs - b.startMs),
      }));

    return {
      lanes,
      runStartMs,
      totalSpanMs: Math.max(runEndMs - runStartMs, 1),
      midpointMs: Math.max(runEndMs - runStartMs, 0) / 2,
      displaySpanMs: Math.max(runEndMs - runStartMs, 0),
    };
  }, [results]);

  if (results.length === 0) {
    return null;
  }

  return (
    <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 bg-zinc-50/60 px-4 py-3 text-left transition-colors hover:bg-zinc-50"
      >
        <div className="flex flex-wrap items-center gap-2">
          <Gauge className="h-4 w-4 text-zinc-500" />
          <span className="text-sm font-semibold text-zinc-950">
            Performance Insights
          </span>
          {slowestTests[0] && (
            <span className="tabular-nums rounded-full border border-zinc-200 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-600">
              Slowest: {formatDuration(slowestTests[0].duration_ms)}
            </span>
          )}
          {timeline && (
            <span className="tabular-nums rounded-full border border-zinc-200 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-600">
              {timeline.lanes.length} worker
              {timeline.lanes.length === 1 ? "" : "s"}
            </span>
          )}
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-zinc-500" />
        ) : (
          <ChevronDown className="h-4 w-4 text-zinc-500" />
        )}
      </button>

      {open && (
        <div className="divide-y divide-zinc-100 border-t border-zinc-200">
          {/* Slowest Tests */}
          <div className="p-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-600">
                <Clock className="h-3.5 w-3.5 text-zinc-400" />
                Slowest Tests
              </h3>
              <span className="text-[11px] text-zinc-400">
                Top {slowestTests.length} by duration · Click to inspect
              </span>
            </div>

            <ul className="space-y-1.5">
              {slowestTests.map((test, index) => {
                const widthPct = Math.max(
                  (Math.max(test.duration_ms, 0) / maxDurationMs) * 100,
                  test.duration_ms > 0 ? 2 : 0
                );
                return (
                  <li key={test.id}>
                    <button
                      type="button"
                      onClick={() => onSelectTest(test)}
                      className="group flex w-full flex-col gap-1.5 rounded-lg border border-transparent px-2.5 py-2 text-left transition-colors hover:border-zinc-200 hover:bg-zinc-50"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="tabular-nums w-5 shrink-0 font-mono text-[11px] text-zinc-400">
                          {index + 1}.
                        </span>
                        <span
                          title={test.test_title}
                          className="min-w-0 flex-1 truncate text-xs font-medium text-zinc-900 group-hover:text-zinc-950"
                        >
                          {test.test_title}
                        </span>
                        <span className="hidden shrink-0 rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600 sm:inline-flex">
                          {test.browser}
                        </span>
                        <span className="tabular-nums w-14 shrink-0 text-right font-mono text-xs font-medium text-zinc-700">
                          {formatDuration(test.duration_ms)}
                        </span>
                      </div>
                      <div className="ml-7.5 h-1.5 overflow-hidden rounded-full bg-zinc-100">
                        <div
                          className={`h-full rounded-full transition-all ${STATUS_BAR_CLASSES[test.status]}`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>

          {/* Worker Execution Timeline */}
          <div className="p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-600">
                <Layers className="h-3.5 w-3.5 text-zinc-400" />
                Worker Execution Timeline
              </h3>
              {timeline && (
                <div className="flex flex-wrap items-center gap-3 text-[11px] text-zinc-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-emerald-500" />
                    Passed
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-rose-500" />
                    Failed
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-amber-400" />
                    Flaky
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="h-2 w-2 rounded-sm bg-slate-400" />
                    Skipped
                  </span>
                </div>
              )}
            </div>

            {!timeline ? (
              <p className="rounded-lg border border-dashed border-zinc-200 bg-zinc-50/70 px-3 py-4 text-center text-xs text-zinc-500">
                Re-run tests with the updated reporter to capture worker timeline data.
              </p>
            ) : (
              <div className="space-y-3">
                {/* Dynamic hover readout (never clipped by scroll container edges) */}
                <div className="flex min-h-7 flex-wrap items-center gap-2 rounded-lg border border-zinc-100 bg-zinc-50/80 px-3 py-1.5 text-xs">
                  {hoveredTest ? (
                    <>
                      <StatusBadge status={hoveredTest.status} compact />
                      <span className="min-w-0 flex-1 truncate font-medium text-zinc-900">
                        {hoveredTest.test_title}
                      </span>
                      <span className="shrink-0 rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-zinc-600">
                        {hoveredTest.browser}
                      </span>
                      <span className="tabular-nums shrink-0 font-mono text-xs font-medium text-zinc-700">
                        {formatDuration(hoveredTest.duration_ms)}
                      </span>
                    </>
                  ) : (
                    <span className="text-[11px] text-zinc-400">
                      Hover a block to inspect test details · Click any block to open stack trace
                    </span>
                  )}
                </div>

                {/* Swimlanes */}
                <div className="space-y-2">
                  {timeline.lanes.map((lane) => (
                    <div
                      key={lane.workerIndex}
                      className="flex items-center gap-2"
                    >
                      <span className="tabular-nums w-10 shrink-0 text-right font-mono text-[11px] font-medium text-zinc-500">
                        w{lane.workerIndex}
                      </span>
                      <div className="relative h-7 flex-1 overflow-hidden rounded-md border border-zinc-200/80 bg-zinc-50">
                        {/* Subtle midpoint guide */}
                        <div
                          aria-hidden="true"
                          className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-zinc-200/70"
                        />
                        {lane.entries.map((entry) => {
                          const rawLeft =
                            ((entry.startMs - timeline.runStartMs) /
                              timeline.totalSpanMs) *
                            100;
                          const leftPct = Math.max(0, Math.min(rawLeft, 99.5));
                          const widthPct = Math.min(
                            (entry.durationMs / timeline.totalSpanMs) * 100,
                            100 - leftPct
                          );
                          const tooltipText = `${entry.test.test_title} • ${entry.test.browser} • ${STATUS_LABELS[entry.test.status]} • ${formatDuration(entry.test.duration_ms)}`;

                          return (
                            <button
                              key={entry.test.id}
                              type="button"
                              title={tooltipText}
                              aria-label={tooltipText}
                              onClick={() => onSelectTest(entry.test)}
                              onMouseEnter={() => setHoveredTest(entry.test)}
                              onMouseLeave={() =>
                                setHoveredTest((current) =>
                                  current?.id === entry.test.id ? null : current
                                )
                              }
                              onFocus={() => setHoveredTest(entry.test)}
                              onBlur={() =>
                                setHoveredTest((current) =>
                                  current?.id === entry.test.id ? null : current
                                )
                              }
                              style={{
                                left: `${leftPct}%`,
                                width: `${widthPct}%`,
                                minWidth: "4px",
                              }}
                              className={`absolute top-1 bottom-1 cursor-pointer rounded-[3px] border border-white/50 transition-colors focus-visible:z-10 focus-visible:ring-2 focus-visible:outline-none ${STATUS_BLOCK_CLASSES[entry.test.status]}`}
                            />
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Time axis ruler */}
                <div className="flex items-center gap-2">
                  <span className="w-10 shrink-0" aria-hidden="true" />
                  <div className="relative flex-1 border-t border-zinc-200 pt-1">
                    <div className="tabular-nums flex items-center justify-between font-mono text-[10px] text-zinc-400">
                      <span>0s</span>
                      <span>{formatDuration(timeline.midpointMs)}</span>
                      <span>{formatDuration(timeline.displaySpanMs)}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
