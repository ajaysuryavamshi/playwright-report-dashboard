import type { Metadata } from "next";
import { Navbar } from "@/components/Navbar";
import { getCurrentSession } from "@/lib/auth";
import "./globals.css";

export const metadata: Metadata = {
  title: "Playwright Report Dashboard",
  description:
    "Minimal multi-project Playwright test report dashboard powered by Next.js and Supabase.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const user = await getCurrentSession();

  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-zinc-50 text-zinc-950">
        <Navbar user={user} />
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 lg:px-8">
          {children}
        </main>
        <footer className="border-t border-zinc-200/80 bg-white">
          <div className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-4 text-xs text-zinc-500 sm:px-6 lg:px-8">
            <span>Playwright Report Dashboard</span>
            <span className="font-mono">POST /api/runs/ingest</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
