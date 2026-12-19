import { useRef } from "react";
import { Box, Go, Txt, cx, pick, web } from "../tw";
import { useScreenKit, type Say } from "../screenKit";
import { inline, richBlocks } from "../rich";

/** A readable legal page (design: "Legal"): the legal pages as chips, the "Shubix · Legal" header with the title and
 * date, the sections (tap to jump), then the text the administrator writes (Admin → CMS → Legal pages: ## headings,
 * - lists, **bold**). Written ONCE for the website (components/molecules/Legal.tsx LegalPage) and the Android app
 * (components/organisms/LegalPage.tsx); the website's look is the master. Each platform gives the words (filled in with
 * the business details), where each chip goes, and on the app the scroll to a section. */
export function LegalView({ say, pages, current, title, body, updated, open, scrollTo }: {
  say: Say;
  /** [href, its name's text key] */
  pages: readonly (readonly [string, string])[];
  current: string;
  title: string;
  body: string;
  updated?: string;
  /** a chip pressed (the website: a link) */
  open?: (href: string) => void;
  /** the app: scroll the page to this height */
  scrollTo?: (y: number) => void;
}) {
  const blocks = richBlocks(body), heads = blocks.flatMap((b) => (b.kind === "h" ? [b.text] : []));
  const at = useRef<Record<number, number>>({}), card = useRef(0);
  const K = useScreenKit();
  const LINE = pick("border-[color-mix(in_srgb,var(--accent)_14%,var(--line))]", "border-accent/15");
  let h = 0;
  return (
    <Box as="article" className={pick("relative mx-auto w-full max-w-4xl gap-5 pb-4 md:gap-7", "gap-5 pb-10")}>
      {web && <Box hidden className="pointer-events-none absolute -top-12 left-1/2 -z-10 h-56 w-[min(90vw,48rem)] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--accent)_14%,transparent),transparent_68%)] blur-2xl" />}
      <Box as="nav" label={say("legal.terms")} className={cx("flex-row flex-wrap gap-2 rounded-2xl border p-2", pick("border-[color-mix(in_srgb,var(--accent)_12%,var(--line))] bg-[color-mix(in_srgb,var(--surface)_54%,transparent)] shadow-[0_10px_30px_-28px_rgba(0,0,0,.8)] backdrop-blur-xl", "border-accent/15 bg-surface/50"))}>
        {pages.map(([href, key]) => {
          // the website's chip (Shared/ui-web chip.ts), chosen in the accent colour
          const on = href === current, look = cx("h-9 flex-row items-center rounded-[10px] border px-4", pick("inline-flex shrink-0 whitespace-nowrap transition-all duration-200 active:scale-95", ""),
            on ? "border-accent bg-accent" : pick("border-[color-mix(in_srgb,var(--foreground)_16%,transparent)] hover:border-accent/50", "border-foreground/15"));
          const words = <Txt as="span" className={cx("text-[11.5px] font-semibold", on ? "text-on-accent" : "text-muted")}>{say(key)}</Txt>;
          return web ? <K.Link key={href} href={href} className={look}>{words}</K.Link>
            : <Go key={href} pressed={on} onPress={() => !on && open?.(href)} className={look}>{words}</Go>;
        })}
      </Box>
      <Box as="header" className={cx("relative gap-3 overflow-hidden rounded-[24px] border px-5 py-6", pick("border-[color-mix(in_srgb,var(--accent)_18%,var(--line))] bg-[linear-gradient(125deg,color-mix(in_srgb,var(--accent)_10%,var(--surface)),var(--surface)_56%)] md:px-8 md:py-8", "border-accent/20 bg-surface"))}>
        {web && <Box hidden className="pointer-events-none absolute -right-10 -top-12 h-40 w-40 rounded-full border border-accent/10 bg-accent/5 blur-2xl" />}
        <Box className="flex-row items-center gap-2"><Box className="h-px w-5 bg-accent/70" /><Txt as="span" className="text-[10px] font-extrabold uppercase tracking-[2px] text-accent">Shubix · Legal</Txt></Box>
        <Txt as="h1" className={cx("font-display font-semibold text-foreground", pick("text-[clamp(28px,5vw,42px)] leading-[1.08] tracking-[-0.03em]", "text-[28px] leading-[30px] tracking-[-0.8px]"))}>{title}</Txt>
        {!!updated && <Txt as="span" className="text-[11.5px] text-muted">{say("legal.updated", { date: updated })}</Txt>}
      </Box>
      {heads.length > 1 && (
        <Box as="nav" label={say("legal.sections")} className={cx("rounded-[20px] border p-4", LINE, pick("bg-[color-mix(in_srgb,var(--surface)_76%,transparent)] md:p-5", "bg-surface"))}>
          <Box className="mb-1 flex-row items-center gap-2"><Box className="h-1.5 w-1.5 rounded-full bg-accent" /><Txt as="span" className="text-[10px] font-extrabold uppercase tracking-[1.8px] text-muted">{say("legal.sections")}</Txt></Box>
          <Box className={pick("grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3", "")}>
            {heads.map((x, i) => (
              <Go key={i} href={web ? `#s${i + 1}` : undefined} onPress={web ? undefined : () => scrollTo?.(card.current + (at.current[i] ?? 0) - 12)}
                className={cx("min-w-0 flex-row items-center gap-2 border-t border-border/70 py-2.5", pick("group flex text-[12px] font-semibold text-muted transition-colors duration-200 hover:text-foreground", ""))}>
                <Txt as="span" className="font-mono text-[10px] text-accent">{String(i + 1).padStart(2, "0")}</Txt>
                <Txt as="span" lines={1} className="min-w-0 flex-1 text-[12px] font-semibold text-muted">{x}</Txt>
              </Go>
            ))}
          </Box>
        </Box>
      )}
      <Box as="section" label={title} onLayout={(l) => { card.current = l.y; }} className={cx("gap-4 rounded-[22px] border border-border bg-surface p-5", pick("sm:p-7 md:p-9", ""))}>
        {blocks.map((b, k) => {
          if (b.kind === "h") {
            const n = h++;
            return (
              <Box key={k} id={`s${n + 1}`} onLayout={(l) => { at.current[n] = l.y; }} className={cx("mt-3 border-b pb-2.5", LINE, pick("scroll-mt-24", ""))}>
                <Txt as="h2" className="font-display text-[17px] font-semibold leading-[24px] text-foreground md:text-[20px] md:leading-[28px]">{b.text}</Txt>
              </Box>
            );
          }
          if (b.kind === "p") return <Txt key={k} className="text-[14px] leading-[25px] text-muted">{inline(b.text)}</Txt>;
          return (
            <Box key={k} as="ul" className="gap-1.5 pl-2">
              {b.items.map((li, i) => <Box key={i} as="li" className="flex-row gap-2"><Txt as="span" className="text-[14px] leading-[25px] text-muted">•</Txt><Txt as="span" className="min-w-0 flex-1 text-[14px] leading-[25px] text-muted">{inline(li)}</Txt></Box>)}
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}
