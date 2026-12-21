import Link from "next/link";
import { FlaskConical, ShieldCheck, User } from "lucide-react";
import { LogoutButton } from "@/components/LogoutButton";
import type { SessionUser } from "@/lib/session";

interface NavbarProps {
  user: SessionUser | null;
}

export function Navbar({ user }: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 border-b border-zinc-200/90 bg-white/85 backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link
          href={user ? "/" : "/login"}
          className="group inline-flex items-center gap-2.5 text-sm font-semibold tracking-tight text-zinc-950"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md bg-zinc-950 text-white shadow-sm transition-transform group-hover:scale-105">
            <FlaskConical className="h-4 w-4" strokeWidth={2} />
          </span>
          <span>Playwright Reports</span>
        </Link>

        {user && (
          <nav className="flex items-center gap-2 sm:gap-3">
            <Link
              href="/"
              className="rounded-md px-2.5 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
            >
              Projects
            </Link>

            <div className="h-4 w-px bg-zinc-200" aria-hidden="true" />

            <div
              className="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs"
              title={`Signed in as ${user.username} (${user.role})`}
            >
              {user.role === "admin" ? (
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <User className="h-3.5 w-3.5 text-zinc-500" />
              )}
              <span className="font-medium text-zinc-800">{user.username}</span>
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                  user.role === "admin"
                    ? "bg-zinc-900 text-white"
                    : "bg-zinc-200/80 text-zinc-700"
                }`}
              >
                {user.role}
              </span>
            </div>

            <LogoutButton />
          </nav>
        )}
      </div>
    </header>
  );
}
