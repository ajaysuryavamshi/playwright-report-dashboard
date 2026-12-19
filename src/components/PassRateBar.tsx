interface PassRateBarProps {
  total: number;
  passed: number;
  flaky: number;
  failed: number;
  skipped: number;
  heightClass?: string;
}

export function PassRateBar({
  total,
  passed,
  flaky,
  failed,
  skipped,
  heightClass = "h-1.5",
}: PassRateBarProps) {
  if (total <= 0) {
    return (
      <div
        className={`w-full overflow-hidden rounded-full bg-zinc-100 ${heightClass}`}
      />
    );
  }

  const pct = (count: number) => `${Math.max(0, (count / total) * 100)}%`;

  return (
    <div
      className={`flex w-full overflow-hidden rounded-full bg-zinc-100 ${heightClass}`}
      role="img"
      aria-label={`${passed} passed, ${flaky} flaky, ${failed} failed, ${skipped} skipped`}
    >
      {passed > 0 && (
        <div
          className="h-full bg-emerald-500 transition-all"
          style={{ width: pct(passed) }}
        />
      )}
      {flaky > 0 && (
        <div
          className="h-full bg-amber-400 transition-all"
          style={{ width: pct(flaky) }}
        />
      )}
      {failed > 0 && (
        <div
          className="h-full bg-rose-500 transition-all"
          style={{ width: pct(failed) }}
        />
      )}
      {skipped > 0 && (
        <div
          className="h-full bg-zinc-300 transition-all"
          style={{ width: pct(skipped) }}
        />
      )}
    </div>
  );
}
