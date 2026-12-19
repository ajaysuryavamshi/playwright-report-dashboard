export type RunStatus = "running" | "passed" | "failed" | "aborted";
export type TestStatus = "passed" | "failed" | "flaky" | "skipped";

export interface ProjectRow {
  id: string;
  slug: string;
  name: string;
  created_at: string;
}

export interface RunRow {
  id: string;
  project_id: string;
  env: string;
  branch: string;
  status: RunStatus;
  total: number;
  passed: number;
  failed: number;
  flaky: number;
  skipped: number;
  duration_ms: number;
  started_at: string;
}

export interface TestResultRow {
  id: string;
  run_id: string;
  spec_file: string;
  test_title: string;
  browser: string;
  status: TestStatus;
  retry_count: number;
  duration_ms: number;
  error_message: string | null;
  stack_trace: string | null;
}

export interface ProjectWithLatestRun extends ProjectRow {
  latest_run: RunRow | null;
}

export interface ProjectOverviewData {
  projects: ProjectWithLatestRun[];
  runs: RunRow[];
  envs: string[];
  branches: string[];
}

export interface RunWithDetails extends RunRow {
  project: ProjectRow | null;
  test_results: TestResultRow[];
}

export interface DataResult<T> {
  configured: boolean;
  data: T;
  error?: string;
}
