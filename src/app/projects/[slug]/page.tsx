import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { DeleteProjectButton } from "@/components/DeleteProjectButton";
import { EmptyState } from "@/components/EmptyState";
import { ProjectHistoryClient } from "@/components/ProjectHistoryClient";
import { getCurrentSession } from "@/lib/auth";
import { getProjectRuns } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function ProjectPage(props: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await props.params;
  const decodedSlug = decodeURIComponent(slug);
  const [result, sessionUser] = await Promise.all([
    getProjectRuns(decodedSlug, 50),
    getCurrentSession(),
  ]);
  const isAdmin = sessionUser?.role === "admin";

  if (!result.configured) {
    return (
      <div className="space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-950"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to projects
        </Link>
        <EmptyState variant="unconfigured" />
      </div>
    );
  }

  if (result.error) {
    return (
      <div className="space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-950"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to projects
        </Link>
        <EmptyState variant="error" message={result.error} />
      </div>
    );
  }

  const { project, runs } = result.data;
  if (!project) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 transition-colors hover:text-zinc-950"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to projects
        </Link>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              {project.name}
            </h1>
            <p className="mt-0.5 font-mono text-xs text-zinc-500">
              {project.slug}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-zinc-500">
              {runs.length} recent run{runs.length === 1 ? "" : "s"}
            </span>
            {isAdmin && (
              <DeleteProjectButton
                slug={project.slug}
                name={project.name}
                runCount={runs.length}
              />
            )}
          </div>
        </div>
      </div>

      {runs.length === 0 ? (
        <EmptyState variant="no-projects" />
      ) : (
        <ProjectHistoryClient initialRuns={runs} isAdmin={isAdmin} />
      )}
    </div>
  );
}
