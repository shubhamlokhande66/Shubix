import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Box, Txt, cx, pick } from "../tw";

/** Making your Reel: the page shown from Make until the Reel is ready, written ONCE for the website's studio flow
 * (FE/web-app/components/beat/BeatSync.tsx MakingScreen) and the Android app's (ui-mobile molecules/Tasks.tsx
 * MakingScreen). The website's look is the master (bx.ts MK_*, STAGES, TIPS); `pick(web, app)` where the website draws
 * with its studio colours (--bx-*) and the app with its theme's.
 *
 * Here: the ring with its heading, the steps, While you wait and the note. Each platform keeps its own frame round it
 * (the website's Screen with its steps and buttons, the app's ✕ bar and Cancel) and gives the two moving parts: the
 * ring (a CSS conic gradient on the website, an animated SVG in the app) and the turning mark of the step running. The
 * work's own data (steps, percent, time left, the note) comes from the shared flow (Shared/core make-flow.ts). */
export type MakingStage = { id: string; text: string; st: "ok" | "now" | "wt"; p: number | null; detail?: string; credits: boolean; /** under the step while it runs (a story's pictures) */ extra?: ReactNode };
export interface MakingArt {
  /** the ring: the progress round the dark circle with the scene, `pct` in it */
  Ring: ComponentType<{ pct: number }>;
  /** the mark of the step running: a gold circle turning (22 px) */
  Spin: ComponentType;
}

const C = {
  eyebrow: pick("font-extrabold text-[11px] tracking-[.12em] uppercase text-[var(--bx-gold)]", "text-[11px] font-extrabold uppercase tracking-[1.3px] text-accent"),
  muted: pick("text-[13.5px] text-[var(--bx-muted)]", "text-[13.5px] text-muted"),
  small: pick("text-[11.5px] text-[var(--bx-dim)]", "text-[11.5px] text-muted"),
  gold: pick("text-[var(--bx-gold)]", "text-accent"),
  stages: pick("py-3 px-3.5 gap-[9px] rounded-2xl bg-[var(--bx-card)] border border-[var(--bx-line)] lg:py-4 lg:px-[18px] lg:gap-[11px] lg:max-w-[640px]",
    "gap-[9px] rounded-2xl border border-foreground/10 bg-foreground/[0.05] px-3.5 py-3"),
  wait: pick("text-[var(--bx-dim)]", "text-muted"),
  here: pick("text-[var(--bx-fg)]", "text-foreground"),
  ok: pick("bg-[var(--bx-teal)]", "bg-[#2ee6b0]"),
  ring: pick("border-[1.5px] border-[var(--bx-line2)]", "border-[1.5px] border-foreground/15"),
  bar: pick("bg-[var(--bx-soft)]", "bg-foreground/[0.08]"),
  fill: pick("bg-[var(--bx-gold)] transition-[width] duration-300", "bg-accent"),
  tips: pick("gap-2 py-3 px-3.5 rounded-2xl bg-[linear-gradient(120deg,rgba(var(--bx-gold-rgb),.12),rgba(185,166,255,.08))] border border-[rgba(var(--bx-gold-rgb),.28)]",
    "gap-2 rounded-2xl border border-accent/30 bg-accent/10 px-3.5 py-3"),
  tip: pick("text-[13px] leading-[19px] text-[var(--bx-fg)] animate-[bxfade_.4s_ease]", "text-[13px] leading-[19px] text-foreground"),
  dotOn: pick("w-4 bg-[var(--bx-gold)]", "w-4 bg-accent"),
  dotOff: pick("w-1.5 bg-[var(--bx-line2)]", "w-1.5 bg-foreground/15"),
  head: pick("font-extrabold text-[22px] font-[family-name:var(--font-display)] text-[var(--bx-fg)] lg:text-[32px]", "font-display text-[22px] font-extrabold text-foreground"),
  note: pick("text-[11.5px] text-[var(--bx-muted)] text-center lg:text-left lg:text-[12.5px]", "text-center text-[11.5px] text-muted"),
};

/** the ring and what is being made: Shubix Studio, the heading, its line (with the time left) */
export function MakingHead({ art, pct, head, line, eyebrow = "Shubix Studio" }: { art: MakingArt; pct: number; head: string; line: string; eyebrow?: string }) {
  return (
    <Box className="flex-row items-center gap-3.5 lg:gap-5">
      <art.Ring pct={pct} />
      <Box className="min-w-0 flex-1">
        <Txt className={C.eyebrow}>{eyebrow}</Txt>
        <Txt as="h2" className={cx("my-0.5", C.head)}>{head}</Txt>
        <Txt className={C.muted}>{line}</Txt>
      </Box>
    </Box>
  );
}

/** the steps: done (✓), the one running (turning, its detail and how far), the ones to come */
export function MakingSteps({ art, stages, credits, label = "Steps" }: { art: MakingArt; stages: MakingStage[]; credits: string; label?: string }) {
  return (
    <Box as="ul" label={label} className={C.stages}>
      {stages.map((x) => (
        <Box as="li" key={x.id} className={cx("flex-row gap-2.5", x.st === "now" ? "items-start" : "items-center")}>
          {x.st === "now" ? <art.Spin />
            : <Box hidden className={cx("h-[22px] w-[22px] flex-none items-center justify-center rounded-full", x.st === "ok" ? C.ok : C.ring)}>
                {x.st === "ok" && <Txt as="span" className="text-[12px] font-black text-white">✓</Txt>}
              </Box>}
          <Box className="min-w-0 flex-1 gap-[5px]">
            <Txt as="span" className={cx("text-[13.5px]", x.st === "wt" ? C.wait : C.here, x.st === "now" && "font-bold")}>{x.text}</Txt>
            {x.credits && <Txt as="span" className={cx("text-[11.5px]", x.st === "now" ? C.gold : C.wait)}>{credits}</Txt>}
            {x.st === "now" && !!x.detail && <Txt as="span" className={C.small}>{x.detail}</Txt>}
            {x.st === "now" && x.extra}
            {x.st === "now" && x.p !== null && (
              <Box className={cx("h-1 overflow-hidden rounded-[2px]", C.bar)}><Box className={cx("h-full", C.fill)} style={{ width: `${Math.round(x.p * 100)}%` }} /></Box>
            )}
          </Box>
        </Box>
      ))}
    </Box>
  );
}

/** While you wait: one tip at a time, the next every 4.5 s, its dots under it */
export function MakingTips({ tips, title }: { tips: readonly (readonly [string, string])[]; title: string }) {
  const [tip, setTip] = useState(0), n = tips.length || 1;
  useEffect(() => { const t = setInterval(() => setTip((k) => (k + 1) % n), 4500); return () => clearInterval(t); }, [n]);
  const [a, b] = tips[tip % n] ?? ["", ""];
  return (
    <Box className={C.tips}>
      <Txt className={C.eyebrow}>{title}</Txt>
      <Txt key={tip} className={C.tip}><Txt as="b" className={cx("font-bold", C.here)}>{a}</Txt> {b}</Txt>
      <Box hidden className="flex-row gap-[5px]">{tips.map((_, i) => <Box key={i} className={cx("h-1.5 rounded-[3px]", i === tip % n ? C.dotOn : C.dotOff)} />)}</Box>
    </Box>
  );
}

/** the line under it all: what the credits do now (make-flow.ts makingNote) */
export function MakingNote({ text }: { text: string }) {
  return <Txt className={C.note}>{text}</Txt>;
}
