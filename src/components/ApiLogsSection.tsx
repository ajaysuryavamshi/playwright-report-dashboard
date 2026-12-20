"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight, Copy, Globe } from "lucide-react";
import { redactSecrets } from "@/lib/redact";
import type { ApiLogEntry } from "@/lib/types";

interface ApiLogsSectionProps {
  logs: ApiLogEntry[];
}

function getMethodClasses(method: string): string {
  switch (method.trim().toUpperCase()) {
    case "GET":
      return "border-sky-200 bg-sky-50 text-sky-700";
    case "POST":
      return "border-emerald-200 bg-emerald-50 text-emerald-700";
    case "PUT":
    case "PATCH":
      return "border-amber-200 bg-amber-50 text-amber-700";
    case "DELETE":
      return "border-rose-200 bg-rose-50 text-rose-700";
    default:
      return "border-zinc-200 bg-zinc-100 text-zinc-700";
  }
}

function getStatusClasses(status?: number | null): string {
  if (typeof status !== "number" || status <= 0) {
    return "border-zinc-200 bg-zinc-100 text-zinc-600";
  }
  if (status >= 200 && status < 300) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (status >= 300 && status < 400) {
    return "border-sky-200 bg-sky-50 text-sky-700";
  }
  if (status >= 400 && status < 500) {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  if (status >= 500) {
    return "border-rose-200 bg-rose-50 text-rose-700";
  }
  return "border-zinc-200 bg-zinc-100 text-zinc-600";
}

function getDisplayUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.pathname}${parsed.search}` || url;
  } catch {
    return url;
  }
}

function formatJsonValue(value: unknown): string {
  if (typeof value === "string") {
    try {
      return JSON.stringify(JSON.parse(value), null, 2);
    } catch {
      return value;
    }
  }
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

function hasHeaderEntries(headers?: Record<string, unknown>): boolean {
  return Boolean(headers && Object.keys(headers).length > 0);
}

function hasBodyValue(body: unknown): boolean {
  if (body === undefined || body === null) return false;
  if (typeof body === "string") return body.length > 0;
  return true;
}

function escapeShellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, "'\\''")}'`;
}

export function buildCurlCommand(entry: ApiLogEntry): string {
  const safe = redactSecrets(entry);
  const method = (safe.method || "GET").trim().toUpperCase();
  const lines: string[] = [
    `curl -X ${escapeShellSingleQuote(method)} ${escapeShellSingleQuote(safe.url)}`,
  ];

  if (safe.requestHeaders) {
    for (const [rawKey, rawValue] of Object.entries(safe.requestHeaders)) {
      const key = rawKey.trim();
      if (!key || key.startsWith(":")) continue;
      if (key.toLowerCase() === "content-length") continue;
      if (/[\r\n]/.test(key)) continue;
      const value =
        typeof rawValue === "string" ? rawValue : JSON.stringify(rawValue);
      if (value === undefined || /[\r\n]/.test(value)) continue;
      lines.push(`  -H ${escapeShellSingleQuote(`${key}: ${value}`)}`);
    }
  }

  if (hasBodyValue(safe.requestBody)) {
    const bodyString =
      typeof safe.requestBody === "string"
        ? safe.requestBody
        : JSON.stringify(safe.requestBody);
    if (bodyString !== undefined) {
      lines.push(`  --data-raw ${escapeShellSingleQuote(bodyString)}`);
    }
  }

  return lines.join(" \\\n");
}

function PayloadBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <div>
      <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
        {label}
      </div>
      <pre className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-md border border-zinc-200 bg-zinc-50 p-2.5 font-mono text-[11px] leading-relaxed text-zinc-800">
        {formatJsonValue(value)}
      </pre>
    </div>
  );
}

