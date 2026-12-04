"use client";

import { cn } from "@/lib/cn";

/** Pick one of a few values in a row (720p · 1080p · 4K, Free · Editor · Pro): the chosen one is raised. A radio group
 * for screen readers. `size` "sm" for rows of many (the plan locks). */
export function Segmented<V extends string>({ options, value, onChange, label, size = "md", className }: { options: readonly { value: V; label: React.ReactNode }[]; value: V; onChange: (v: V) => void; label: string; size?: "sm" | "md"; className?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex max-w-full gap-1 overflow-x-auto rounded-full border border-[var(--line1)] bg-[color-mix(in_srgb,var(--surface)_70%,transparent)] p-1 backdrop-blur-xl [scrollbar-width:none]", className)}>
      {options.map((o) => (
        <button key={o.value} type="button" role="radio" aria-checked={value === o.value} onClick={() => onChange(o.value)}
          className={cn("shrink-0 whitespace-nowrap rounded-full font-bold transition-[background,color,box-shadow] duration-200 active:scale-95", size === "sm" ? "h-7 px-2 text-[11.5px]" : "h-[34px] px-4 text-[12.5px]",
            value === o.value ? "bg-gold text-on-accent shadow-[0_8px_20px_-10px_var(--brand-glow)]" : "text-muted hover:text-foreground")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
