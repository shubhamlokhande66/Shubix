import { cn } from "@/lib/cn";

/** The app's one loader: the Shubix logo (app/globals.css .sxl; the "Shubix loader" design, 2026-12-09).
 * <ShubixLogo /> the logo alone; <Spinner /> while a page or a section loads (the logo and a short line, shown only after
 * 0.3 s so a fast page never flashes it); <SpinnerIcon /> inside a button or a row (the small logo, beat and shine only). */
const LOGO = "/brand/loader-s.webp", LOGO_SM = "/brand/loader-s-64.webp";
const PARTS = ["l", "r", "t", "y", "s"] as const;

export function ShubixLogo({ size = 120, className }: { size?: number; className?: string }) {
  return (
    <span aria-hidden className={cn("sxl", className)} style={{ "--sxl": `${size}px` } as React.CSSProperties}>
      <i className="sxl-glow" />
      <span className="sxl-hold">
        {/* eslint-disable-next-line @next/next/no-img-element -- the logo in five parts that join (one small picture, cached once) */}
        {PARTS.map((k) => <img key={k} className={`sxl-p sxl-${k}`} src={LOGO} alt="" width={size} height={size} decoding="async" fetchPriority="high" />)}
        <i className="sxl-shine" />
      </span>
      <i className="sxl-burst" />
    </span>
  );
}

export function SpinnerIcon({ size = 18, className }: { size?: number; className?: string }) {
  return (
    <span aria-hidden className={cn("sxl sxl-sm", className)} style={{ "--sxl": `${Math.max(16, size + 2)}px` } as React.CSSProperties}>
      <span className="sxl-hold">
        {/* eslint-disable-next-line @next/next/no-img-element -- the small Shubix logo */}
        <img className="sxl-p" src={LOGO_SM} alt="" width={32} height={32} decoding="async" />
        <i className="sxl-shine" />
      </span>
    </span>
  );
}

/** The page and section loader: the logo (big on a page, small in a section) and what is opening. */
export function Spinner({ label = "Loading…", size = "md", className }: { label?: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const text = label.replace(/[.…]+$/, "");
  if (size === "sm") {
    return (
      <div role="status" aria-live="polite" data-spinner="" className={cn("sxl-wait flex w-full items-center justify-center gap-2.5 py-4 text-center", className)}>
        <SpinnerIcon size={26} />
        {label && <span className="text-sm font-semibold text-muted">{label}</span>}
      </div>
    );
  }
  return (
    <div role="status" aria-live="polite" data-spinner="" className={cn("sxl-wait flex w-full flex-col items-center justify-center gap-4 text-center", "min-h-[30vh] py-10", className)}>
      <ShubixLogo size={size === "lg" ? 128 : 88} />
      {label && <span className="font-[family-name:var(--font-display)] text-[17px] font-extrabold text-foreground">{text}<span className="sxl-dots" aria-hidden><b>.</b><b>.</b><b>.</b></span></span>}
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
