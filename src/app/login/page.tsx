import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { getCurrentSession } from "@/lib/auth";
import { sanitizeNextPath } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function LoginPage(props: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await props.searchParams;
  const nextPath = sanitizeNextPath(next);

  const sessionUser = await getCurrentSession();
  if (sessionUser) {
    redirect(nextPath);
  }

  return (
    <div className="flex min-h-[calc(100vh-11rem)] items-center justify-center py-8">
      <LoginForm nextPath={nextPath} />
    </div>
  );
}