export function ApiLogsSection({ logs }: ApiLogsSectionProps) {
  const [expandedIndices, setExpandedIndices] = useState<Set<number>>(
    () => new Set()
  );
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  if (!logs || logs.length === 0) {
    return null;
  }

  function toggleRow(index: number) {
    setExpandedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  async function copyCurl(entry: ApiLogEntry, index: number) {
    try {
      await navigator.clipboard.writeText(buildCurlCommand(entry));
      setCopiedIndex(index);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedIndex(null);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      // Clipboard may be unavailable in insecure contexts.
    }
  }

  return (
    <section aria-label="API logs">
      <div className="mb-2 flex items-center justify-between">
        <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-zinc-600">
          <Globe className="h-3.5 w-3.5" />
          API Logs ({logs.length})
        </h3>
        <span className="text-[11px] text-zinc-400">Secrets masked</span>
      </div>

      <div className="divide-y divide-zinc-200 overflow-hidden rounded-lg border border-zinc-200 bg-white">
        {logs.map((entry, index) => {
          const isExpanded = expandedIndices.has(index);
          const method = (entry.method || "GET").toUpperCase();
          const hasStatus = typeof entry.status === "number" && entry.status > 0;
          const displayUrl = getDisplayUrl(entry.url);
          const showReqHeaders = hasHeaderEntries(entry.requestHeaders);
          const showReqBody = hasBodyValue(entry.requestBody);
          const showResHeaders = hasHeaderEntries(entry.responseHeaders);
          const showResBody = hasBodyValue(entry.responseBody);
          const hasDetails =
            showReqHeaders || showReqBody || showResHeaders || showResBody;

          return (
            <div key={`${method}-${entry.url}-${index}`}>
              <button
                type="button"
                onClick={() => toggleRow(index)}
                aria-expanded={isExpanded}
                className="flex w-full items-center gap-2 px-3 py-2.5 text-left transition-colors hover:bg-zinc-50"
              >
                {isExpanded ? (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                )}
                <span
                  className={`inline-flex w-14 shrink-0 items-center justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${getMethodClasses(
                    method
                  )}`}
                >
                  {method}
                </span>
                <span
                  className={`tabular-nums inline-flex w-10 shrink-0 items-center justify-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${getStatusClasses(
                    entry.status
                  )}`}
                >
                  {hasStatus ? entry.status : "ERR"}
                </span>
                <span
                  title={entry.url}
                  className="min-w-0 flex-1 truncate font-mono text-xs text-zinc-800"
                >
                  {displayUrl}
                </span>
                {typeof entry.durationMs === "number" && (
                  <span className="tabular-nums shrink-0 font-mono text-[11px] text-zinc-500">
                    {entry.durationMs}ms
                  </span>
                )}
              </button>

              {isExpanded && (
                <div className="space-y-3 border-t border-zinc-100 bg-zinc-50/40 px-3 py-3">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <p className="min-w-0 flex-1 break-all font-mono text-[11px] text-zinc-600">
                      {entry.url}
                    </p>
                    <button
                      type="button"
                      onClick={() => copyCurl(entry, index)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-1 text-[11px] font-medium text-zinc-700 shadow-xs transition-colors hover:bg-zinc-100 hover:text-zinc-950"
                    >
                      {copiedIndex === index ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-600" />
                          <span className="text-emerald-700">Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3 text-zinc-500" />
                          Copy cURL
                        </>
                      )}
                    </button>
                  </div>

                  {showReqHeaders && (
                    <PayloadBlock
                      label="Request Headers"
                      value={entry.requestHeaders}
                    />
                  )}
                  {showReqBody && (
                    <PayloadBlock label="Request Body" value={entry.requestBody} />
                  )}
                  {showResHeaders && (
                    <PayloadBlock
                      label="Response Headers"
                      value={entry.responseHeaders}
                    />
                  )}
                  {showResBody && (
                    <PayloadBlock
                      label="Response Body"
                      value={entry.responseBody}
                    />
                  )}
                  {!hasDetails && (
                    <p className="text-xs text-zinc-400">
                      No headers or body captured for this request.
                    </p>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
