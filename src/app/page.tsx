import { EmptyState } from "@/components/EmptyState";
import { ProjectsOverviewClient } from "@/components/ProjectsOverviewClient";
import { getCurrentSession } from "@/lib/auth";
import { getProjectsOverviewData } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [result, sessionUser] = await Promise.all([
    getProjectsOverviewData(),
    getCurrentSession(),
  ]);
  const isAdmin = sessionUser?.role === "admin";

  if (!result.configured) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Projects
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Latest Playwright test health across all connected repositories.
          </p>
        </div>
        <EmptyState variant="unconfigured" />
      </div>
    );
  }

  if (result.error) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Projects
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Latest Playwright test health across all connected repositories.
          </p>
        </div>
        <EmptyState variant="error" message={result.error} />
      </div>
    );
  }

  if (result.data.projects.length === 0) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Projects
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            Latest Playwright test health across all connected repositories.
          </p>
        </div>
        <EmptyState variant="no-projects" />
      </div>
    );
  }

  return (
    <ProjectsOverviewClient
      projects={result.data.projects}
      runs={result.data.runs}
      envs={result.data.envs}
      branches={result.data.branches}
      isAdmin={isAdmin}
    />
  );
}
