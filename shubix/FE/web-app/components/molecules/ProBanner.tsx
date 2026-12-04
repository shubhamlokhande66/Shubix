"use client";

import { Button } from "@/components/atoms/Button";
import { Icon } from "@/components/atoms/Icon";
import { cn } from "@/lib/cn";
import { useText } from "@/hooks/useApi";

/** "Go Pro with Shubix" (UI/ design): the plans. `compact`: the sidebar's small card (stacked, a full-width button). */
export function ProBanner({ href = "/pricing", compact = false }: { href?: string; compact?: boolean }) {
  const text = useText();
  return (
    <section
      aria-label="Go Pro"
      className={cn(
        "relative flex overflow-hidden rounded-2xl border border-accent/45 bg-[linear-gradient(105deg,color-mix(in_srgb,var(--accent)_18%,var(--surface)),color-mix(in_srgb,var(--accent)_5%,var(--surface)))] shadow-[var(--shadow)]",
        compact ? "flex-col gap-3 rounded-[20px] border-[color-mix(in_srgb,var(--accent)_40%,transparent)] bg-[radial-gradient(120%_90%_at_100%_0%,color-mix(in_srgb,#ff4f9a_22%,transparent),transparent_60%),linear-gradient(160deg,color-mix(in_srgb,var(--accent)_20%,var(--surface)),var(--surface))] p-4" : "items-center gap-3 p-4 md:gap-4 md:p-5",
      )}
    >
      <span aria-hidden className="pointer-events-none absolute -right-5 -top-6 text-accent opacity-15">
        <Icon name="crown" size={compact ? 70 : 96} />
      </span>
      <span className={cn("flex min-w-0 gap-3", compact ? "items-center" : "flex-1 items-center md:gap-4")}>
        <span className={cn("grid shrink-0 place-items-center text-accent", compact ? "size-10 rounded-[13px] bg-[linear-gradient(140deg,#f5d88e,#ebc66e_50%,#ff4f9a)] text-[#1a1206]" : "h-12 w-12")}>
          <Icon name="crown" size={compact ? 20 : 34} />
        </span>
        <span className="flex min-w-0 flex-col">
          <b className={cn("font-extrabold", compact ? "text-[14px]" : "text-[15px] md:text-lg")}>{text(compact ? "plan.bannerTitleSmall" : "plan.bannerTitle")}</b>
          <span className={cn("leading-snug text-muted", compact ? "text-[11.5px]" : "text-[12px] md:text-[13px]")}>
            {text(compact ? "plan.bannerTextSmall" : "plan.bannerText")}
          </span>
        </span>
      </span>
      <Button href={href} size="sm" iconRight="send" full={compact} className={compact ? "" : "shrink-0"}>
        {text("plan.bannerButton")}
      </Button>
    </section>
  );
}
