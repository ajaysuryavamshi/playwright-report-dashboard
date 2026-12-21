import type { SupabaseClient } from "@supabase/supabase-js";

export interface TestResultInsertRow {
  run_id: string;
  spec_file: string;
  test_title: string;
  browser: string;
  status: "passed" | "failed" | "flaky" | "skipped";
  retry_count: number;
  duration_ms: number;
  error_message: string | null;
  stack_trace: string | null;
  shard_index?: number | null;
  metadata?: Record<string, unknown>;
  worker_index?: number | null;
  started_at?: string | null;
  api_logs?: unknown[];
}

export interface RunCounters {
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
}

const STATUS_PRIORITY: Record<TestResultInsertRow["status"], number> = {
  failed: 0,
  skipped: 1,
  passed: 2,
  flaky: 3,
};

function makeDedupKey(specFile: string, testTitle: string, browser: string): string {
  return `${specFile}\0${testTitle}\0${browser}`;
}

function shouldReplace(
  existing: { retry_count: number; status: TestResultInsertRow["status"] },
  incoming: { retry_count: number; status: TestResultInsertRow["status"] }
): boolean {
  if (incoming.retry_count !== existing.retry_count) {
    return incoming.retry_count > existing.retry_count;
  }
  return (STATUS_PRIORITY[incoming.status] ?? 0) >= (STATUS_PRIORITY[existing.status] ?? 0);
}

/**
 * Inserts test results while deduplicating retries for the same
 * (run_id, spec_file, test_title, browser). Higher retry_count wins (e.g. a
 * flaky retry=1 replaces an earlier failed retry=0), and stale lower retries
 * arriving out of order are ignored.
 */
export async function upsertTestResultsByRetry(
  supabase: SupabaseClient,
  runId: string,
  incomingRows: TestResultInsertRow[]
): Promise<{
  insertedIds: string[];
  insertedCount: number;
  counts: RunCounters;
  error?: string;
}> {
  // 1. Fold duplicates within the incoming batch itself.
  const dedupedBatch = new Map<string, TestResultInsertRow>();
  for (const row of incomingRows) {
    const key = makeDedupKey(row.spec_file, row.test_title, row.browser);
    const current = dedupedBatch.get(key);
    if (!current || shouldReplace(current, row)) {
      dedupedBatch.set(key, row);
    }
  }

  // 2. Compare against existing rows for this run so retries replace earlier attempts.
  const { data: existingRows, error: lookupError } = await supabase
    .from("test_results")
    .select("id, spec_file, test_title, browser, retry_count, status")
    .eq("run_id", runId);

  if (lookupError) {
    return {
      insertedIds: [],
      insertedCount: 0,
      counts: { passed: 0, failed: 0, flaky: 0, skipped: 0 },
      error: lookupError.message,
    };
  }

  const existingByKey = new Map<
    string,
    Array<{
      id: string;
      retry_count: number;
      status: TestResultInsertRow["status"];
    }>
  >();

  for (const row of existingRows ?? []) {
    const key = makeDedupKey(
      row.spec_file as string,
      row.test_title as string,
      row.browser as string
    );
    const list = existingByKey.get(key) ?? [];
    list.push({
      id: row.id as string,
      retry_count: (row.retry_count as number) ?? 0,
      status: row.status as TestResultInsertRow["status"],
    });
    existingByKey.set(key, list);
  }

  const rowsToInsert: TestResultInsertRow[] = [];
  const idsToDelete: string[] = [];

  for (const [key, candidate] of dedupedBatch.entries()) {
    const existingList = existingByKey.get(key);
    if (!existingList || existingList.length === 0) {
      rowsToInsert.push(candidate);
      continue;
    }

    // Find the best existing attempt for this test.
    let bestExisting = existingList[0];
    for (let i = 1; i < existingList.length; i++) {
      if (shouldReplace(bestExisting, existingList[i])) {
        bestExisting = existingList[i];
      }
    }

    if (shouldReplace(bestExisting, candidate)) {
      for (const existing of existingList) {
        idsToDelete.push(existing.id);
      }
      rowsToInsert.push(candidate);
    }
  }

  let insertedIds: string[] = [];
  if (rowsToInsert.length > 0) {
    const { data: inserted, error: insertError } = await supabase
      .from("test_results")
      .insert(rowsToInsert)
      .select("id");

    if (insertError) {
      return {
        insertedIds: [],
        insertedCount: 0,
        counts: { passed: 0, failed: 0, flaky: 0, skipped: 0 },
        error: `Failed to insert test results: ${insertError.message}`,
      };
    }

    insertedIds = (inserted ?? []).map((r) => r.id as string);
  }

  // Delete superseded rows after inserting the replacement so data isn't lost on insert failure.
  if (idsToDelete.length > 0) {
    const { error: deleteError } = await supabase
      .from("test_results")
      .delete()
      .in("id", idsToDelete);

    if (deleteError) {
      return {
        insertedIds,
        insertedCount: rowsToInsert.length,
        counts: { passed: 0, failed: 0, flaky: 0, skipped: 0 },
        error: `Failed to clean up superseded test results: ${deleteError.message}`,
      };
    }
  }

  const countsResult = await recomputeRunCounters(supabase, runId);
  return {
    insertedIds,
    insertedCount: rowsToInsert.length,
    counts: countsResult.counts,
    error: countsResult.error,
  };
}

/**
 * Recomputes exact passed/failed/flaky/skipped counters directly from test_results
 * and persists them on the runs row.
 */
export async function recomputeRunCounters(
  supabase: SupabaseClient,
  runId: string
): Promise<{ counts: RunCounters; error?: string }> {
  const { data: allStatuses, error: countError } = await supabase
    .from("test_results")
    .select("status")
    .eq("run_id", runId);

  if (countError) {
    return {
      counts: { passed: 0, failed: 0, flaky: 0, skipped: 0 },
      error: countError.message,
    };
  }

  const counts: RunCounters = { passed: 0, failed: 0, flaky: 0, skipped: 0 };
  for (const row of allStatuses ?? []) {
    if (row.status === "passed") counts.passed += 1;
    else if (row.status === "failed") counts.failed += 1;
    else if (row.status === "flaky") counts.flaky += 1;
    else counts.skipped += 1;
  }

  const { error: updateError } = await supabase
    .from("runs")
    .update(counts)
    .eq("id", runId);

  if (updateError) {
    return { counts, error: updateError.message };
  }

  return { counts };
}
