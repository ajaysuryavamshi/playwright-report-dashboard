import Link from "next/link";
import { ArrowLeft } from "lucide-react";

export default function NotFound() {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white px-6 py-16 text-center shadow-xs">
      <p className="font-mono text-xs font-medium uppercase tracking-wider text-zinc-500">
        404
      </p>
      <h1 className="mt-2 text-xl font-semibold tracking-tight text-zinc-950">
        Resource not found
      </h1>
      <p className="mt-1.5 text-sm text-zinc-500">
        The project or test run you requested could not be found.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex items-center gap-1.5 rounded-lg bg-zinc-950 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to projects
      </Link>
    </div>
  );
}
