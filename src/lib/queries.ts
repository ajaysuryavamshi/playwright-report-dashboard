import { getSupabaseAdmin } from "./supabase";
import type {
  ArtifactRow,
  ArtifactWithUrl,
  DataResult,
  ProjectOverviewData,
  ProjectRow,
  ProjectWithLatestRun,
  RunRow,
  RunWithDetails,
  TestResultRow,
} from "./types";

const ARTIFACTS_BUCKET = "playwright-artifacts";
const ARTIFACT_SIGNED_URL_TTL_SECONDS = 3600;

export async function getProjectsOverviewData(): Promise<
  DataResult<ProjectOverviewData>
> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return {
      configured: false,
      data: { projects: [], runs: [], envs: [], branches: [] },
    };
  }

  const { data: projects, error: projectsError } = await supabase
    .from("projects")
    .select("id, slug, name, created_at")
    .order("name", { ascending: true });

  if (projectsError) {
    return {
      configured: true,
      data: { projects: [], runs: [], envs: [], branches: [] },
      error: projectsError.message,
    };
  }

  const projectRows = (projects ?? []) as ProjectRow[];
  if (projectRows.length === 0) {
    return {
      configured: true,
      data: { projects: [], runs: [], envs: [], branches: [] },
    };
  }

  const projectIds = projectRows.map((p) => p.id);
  const { data: runs, error: runsError } = await supabase
    .from("runs")
    .select(
      "id, project_id, env, branch, status, total, passed, failed, flaky, skipped, duration_ms, started_at, commit_sha, triggered_by, ci_run_url, allure_report_url"
    )
    .in("project_id", projectIds)
    .order("started_at", { ascending: false });

  if (runsError) {
    return {
      configured: true,
      data: { projects: [], runs: [], envs: [], branches: [] },
      error: runsError.message,
    };
  }

  const runRows = (runs ?? []) as RunRow[];
  const latestByProject = new Map<string, RunRow>();
  const envSet = new Set<string>();
  const branchSet = new Set<string>();

  for (const run of runRows) {
    if (!latestByProject.has(run.project_id)) {
      latestByProject.set(run.project_id, run);
    }
    if (run.env) envSet.add(run.env);
    if (run.branch) branchSet.add(run.branch);
  }

  const combined: ProjectWithLatestRun[] = projectRows.map((project) => ({
    ...project,
    latest_run: latestByProject.get(project.id) ?? null,
  }));

  // Show most recently active projects first, then alphabetically.
  combined.sort((a, b) => {
    const aTime = a.latest_run ? new Date(a.latest_run.started_at).getTime() : 0;
    const bTime = b.latest_run ? new Date(b.latest_run.started_at).getTime() : 0;
    if (aTime !== bTime) return bTime - aTime;
    return a.name.localeCompare(b.name);
  });

  return {
    configured: true,
    data: {
      projects: combined,
      runs: runRows,
      envs: Array.from(envSet).sort((a, b) => a.localeCompare(b)),
      branches: Array.from(branchSet).sort((a, b) => a.localeCompare(b)),
    },
  };
}

export async function getProjectsWithLatestRun(): Promise<
  DataResult<ProjectWithLatestRun[]>
> {
  const result = await getProjectsOverviewData();
  return {
    configured: result.configured,
    data: result.data.projects,
    error: result.error,
  };
}

export async function deleteRunById(
  runId: string
): Promise<DataResult<boolean>> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { configured: false, data: false };
  }

  const { data, error } = await supabase
    .from("runs")
    .delete()
    .eq("id", runId)
    .select("id")
    .maybeSingle();

  if (error) {
    if (error.code === "22P02") {
      return { configured: true, data: false };
    }
    return { configured: true, data: false, error: error.message };
  }

  return { configured: true, data: Boolean(data) };
}

export interface DeleteProjectResult {
  deleted: boolean;
  id?: string;
  slug?: string;
  artifactsRemoved: number;
}

const STORAGE_DELETE_BATCH_SIZE = 100;
const RUN_ID_QUERY_BATCH_SIZE = 100;

export async function deleteProjectBySlug(
  slug: string
): Promise<DataResult<DeleteProjectResult>> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { configured: false, data: { deleted: false, artifactsRemoved: 0 } };
  }

  const normalizedSlug = slug.trim().toLowerCase();
  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id, slug")
    .eq("slug", normalizedSlug)
    .maybeSingle();

  if (projectError) {
    return {
      configured: true,
      data: { deleted: false, artifactsRemoved: 0 },
      error: projectError.message,
    };
  }

  if (!project) {
    return {
      configured: true,
      data: { deleted: false, artifactsRemoved: 0 },
    };
  }

  // Gather artifact storage paths before cascade delete removes the DB rows.
  let artifactsRemoved = 0;
  const { data: runs } = await supabase
    .from("runs")
    .select("id")
    .eq("project_id", project.id);

  const runIds = (runs ?? []).map((r) => r.id as string);
  const storagePaths: string[] = [];

  for (let i = 0; i < runIds.length; i += RUN_ID_QUERY_BATCH_SIZE) {
    const runBatch = runIds.slice(i, i + RUN_ID_QUERY_BATCH_SIZE);
    const { data: artifacts } = await supabase
      .from("artifacts")
      .select("storage_path")
      .in("run_id", runBatch);

    for (const artifact of artifacts ?? []) {
      if (artifact.storage_path) {
        storagePaths.push(artifact.storage_path as string);
      }
    }
  }

  for (let i = 0; i < storagePaths.length; i += STORAGE_DELETE_BATCH_SIZE) {
    const pathBatch = storagePaths.slice(i, i + STORAGE_DELETE_BATCH_SIZE);
    const { data: removed, error: storageError } = await supabase.storage
      .from(ARTIFACTS_BUCKET)
      .remove(pathBatch);

    if (!storageError && Array.isArray(removed)) {
      artifactsRemoved += removed.length;
    }
  }

  // Deleting the project cascades to runs, test_results, artifacts, and project_api_keys.
  const { data: deletedProject, error: deleteError } = await supabase
    .from("projects")
    .delete()
    .eq("id", project.id)
    .select("id, slug")
    .maybeSingle();

  if (deleteError) {
    return {
      configured: true,
      data: { deleted: false, artifactsRemoved },
      error: deleteError.message,
    };
  }

  if (!deletedProject) {
    return {
      configured: true,
      data: { deleted: false, artifactsRemoved },
    };
  }

  return {
    configured: true,
    data: {
      deleted: true,
      id: deletedProject.id as string,
      slug: deletedProject.slug as string,
      artifactsRemoved,
    },
  };
}

