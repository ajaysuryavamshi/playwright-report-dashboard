"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  FileCode2,
  Filter,
  RotateCw,
  Search,
  Terminal,
  X,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { formatDuration } from "@/lib/format";
import type { TestResultRow, TestStatus } from "@/lib/types";

interface RunResultsClientProps {
  results: TestResultRow[];
}

type StatusFilter = "all" | TestStatus;

interface FailureGroup {
  key: string;
  message: string;
  tests: TestResultRow[];
}

function getNormalizedErrorKey(errorMessage: string | null): string {
  if (!errorMessage) return "Unknown error";
  const firstLine = errorMessage
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  return firstLine || "Unknown error";
}

export function RunResultsClient({ results }: RunResultsClientProps) {
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [browserFilter, setBrowserFilter] = useState<string>("all");
  const [errorGroupFilter, setErrorGroupFilter] = useState<string | null>(null);
  const [groupedFailuresOpen, setGroupedFailuresOpen] = useState(true);
  const [selectedTest, setSelectedTest] = useState<TestResultRow | null>(null);
  const [copiedField, setCopiedField] = useState<"message" | "stack" | null>(
    null
  );

  const counts = useMemo(() => {
    const map: Record<StatusFilter, number> = {
      all: results.length,
      failed: 0,
      flaky: 0,
      passed: 0,
      skipped: 0,
    };
    for (const r of results) {
      map[r.status] += 1;
    }
    return map;
  }, [results]);

  const browsers = useMemo(() => {
    const set = new Set<string>();
    for (const r of results) {
      if (r.browser) set.add(r.browser);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [results]);

  const failureGroups = useMemo<FailureGroup[]>(() => {
    const map = new Map<string, TestResultRow[]>();
    for (const row of results) {
      if (row.status !== "failed") continue;
      const key = getNormalizedErrorKey(row.error_message);
      const list = map.get(key);
      if (list) list.push(row);
      else map.set(key, [row]);
    }

    return Array.from(map.entries())
      .map(([key, tests]) => ({ key, message: key, tests }))
      .sort((a, b) => {
        if (b.tests.length !== a.tests.length) {
          return b.tests.length - a.tests.length;
        }
        return a.message.localeCompare(b.message);
      });
  }, [results]);

  const filtered = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    return results.filter((row) => {
      if (statusFilter !== "all" && row.status !== statusFilter) {
        return false;
      }
      if (browserFilter !== "all" && row.browser !== browserFilter) {
        return false;
      }
      if (errorGroupFilter !== null) {
        if (row.status !== "failed") return false;
        if (getNormalizedErrorKey(row.error_message) !== errorGroupFilter) {
          return false;
        }
      }
      if (!trimmed) return true;
      return (
        row.test_title.toLowerCase().includes(trimmed) ||
        row.spec_file.toLowerCase().includes(trimmed) ||
        row.browser.toLowerCase().includes(trimmed) ||
        (row.error_message?.toLowerCase().includes(trimmed) ?? false)
      );
    });
  }, [results, query, statusFilter, browserFilter, errorGroupFilter]);

  const filteredFailedTests = useMemo(
    () => filtered.filter((row) => row.status === "failed"),
    [filtered]
  );

  const selectedFailedIndex = useMemo(() => {
    if (!selectedTest || selectedTest.status !== "failed") return -1;
    return filteredFailedTests.findIndex((row) => row.id === selectedTest.id);
  }, [selectedTest, filteredFailedTests]);

  const canNavigateFailures =
    selectedFailedIndex !== -1 && filteredFailedTests.length > 1;

  useEffect(() => {
    if (!selectedTest) return;

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if (event.key === "Escape") {
        setSelectedTest(null);
        return;
      }

      if (isEditable || !canNavigateFailures) return;

      if (event.key === "ArrowLeft") {
        event.preventDefault();
        const prevIndex =
          (selectedFailedIndex - 1 + filteredFailedTests.length) %
          filteredFailedTests.length;
        setCopiedField(null);
        setSelectedTest(filteredFailedTests[prevIndex]);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        const nextIndex =
          (selectedFailedIndex + 1) % filteredFailedTests.length;
        setCopiedField(null);
        setSelectedTest(filteredFailedTests[nextIndex]);
      }
    };

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [
    selectedTest,
    canNavigateFailures,
    selectedFailedIndex,
    filteredFailedTests,
  ]);

  function goToPrevFailure() {
    if (!canNavigateFailures) return;
    const prevIndex =
      (selectedFailedIndex - 1 + filteredFailedTests.length) %
      filteredFailedTests.length;
    setCopiedField(null);
    setSelectedTest(filteredFailedTests[prevIndex]);
  }

  function goToNextFailure() {
    if (!canNavigateFailures) return;
    const nextIndex = (selectedFailedIndex + 1) % filteredFailedTests.length;
    setCopiedField(null);
    setSelectedTest(filteredFailedTests[nextIndex]);
  }

  function toggleErrorGroupFilter(groupKey: string) {
    if (errorGroupFilter === groupKey) {
      setErrorGroupFilter(null);
      return;
    }
    setErrorGroupFilter(groupKey);
    if (statusFilter !== "all" && statusFilter !== "failed") {
      setStatusFilter("failed");
    }
  }

  async function copyText(text: string, field: "message" | "stack") {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
      window.setTimeout(() => setCopiedField(null), 1600);
    } catch {
      // Clipboard may be unavailable in insecure contexts.
    }
  }

  const filterTabs: Array<{ key: StatusFilter; label: string }> = [
    { key: "all", label: "All" },
    { key: "failed", label: "Failed" },
    { key: "flaky", label: "Flaky" },
    { key: "passed", label: "Passed" },
    { key: "skipped", label: "Skipped" },
  ];

  return (
    <div className="space-y-4">
      {/* Collapsible Grouped Failures Panel */}
      {failureGroups.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-rose-200/80 bg-white shadow-xs">
          <button
            type="button"
            onClick={() => setGroupedFailuresOpen((prev) => !prev)}
            aria-expanded={groupedFailuresOpen}
            className="flex w-full items-center justify-between gap-3 bg-rose-50/50 px-4 py-3 text-left transition-colors hover:bg-rose-50"
          >
            <div className="flex flex-wrap items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              <span className="text-sm font-semibold text-zinc-950">
                Grouped Failures
              </span>
              <span className="tabular-nums rounded-full border border-rose-200 bg-white px-2 py-0.5 text-[11px] font-medium text-rose-700">
                {failureGroups.length} unique error
                {failureGroups.length === 1 ? "" : "s"} · {counts.failed} test
                {counts.failed === 1 ? "" : "s"}
              </span>
            </div>
            {groupedFailuresOpen ? (
              <ChevronUp className="h-4 w-4 text-zinc-500" />
            ) : (
              <ChevronDown className="h-4 w-4 text-zinc-500" />
            )}
          </button>

          {groupedFailuresOpen && (
            <ul className="divide-y divide-zinc-100 border-t border-rose-100">
              {failureGroups.map((group) => {
                const isActive = errorGroupFilter === group.key;
                return (
                  <li
                    key={group.key}
                    className={`flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between ${
                      isActive ? "bg-rose-50/60" : "bg-white"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p
                        title={group.message}
                        className="break-words font-mono text-xs leading-relaxed text-zinc-800"
                      >
                        {group.message}
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-500">
                        <span className="tabular-nums font-semibold text-rose-700">
                          {group.tests.length}
                        </span>{" "}
                        affected test{group.tests.length === 1 ? "" : "s"}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleErrorGroupFilter(group.key)}
                      className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        isActive
                          ? "border-rose-700 bg-rose-600 text-white hover:bg-rose-700"
                          : "border-zinc-200 bg-white text-zinc-700 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                      }`}
                    >
                      {isActive ? (
                        <>
                          <X className="h-3.5 w-3.5" />
                          Clear filter
                        </>
                      ) : (
                        <>
                          <Filter className="h-3.5 w-3.5" />
                          Filter tests
                        </>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Search + Status Pills + Browser Filter Chips */}
      <div className="space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search tests, spec files, browsers, errors..."
              aria-label="Search test results"
              className="h-9 w-full rounded-lg border border-zinc-200 bg-white pr-3 pl-9 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-400 focus:ring-2 focus:ring-zinc-950/5 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Status Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {filterTabs.map((tab) => {
                const active = statusFilter === tab.key;
                const count = counts[tab.key];
                return (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => {
                      setStatusFilter(tab.key);
                      if (tab.key !== "all" && tab.key !== "failed") {
                        setErrorGroupFilter(null);
                      }
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "border-zinc-950 bg-zinc-950 text-white"
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`tabular-nums rounded px-1 text-[10px] ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-zinc-100 text-zinc-600"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {browsers.length > 0 && (
              <>
                <span
                  className="hidden h-5 w-px bg-zinc-200 sm:inline-block"
                  aria-hidden="true"
                />
                {/* Browser Filter Chips */}
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label="Filter by browser"
                >
                  <button
                    type="button"
                    onClick={() => setBrowserFilter("all")}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition-colors ${
                      browserFilter === "all"
                        ? "border-zinc-800 bg-zinc-100 text-zinc-950"
                        : "border-zinc-200 bg-white text-zinc-500 hover:border-zinc-300 hover:text-zinc-900"
                    }`}
                  >
                    All Browsers
                  </button>
                  {browsers.map((browser) => {
                    const active = browserFilter === browser;
                    return (
                      <button
                        key={browser}
                        type="button"
                        onClick={() =>
                          setBrowserFilter((prev) =>
                            prev === browser ? "all" : browser
                          )
                        }
                        className={`rounded-full border px-2.5 py-1 font-mono text-xs transition-colors ${
                          active
                            ? "border-zinc-800 bg-zinc-100 font-medium text-zinc-950"
                            : "border-zinc-200 bg-white text-zinc-500 hover:border-zinc-300 hover:text-zinc-900"
                        }`}
                      >
                        {browser}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>

        {errorGroupFilter !== null && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-2 text-xs text-rose-900">
            <div className="min-w-0 flex-1 truncate">
              <span className="font-medium">Filtered by error: </span>
              <span className="font-mono">{errorGroupFilter}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorGroupFilter(null)}
              className="inline-flex shrink-0 items-center gap-1 rounded px-1.5 py-0.5 font-medium text-rose-700 hover:bg-rose-100"
            >
              <X className="h-3 w-3" />
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Test Results Table */}
      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-200 text-left text-sm">
            <thead className="bg-zinc-50/80 text-xs font-medium text-zinc-500">
              <tr>
                <th className="w-28 px-4 py-3">Status</th>
                <th className="px-4 py-3">Test</th>
                <th className="px-4 py-3">Browser</th>
                <th className="w-24 px-4 py-3 text-right">Retries</th>
                <th className="w-24 px-4 py-3 text-right">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {filtered.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-10 text-center text-sm text-zinc-500"
                  >
                    {results.length === 0
                      ? "No test results were recorded for this run."
                      : "No tests match the current search or filter."}
                  </td>
                </tr>
              ) : (
                filtered.map((test) => {
                  const hasError = Boolean(
                    test.error_message || test.stack_trace
                  );
                  return (
                    <tr
                      key={test.id}
                      onClick={() => {
                        setCopiedField(null);
                        setSelectedTest(test);
                      }}
                      className="group cursor-pointer transition-colors hover:bg-zinc-50"
                    >
                      <td className="px-4 py-3 align-top">
                        <StatusBadge status={test.status} compact />
                      </td>
                      <td className="px-4 py-3 align-top">
                        <div className="font-medium text-zinc-950">
                          {test.test_title}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <FileCode2 className="h-3 w-3 shrink-0" />
                            {test.spec_file}
                          </span>
                          {hasError && (
                            <span className="inline-flex items-center gap-1 rounded bg-rose-50 px-1.5 py-0.5 font-medium text-rose-700">
                              <Terminal className="h-3 w-3" />
                              View error
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 align-top">
                        <span className="inline-flex rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-xs text-zinc-700">
                          {test.browser}
                        </span>
                      </td>
                      <td className="tabular-nums px-4 py-3 text-right align-top font-mono text-xs text-zinc-600">
                        {test.retry_count > 0 ? (
                          <span className="inline-flex items-center gap-1 text-amber-700">
                            <RotateCw className="h-3 w-3" />
                            {test.retry_count}
                          </span>
                        ) : (
                          "0"
                        )}
                      </td>
                      <td className="tabular-nums px-4 py-3 text-right align-top font-mono text-xs text-zinc-600">
                        {formatDuration(test.duration_ms)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <p className="text-xs text-zinc-500">
        Showing {filtered.length} of {results.length} test
        {results.length === 1 ? "" : "s"}. Click any row to inspect details and stack trace.
      </p>

      {/* Stack Trace Drawer */}
      {selectedTest && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Test result details"
        >
          <button
            type="button"
            aria-label="Close drawer"
            onClick={() => setSelectedTest(null)}
            className="fixed inset-0 bg-zinc-950/35 backdrop-blur-[1px] transition-opacity"
          />

          <aside className="relative z-10 flex h-full w-full max-w-2xl flex-col border-l border-zinc-200 bg-white shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-zinc-200 px-6 py-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusBadge status={selectedTest.status} compact />
                  <span className="rounded border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-mono text-[11px] text-zinc-700">
                    {selectedTest.browser}
                  </span>
                </div>
                <h2 className="mt-2 break-words text-base font-semibold leading-snug text-zinc-950">
                  {selectedTest.test_title}
                </h2>
                <p className="mt-1 flex items-center gap-1.5 font-mono text-xs text-zinc-500">
                  <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{selectedTest.spec_file}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedTest(null)}
                aria-label="Close details drawer"
                className="rounded-lg border border-zinc-200 p-1.5 text-zinc-500 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {selectedFailedIndex !== -1 && (
              <div className="flex items-center justify-between gap-3 border-b border-zinc-100 bg-zinc-50/80 px-6 py-2.5">
                <span className="tabular-nums text-xs text-zinc-600">
                  Failure{" "}
                  <strong className="font-semibold text-zinc-950">
                    {selectedFailedIndex + 1}
                  </strong>{" "}
                  of{" "}
                  <strong className="font-semibold text-zinc-950">
                    {filteredFailedTests.length}
                  </strong>
                  <span className="ml-2 hidden text-zinc-400 sm:inline">
                    (use ← / → keys)
                  </span>
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!canNavigateFailures}
                    onClick={goToPrevFailure}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={!canNavigateFailures}
                    onClick={goToNextFailure}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}

            <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Duration
                  </div>
                  <div className="tabular-nums mt-0.5 font-mono text-sm font-semibold text-zinc-950">
                    {formatDuration(selectedTest.duration_ms)}
                  </div>
                </div>
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Retries
                  </div>
                  <div className="tabular-nums mt-0.5 font-mono text-sm font-semibold text-zinc-950">
                    {selectedTest.retry_count}
                  </div>
                </div>
                <div className="col-span-2 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2.5 sm:col-span-1">
                  <div className="text-[11px] font-medium text-zinc-500">
                    Browser
                  </div>
                  <div className="mt-0.5 truncate font-mono text-sm font-semibold text-zinc-950">
                    {selectedTest.browser}
                  </div>
                </div>
              </div>

              {selectedTest.error_message ? (
                <section>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-rose-700">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Error Message
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(selectedTest.error_message ?? "", "message")
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950"
                    >
                      {copiedField === "message" ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-rose-200 bg-rose-50/70 p-4 font-mono text-xs leading-relaxed text-rose-950">
                    {selectedTest.error_message}
                  </pre>
                </section>
              ) : null}

              {selectedTest.stack_trace ? (
                <section>
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-600">
                      <Terminal className="h-3.5 w-3.5" />
                      Stack Trace
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        copyText(selectedTest.stack_trace ?? "", "stack")
                      }
                      className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-950"
                    >
                      {copiedField === "stack" ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                  <pre className="overflow-x-auto whitespace-pre rounded-lg border border-zinc-800 bg-zinc-950 p-4 font-mono text-xs leading-relaxed text-zinc-100">
                    {selectedTest.stack_trace}
                  </pre>
                </section>
              ) : null}

              {!selectedTest.error_message && !selectedTest.stack_trace && (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-8 text-center text-sm text-zinc-500">
                  No error or stack trace recorded for this test.
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
