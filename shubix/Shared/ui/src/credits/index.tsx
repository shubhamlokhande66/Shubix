import type { ComponentType } from "react";
import { Box, Txt, cx, pick, web } from "../tw";
import { CARD } from "../pages/look";

/** Your credits and What a credit buys. Written ONCE for the website (app/pricing/page.tsx) and the Android app
 * (app/credits.tsx); the website's look is the master. The words come from each platform's CMS text (`say`, Admin → CMS),
 * the icon from its own kit (`Icon`, drawn in the accent colour). */
type Say = (key: string, v?: Record<string, string | number>) => string;
export type CreditsIcon = ComponentType<{ name: string; size: number; stroke?: number }>;
export interface MyCreditsData {
  balance: number; plan: string; planName: string; planEnds: string | null; renews: string | null; extra: number;
  history: { reason: string; delta: number }[];
}
export interface CreditCost { id: string; action: string; credits: number }

/** the costs a user is shown: the studio's own, and any that cost something; not the inner steps of a Reel */
export const creditCostsShown = <T extends CreditCost>(list: T[]): T[] =>
  list.filter((c) => c.id.startsWith("studio_") || c.credits > 0).filter((c) => !["clip_reel", "version", "story_render", "preview"].includes(c.id));

const day = (d: string | null) => (d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");
const n = (x: number) => x.toLocaleString("en-IN");

export { CARD };
const pill = (tone: "brand" | "success") => tone === "brand" ? "bg-accent/15" : "bg-success/15";
const pillText = (tone: "brand" | "success") => tone === "brand" ? "text-accent" : "text-success";

/** the balance and plan, when it ends or renews, and the last five changes */
export function MyCreditsCard({ c, say, Icon }: { c: MyCreditsData; say: Say; Icon: CreditsIcon }) {
  // the parts there are, a dot between them (none left hanging at the end)
  const note = [
    c.plan !== "free" && c.planEnds ? say("pricing.activeUntil", { date: day(c.planEnds) }) : "",
    c.plan !== "free" && c.renews ? say("pricing.renews", { date: day(c.renews) }) : "",
    c.extra > 0 ? say("pricing.extraLeft", { n: n(c.extra) }) : c.plan === "free" ? say("pricing.freeNote") : "",
  ].filter(Boolean).join(" · ");
  const rows = c.history.slice(0, 5);
  return (
    <Box as="section" label={say("pricing.yourCredits")} className={cx(CARD, "gap-4")}>
      <Box className="flex-row items-center justify-between gap-3">
        <Box>
          <Txt as="span" className="text-[13px] font-semibold text-muted">{say("pricing.yourCredits")}</Txt>
          <Box className="flex-row items-center gap-2">
            <Icon name="bolt" size={26} stroke={2.2} />
            <Txt as="span" className="font-display text-[28px] font-semibold leading-[34px] text-foreground tabular-nums">{n(c.balance)}</Txt>
          </Box>
        </Box>
        <Box className={cx("h-8 flex-row items-center gap-1.5 rounded-[8px] px-3", pill("brand"))}>
          <Icon name="crown" size={14} />
          <Txt as="span" className={cx("text-[12.5px] font-bold", pillText("brand"))}>{say("pricing.planBadge", { plan: c.planName })}</Txt>
        </Box>
      </Box>
      {!!note && <Txt className="text-[12.5px] text-muted">{note}</Txt>}
      {rows.length > 0 && (
        <Box as="ul">
          {rows.map((h, i) => (
            <Box key={i} as="li" className={cx("flex-row items-center justify-between gap-3 py-2", i > 0 && "border-t border-border")}>
              <Txt as="span" lines={1} className="min-w-0 flex-1 text-[13px] text-muted">{h.reason}</Txt>
              <Txt as="span" className={cx("shrink-0 text-[13px] font-bold tabular-nums", h.delta > 0 ? "text-success" : "text-foreground")}>
                {h.delta > 0 ? `+${n(h.delta)}` : h.delta < 0 ? `−${n(Math.abs(h.delta))}` : "0"}
              </Txt>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}

/** What a credit buys: each action and its cost (two columns on a computer) */
export function CreditCostList({ costs, say, Icon }: { costs: CreditCost[]; say: Say; Icon: CreditsIcon }) {
  const list = creditCostsShown(costs);
  return (
    <Box className={cx(CARD, pick("!p-2 md:!p-3", "p-2"))}>
      <Box as="ul" className={pick("grid gap-x-6 lg:grid-cols-2", "")}>
        {list.map((c, i) => {
          const free = c.credits === 0, tone = free ? "success" : "brand";
          return (
            <Box key={c.id} as="li" className={cx(
              "flex-row items-center justify-between gap-3 px-3 py-3.5",
              i < list.length - 1 && "border-b border-border",
              web && "lg:[&:nth-last-child(2):nth-child(odd)]:border-b-0",
            )}>
              <Box className="min-w-0 flex-1 flex-row items-center gap-2.5">
                <Box className="h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/[0.12]"><Icon name={free ? "sparkle" : "bolt"} size={15} stroke={2} /></Box>
                <Txt as="span" className="min-w-0 flex-1 text-[14px] font-semibold text-foreground">{c.action}</Txt>
              </Box>
              <Box className={cx("h-7 shrink-0 items-center justify-center rounded-[8px] px-3", pill(tone))}>
                <Txt as="span" className={cx("text-[12px] font-bold", pillText(tone))}>
                  {free ? say("pricing.costFree") : c.credits === 1 ? say("pricing.costCredit") : say("pricing.costCredits", { n: c.credits })}
                </Txt>
              </Box>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