export async function getProjectRuns(
  slug: string,
  limit = 50
): Promise<DataResult<{ project: ProjectRow | null; runs: RunRow[] }>> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { configured: false, data: { project: null, runs: [] } };
  }

  const { data: project, error: projectError } = await supabase
    .from("projects")
    .select("id, slug, name, created_at")
    .eq("slug", slug)
    .maybeSingle();

  if (projectError) {
    return {
      configured: true,
      data: { project: null, runs: [] },
      error: projectError.message,
    };
  }

  if (!project) {
    return { configured: true, data: { project: null, runs: [] } };
  }

  const { data: runs, error: runsError } = await supabase
    .from("runs")
    .select(
      "id, project_id, env, branch, status, total, passed, failed, flaky, skipped, duration_ms, started_at, commit_sha, triggered_by, ci_run_url, allure_report_url"
    )
    .eq("project_id", project.id)
    .order("started_at", { ascending: false })
    .limit(limit);

  if (runsError) {
    return {
      configured: true,
      data: { project: project as ProjectRow, runs: [] },
      error: runsError.message,
    };
  }

  return {
    configured: true,
    data: {
      project: project as ProjectRow,
      runs: (runs ?? []) as RunRow[],
    },
  };
}

export async function getRunWithResults(
  runId: string
): Promise<DataResult<RunWithDetails | null>> {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    return { configured: false, data: null };
  }

  const { data: run, error: runError } = await supabase
    .from("runs")
    .select(
      "id, project_id, env, branch, status, total, passed, failed, flaky, skipped, duration_ms, started_at, commit_sha, triggered_by, ci_run_url, allure_report_url"
    )
    .eq("id", runId)
    .maybeSingle();

  if (runError) {
    // Handle invalid UUID format gracefully as not found
    if (runError.code === "22P02") {
      return { configured: true, data: null };
    }
    return { configured: true, data: null, error: runError.message };
  }

  if (!run) {
    return { configured: true, data: null };
  }

  const [
    { data: project },
    { data: results, error: resultsError },
    { data: rawArtifacts, error: artifactsError },
  ] = await Promise.all([
    supabase
      .from("projects")
      .select("id, slug, name, created_at, jira_base_url")
      .eq("id", run.project_id)
      .maybeSingle(),
    supabase
      .from("test_results")
      .select(
        "id, run_id, spec_file, test_title, browser, status, retry_count, duration_ms, error_message, stack_trace, metadata, worker_index, started_at, api_logs"
      )
      .eq("run_id", runId)
      .order("spec_file", { ascending: true })
      .order("test_title", { ascending: true }),
    supabase
      .from("artifacts")
      .select(
        "id, run_id, test_result_id, test_title, browser, kind, storage_path, content_type, size_bytes, created_at"
      )
      .eq("run_id", runId)
      .order("created_at", { ascending: true }),
  ]);

  if (resultsError) {
    return { configured: true, data: null, error: resultsError.message };
  }

  let artifacts: ArtifactWithUrl[] = [];
  if (!artifactsError && rawArtifacts && rawArtifacts.length > 0) {
    const artifactRows = rawArtifacts as ArtifactRow[];
    const paths = artifactRows.map((a) => a.storage_path);
    const { data: signedUrls } = await supabase.storage
      .from(ARTIFACTS_BUCKET)
      .createSignedUrls(paths, ARTIFACT_SIGNED_URL_TTL_SECONDS);

    const urlByPath = new Map<string, string>();
    for (const entry of signedUrls ?? []) {
      if (entry.path && entry.signedUrl) {
        urlByPath.set(entry.path, entry.signedUrl);
      }
    }

    artifacts = artifactRows.map((artifact) => ({
      ...artifact,
      signed_url: urlByPath.get(artifact.storage_path) ?? null,
    }));
  }

  const statusOrder: Record<string, number> = {
    failed: 0,
    flaky: 1,
    passed: 2,
    skipped: 3,
  };

  const sortedResults = ((results ?? []) as TestResultRow[]).sort((a, b) => {
    const diff = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
    if (diff !== 0) return diff;
    const fileDiff = a.spec_file.localeCompare(b.spec_file);
    if (fileDiff !== 0) return fileDiff;
    return a.test_title.localeCompare(b.test_title);
  });

  return {
    configured: true,
    data: {
      ...(run as RunRow),
      project: (project as ProjectRow | null) ?? null,
      test_results: sortedResults,
      artifacts,
    },
  };
}
