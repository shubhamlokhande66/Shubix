import { useState, type ReactNode } from "react";
import { Box, Go, Txt, cx, fluid, pick, web, type Style } from "../tw";
import { useHome } from "./kit";

/** Home's small parts, once for both: the website's sx.css looks (sx-panel, sx-badge, sx-reel…) on the website, the
 * same values as Tailwind classes in the app (pick). Sizes and colours are the website's (the master look). */

export const n = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
/** the page's width: 1280 at most, 16px sides (32 from md) */
export const WRAP = "mx-auto w-full max-w-[1280px] px-4 md:px-8";
export const PANEL = pick("sx-panel", "rounded-[18px] border border-foreground/[0.09] bg-surface");
export const GLASS = pick("sx-glass", "border border-foreground/10 bg-foreground/5");
export const VIOLET = "#8b6cff", PINK = "#ff4f9a", GOLD = "#ebc66e", CYAN = "#2fd6f0", TEAL = "#2ee6b0";

/** sx.css .sx-dim: the muted words a little fainter (the website); the app's muted */
export const DIM = pick("text-[color:color-mix(in_srgb,var(--muted)_80%,var(--background))]", "text-muted");

/** sx.css .sx-eyebrow: the small gold capitals over a heading (`small`: 10px, as in the hero's card) */
export const Eyebrow = ({ children, className, small }: { children: string; className?: string; small?: boolean }) => (
  <Txt className={cx(small ? "text-[10px] leading-[15px] tracking-[1.4px]" : "text-[12px] leading-[18px] tracking-[1.7px]", "font-extrabold uppercase text-accent", className)}>{children}</Txt>
);

/** a heading: the display face, extrabold, its size growing with the screen as the website's clamp(); its lines 1.5
 * high as the website's (the page's own line height) unless `lh` */
export function H({ as = "h2", id, size: [min, vw, max], lh = 1.5, className, children }: { as?: "h1" | "h2" | "h3"; id?: string; size: [number, number, number]; lh?: number; className?: string; children: ReactNode }) {
  return <Txt as={as} id={id} className={cx("font-display font-extrabold", className)} style={fluid(min, vw, max, lh)}>{children}</Txt>;
}

/** sx.css .sx-badge (`live`: the teal one with the blinking dot). On the website the live one takes its colours from
 * sx.css (darker in the light look); the others their own colours. */
export function Badge({ children, live, color, bg, className }: { children: string; live?: boolean; color?: string; bg?: string; className?: string }) {
  const { light } = useHome();
  // the live one in the app: sx.css's colours, the darker green in the light look (as [data-theme="light"] .sx-badge.live)
  const c = live ? (web ? undefined : light ? "#0b8a66" : TEAL) : color, b = live ? (web ? undefined : "rgba(46,230,176,0.14)") : bg;
  return (
    <Box className={cx(pick(cx("sx-badge", live && "live"), "h-[24px] gap-[5px] rounded-[8px] px-[10px]"), "flex-row items-center self-start", !b && !live && "bg-accent/[0.14]", className)} style={b ? { backgroundColor: b } : undefined}>
      {!web && live && <Box className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: c }} />}
      <Txt as="span" className={cx("text-[11.5px] font-extrabold tracking-[0.2px]", c ? "" : live ? "text-current" : "text-accent")} style={c ? { color: c } : undefined}>{children}</Txt>
    </Box>
  );
}

/** sx.css .sx-reel: a Reel drawn as a picture (scene 1-6), a caption (words, then the gold word), a time and a tag */
export function Reel({ scene, cap, gold, dur, tag, person = true, dim, capSize = 18, className, style }: { scene: number; cap?: string; gold?: string; dur?: string; tag?: ReactNode; person?: boolean | "big"; dim?: boolean; capSize?: number; className?: string; style?: Style }) {
  const { art } = useHome();
  const capWords = "font-display font-black uppercase";
  return (
    // the parent's width unless one is given: everything inside is placed over it, so a browser gives an aspect-ratio
    // box with no width of its own none (the hero's floating Reels were 0 wide)
    // (9:16 by sx.css .sx-reel on the website: its aspect-[9/16] class has a rule of its own there, centred and no taller
    // than the screen, for the Reel previews)
    <Box hidden className={cx("sx-reel overflow-hidden rounded-[16px]", pick("", "aspect-[9/16]"), !/(^|\s)(w-|flex-1)/.test(className ?? "") && "w-full", className)} style={style}>
      <art.Scene n={scene} dim={dim} person={person} />
      {tag ? <Box className="absolute left-2 top-2">{tag}</Box> : null}
      {cap || gold ? (
        <Box className={cx(pick("cap", ""), "absolute bottom-[34%] left-[10px] right-[10px] flex-row flex-wrap items-center justify-center gap-x-1")}>
          {cap ? <Txt as="span" className={cx(capWords, "text-white")} style={{ fontSize: capSize, lineHeight: capSize * 1.05 }}>{cap}</Txt> : null}
          {gold ? <Txt as="em" className={cx(capWords, "overflow-hidden rounded-[6px] bg-black/55 px-[5px] not-italic text-[#ebc66e]")} style={{ fontSize: capSize, lineHeight: capSize * 1.05 }}>{gold}</Txt> : null}
        </Box>
      ) : null}
      {dur ? <Txt as="span" className={cx(pick("dur", ""), "absolute bottom-2 right-2 overflow-hidden rounded-[8px] bg-black/55 px-2 py-[3px] text-[11px] font-extrabold text-white")}>{dur}</Txt> : null}
    </Box>
  );
}

/** a question and its answer, the first open: on the website <details> (the answer in the page for search engines, no
 * JavaScript), in the app a press that opens it; + turns to × */
export function Faq({ q, a, open: first }: { q: string; a: string; open?: boolean }) {
  const [open, setOpen] = useState(!!first);
  const plus = <Txt as="span" className={cx(pick("sx-faq-i transition-transform duration-200", ""), "text-[22px] leading-[22px] text-accent")} style={!web && open ? { transform: [{ rotate: "45deg" }] } as never : undefined}>+</Txt>;
  if (web) return (
    <details className="sx-panel sx-faq px-5 py-4" open={first}>
      <summary className="flex cursor-pointer items-center justify-between gap-3 font-bold">{q}{plus}</summary>
      <p className="mt-2 text-[14px] leading-[1.7] text-muted">{a}</p>
    </details>
  );
  return (
    <Box className={cx(PANEL, "px-5 py-4")}>
      <FaqHead q={q} plus={plus} onPress={() => setOpen(!open)} />
      {open && <Txt className="mt-2 text-[14px] leading-[24px] text-muted">{a}</Txt>}
    </Box>
  );
}
function FaqHead({ q, plus, onPress }: { q: string; plus: ReactNode; onPress: () => void }) {
  return (
    <Go onPress={onPress} className="flex-row items-center justify-between gap-3" label={q}>
      <Txt className="flex-1 font-bold">{q}</Txt>{plus}
    </Go>
  );
}
