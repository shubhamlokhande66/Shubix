import { cn } from "@/lib/cn";

/** The app's one loader (a ring in the brand colour). Every wait looks the same:
 * <Spinner /> while a page or a section loads (centred, with a short line); <SpinnerIcon /> inside a button or a row. */
export function SpinnerIcon({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent opacity-90", className)}
      style={{ width: size, height: size }}
    />
  );
}

/** The page and section loader: Shubix's beat, gold bars bouncing like a song's beat (big: around the S emblem). */
export function Spinner({ label = "Loading…", size = "md", className }: { label?: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const h = size === "lg" ? 30 : size === "sm" ? 16 : 24, bars = size === "sm" ? 4 : 5;
  return (
    <div role="status" aria-live="polite" data-spinner="" className={cn("flex w-full flex-col items-center justify-center gap-3.5 text-center", size === "sm" ? "py-4" : "min-h-[30vh] py-10", className)}>
      {size === "lg" && (
        <span aria-hidden className="relative grid size-[72px] place-items-center">
          <span className="absolute inset-0 animate-[spin_1.6s_linear_infinite] rounded-[24px] bg-[conic-gradient(from_0deg,transparent_0_55%,var(--accent))] motion-reduce:animate-none" />
          <span className="absolute inset-[3px] rounded-[21px] bg-background" />
          {/* eslint-disable-next-line @next/next/no-img-element -- the small S emblem */}
          <img src="/icon.png" alt="" width={46} height={46} className="relative size-[46px] animate-pulse rounded-[14px] motion-reduce:animate-none" />
        </span>
      )}
      <span aria-hidden className="flex items-end gap-[3px]" style={{ height: h }}>
        {Array.from({ length: bars }, (_, i) => (
          <i key={i} className="w-[4px] origin-bottom animate-sx-beat rounded-full [background:var(--gold-gradient)] motion-reduce:animate-none" style={{ height: `${[55, 100, 70, 90, 60][i]}%`, animationDelay: `${-i * 0.15}s` }} />
        ))}
      </span>
      {label && <span className="text-sm font-semibold text-muted">{label}</span>}
    </div>
  );
}

/** A shape where content is still coming (cards, rows, pictures): a soft light sweeps across it (a slow pulse for
 * people who ask for less motion). Moves by transform only, so many at once stay smooth on a slow phone. */
export function Skeleton({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("relative block overflow-hidden rounded-xl bg-surface-2 motion-reduce:animate-pulse",
      "after:absolute after:inset-0 after:-translate-x-full after:animate-sx-shimmer after:bg-[linear-gradient(100deg,transparent_20%,color-mix(in_srgb,var(--foreground)_9%,transparent)_50%,transparent_80%)] after:content-[''] motion-reduce:after:hidden", className)} />
  );
}
