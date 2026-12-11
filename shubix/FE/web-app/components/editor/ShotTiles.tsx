"use client";
/** Transition (board 23) and Effect (board 29) of the shot under the playhead, React and Tailwind: picture tiles on the
 * shot's own picture, the chosen one gold; Effect with its kinds. A tile sets the engine's own choice for the shot (its
 * row in the shot list), so preview, export, Undo and the AI's notes work as before; ✕ / ✓ stay the studio's snapshot. */
import { useState } from "react";
import { studioOf } from "./studioLink";

type St = { now?: number; segAt?: (t: number) => number; edit?: { src: number }[]; sources?: { card?: HTMLElement }[] };
const FX_TABS: [string, RegExp][] = [
  ["Popular", /^(—|Shake|Photo snap|Zoom punch|Blur pulse|RGB split|Light leak|VHS|Hook zoom|Ken Burns \(soft\)|Beat bounce|Soft zoom|Punch-in)/i],
  ["Glitch", /RGB|glitch|VHS|CRT|8-bit|Chromatic|Strobe|Negative|Shake|X-ray|Thermal|Swirl|Fisheye/i],
  ["Light", /light|glow|Bokeh|Sparkles|Rainbow|Snow|Rain|Blur|vignette|sweep|Tilt-shift/i],
  ["Retro", /VHS|Film grain|Halftone|8-bit|CRT|Duotone|Sketch|Comic|Negative|pixels/i],
  ["All", /./],
];
const selOf = (root: HTMLElement, i: number, col: number) => root.querySelectorAll<HTMLTableRowElement>("#edl tr")[i]?.children[col]?.querySelector("select") as HTMLSelectElement | null;
const put = (s: HTMLSelectElement | null, v: string) => { if (s && s.value !== v) { s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); } };

export function ShotTiles({ root, kind }: { root: HTMLElement; kind: "tr" | "fx" }) {
  const [, tick] = useState(0), [tab, setTab] = useState(0), [all, setAll] = useState(false);
  const st = studioOf(root) as St | undefined, i = Math.max(0, st?.segAt?.(st?.now ?? 0) ?? 0), col = kind === "tr" ? 3 : 4;
  const sel = selOf(root, i, col);
  if (!sel) return null;
  const th = (() => { try { return st?.sources?.[st?.edit?.[i]?.src ?? 0]?.card?.querySelector<HTMLCanvasElement>(".th")?.toDataURL("image/jpeg", 0.6) ?? ""; } catch { return ""; } })();
  const opts = [...sel.options].map((o) => ({ v: o.value, n: o.text.replace(/^👑\s*/, "") }))
    .filter((o) => kind === "tr" || o.v === sel.value || FX_TABS[tab][1].test(o.n));
  const none = (v: string) => v === "hard" || v === "none";
  opts.sort((a, b) => Number(none(b.v)) - Number(none(a.v)));   // None first (boards 10 / Phone-6)
  return (
    <div className="grid gap-3">
      {kind === "fx" && (
        <div role="group" aria-label="Kinds of effect" className="sticky -top-3 z-[3] -mx-3 -mt-3 flex gap-1 bg-background px-3 pt-3 pb-1">
          {FX_TABS.map(([n], k) => <button key={n} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className="h-8 flex-1 rounded-[10px] text-[12px] font-bold text-muted aria-pressed:border aria-pressed:border-accent/60 aria-pressed:bg-accent/15 aria-pressed:text-accent">{n}</button>)}
        </div>
      )}
      <div className="grid grid-cols-4 gap-2">
        {opts.map((o) => (
          <button key={o.v} type="button" aria-pressed={o.v === sel.value} onClick={() => { put(sel, o.v); setAll(false); tick((x) => x + 1); }}
            className="group grid min-w-0 justify-items-center gap-1 text-[11px] font-bold text-muted aria-pressed:text-accent">
            <span className="relative grid aspect-square w-full place-items-center overflow-hidden rounded-[12px] border-2 border-transparent bg-foreground/10 bg-cover bg-center group-aria-pressed:border-accent"
              style={{ backgroundImage: th && !none(o.v) ? `url(${th})` : undefined }}>
              {none(o.v) && <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M6 18L18 6" /></svg>}
            </span>
            <span className="line-clamp-2 w-full text-center leading-tight">{none(o.v) ? "None" : o.n}</span>
          </button>
        ))}
      </div>
      <button type="button" disabled={all} onClick={() => { const v = sel.value; root.querySelectorAll<HTMLTableRowElement>("#edl tr").forEach((_, k) => { if (kind === "fx" || k > 0) put(selOf(root, k, col), v); }); setAll(true); }}
        className="justify-self-center text-[12.5px] font-bold text-accent disabled:text-muted">{all ? "Applied to all shots ✓" : "Apply to all shots"}</button>
      {kind === "fx" && <p className="m-0 text-center text-[11.5px] leading-[1.45] text-muted">On the beat: the effect hits on the song&apos;s beats in this shot.</p>}
    </div>
  );
}
