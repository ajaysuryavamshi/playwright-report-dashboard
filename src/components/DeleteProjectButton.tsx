"use client";

import { FormEvent, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AlertCircle, Loader2, Trash2, X } from "lucide-react";

interface DeleteProjectButtonProps {
  slug: string;
  name: string;
  runCount?: number;
  variant?: "button" | "icon";
  onDeleted?: (slug: string) => void;
}

export function DeleteProjectButton({
  slug,
  name,
  runCount,
  variant = "button",
  onDeleted,
}: DeleteProjectButtonProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [confirmSlug, setConfirmSlug] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canConfirm = confirmSlug.trim() === slug && !isDeleting;

  useEffect(() => {
    if (!isOpen || isDeleting) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isDeleting]);

  function openModal(event: React.MouseEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.stopPropagation();
    setConfirmSlug("");
    setError(null);
    setIsOpen(true);
  }

  function closeModal() {
    if (isDeleting) return;
    setIsOpen(false);
    setError(null);
  }

  async function handleConfirm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canConfirm) return;

    setIsDeleting(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/projects/${encodeURIComponent(slug)}`,
        {
          method: "DELETE",
        }
      );

      if (!response.ok) {
        let message = "Failed to delete project.";
        try {
          const payload = (await response.json()) as { error?: string };
          if (payload?.error) message = payload.error;
        } catch {
          // ignore JSON parse error
        }
        setError(message);
        setIsDeleting(false);
        return;
      }

      setIsOpen(false);
      if (onDeleted) {
        onDeleted(slug);
      } else {
        router.push("/");
      }
      router.refresh();
    } catch {
      setError("Network error while deleting project.");
      setIsDeleting(false);
    }
  }

  const modalContent =
    isOpen && typeof document !== "undefined"
      ? createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby={`delete-project-title-${slug}`}
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              aria-label="Cancel deletion"
              disabled={isDeleting}
              onClick={closeModal}
              className="fixed inset-0 bg-zinc-950/35 backdrop-blur-[1px]"
            />

            <form
              onSubmit={handleConfirm}
              className="relative z-10 w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 shadow-xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600">
                    <Trash2 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <h3
                      id={`delete-project-title-${slug}`}
                      className="text-base font-semibold text-zinc-950"
                    >
                      Delete &ldquo;{name}&rdquo;?
                    </h3>
                    <p className="mt-1 text-sm text-zinc-600">
                      This permanently deletes{" "}
                      <span className="font-mono text-xs text-zinc-900">
                        {slug}
                      </span>
                      ,{" "}
                      {typeof runCount === "number" &&
                      runCount > 0 &&
                      runCount < 50 ? (
                        <>
                          its{" "}
                          <strong className="font-semibold text-zinc-950">
                            {runCount}
                          </strong>{" "}
                          run{runCount === 1 ? "" : "s"}, all test results,
                        </>
                      ) : (
                        "all runs, test results,"
                      )}{" "}
                      project API keys, and stored failure artifacts.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isDeleting}
                  aria-label="Close modal"
                  className="rounded p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                If a CI pipeline still uploads reports using{" "}
                <span className="font-mono font-medium">{slug}</span>, the
                project will be automatically recreated on the next upload.
              </div>

              <div className="mt-4 space-y-1.5">
                <label
                  htmlFor={`confirm-project-slug-${slug}`}
                  className="block text-xs font-medium text-zinc-700"
                >
                  Type{" "}
                  <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-zinc-950">
                    {slug}
                  </span>{" "}
                  to confirm
                </label>
                <input
                  id={`confirm-project-slug-${slug}`}
                  type="text"
                  autoComplete="off"
                  autoFocus
                  disabled={isDeleting}
                  value={confirmSlug}
                  onChange={(event) => setConfirmSlug(event.target.value)}
                  placeholder={slug}
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-zinc-50/60 px-3 font-mono text-xs text-zinc-950 placeholder:text-zinc-400 focus:border-zinc-400 focus:bg-white focus:ring-2 focus:ring-zinc-950/10 focus:outline-none disabled:opacity-60"
                />
              </div>

              {error && (
                <div
                  role="alert"
                  className="mt-3 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                  <span>{error}</span>
                </div>
              )}

              <div className="mt-6 flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={closeModal}
                  className="inline-flex h-9 items-center rounded-lg border border-zinc-200 bg-white px-3.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!canConfirm}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-rose-600 px-3.5 text-xs font-medium text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Deleting...
                    </>
                  ) : (
                    <>
                      <Trash2 className="h-3.5 w-3.5" />
                      Delete project
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )
      : null;

  return (
    <>
      {variant === "icon" ? (
        <button
          type="button"
          onClick={openModal}
          aria-label={`Delete project ${name}`}
          title="Delete project"
          className="relative z-10 inline-flex h-6 w-6 items-center justify-center rounded text-zinc-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      ) : (
        <button
          type="button"
          onClick={openModal}
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-600 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Delete project
        </button>
      )}
      {modalContent}
    </>
  );
}
