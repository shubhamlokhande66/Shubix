"use client";

import { TopAction, useIsDesktop } from "@/components/templates/TopBar";
import { Heading } from "@/components/atoms/Heading";

/** A page's heading, as designed. On a phone the title sits in the top bar, so only the line under it shows here and
 * the action moves to the top bar's corner; the big title (the 2026 design) shows on both.
 * `desktopOnly`: the action is for computers only; on a phone the top bar keeps its plan pill and bell. */
export function PageHeader({ title, subtitle, action, desktopOnly = false }: { title: string; subtitle?: string; action?: React.ReactNode; desktopOnly?: boolean }) {
  const desktop = useIsDesktop();
  if (desktopOnly && !desktop) action = undefined;
  return (
    <div className="sx-rise md:mb-2">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid min-w-0 gap-1.5 md:gap-2">
          <Heading size="page" className="text-[clamp(28px,7vw,34px)] md:text-[clamp(32px,3.6vw,46px)]">{title}</Heading>
          {subtitle && <p className="sx-muted m-0 max-w-[680px] text-[14px] leading-[1.55] md:text-[15.5px]">{subtitle}</p>}
        </div>
        {action && (
          <div className="flex shrink-0 items-center gap-2 empty:hidden">
            <TopAction>{action}</TopAction>
          </div>
        )}
      </div>
    </div>
  );
}

/** A page's own big heading, shown on phones too (Story, Editor, Contact, Pricing). */
export function Hero({ title, subtitle, center = false }: { title: string; subtitle?: string; center?: boolean }) {
  return (
    <div className={center ? "text-center" : ""}>
      <Heading size="page" className="sx-rise text-[clamp(28px,7vw,46px)] md:text-[clamp(32px,3.6vw,46px)]">{title}</Heading>
      {subtitle && <p className="sx-muted m-0 mt-2 text-[14px] leading-[1.55] md:text-[15.5px]">{subtitle}</p>}
    </div>
  );
}
