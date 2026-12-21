export type RunStatus = "running" | "passed" | "failed" | "aborted";
export type TestStatus = "passed" | "failed" | "flaky" | "skipped";
export type ArtifactKind = "screenshot" | "video" | "trace" | "other";

export interface ApiLogEntry {
  method: string;
  url: string;
  status?: number | null;
  durationMs?: number;
  requestHeaders?: Record<string, unknown>;
  requestBody?: unknown;
  responseHeaders?: Record<string, unknown>;
  responseBody?: unknown;
}

export interface TestMetadata {
  owner?: string;
  priority?: string;
  severity?: string;
  feature?: string;
  story?: string;
  epic?: string;
  issue?: string;
}

export interface ProjectRow {
  id: string;
  slug: string;
  name: string;
  created_at: string;
  jira_base_url?: string | null;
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
  commit_sha?: string | null;
  triggered_by?: string | null;
  ci_run_url?: string | null;
  allure_report_url?: string | null;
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
  metadata?: TestMetadata | null;
  worker_index?: number | null;
  started_at?: string | null;
  api_logs?: ApiLogEntry[] | null;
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

export interface ArtifactRow {
  id: string;
  run_id: string;
  test_result_id: string | null;
  test_title: string;
  browser: string;
  kind: ArtifactKind;
  storage_path: string;
  content_type: string;
  size_bytes: number;
  created_at: string;
}

export interface ArtifactWithUrl extends ArtifactRow {
  signed_url: string | null;
}

export interface RunWithDetails extends RunRow {
  project: ProjectRow | null;
  test_results: TestResultRow[];
  artifacts: ArtifactWithUrl[];
}

export interface DataResult<T> {
  configured: boolean;
  data: T;
  error?: string;
}
