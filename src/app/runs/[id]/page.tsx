import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { LiveRunDetailClient } from "@/components/LiveRunDetailClient";
import { getRunWithResults } from "@/lib/queries";

export const dynamic = "force-dynamic";

export default async function RunDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const result = await getRunWithResults(id);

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

  const run = result.data;
  if (!run) {
    notFound();
  }

  return <LiveRunDetailClient initialRun={run} />;
}
