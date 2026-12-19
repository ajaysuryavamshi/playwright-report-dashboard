import Link from "next/link";
import { FlaskConical } from "lucide-react";

export function Navbar() {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/90 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="group inline-flex items-center gap-2.5 text-sm font-semibold tracking-tight text-zinc-950"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-zinc-950 text-white shadow-sm transition-transform group-hover:scale-105">
            <FlaskConical className="h-4 w-4" strokeWidth={2} />
          </span>
          <span>Playwright Reports</span>
        </Link>

        <nav className="flex items-center gap-1">
          <Link
            href="/"
            className="rounded-md px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
          >
            Projects
          </Link>
        </nav>
      </div>
    </header>
  );
}
