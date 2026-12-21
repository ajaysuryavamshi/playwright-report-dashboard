"use client";

import { FormEvent, useState } from "react";
import { AlertCircle, Eye, EyeOff, FlaskConical, Loader2, LogIn } from "lucide-react";

interface LoginFormProps {
  nextPath: string;
}

export function LoginForm({ nextPath }: LoginFormProps) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!username.trim() || !password) {
      setError("Please enter both username and password.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        error?: string;
      } | null;

      if (!response.ok) {
        setError(payload?.error || "Invalid username or password.");
        setIsSubmitting(false);
        return;
      }

      // Full navigation ensures the newly issued HttpOnly cookie is sent to all Server Components.
      window.location.assign(nextPath || "/");
    } catch {
      setError("Network error while signing in. Please try again.");
      setIsSubmitting(false);
    }
  }

  return (
    <div className="w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-7">
      <div className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-zinc-950 text-white shadow-sm">
          <FlaskConical className="h-5 w-5" strokeWidth={2} />
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-950">
          Sign in
        </h1>
        <p className="mt-1 text-xs text-zinc-500">
          Playwright Report Dashboard
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label
            htmlFor="username"
            className="block text-xs font-medium text-zinc-700"
          >
            Username
          </label>
          <input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            autoFocus
            required
            disabled={isSubmitting}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="Enter username"
            className="h-9.5 w-full rounded-lg border border-zinc-200 bg-zinc-50/60 px-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:ring-2 focus:ring-zinc-950/10 focus:outline-none disabled:opacity-60"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="password"
            className="block text-xs font-medium text-zinc-700"
          >
            Password
          </label>
          <div className="relative">
            <input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              disabled={isSubmitting}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Enter password"
              className="h-9.5 w-full rounded-lg border border-zinc-200 bg-zinc-50/60 pr-9 pl-3 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:ring-2 focus:ring-zinc-950/10 focus:outline-none disabled:opacity-60"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-1 text-zinc-400 transition-colors hover:text-zinc-700"
            >
              {showPassword ? (
                <EyeOff className="h-4 w-4" />
              ) : (
                <Eye className="h-4 w-4" />
              )}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex h-9.5 w-full items-center justify-center gap-2 rounded-lg bg-zinc-950 px-4 text-xs font-medium text-white transition-colors hover:bg-zinc-800 focus:ring-2 focus:ring-zinc-950/20 focus:ring-offset-1 focus:outline-none disabled:opacity-60"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Signing in...
            </>
          ) : (
            <>
              <LogIn className="h-3.5 w-3.5" />
              Sign in
            </>
          )}
        </button>
      </form>
    </div>
  );
}
