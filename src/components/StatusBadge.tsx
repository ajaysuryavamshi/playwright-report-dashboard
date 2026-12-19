import {
  AlertTriangle,
  CheckCircle2,
  MinusCircle,
  XCircle,
} from "lucide-react";
import type { RunStatus, TestStatus } from "@/lib/types";

interface StatusBadgeProps {
  status: RunStatus | TestStatus;
  compact?: boolean;
}

const CONFIG: Record<
  RunStatus | TestStatus,
  {
    label: string;
    classes: string;
    icon: typeof CheckCircle2;
  }
> = {
  passed: {
    label: "Passed",
    classes:
      "border-emerald-200 bg-emerald-50 text-emerald-700",
    icon: CheckCircle2,
  },
  failed: {
    label: "Failed",
    classes:
      "border-rose-200 bg-rose-50 text-rose-700",
    icon: XCircle,
  },
  flaky: {
    label: "Flaky",
    classes:
      "border-amber-200 bg-amber-50 text-amber-700",
    icon: AlertTriangle,
  },
  skipped: {
    label: "Skipped",
    classes:
      "border-zinc-200 bg-zinc-100 text-zinc-600",
    icon: MinusCircle,
  },
};

export function StatusBadge({ status, compact = false }: StatusBadgeProps) {
  const { label, classes, icon: Icon } = CONFIG[status];

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border font-medium whitespace-nowrap ${
        compact ? "px-2 py-0.5 text-[11px]" : "px-2.5 py-0.5 text-xs"
      } ${classes}`}
    >
      <Icon className={compact ? "h-3 w-3" : "h-3.5 w-3.5"} strokeWidth={2} />
      {label}
    </span>
  );
}
