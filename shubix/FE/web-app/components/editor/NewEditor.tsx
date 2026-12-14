"use client";
/** The new editor (the Beat Sync boards, "Shubix flows: Beat Sync" computer 8-13): React + Tailwind, a full window.
 * The top bar (close, the Reel's name, Saved, undo, the look, Export), the tools down the left with the open tool's
 * panel, the preview in the middle, the shot's settings on the right, the play controls and the timeline across the
 * bottom. The studio (engine.ts, views.ts) keeps doing the work underneath: this presses its controls and shows its
 * live parts (the picture, the timeline, a tool's controls, a shot's options), so every tool works as before.
 * Computers for now (1024 px and wider); phones keep the studio's editor until the phone boards are built. */
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { GLYPH_PATHS } from "@shubix/ui-web";
import { DOCK_CATEGORIES_DEF } from "@shubix/core/lib/editor-tools";
import { ClipPanel } from "./ClipPanel";
import { ShotTiles } from "./ShotTiles";
import { CaptionsPanel, TextPanel } from "./TextPanels";
import { ToolPanel } from "./ToolPanel";
import { BoardPanel, hasBoardPanel } from "./ToolPanels";
import { FirstTips } from "./FirstTips";
import { AskSheet } from "./AskSheet";
import { Live, press, rvOf, studioOf, useEditorState, useWide, type EditorState } from "./studioLink";
import { PreviewNote, ReadyScreen } from "./ReadyScreen";

const Sign = ({ name, size = 18 }: { name: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={GLYPH_PATHS[name] ?? "m12 3 2 6 6 3-6 2-2 7-2-7-6-2 6-3z"} />
  </svg>
);
const Line = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const I = {
  cut: "M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM6 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 7l12 10M8 17 20 7",
  bin: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  close: "M6 6l12 12M18 6L6 18", undo: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3", redo: "M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  prev: "M6 5v14M18 6l-9 6 9 6z", next: "M18 5v14M6 6l9 6-9 6z", full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  ask: "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z", pen: "M4 20h4L19 9l-4-4L4 16zM14 6l4 4",
};
const ICON_BTN = "grid size-[30px] place-items-center rounded-[10px] text-foreground opacity-75 transition hover:bg-foreground/8 hover:opacity-100 disabled:opacity-30";

/** the clock: the playhead's time and the Reel's length, read every frame while it plays */
function Clock({ root }: { root: HTMLElement }) {
  const [t, setT] = useState({ now: 0, dur: 0 });
  useEffect(() => {
    let raf = 0;
    const tick = () => { const st = studioOf(root); const now = st?.now ?? 0, dur = st?.dur ?? 0; setT((o) => (Math.abs(o.now - now) > 0.04 || o.dur !== dur ? { now, dur } : o)); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [root]);
  const f = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  return <span className="flex-none whitespace-nowrap text-[13px] font-bold tabular-nums">{f(t.now)} <span className="text-muted">/ {f(t.dur)}</span></span>;
}

/** the Reel's name: a click to rename it (the studio's own rename, its hidden field) */
function Title({ root, title }: { root: HTMLElement; title: string }) {
  const [edit, setEdit] = useState<string | null>(null);
  const done = (keep: boolean) => {
    if (edit === null) return;
    const v = edit; setEdit(null);
    if (!keep || !v.trim() || v === title) return;
    press(root, "#tbrename");
    const inp = root.querySelector<HTMLInputElement>("#tbnamein");
    if (inp) { inp.value = v; inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); }
  };
  if (edit !== null) return (
    <input autoFocus value={edit} maxLength={60} onChange={(e) => setEdit(e.target.value)} onBlur={() => done(true)} aria-label="The Reel's name"
      onKeyDown={(e) => { if (e.key === "Enter") done(true); else if (e.key === "Escape") done(false); }}
      className="h-9 w-[280px] rounded-[10px] border border-accent/60 bg-foreground/5 px-2.5 font-display text-[19px] font-extrabold text-foreground outline-none" />
  );
  return (
    <button type="button" onClick={() => setEdit(title)} title="Rename" className="group flex min-w-0 max-w-[420px] items-center gap-2 rounded-[10px] px-1 text-left">
      <b className="truncate font-display text-[21px] font-extrabold tracking-[-.01em]">{title}</b>
      <span className="text-muted opacity-0 transition group-hover:opacity-100"><Line d={I.pen} size={14} /></span>
    </button>
  );
}

function LookMenu({ root, s }: { root: HTMLElement; s: EditorState }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  if (!s.looks.length) return null;
  return (
    <div ref={box} className="relative">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="h-8 rounded-[10px] bg-foreground/8 px-2.5 text-[12px] font-bold whitespace-nowrap hover:bg-foreground/12">{s.look} ▾</button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+6px)] z-20 grid min-w-[160px] gap-0.5 rounded-[14px] border border-foreground/10 bg-background p-1.5 shadow-[0_18px_40px_rgba(0,0,0,.45)]">
          {s.looks.map((l) => (
            <button key={l.key} type="button" role="menuitemradio" aria-checked={l.name === s.look} onClick={() => { press(root, `#look [data-l="${l.key}"]`); setOpen(false); }}
              className="h-[34px] rounded-[10px] px-2.5 text-left text-[12.5px] font-bold hover:bg-foreground/8 aria-checked:bg-accent/14 aria-checked:text-accent">{l.name}</button>
          ))}
        </div>
      )}
    </div>
  );
}

function TopBar({ root, s }: { root: HTMLElement; s: EditorState }) {
  return (
    <header className="col-span-4 flex h-[60px] items-center gap-3.5 border-b border-foreground/8 px-6">
      <button type="button" aria-label="Close the editor" title="Close the editor" onClick={() => window.dispatchEvent(new Event("edx-leave"))} className="grid size-[38px] place-items-center rounded-[12px] bg-foreground/8 hover:bg-foreground/12"><Line d={I.close} size={16} /></button>
      <Title root={root} title={s.title} />
      {s.rv.editing && <span className="flex-none whitespace-nowrap rounded-[8px] bg-[rgba(46,230,176,.14)] px-2 py-[3px] text-[11px] font-extrabold text-[#2EE6B0]">✎ My edit</span>}
      <span className="text-[12px] font-semibold text-muted">{s.saved}</span>
      <span className="flex-1" />
      <button type="button" aria-label="Undo" title="Undo" disabled={!s.canUndo} onClick={() => press(root, "#undo")} className={ICON_BTN}><Line d={I.undo} /></button>
      <button type="button" aria-label="Redo" title="Redo" disabled={!s.canRedo} onClick={() => press(root, "#redo")} className={ICON_BTN}><Line d={I.redo} /></button>
      <LookMenu root={root} s={s} />
      <button type="button" onClick={() => press(root, "#topexport")}
        className="h-[38px] rounded-[12px] bg-gold px-[18px] text-[14px] font-extrabold text-[#1a1405] shadow-[0_8px_22px_-8px_rgba(217,164,65,.7)] hover:brightness-105">Export</button>
    </header>
  );
}

function Rail({ root, s }: { root: HTMLElement; s: EditorState }) {
  const item = "relative grid w-[62px] flex-none justify-items-center gap-[3px] rounded-[12px] py-[7px] text-[10px] font-bold transition";
  return (
    <nav aria-label="Editor tools" className="row-span-3 flex flex-col items-center gap-0.5 overflow-y-auto border-r border-foreground/8 py-2.5 [scrollbar-width:none]">
      <button type="button" aria-pressed={root.dataset.asking === "1"} onClick={() => press(root, root.dataset.asking === "1" ? "#chatclose" : "#tbchat")} className={`${item} text-accent hover:bg-foreground/8 aria-pressed:bg-gold aria-pressed:text-[#1a1405]`}><Line d={I.ask} /><span>Ask Shubix</span></button>
      {DOCK_CATEGORIES_DEF.map(([k, name, pro]) => (
        <button key={k} type="button" aria-pressed={root.dataset.asking !== "1" && railOn(root, s.tool, k)} onClick={() => { if (root.dataset.asking === "1") press(root, "#chatclose"); press(root, `#dock .tool[data-tool="${k}"]`); }}
          className={`${item} opacity-80 hover:bg-foreground/8 hover:opacity-100 aria-pressed:bg-gold aria-pressed:text-[#1a1405] aria-pressed:opacity-100`}>
          <Sign name={name} /><span>{name}</span>
          {pro && <b className="absolute right-0.5 top-0.5 rounded-[4px] bg-accent px-[3px] py-px text-[7px] leading-[1.2] font-extrabold text-on-accent">PRO</b>}
        </button>
      ))}
    </nav>
  );
}

/** Media (board 9): Your clips / Photos, the clips as a grid of three (the studio's own cards, so dragging to reorder
 * and removing work as before), + Add clips (the studio's own file picker); clips dropped here are added too */
function MediaPanel({ root }: { root: HTMLElement }) {
  const [, tick] = useState(0);
  const kind = root.querySelector<HTMLElement>('#ftabs [aria-pressed="true"]')?.dataset.ft ?? "videos";
  const tab = (ft: string) => { press(root, `#ftabs [data-ft="${ft}"]`); tick((n) => n + 1); };
  const seg = "h-8 flex-1 rounded-[10px] text-[12.5px] font-bold text-muted aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-[0_2px_8px_rgba(0,0,0,.25)]";
  return (
    <div className="flex min-w-0 flex-col gap-3"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); root.querySelector("#dropzone")?.dispatchEvent(new DragEvent("drop", { dataTransfer: e.dataTransfer, bubbles: true, cancelable: true })); }}>
      <div role="group" aria-label="Clips or photos" className="flex gap-1 rounded-[12px] bg-foreground/6 p-1">
        <button type="button" aria-pressed={kind !== "photos"} onClick={() => tab("videos")} className={seg}>Your clips</button>
        <button type="button" aria-pressed={kind === "photos"} onClick={() => tab("photos")} className={seg}>Photos</button>
      </div>
      <Live root={root} sel="#clips"
        add="!grid !grid-cols-3 !gap-2 !p-0 !m-0 !overflow-visible [&>.clip]:!relative [&>.clip]:!m-0 [&>.clip]:!aspect-[9/16] [&>.clip]:!h-auto [&>.clip]:!w-auto [&>.clip]:!min-w-0 [&>.clip]:!overflow-hidden [&>.clip]:!rounded-[10px] [&>.clip]:!border-0 [&>.clip]:!bg-foreground/8 [&>.clip]:!p-0 [&>.clip]:!shadow-none [&>.clip]:!transform-none [&>.clip]:!transition-none [&>.clip]:cursor-grab [&_.th]:!absolute [&_.th]:!inset-0 [&_.th]:!size-full [&_.th]:!rounded-none [&_.th]:!object-cover [&_.cv]:!absolute [&_.cv]:!inset-0 [&_.cv]:!size-full [&_.cv]:!object-cover [&_.meta]:!hidden [&_.clip-status]:!hidden [&_.cnum]:!left-1 [&_.cnum]:!top-1 [&_.cnum]:!h-5 [&_.cnum]:!min-w-5 [&_.cnum]:!text-[10px] [&_.del]:!absolute [&_.del]:!right-1 [&_.del]:!top-1 [&_.del]:!grid [&_.del]:!size-5 [&_.del]:!place-items-center [&_.del]:!rounded-full [&_.del]:!bg-black/60 [&_.del]:!p-0 [&_.del]:!text-[13px] [&_.del]:!leading-none [&_.del]:!text-white [&_.del]:!opacity-0 [&>.clip:hover_.del]:!opacity-100" />
      <button type="button" onClick={() => press(root, "#dropzone")}
        className="h-10 rounded-[14px] border border-foreground/12 bg-foreground/5 text-[13.5px] font-bold hover:border-accent/60">+ Add {kind === "photos" ? "photos" : "clips"}</button>
    </div>
  );
}

type ShotApi = { edit?: { start: number; src: number }[]; segAt?: (t: number) => number; now?: number; kfSeek?: (t: number) => Promise<void>;
  shotCs?: () => Record<string, number | undefined> | null; shotSet?: (p: Record<string, number | boolean | undefined>) => void;
  sources?: { card?: HTMLElement }[] };
/** the shot the tools work on: the chosen one (the playhead goes into it first), else the one under the playhead */
async function intoShot(root: HTMLElement, st: ShotApi | undefined) {
  const t = root.querySelector("#inspect-shot-title")?.textContent ?? "", k = root.classList.contains("shotpick") ? parseInt(t.replace(/\D/g, ""), 10) - 1 : -1, e = st?.edit?.[k];
  if (e && st?.segAt?.(st.now ?? 0) !== k) await st?.kfSeek?.(e.start + 0.05);
}

/** Filters (board 10, 26): Filters / Adjust. A filter is a colour recipe on the shot (its own colour settings, so
 * every shot can have its own), with Strength and Apply to all shots; Adjust: four sliders and the Reel's extras */
const FILTERS: { name: string; css: string; v: Record<string, number> }[] = [
  { name: "None", css: "none", v: {} },
  { name: "Warm", css: "sepia(.35) saturate(1.25)", v: { warm: 0.5, sat: 0.1, bri: 0.03 } },
  { name: "Film", css: "contrast(.85) saturate(.75) sepia(.2)", v: { con: -0.15, sat: -0.25, warm: 0.15, vig: 0.35 } },
  { name: "Vivid", css: "saturate(1.6) contrast(1.12)", v: { sat: 0.45, con: 0.15 } },
  { name: "Mono", css: "grayscale(1) contrast(1.1)", v: { sat: -1, con: 0.1 } },
  { name: "Teal", css: "hue-rotate(-18deg) saturate(1.25)", v: { warm: -0.45, sat: 0.15, con: 0.1 } },
  { name: "Fade", css: "contrast(.75) brightness(1.08) saturate(.8)", v: { con: -0.3, bri: 0.08, sat: -0.15 } },
  { name: "Bright", css: "brightness(1.18) saturate(1.1)", v: { bri: 0.18, sat: 0.1 } },
];
const COLOUR_KEYS = ["bri", "con", "sat", "warm", "vig"];
function recipe(f: number, amt: number) { const o: Record<string, number> = {}; for (const k of COLOUR_KEYS) o[k] = +((FILTERS[f].v[k] ?? 0) * amt).toFixed(3); return o; }
function FiltersPanel({ root }: { root: HTMLElement }) {
  const [tab, setTab] = useState<"f" | "a">("f");
  const [pick, setPick] = useState(0), [amt, setAmt] = useState(70), [, tick] = useState(0);
  const st = studioOf(root) as ShotApi | undefined;
  const set = (p: Record<string, number | boolean | undefined>) => { void intoShot(root, st).then(() => { st?.shotSet?.(p); tick((n) => n + 1); }); };
  const shot = st?.edit?.[st?.segAt?.(st.now ?? 0) ?? 0];
  const th = (() => { try { return st?.sources?.[shot?.src ?? 0]?.card?.querySelector<HTMLCanvasElement>(".th")?.toDataURL("image/jpeg", 0.6) ?? ""; } catch { return ""; } })();
  const c = st?.shotCs?.() ?? {};
  const seg = "h-8 flex-1 rounded-[10px] text-[12.5px] font-bold text-muted aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-[0_2px_8px_rgba(0,0,0,.25)]";
  const sw = (id: string, name: string) => {
    const box = root.querySelector<HTMLInputElement>("#" + id);
    if (!box) return null;
    return (
      <label key={id} className="flex min-h-10 cursor-pointer items-center justify-between gap-3 rounded-[12px] bg-foreground/5 px-3 text-[13px] font-bold">
        <span>{name}</span>
        <input type="checkbox" role="switch" defaultChecked={box.checked} onChange={() => box.click()} className="size-4 accent-[var(--accent)]" />
      </label>
    );
  };
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div role="group" aria-label="Filters or adjust" className="flex gap-1 rounded-[12px] bg-foreground/6 p-1">
        <button type="button" aria-pressed={tab === "f"} onClick={() => setTab("f")} className={seg}>Filters</button>
        <button type="button" aria-pressed={tab === "a"} onClick={() => setTab("a")} className={seg}>Adjust</button>
      </div>
      {tab === "f" ? (
        <>
          {/* a phone: one row to scroll sideways, Strength and Apply to all in view under it (board Phone-6) */}
          <div className="grid grid-cols-4 gap-2 max-lg:flex max-lg:overflow-x-auto max-lg:[scrollbar-width:none]">
            {FILTERS.map((f, i) => (
              <button key={f.name} type="button" aria-pressed={pick === i} onClick={() => { setPick(i); set(recipe(i, amt / 100)); }}
                className="group grid min-w-0 justify-items-center gap-1 text-[11px] font-bold text-muted aria-pressed:text-accent max-lg:w-[62px] max-lg:flex-none">
                <span className="block aspect-square w-full rounded-[10px] border-2 border-transparent bg-foreground/10 bg-cover bg-center group-aria-pressed:border-accent group-aria-pressed:shadow-[0_0_0_2px_rgba(212,168,67,.45)]"
                  style={{ backgroundImage: th ? `url(${th})` : undefined, filter: f.css }} />
                <span className="truncate">{f.name}</span>
              </button>
            ))}
          </div>
          <label className="grid gap-1.5">
            <span className="flex justify-between text-[13px] font-bold">Strength<span className="text-[12px] text-muted">{amt}%</span></span>
            <input type="range" min={0} max={100} value={amt} disabled={pick === 0} onChange={(e) => { const v = +e.target.value; setAmt(v); set(recipe(pick, v / 100)); }} className="w-full accent-[var(--accent)] disabled:opacity-40" />
          </label>
          <button type="button" onClick={() => set({ ...recipe(pick, amt / 100), all: true })} className="self-start text-[12.5px] font-bold text-muted hover:text-foreground">Apply to all shots</button>
        </>
      ) : (
        <>
          {([["bri", "Brightness"], ["con", "Contrast"], ["sat", "Colour"], ["warm", "Warmth"]] as const).map(([k, n]) => (
            <label key={k} className="grid gap-1.5 rounded-[12px] bg-foreground/5 p-3">
              <span className="flex justify-between text-[13px] font-bold">{n}<span className="text-[12px] text-muted">{Math.round((c[k] ?? 0) * 100)}</span></span>
              <input type="range" min={-1} max={1} step={0.05} value={c[k] ?? 0} onChange={(e) => set({ [k]: +e.target.value })} className="w-full accent-[var(--accent)]" />
            </label>
          ))}
          <button type="button" onClick={() => set({ bri: c.bri, con: c.con, sat: c.sat, warm: c.warm, all: true })} className="self-start text-[12.5px] font-bold text-muted hover:text-foreground">Apply to all shots</button>
          <b className="mt-1 text-[12px] font-extrabold tracking-[.08em] text-muted uppercase">Whole Reel</b>
          {sw("aitouch", "Auto touch-ups")}{sw("fxbars", "Movie bars")}{sw("fxtint", "Colour flash on beats")}{sw("fxbw", "Black & white till the drop")}
        </>
      )}
    </div>
  );
}

/** a studio panel in the new editor: its own heading and long description line go (the column has the tool's name),
 * and one set of text sizes everywhere, so no field, placeholder or note is bigger than the rest */
const PANEL_TEXT = "!static !m-0 !flex !flex-col !gap-3 !border-0 !bg-transparent !p-0 !text-[13px] !shadow-none [&_.sheetHeader]:!hidden [&_.sheetDescription]:!hidden [&_.label]:!m-0 [&_.label]:!mt-1 [&_.label]:!text-[11.5px] [&_.label]:!tracking-[.06em] [&_.tog]:!text-[13px] [&_.tog]:!leading-[1.4] [&_.fname]:!text-[12px] [&_p]:!text-[12px] [&_p]:!leading-[1.45] [&_.hint]:!text-[12px] [&_button]:!text-[12.5px] [&_input]:!text-[13.5px] [&_input::placeholder]:!text-[13px] [&_textarea]:!text-[13.5px] [&_textarea::placeholder]:!text-[13px] [&_select]:!h-10 [&_select]:!text-[13px] [&_select]:!min-w-0 [&_select]:!max-w-full [&_.row]:!flex-wrap [&_.row]:!gap-2 [&_[aria-pressed]]:!h-8 [&_[aria-pressed]]:!min-h-0 [&_[aria-pressed]]:!px-2.5 [&_[aria-pressed]]:!py-0 [&_[aria-pressed]]:!text-[12.5px] [&_[role=group]]:!flex-wrap [&_[role=group]]:!gap-1 [&_[aria-pressed]]:!min-w-fit [&_[aria-pressed]]:!flex-auto [&_[data-shape]]:!size-8 [&_[data-shape]]:!min-h-0 [&_[data-shape]]:!p-0 [&_.ovlist_input]:!h-10 [&_.ovlist_button]:!min-h-0 [&_.sstile[aria-pressed=true]]:!outline-2 [&_.sstile[aria-pressed=true]]:!outline-accent [&_.sstile[aria-pressed=true]]:!outline-offset-1 [&_.sstile[aria-pressed=true]]:!bg-accent/15 [&_button[aria-pressed=true]:not(.sstile)]:!border-accent [&_button[aria-pressed=true]:not(.sstile)]:!bg-gold [&_button[aria-pressed=true]:not(.sstile)]:!text-[#1a1405] [&_.chip.on]:!bg-gold [&_.chip.on]:!text-[#1a1405] [&_.cb.on]:!text-accent";

/** the rail's lit tool: Stickers is the Text tool opened at its stickers, so the one that was pressed is lit */
const railOn = (root: HTMLElement, tool: string, k: string) => k === "stickers" ? tool === "text" && root.dataset.sub === "stickers" : k === "text" ? tool === "text" && root.dataset.sub !== "stickers" : tool === k;

/** the open tool's controls: the studio's own panel for that tool, here (its heading, then everything it has) */
const wideNow = () => typeof matchMedia !== "undefined" && matchMedia("(min-width: 1024px)").matches;
function Panel({ root, s }: { root: HTMLElement; s: EditorState }) {
  if (!s.tool) return <div />;
  const name = s.tool === "text" && root.dataset.sub === "stickers" ? "Stickers" : DOCK_CATEGORIES_DEF.find(([k]) => k === s.tool)?.[1] ?? "";
  return (
    <section aria-label={name} className="flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto border-r border-foreground/8 p-4">
      {s.tool === "media" || !wideNow() ? <h4 className="m-0 font-display text-[17px] font-extrabold">{name}</h4>
        : <KeepBar name={name} onX={() => { toolKeep(root, false); press(root, '#dock .tool[data-tool="media"]'); }} onOk={() => { toolKeep(root, true); press(root, '#dock .tool[data-tool="media"]'); }} />}
      {s.tool === "media" ? <MediaPanel root={root} /> : s.tool === "look" ? <FiltersPanel root={root} /> : s.tool === "text" ? <TextPanel root={root} />
        : s.tool === "captions" && (studioOf(root) as { kind?: string } | undefined)?.kind !== "talk" ? <CaptionsPanel root={root} />
        : hasBoardPanel(s.tool) ? <BoardPanel key={s.tool} root={root} tool={s.tool} />
        : <ToolPanel key={s.tool} root={root} sel={`#panels .panel[data-panel="${s.tool}"], .panel[data-panel="${s.tool}"]`} />}
    </section>
  );
}

function Stage({ root, s }: { root: HTMLElement; s: EditorState }) {
  return (
    <div className="relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden bg-black/25 p-3.5 in-data-[theme=light]:bg-black/5">
      <div className="relative h-full max-h-full">
        <Live root={root} sel="#s3 .pvbox, .pvbox" className="h-full"
          add="!relative !m-0 !grid !h-full !w-auto !max-w-full !place-items-center !overflow-hidden !rounded-[12px] !bg-black !p-0 !leading-none [&_canvas#out]:!h-full [&_canvas#out]:!w-auto [&_canvas#out]:!rounded-none [&_canvas#out]:!shadow-none !shadow-none [&_.frameCounter]:!hidden [&_.previewPlay]:!hidden" />
        <span className="pointer-events-none absolute left-2.5 top-2.5 z-[4] rounded-[6px] bg-black/55 px-[7px] py-[3px] text-[10px] font-extrabold text-white">{s.look}</span>
        <PreviewNote loading={s.loading} />
        <button type="button" onClick={() => press(root, "#tbchat")}
          className="absolute bottom-2.5 right-2.5 z-[4] flex h-8 max-w-[calc(100%-20px)] items-center gap-1.5 truncate rounded-[11px] bg-gold px-3 text-[12px] font-extrabold whitespace-nowrap text-[#1a1405] shadow-[0_6px_18px_rgba(0,0,0,.4)]">✦ Chat with Shubix</button>
      </div>
    </div>
  );
}

/** the right column (boards 9, 10): "Nothing selected", or the clicked shot: its name and length, six tools as chips
 * (Speed, Volume, Transition, Effect, Filters, Adjust; the open one gold), that tool's options under them (the studio's
 * own, without their popup's heading), and "All tools for this shot" */
const FIRST = ["sp", "vol", "tr", "fx", "filters", "adjust"];
/** one of the studio's sliders, drawn as the boards draw them (name and value on a line, the slider under) */
function StudioRange({ root, id, name, show }: { root: HTMLElement; id: string; name: string; show: (v: number) => string }) {
  const el = root.querySelector<HTMLInputElement>("#" + id), [v, setV] = useState(() => +(el?.value ?? 0));
  if (!el) return null;
  return (
    <label className="grid gap-1.5 rounded-[12px] bg-foreground/5 p-3">
      <span className="flex justify-between text-[13px] font-bold">{name}<span className="text-[12px] text-muted">{show(v)}</span></span>
      <input type="range" min={el.min} max={el.max} step={el.step} value={v} className="w-full accent-[var(--accent)]"
        onChange={(e) => { setV(+e.target.value); el.value = e.target.value; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); }} />
    </label>
  );
}
const pct = (v: number) => Math.round(v * 100) + "%", secs = (v: number) => v.toFixed(1) + " s";

/** Change song / Song part: the Beat Sync song step; a Manual edit Reel has no steps: the Add music sheet (boards 29 / 30) */
function changeSong(root: HTMLElement) {
  if ((studioOf(root) as { manual?: boolean } | undefined)?.manual) root.dispatchEvent(new CustomEvent("edx-insert", { detail: { k: "music" } }));
  else press(root, '[data-open-step="s1"]');
}

/** the song, clicked on the timeline (board 28): its name, volume, fades, the clips' own sound, its part, Change song,
 * Mute music */
function SongPanel({ root }: { root: HTMLElement }) {
  // board Desk-10: a list, each row its icon in a gold box, its name and its value; Volume and Fade open their sliders
  const [, tick] = useState(0), [openRow, setOpenRow] = useState("");
  const st = studioOf(root) as { songName?: string; section?: { start: number } } | undefined;
  const mv = root.querySelector<HTMLInputElement>("#mvol"), muted = mv?.value === "0";
  const cs = root.querySelector<HTMLElement>('#csnd [aria-pressed="true"]')?.dataset.c ?? "mute";
  const from = st?.section?.start ?? 0;
  const num = (id: string) => +(root.querySelector<HTMLInputElement>("#" + id)?.value ?? 0);
  const seg = "h-8 flex-1 rounded-[10px] text-[12px] font-bold text-muted aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-[0_2px_8px_rgba(0,0,0,.25)]";
  const Row = ({ icon, name, sub, on, danger }: { icon: string; name: string; sub?: string; on: () => void; danger?: boolean }) => (
    <button type="button" onClick={on} className={`flex w-full items-center gap-2.5 rounded-[12px] bg-foreground/5 px-2.5 py-[9px] text-left text-[13px] hover:bg-foreground/8 ${danger ? "text-danger" : ""}`}>
      <i className="grid size-[34px] flex-none place-items-center rounded-[10px] bg-accent/15 text-accent not-italic"><Line d={icon} size={16} /></i>
      <b className="min-w-0 flex-1">{name}{sub ? <small className="block text-[11px] font-semibold text-muted">{sub}</small> : null}</b>
    </button>
  );
  const toggle = (k: string) => setOpenRow((o) => (o === k ? "" : k));
  return (
    <>
      <h4 className="m-0 truncate font-display text-[15px] font-extrabold">{st?.songName || "Your song"}</h4>
      <div className="grid gap-1.5">
        <Row icon="M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6" name="Volume" sub={pct(num("mvol"))} on={() => toggle("vol")} />
        {openRow === "vol" && <StudioRange key={"v" + muted} root={root} id="mvol" name="Volume" show={pct} />}
        <Row icon="M3 18L9 6h6l6 12" name="Fade" sub={`In ${secs(num("mfin"))} · out ${secs(num("mfout"))}`} on={() => toggle("fade")} />
        {openRow === "fade" && <><StudioRange root={root} id="mfin" name="Fade in" show={secs} /><StudioRange root={root} id="mfout" name="Fade out" show={secs} /></>}
        <Row icon="M4 14v-4M8 17V7M12 20V4M16 16V8M20 13v-2" name="Beats" sub="Shown on the track · add or move markers" on={() => { root.dispatchEvent(new CustomEvent("edx-beatmarks")); press(root, '#dock .tool[data-tool="music"]'); }} />
        <Row icon="M9 18V6l11-2v12M6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM17 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" name="Song part" sub={`From ${Math.floor(from / 60)}:${String(Math.floor(from % 60)).padStart(2, "0")}`} on={() => changeSong(root)} />
        <Row icon="M4 6l6 6-6 6M12 18h8" name="Lower under voices" sub={cs === "voices" ? "On" : "Off"} on={() => { press(root, `#csnd [data-c="${cs === "voices" ? "mute" : "voices"}"]`); tick((x) => x + 1); }} />
        {root.querySelector("#clipsnd:not([hidden])") && (
          <div role="group" aria-label="Clips' own sound" className="flex gap-1 rounded-[12px] bg-foreground/6 p-1">
            {([["mute", "Off"], ["voices", "Voices"], ["all", "All"]] as const).map(([k, n]) => (
              <button key={k} type="button" aria-pressed={cs === k} onClick={() => { press(root, `#csnd [data-c="${k}"]`); tick((x) => x + 1); }} className={seg}>{n}</button>
            ))}
          </div>
        )}
        <Row icon="M4 8h13l-3-3M20 16H7l3 3" name="Change song" on={() => changeSong(root)} />
        <Row icon="M4 7h16M10 7V4h4v3M6 7l1 13h10l1-13" name={muted ? "Put the music back" : "Remove music"} danger={!muted} on={() => {
          if (!mv) return;
          if (+mv.value > 0) { mv.dataset.was = mv.value; mv.value = "0"; } else mv.value = mv.dataset.was && +mv.dataset.was > 0 ? mv.dataset.was : "1";
          mv.dispatchEvent(new Event("input", { bubbles: true })); mv.dispatchEvent(new Event("change", { bubbles: true })); tick((x) => x + 1);
        }} />
      </div>
    </>
  );
}

/** a photo or video on top, clicked (board Desk-11): Size, Opacity, Animation and Mask as chips, the open one's control
 * under them, then Replace and Delete. Drag it on the picture to move it. "All settings" shows the studio's full list. */
type LyApi = { lyNow?: () => { s: number; op: number; fin: number; fout: number; mask: string } | null; lyPut?: (k: string, v: number) => void; lyReplace?: (f: File) => Promise<void> };
function PhotoPanel({ root }: { root: HTMLElement }) {
  const [tab, setTab] = useState("size"), [, tick] = useState(0), [more, setMore] = useState(false);
  const st = studioOf(root) as LyApi | undefined, L = st?.lyNow?.();
  const file = useRef<HTMLInputElement>(null);
  if (!L) return <h4 className="m-0 font-display text-[15px] font-extrabold">Photo</h4>;
  const put = (k: string, v: number) => { st?.lyPut?.(k, v); tick((n) => n + 1); };
  const chip = "h-8 rounded-[10px] border border-foreground/10 bg-foreground/5 px-[11px] text-[12.5px] font-bold hover:border-accent/60 aria-pressed:border-transparent aria-pressed:bg-gold aria-pressed:text-[#1a1405]";
  const Slider = ({ name, v, min, max, step, fmt, marks, k }: { name: string; v: number; min: number; max: number; step: number; fmt: (x: number) => string; marks: string[]; k: string }) => (
    <label className="grid gap-1.5 rounded-[14px] bg-foreground/5 px-3 py-2.5">
      <span className="flex justify-between text-[13px] font-bold">{name}<span className="text-[12px] font-semibold text-muted">{fmt(v)}</span></span>
      <input type="range" min={min} max={max} step={step} defaultValue={v} onChange={(e) => put(k, +e.target.value)} className="w-full accent-[var(--accent)]" />
      <span className="flex justify-between text-[10.5px] font-bold text-muted">{marks.map((m) => <span key={m}>{m}</span>)}</span>
    </label>
  );
  const masks = [...root.querySelectorAll<HTMLButtonElement>("#lyedit [data-m]")];
  return (
    <>
      <h4 className="m-0 font-display text-[15px] font-extrabold">Photo</h4>
      <div className="flex flex-none flex-wrap gap-1.5">
        {([["size", "Size"], ["op", "Opacity"], ["anim", "Animation"], ["mask", "Mask"]] as const).map(([k, n]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={chip}>{n}</button>
        ))}
      </div>
      {tab === "size" && <Slider key="s" k="s" name="Size" v={L.s} min={0.1} max={2} step={0.01} fmt={pct} marks={["10%", "100%", "200%"]} />}
      {tab === "op" && <Slider key="op" k="op" name="Opacity" v={L.op} min={0} max={1} step={0.05} fmt={(x) => String(Math.round(x * 100))} marks={["0", "50", "100"]} />}
      {tab === "anim" && <><Slider key="fin" k="fin" name="Fade in" v={L.fin} min={0} max={2} step={0.1} fmt={secs} marks={["0", "1 s", "2 s"]} /><Slider key="fout" k="fout" name="Fade out" v={L.fout} min={0} max={2} step={0.1} fmt={secs} marks={["0", "1 s", "2 s"]} /></>}
      {tab === "mask" && (
        <div className="flex flex-wrap gap-1.5">
          {masks.map((m) => <button key={m.dataset.m} type="button" aria-pressed={L.mask === m.dataset.m} onClick={() => { m.click(); tick((n) => n + 1); }} className={chip}>{m.textContent?.trim()}</button>)}
        </div>
      )}
      <div className="flex gap-2">
        <button type="button" onClick={() => file.current?.click()} className="h-10 flex-1 rounded-[12px] bg-foreground/8 text-[13px] font-bold hover:bg-foreground/12">Replace</button>
        <button type="button" onClick={() => press(root, "#lyedit [data-lydel]")} className="h-10 flex-1 rounded-[12px] bg-danger/12 text-[13px] font-bold text-danger hover:bg-danger/20">Delete</button>
      </div>
      <input ref={file} type="file" accept="image/*,video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void st?.lyReplace?.(f).then(() => tick((n) => n + 1)); }} />
      <p className="m-0 text-[12px] text-muted">Drag it on the picture to move it. Drag its corner to resize.</p>
      <button type="button" onClick={() => setMore((x) => !x)} className="self-start text-[12.5px] font-bold text-muted hover:text-foreground">{more ? "Fewer settings ‹" : "All settings ›"}</button>
      {more && <ToolPanel root={root} sel="#lyedit" />}
    </>
  );
}

/** under Volume (board 10): Fade in, Fade out (the shot's own fades, as its Fade tool sets them) and Apply to all shots */
type Cs = { vol?: number; mus?: number; fin?: number; fout?: number };
function VolumeExtras({ root }: { root: HTMLElement }) {
  const [, tick] = useState(0);
  const st = studioOf(root) as { shotCs?: () => Cs | null; shotSet?: (p: Cs & { all?: boolean }) => void } | undefined;
  const c = st?.shotCs?.();
  if (!c) return null;
  const set = (p: Cs & { all?: boolean }) => { st?.shotSet?.(p); tick((n) => n + 1); };
  const chip = "h-8 rounded-[10px] border border-foreground/10 bg-foreground/5 px-[11px] text-[12.5px] font-bold hover:border-accent/60 aria-pressed:border-transparent aria-pressed:bg-gold aria-pressed:text-[#1a1405]";
  return (
    <div className="flex flex-none flex-wrap items-center gap-1.5">
      <button type="button" aria-pressed={(c.fin ?? 0) > 0} onClick={() => set({ fin: (c.fin ?? 0) > 0 ? 0 : 0.5 })} className={chip}>Fade in</button>
      <button type="button" aria-pressed={(c.fout ?? 0) > 0} onClick={() => set({ fout: (c.fout ?? 0) > 0 ? 0 : 1 })} className={chip}>Fade out</button>
      <span className="flex-1" />
      <button type="button" onClick={() => set({ vol: c.vol, mus: c.mus, fin: c.fin, fout: c.fout, all: true })} className="text-[12.5px] font-bold text-muted hover:text-foreground">Apply to all shots</button>
    </div>
  );
}

/** every tool and popup: what you tap shows in the preview (play to see it); only ✓ keeps it, ✕ puts it back */
const popKeep = (root: HTMLElement, sheet: EditorState["sheet"], ok: boolean) => press(root, sheet === "shot" ? (ok ? "#ssok" : "#ssx") : ok ? "#ctpopok" : "#ctpopx");
const toolKeep = (root: HTMLElement, ok: boolean) => press(root, ok ? "#pdone" : "#pclose");
function KeepBar({ name, onX, onOk }: { name: string; onX: () => void; onOk: () => void }) {
  return (
    <div className="flex flex-none items-center gap-2">
      <button type="button" aria-label="Cancel: put it back" title="Cancel" onClick={onX} className="grid size-8 flex-none place-items-center rounded-[10px] bg-foreground/8 hover:bg-foreground/12"><Line d={I.close} size={14} /></button>
      <b className="min-w-0 flex-1 truncate text-center text-[13.5px]">{name}</b>
      <button type="button" aria-label="Done: keep it" title="Done" onClick={onOk} className="grid size-8 flex-none place-items-center rounded-[10px] bg-gold text-[#1a1405]"><Line d="M5 12.5l4.5 4.5L19 7.5" size={16} /></button>
    </div>
  );
}

/** a phone tool's ✕ / ✓, as VN: at the very bottom, ✕ left, ✓ right, the tool's name between */
function PhoneKeep({ name, onX, onOk }: { name: string; onX: () => void; onOk: () => void }) {
  return (
    <div className="flex h-[52px] flex-none items-center border-t border-foreground/8 px-1.5">
      <button type="button" aria-label="Cancel: put it back" title="Cancel" onClick={onX} className="grid size-11 flex-none place-items-center rounded-[12px] active:bg-foreground/8"><Line d={I.close} size={22} /></button>
      <b className="min-w-0 flex-1 truncate text-center text-[13px] font-bold text-muted">{name}</b>
      <button type="button" aria-label="Done: keep it" title="Done" onClick={onOk} className="grid size-11 flex-none place-items-center rounded-[12px] text-accent active:bg-foreground/8"><Line d="M5 12.5l4.5 4.5L19 7.5" size={24} /></button>
    </div>
  );
}

function Right({ root, s, pick }: { root: HTMLElement; s: EditorState; pick: "" | "song" | "photo" }) {
  const [all, setAll] = useState(false), speed = useSpeed(root);
  const [act, setAct] = useState("");
  // a text chosen on the picture or the timeline: said here, not "Nothing selected" (its settings are in the Text panel)
  const [textOn, setTextOn] = useState(false);
  useEffect(() => { const t = setInterval(() => setTextOn(((studioOf(root) as PicApi | undefined)?.ovSel ?? -1) >= 0), 300); return () => clearInterval(t); }, [root]);
  // another shot picked: its chips start closed (not when the pick blinks off while a popup closes and opens)
  const shot = s.picked ? s.shotTitle : "", last = useRef("");
  useEffect(() => { if (shot && shot !== last.current) { if (last.current) { setAct(""); setAll(false); } last.current = shot; } }, [shot]);
  // a shot picked: the text chosen before is let go (Split and Delete then acted on that text, not the shot, 2026-12-11)
  useEffect(() => { if (shot) { const st = studioOf(root) as PicApi | undefined; if ((st?.ovSel ?? -1) >= 0) st?.ovSelect?.(-1); } }, [shot, root]);
  // a shot clicked with nothing open: its Speed opens by itself (board 8, "Speed first")
  // (the pick blinks off for a moment after a click: the timers are not cancelled by it, they check the shot is still the one)
  const firstOpen = useRef(""), spOpen = useRef(false), shotNow = useRef(""), openRef = useRef<(k: string) => void>(() => {});
  spOpen.current = !!speed.sp; shotNow.current = shot;
  useEffect(() => {
    if (!shot || firstOpen.current === shot) return;
    firstOpen.current = shot;
    setTimeout(() => { if (shotNow.current === shot && !spOpen.current && !root.querySelector("#shotsheet:not([hidden]), #ctpop:not([hidden])")) openRef.current("sp"); }, 300);
    setTimeout(() => { if (shotNow.current === shot && !spOpen.current && firstOpen.current === shot && !root.querySelector("#shotsheet:not([hidden]), #ctpop:not([hidden])")) press(root, '#shottoolgrid [data-st="sp"]'); }, 1200);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once a shot
  }, [shot]);
  const byAct = new Map(s.shotTools.map((t) => [t.act, t]));
  const main = FIRST.map((k) => k === "filters" ? { act: k, name: "Filters", off: false } : byAct.get(k)).filter((t): t is NonNullable<typeof t> => !!t);
  const tools = all ? [...main, ...s.shotTools.filter((t) => !FIRST.includes(t.act))] : main;
  const open = (k: string) => {
    if (s.sheet) popKeep(root, s.sheet, false);   // not kept without ✓
    if (speed.sp) speed.done(false);
    if (k === act) { setAct(""); return; }
    setAct(k);
    if (k === "sp") { press(root, '#shottoolgrid [data-st="sp"]'); return; }   // views.ts: "edx-speed" (useSpeed)
    if (k === "filters") { press(root, '#dock .tool[data-tool="look"]'); return; }
    const pops = ["#shotsheet", "#ctpop"].map((id) => root.querySelector<HTMLElement>(id)).filter((x): x is HTMLElement => !!x);
    const was = pops.map((x) => !x.hidden), sel = `#shottoolgrid [data-st="${k}"]`, t0 = performance.now();
    press(root, sel);
    // the studio opens it a moment later (it moves the playhead into the shot first): wait for it; nothing after 0.8 s
    // means the press closed one already open on this tool, so press again; one popup at a time (the earlier one goes)
    let again = false;
    const check = () => {
      const open = pops.map((x) => !x.hidden);
      if (open.some((o, i) => o && !was[i]) || (open.some(Boolean) && performance.now() - t0 > 500)) {
        if (open.filter(Boolean).length > 1) pops.forEach((x, i) => { if (was[i]) x.hidden = true; });
        return;
      }
      if (performance.now() - t0 > 800 && !again) { again = true; press(root, sel); }
      if (performance.now() - t0 < 2000) setTimeout(check, 80);
    };
    setTimeout(check, 80);
  };
  openRef.current = open;
  // a trim, split or delete on the timeline: the open popup closes first, its unkept changes put back (views.ts)
  const closeRef = useRef(() => {});
  closeRef.current = () => { if (speed.sp) speed.done(false); if (s.sheet) popKeep(root, s.sheet, false); setAct(""); };
  useEffect(() => { const on = () => closeRef.current(); root.addEventListener("edx-before-edit", on); return () => root.removeEventListener("edx-before-edit", on); }, [root]);
  return (
    <aside aria-label="The shot's settings" onClick={() => root.dispatchEvent(new CustomEvent("edx-outside-edit"))} className="flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto border-l border-foreground/8 p-4">
      {pick === "song" ? <SongPanel root={root} /> : pick === "photo" ? <PhotoPanel root={root} /> : textOn && !s.picked ? (
        <>
          <h4 className="m-0 font-display text-[15px] font-extrabold">Text</h4>
          <p className="m-0 text-[13px] text-muted">Double-click it on the picture to type. Drag it to move it; its style, font, colour and animation are in the Text panel.</p>
          <div className="flex gap-2">
            <button type="button" onClick={() => editIt(root, "text")} className="h-10 flex-1 rounded-[12px] bg-foreground/8 text-[13px] font-bold hover:bg-foreground/12">Edit text</button>
            <button type="button" onClick={() => { const i = (studioOf(root) as PicApi | undefined)?.ovSel ?? -1; if (i >= 0) deleteIt(root, { kind: "text", i }); }} className="h-10 flex-1 rounded-[12px] bg-danger/12 text-[13px] font-bold text-danger hover:bg-danger/20">Delete</button>
          </div>
        </>
      ) : !s.picked ? (
        <>
          <h4 className="m-0 font-display text-[15px] font-extrabold">Nothing selected</h4>
          <p className="m-0 text-[12.5px] leading-[1.45] text-muted">Click a shot, the song, a text or a photo on the timeline to change it here.</p>
          <div className="grid gap-1.5 rounded-[14px] border border-foreground/8 bg-foreground/5 p-3">
            <b className="text-[13px]">Shortcuts</b>
            <span className="text-[12px] text-muted">Space play · S split · Del delete · Ctrl Z undo</span>
          </div>
        </>
      ) : (
        <>
          <h4 className="m-0 flex flex-none items-baseline gap-1.5 font-display text-[15px] font-extrabold">{s.shotTitle}<span className="font-sans text-[13px] font-bold text-muted">· {s.shotLen}</span></h4>
          <div className="flex flex-none flex-wrap gap-1.5">
            {tools.map((t) => (
              <button key={t.act} type="button" disabled={t.off} aria-pressed={t.act === "filters" ? act === "filters" && s.tool === "look" : t.act === "sp" ? act === "sp" && !!speed.sp : act === t.act && !!s.sheet} onClick={() => open(t.act)}
                className={`h-8 rounded-[10px] border border-foreground/10 bg-foreground/5 px-[11px] text-[12.5px] font-bold hover:border-accent/60 disabled:opacity-40 aria-pressed:border-transparent aria-pressed:bg-gold aria-pressed:text-[#1a1405] ${t.act === "delete" ? "text-danger" : ""}`}>{t.name}</button>
            ))}
          </div>
          {speed.sp && act === "sp" && <><KeepBar name="Speed" onX={() => { speed.done(false); setAct(""); }} onOk={() => { speed.done(true); setAct(""); }} /><SpeedPanel key={speed.sp.n} root={root} /></>}
          {s.sheet && <KeepBar name={tools.find((t) => t.act === act)?.name ?? ""} onX={() => { popKeep(root, s.sheet, false); setAct(""); }} onOk={() => { popKeep(root, s.sheet, true); setAct(""); }} />}
          {s.sheet && (
            s.sheet === "tool" ? <ClipPanel key={act} root={root} k={act} /> : <ShotTiles key={act} root={root} kind={act === "tr" ? "tr" : "fx"} />
          )}
          {s.sheet === "tool" && act === "vol" && <VolumeExtras root={root} />}
          <span className="flex-1" />
          <button type="button" onClick={() => setAll((a) => !a)} className="flex-none self-start text-[12.5px] font-bold text-muted hover:text-foreground">{all ? "Fewer tools ‹" : "All tools for this shot ›"}</button>
        </>
      )}
    </aside>
  );
}

function Controls({ root, s }: { root: HTMLElement; s: EditorState }) {
  return (
    <div className="col-span-3 flex h-11 items-center gap-4 border-t border-foreground/8 px-4">
      <Clock root={root} />
      <span className="flex-1" />
      <button type="button" aria-label="Previous shot" title="Previous shot" onClick={() => press(root, "#pshot")} className={ICON_BTN}><Line d={I.prev} size={16} /></button>
      <button type="button" aria-label={s.playing ? "Pause" : "Play"} title={s.loading ? "Preview loading…" : s.playing ? "Pause" : "Play"} disabled={s.loading} onClick={() => press(root, "#play")} className="grid size-[34px] place-items-center rounded-[10px] bg-accent text-on-accent">
        {s.playing ? <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg> : <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>}
      </button>
      <button type="button" aria-label="Next shot" title="Next shot" onClick={() => press(root, "#nshot")} className={ICON_BTN}><Line d={I.next} size={16} /></button>
      <span className="flex-1" />
      <button type="button" aria-label="Split (S)" title="Split where the line is (S)" onClick={() => void splitIt(root)} className={ICON_BTN}><Line d={I.cut} size={16} /></button>
      <button type="button" aria-label="Delete (Del)" title="Delete what is chosen (Del)" onClick={() => deleteIt(root)} className={ICON_BTN}><Line d={I.bin} size={16} /></button>
      <button type="button" aria-label="Undo" title="Undo" disabled={!s.canUndo} onClick={() => press(root, "#undo")} className={ICON_BTN}><Line d={I.undo} size={16} /></button>
      <button type="button" aria-label="Redo" title="Redo" disabled={!s.canRedo} onClick={() => press(root, "#redo")} className={ICON_BTN}><Line d={I.redo} size={16} /></button>
      <button type="button" aria-label="Full screen" title="Full screen" onClick={() => press(root, "#pvfull")} className={ICON_BTN}><Line d={I.full} size={16} /></button>
      <span className="flex items-center gap-1 text-[12px] font-bold text-muted">Zoom
        <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => press(root, "#tlzo")} className="grid size-6 place-items-center rounded-md text-foreground hover:bg-foreground/8">−</button>
        <span className="size-1.5 rounded-full bg-foreground/60" />
        <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => press(root, "#tlzi")} className="grid size-6 place-items-center rounded-md text-foreground hover:bg-foreground/8">+</button>
      </span>
    </div>
  );
}

function Timeline({ root }: { root: HTMLElement }) {
  return (
    <div className="col-span-3 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden">
      <Live root={root} sel="#timelinecard .lanesbox, .lanesbox" add="!m-0 !border-0 !bg-transparent !p-0" className="min-w-0" />
    </div>
  );
}

/** right-click on the timeline (board 9, 22): a shot (Replace, Keyframe, Lock, Duplicate, Split, Delete), a text (Edit,
 * Duplicate, Delete), a photo (Edit, Duplicate, Delete), a shot's effect or camera move (Change, Remove); each with its key where it has one */
type Hit = { kind: "text" | "photo" | "effect" | "move" | "shot" | "music" | "voice"; i: number };
type Menu = { x: number; y: number; hit: Hit; replace: boolean; t: number; phone?: boolean };
type Lanes = { hit: (x: number, y: number) => Hit | null; effect: (k: number, v: string) => Promise<void>; openEffect: (k: number) => void; motion: (k: number) => Promise<void>;
  songSel: number; songPick: (k: number) => void; tAt?: (x: number) => number };
type Ov = { t0: number; t1: number; all?: boolean };
type MenuApi = { sources?: { name: string; removed?: boolean }[]; shotLock?: () => boolean; shotOp?: (op: string, a?: number) => boolean;
  edit?: { start: number; lock?: boolean }[]; segAt?: (t: number) => number; now?: number; dur?: number; kfSeek?: (t: number) => Promise<void>;
  overlays?: Ov[]; ovSelect?: (i: number) => void; ovRefresh?: () => void;
  layers?: { t0: number; t1: number }[]; layerSelect?: (i: number) => unknown; layerDelete?: () => unknown; layerTimes?: () => void; moveOff?: (i: number) => boolean;
  ovSel?: number; layerSel?: number; playing?: boolean; ovSplit?: (i: number) => boolean; layerSplit?: (i: number) => boolean;
  songSplit?: () => boolean; songPart?: (k: number, out: boolean) => boolean; songJoin?: () => boolean; songCuts?: number[]; songOff?: number[][] };
const lanesOf = (root: HTMLElement) => (root as HTMLElement & { __lanes?: Lanes }).__lanes;
/** what is chosen on the timeline: a text, a photo, a part of the song, a shot (else the shot under the playhead) */
function chosen(root: HTMLElement): Hit | null {
  const st = studioOf(root) as MenuApi | undefined, ln = lanesOf(root);
  if (!st) return null;
  if ((st.ovSel ?? -1) >= 0) return { kind: "text", i: st.ovSel! };
  if ((st.layerSel ?? -1) >= 0) return { kind: "photo", i: st.layerSel! };
  if (ln && ln.songSel >= 0) return { kind: "music", i: ln.songSel };
  return { kind: "shot", i: st.segAt?.(st.now ?? 0) ?? -1 };
}
const partOut = (st: MenuApi | undefined, k: number) => (st?.songOff ?? []).some((r) => Math.abs(r[0] - [0, ...(st?.songCuts ?? [])][k]) < 0.01);
/** Split (S, the scissors, the menus): where the playhead is, the chosen thing (VN's way); `at` moves the playhead there first */
async function splitIt(root: HTMLElement, hit: Hit | null = chosen(root), at?: number) {
  const st = studioOf(root) as MenuApi | undefined;
  if (!st || !hit) return;
  if (st.playing) press(root, "#play");
  if (at !== undefined) await st.kfSeek?.(at);
  if (hit.kind === "text") st.ovSplit?.(hit.i);
  else if (hit.kind === "photo") st.layerSplit?.(hit.i);
  else if (hit.kind === "music") st.songSplit?.();
  else if (hit.kind === "shot" && (st.segAt?.(st.now ?? 0) ?? -1) >= 0) st.shotOp?.("split");
}
/** Delete (Del, the bin): the chosen text, photo, part of the song (it goes silent; again: it comes back) or shot */
function deleteIt(root: HTMLElement, hit: Hit | null = chosen(root)) {
  const st = studioOf(root) as MenuApi | undefined;
  if (!st || !hit) return;
  if (hit.kind === "text") { st.overlays?.splice(hit.i, 1); st.ovSelect?.(-1); st.ovRefresh?.(); }
  else if (hit.kind === "photo") void Promise.resolve(st.layerSelect?.(hit.i)).then(() => st.layerDelete?.());
  else if (hit.kind === "music") st.songPart?.(hit.i, !partOut(st, hit.i));
  else if (hit.kind === "effect") void lanesOf(root)?.effect(hit.i, "none");
  else if (hit.kind === "move") st.moveOff?.(hit.i);
  else if (hit.kind === "shot" && root.classList.contains("shotpick")) press(root, '#shottoolgrid [data-st="delete"]');
}
function ShotMenu({ root, s }: { root: HTMLElement; s: EditorState }) {
  const [m, setM] = useState<Menu | null>(null);
  useEffect(() => {
    const box = root.querySelector<HTMLElement>(".lanesbox");
    if (!box) return;
    const open = (e: MouseEvent) => {
      e.preventDefault();
      const hit = lanesOf(root)?.hit(e.clientX, e.clientY), st = studioOf(root) as MenuApi | undefined;
      if (!hit || hit.kind === "voice") return;
      const t = lanesOf(root)?.tAt?.(e.clientX) ?? st?.now ?? 0;
      const place = () => setM({ x: Math.min(e.clientX, innerWidth - 230), y: Math.min(e.clientY, innerHeight - (hit.kind === "shot" ? 290 : 200)), hit, replace: false, t });
      if (hit.kind === "music") { lanesOf(root)?.songPick(hit.i); place(); return; }
      if (hit.kind === "text") { st?.ovSelect?.(hit.i); place(); return; }
      if (hit.kind === "photo") { void st?.layerSelect?.(hit.i); place(); return; }
      if (hit.kind === "effect" || hit.kind === "move") { place(); return; }
      const at = { clientX: e.clientX, clientY: e.clientY, bubbles: true, pointerId: 1, isPrimary: true, button: 0 };
      e.target?.dispatchEvent(new PointerEvent("pointerdown", at));
      e.target?.dispatchEvent(new PointerEvent("pointerup", at));
      requestAnimationFrame(() => { if (root.classList.contains("shotpick")) place(); });
    };
    // a phone: the selected shot tapped again (views.ts): the same menu, over the shot
    const again = (e: Event) => {
      const d = (e as CustomEvent<{ x: number; y: number; k: number }>).detail, t = lanesOf(root)?.tAt?.(d.x) ?? (studioOf(root) as MenuApi | undefined)?.now ?? 0;
      setM({ x: Math.max(8, Math.min(d.x - 165, innerWidth - 338)), y: Math.max(8, d.y - 92), hit: { kind: "shot", i: d.k }, replace: false, t, phone: true });
    };
    box.addEventListener("contextmenu", open); root.addEventListener("edx-shotmenu", again);
    return () => { box.removeEventListener("contextmenu", open); root.removeEventListener("edx-shotmenu", again); };
  }, [root, s.editing]);
  useEffect(() => {
    if (!m) return;
    const away = (e: Event) => { if (!(e.target as Element)?.closest?.("[data-shotmenu]")) setM(null); };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setM(null);
      else if ((e.key === "Delete" || e.key === "Backspace") && m.hit.kind !== "shot") { e.preventDefault(); del(); }
      else if (e.key.toLowerCase() === "s" && m.hit.kind !== "effect" && m.hit.kind !== "move") { e.preventDefault(); split(); }
    };
    document.addEventListener("pointerdown", away, true); document.addEventListener("keydown", key); window.addEventListener("blur", () => setM(null), { once: true });
    return () => { document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", key); };
  });
  if (!m) return null;
  const st = studioOf(root) as MenuApi | undefined;
  const sources = st?.sources ?? [], k = m.hit.i, locked = m.hit.kind === "shot" && !!st?.edit?.[parseInt(s.shotTitle.replace(/\D/g, ""), 10) - 1]?.lock;
  const into = async () => { const n = parseInt(s.shotTitle.replace(/\D/g, ""), 10) - 1, e = st?.edit?.[n]; if (e && st?.segAt?.(st.now ?? 0) !== n) await st?.kfSeek?.(e.start + 0.05); };
  const tool = (act: string) => { root.dataset.edxUsing = act; press(root, `#shottoolgrid [data-st="${act}"]`); setM(null); };
  // copy: right after the original (the same length), as far as the Reel goes
  const after = (a: number, b: number) => { const D = st?.dur ?? b, len = b - a, t0 = Math.min(b, Math.max(0, D - len)); return [t0, Math.min(D, t0 + len)]; };
  function del() { setM(null); deleteIt(root, m!.hit); }
  function split() { setM(null); void splitIt(root, m!.hit, m!.t); }
  const songOut = m.hit.kind === "music" && partOut(st, k);
  const dup = () => {
    setM(null);
    if (m.hit.kind === "text" && st?.overlays?.[k]) { const o = st.overlays[k], [t0, t1] = o.all ? [0, st.dur ?? o.t1] : after(o.t0, o.t1); st.overlays.splice(k + 1, 0, { ...JSON.parse(JSON.stringify({ ...o, box: undefined })), all: false, t0, t1 }); st.ovSelect?.(k + 1); st.ovRefresh?.(); }
    else if (m.hit.kind === "photo" && st?.layers?.[k]) { const L = st.layers[k], [t0, t1] = after(L.t0, L.t1); st.layers.splice(k + 1, 0, { ...JSON.parse(JSON.stringify({ ...L, _box: undefined, fc: undefined })), t0, t1, id: Date.now() } as typeof L); void st.layerSelect?.(k + 1); st.layerTimes?.(); }
  };
  const row = "flex h-[34px] w-full items-center gap-2.5 rounded-[10px] px-2.5 text-left text-[13px] font-bold hover:bg-foreground/8";
  const Key = ({ k: t }: { k: string }) => t ? <kbd className="ml-auto rounded-[6px] bg-foreground/8 px-1.5 py-px font-sans text-[10.5px] font-bold text-muted">{t}</kbd> : null;
  const DelRow = () => <button type="button" role="menuitem" className={`${row} text-danger`} onClick={del}><Line d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" size={16} />{m.hit.kind === "effect" ? "Remove effect" : m.hit.kind === "move" ? "Remove move" : "Delete"}<Key k="Del" /></button>;
  const SplitRow = () => <button type="button" role="menuitem" className={row} onClick={split}><Line d={I.cut} size={16} />Split<Key k="S" /></button>;
  const DupRow = () => <button type="button" role="menuitem" className={row} onClick={dup}><Line d="M8 8h11v11H8zM5 16V5h11" size={16} />Duplicate</button>;
  if (m.phone && m.hit.kind === "shot" && !m.replace) {
    const cell = "flex h-[58px] min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[12px] text-[11px] font-bold text-[#1a1405] active:bg-black/10";
    return (
      <div data-shotmenu="" role="menu" style={{ left: m.x, top: m.y }} className="fixed z-[90] flex w-[330px] gap-0.5 rounded-[18px] bg-accent p-1 shadow-[0_14px_36px_rgba(0,0,0,.45)]">
        <button type="button" role="menuitem" className={cell} onClick={() => setM({ ...m, phone: false, replace: true, y: Math.max(8, m.y - 160) })}><Sign name="Media" size={20} />Replace</button>
        <button type="button" role="menuitem" className={cell} onClick={() => tool("kf")}><Sign name="Motion" size={20} />Keyframe</button>
        <button type="button" role="menuitem" className={cell} onClick={() => tool("curve")}><Sign name="Speed curve" size={20} />Curve</button>
        <button type="button" role="menuitem" className={cell} onClick={() => { setM(null); void into().then(() => st?.shotLock?.()); }}><Line d={locked ? "M7 11V8a5 5 0 0 1 9.6-2M5 11h14v10H5z" : "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z"} size={20} />{locked ? "Unlock" : "Lock"}</button>
        <button type="button" role="menuitem" className={cell} onClick={() => tool("dup")}><Line d="M8 8h11v11H8zM5 16V5h11" size={20} />Duplicate</button>
        <button type="button" role="menuitem" className={cell} onClick={() => tool("delete")}><Line d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" size={20} />Delete</button>
      </div>
    );
  }
  return (
    <div data-shotmenu="" role="menu" style={{ left: m.x, top: m.y }} className="fixed z-[90] grid w-[220px] gap-0.5 rounded-[14px] border border-foreground/10 bg-background p-1.5 shadow-[0_18px_44px_rgba(0,0,0,.5)]">
      {m.hit.kind === "text" ? (
        <>
          <button type="button" role="menuitem" className={row} onClick={() => { setM(null); editIt(root, "text"); }}><Line d="M4 20h4L19 9l-4-4L4 16z" size={16} />Edit text</button>
          <SplitRow /><DupRow /><DelRow />
        </>
      ) : m.hit.kind === "photo" ? (
        <>
          <button type="button" role="menuitem" className={row} onClick={() => { setM(null); editIt(root, "photo"); }}><Line d="M4 20h4L19 9l-4-4L4 16z" size={16} />Edit photo</button>
          <SplitRow /><DupRow /><DelRow />
        </>
      ) : m.hit.kind === "music" ? (
        <>
          <SplitRow />
          <button type="button" role="menuitem" className={`${row} ${songOut ? "" : "text-danger"}`} onClick={del}><Line d={songOut ? "M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7" : "M11 5 6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6"} size={16} />{songOut ? "Bring this part back" : "Take this part out"}<Key k="Del" /></button>
          {(st?.songCuts ?? []).length > 0 && <button type="button" role="menuitem" className={row} onClick={() => { setM(null); st?.songJoin?.(); }}><Line d="M4 12h16" size={16} />Join the song again</button>}
          <button type="button" role="menuitem" className={row} onClick={() => { setM(null); changeSong(root); }}><Sign name="Music" size={16} />Change song</button>
        </>
      ) : m.hit.kind === "move" ? (
        <>
          <button type="button" role="menuitem" className={row} onClick={() => { setM(null); void lanesOf(root)?.motion(k); }}><Sign name="Motion" size={16} />Change move</button>
          <DelRow />
        </>
      ) : m.hit.kind === "effect" ? (
        <>
          <button type="button" role="menuitem" className={row} onClick={() => { setM(null); lanesOf(root)?.openEffect(k); }}><Sign name="Style" size={16} />Change effect</button>
          <DelRow />
        </>
      ) : m.replace ? (
        <>
          <button type="button" className={`${row} text-muted`} onClick={() => setM({ ...m, replace: false })}>‹ Replace with</button>
          <div className="grid max-h-[220px] gap-0.5 overflow-y-auto">
            {sources.map((c, i) => c.removed ? null : (
              <button key={i} type="button" role="menuitem" className={row} onClick={() => { setM(null); void into().then(() => st?.shotOp?.("replace", i)); }}>
                <span className="grid size-5 flex-none place-items-center rounded-[6px] bg-accent text-[10px] text-on-accent">{i + 1}</span><span className="truncate">{c.name.replace(/\.[^.]+$/, "")}</span>
              </button>
            ))}
          </div>
          <button type="button" role="menuitem" className={row} onClick={() => { press(root, "#dropzone"); setM(null); }}>+ Add a clip</button>
        </>
      ) : (
        <>
          <button type="button" role="menuitem" className={row} onClick={() => setM({ ...m, replace: true })}><Sign name="Media" size={16} />Replace<span className="ml-auto text-muted">›</span></button>
          <button type="button" role="menuitem" className={row} onClick={() => tool("kf")}><Sign name="Motion" size={16} />Keyframe<Key k="K" /></button>
          <button type="button" role="menuitem" className={row} onClick={() => { setM(null); void into().then(() => st?.shotLock?.()); }}><Line d={locked ? "M7 11V8a5 5 0 0 1 9.6-2M5 11h14v10H5z" : "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z"} size={16} />{locked ? "Unlock" : "Lock"}</button>
          <button type="button" role="menuitem" className={row} onClick={() => tool("dup")}><Line d="M8 8h11v11H8zM5 16V5h11" size={16} />Duplicate<Key k="Ctrl D" /></button>
          <button type="button" role="menuitem" className={row} onClick={split}><Line d={I.cut} size={16} />Split<Key k="S" /></button>
          <button type="button" role="menuitem" className={`${row} text-danger`} onClick={() => tool("delete")}><Line d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" size={16} />Delete<Key k="Del" /></button>
        </>
      )}
    </div>
  );
}

/** a text or photo chosen on the picture (as CapCut / VN): a small bar over it: Edit, smaller, bigger, Duplicate, Delete
 * (drag it to move, its corner to resize: the studio's own) */
type OnPic = { x: number; y: number; kind: "text" | "photo"; i: number; b: [number, number, number, number] };
type PicApi = MenuApi & { overlays?: (Ov & { box?: number[]; size?: number; y?: number })[]; layers?: { t0: number; t1: number; s: number; y: number; _box?: number[] }[] };
/** the pencil over a text or photo: its tool opened (never closed: pressing an open tool closes it, and ✕ put a new text
 * back, so the text went away, 2026-12-11), then the cursor in the text's own box, ready to type */
function editIt(root: HTMLElement, kind: "text" | "photo") {
  const tool = kind === "text" ? "text" : "layers";
  if (root.dataset.tool !== tool) press(root, `#dock .tool[data-tool="${tool}"]`);
  if (kind === "text") root.dispatchEvent(new CustomEvent("edx-typetext"));   // typed right on the picture (PictureBar)
}
function PictureBar({ root }: { root: HTMLElement }) {
  const [at, setAt] = useState<OnPic | null>(null), [typing, setTyping] = useState(false);
  // the pencil, or a double click on a text: a box right over the text on the picture, to type in place
  useEffect(() => {
    const on = () => setTyping(true);
    root.addEventListener("edx-typetext", on); return () => root.removeEventListener("edx-typetext", on);
  }, [root]);
  useEffect(() => {
    const cv = root.querySelector<HTMLCanvasElement>("#out");
    if (!cv) return;
    let down = false, tm = 0, side = { key: "", up: true };
    const onDown = () => { down = true; setAt(null); setTyping(false); }, onUp = () => { down = false; };
    const onDbl = () => { const st = studioOf(root) as PicApi | undefined; if ((st?.ovSel ?? -1) >= 0) editIt(root, "text"); };
    cv.addEventListener("pointerdown", onDown); addEventListener("pointerup", onUp); cv.addEventListener("dblclick", onDbl);
    const tick = () => {
      tm = window.setTimeout(tick, 150);
      const st = studioOf(root) as PicApi | undefined;
      if (!st || down || st.playing) { setAt(null); return; }
      const now = st.now ?? 0, r = cv.getBoundingClientRect();
      let box: number[] | undefined, kind: OnPic["kind"] = "text", i = st.ovSel ?? -1;
      if (i >= 0) { const o = st.overlays?.[i]; if (o && (o.all || (now >= o.t0 && now < o.t1))) box = o.box; }
      else if ((i = st.layerSel ?? -1) >= 0) { const L = st.layers?.[i]; kind = "photo"; if (L && now >= L.t0 && now < L.t1) box = L._box; }
      if (!box || !r.width) { setAt(null); return; }
      const x = r.left + (box[0] + box[2] / 2) * r.width, top = r.top + box[1] * r.height, bottom = top + box[3] * r.height;
      // over it when there is room, else under it; it stays on its side while the same thing is chosen (its size changes)
      const key = kind + i, fitsUp = top - 44 >= 62, fitsDown = bottom + 52 <= innerHeight;
      if (side.key !== key || (side.up && !fitsUp) || (!side.up && !fitsDown)) side = { key, up: fitsUp };
      const y = side.up ? top - 44 : Math.min(innerHeight - 50, bottom + 8);
      const bx: OnPic["b"] = [r.left + box[0] * r.width, top, box[2] * r.width, box[3] * r.height];
      setAt((p) => p && p.kind === kind && p.i === i && Math.abs(p.x - x) < 1 && Math.abs(p.y - y) < 1 && Math.abs(p.b[2] - bx[2]) < 1 ? p : { x, y, kind, i, b: bx });
    };
    tick();
    return () => { clearTimeout(tm); cv.removeEventListener("pointerdown", onDown); removeEventListener("pointerup", onUp); cv.removeEventListener("dblclick", onDbl); };
  }, [root]);
  if (!at) return null;
  const st = studioOf(root) as PicApi | undefined;
  if (typing && at.kind === "text") {
    const row = root.querySelector<HTMLElement>("#ovlist .ov.sel") ?? root.querySelectorAll<HTMLElement>("#ovlist .ov")[at.i] ?? null;
    const ti = row?.querySelector<HTMLInputElement>(".ovt");
    if (ti && !ti.readOnly) {
      const w = Math.max(160, at.b[2] + 24), h = Math.max(34, at.b[3] + 8);
      return createPortal(
        <input data-neweditor="" autoFocus key={at.i} defaultValue={ti.value} maxLength={80} aria-label="Text on the picture" onFocus={(e) => e.currentTarget.select()}
          onChange={(e) => { ti.value = e.target.value; ti.dispatchEvent(new Event("input", { bubbles: true })); root.dispatchEvent(new CustomEvent("edx-typed")); }}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); setTyping(false); } e.stopPropagation(); }} onBlur={() => setTyping(false)}
          style={{ left: at.b[0] + at.b[2] / 2 - w / 2, top: at.b[1] + at.b[3] / 2 - h / 2, width: w, height: h }}
          className="fixed z-[81] rounded-[8px] border-2 border-accent bg-black/70 px-2 text-center text-[15px] font-extrabold text-white outline-none" />,
        document.body);
    }
  }
  const size = (by: number) => {
    if (at.kind === "text") { const o = st?.overlays?.[at.i]; if (o) { o.size = Math.max(0.3, Math.min(4, +((o.size ?? 1) * by).toFixed(2))); st?.ovRefresh?.(); } }
    else { const L = st?.layers?.[at.i]; if (L) { L.s = Math.max(0.1, Math.min(1.2, +(L.s * by).toFixed(3))); st?.layerTimes?.(); } }
  };
  const dup = () => {
    if (at.kind === "text" && st?.overlays?.[at.i]) { const o = st.overlays[at.i]; st.overlays.splice(at.i + 1, 0, { ...JSON.parse(JSON.stringify({ ...o, box: undefined })), y: Math.min(0.92, (o.y ?? 0.5) + 0.06) }); st.ovSelect?.(at.i + 1); st.ovRefresh?.(); }
    else if (st?.layers?.[at.i]) { const L = st.layers[at.i]; st.layers.splice(at.i + 1, 0, { ...JSON.parse(JSON.stringify({ ...L, _box: undefined, fc: undefined })), y: Math.min(0.92, L.y + 0.06), id: Date.now() } as typeof L); void st.layerSelect?.(at.i + 1); st.layerTimes?.(); }
  };
  const b = "grid h-8 min-w-8 place-items-center rounded-[8px] px-1.5 text-[12px] font-bold hover:bg-white/12";
  return createPortal(
    // data-neweditor: part of the editor (views.ts: a phone's tap outside the editor closes the open tool and puts back what
    // was not kept; these sit on the page's body, so ✎ and typing on the picture closed Text and the new text went, 2026-12-12)
    <div data-neweditor="" role="toolbar" aria-label={at.kind === "text" ? "This text" : "This photo"} style={{ left: at.x, top: at.y }}
      className="fixed z-[80] flex -translate-x-1/2 items-center gap-0.5 rounded-[12px] bg-[#16131f]/95 p-1 text-white shadow-[0_10px_28px_rgba(0,0,0,.45)]">
      <button type="button" title="Edit" aria-label="Edit" className={b} onClick={() => editIt(root, at.kind)}><Line d="M4 20h4L19 9l-4-4L4 16z" size={15} /></button>
      <button type="button" title="Smaller" aria-label="Smaller" className={b} onClick={() => size(1 / 1.12)}>A−</button>
      <button type="button" title="Bigger" aria-label="Bigger" className={b} onClick={() => size(1.12)}>A+</button>
      <button type="button" title="Duplicate" aria-label="Duplicate" className={b} onClick={dup}><Line d="M8 8h11v11H8zM5 16V5h11" size={15} /></button>
      <button type="button" title="Delete" aria-label="Delete" className={`${b} text-[#ff8a8a]`} onClick={() => deleteIt(root, { kind: at.kind, i: at.i })}><Line d={I.bin} size={15} /></button>
    </div>,
    document.body,
  );
}

/* ---------------- the phone editor (Beat Sync phone boards 17-21): the same for the app and the website on a phone ----
 * the top bar (✕, the Reel's name, Export), the picture, a row of controls, the tracks, and a bar of tools at
 * the bottom (a shot tapped: that shot's tools, ‹ goes back); every popup slides up from the bottom (the studio's own) */
const PHONE_SHOT: [string, string, string][] = [
  ["trim", "Trim", "M4 4h16v16H4zM10 9l-3 3 3 3M14 9l3 3-3 3"], ["fx", "Effect", "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"], ["split", "Split", I.cut], ["delete", "Delete", I.bin], ["sp", "Speed", "M12 21a8 8 0 1 1 0-16 8 8 0 0 1 0 16zM12 13l4-3M9 2h6"], ["vol", "Volume", "M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"],
  ["tr", "Transition", "M4 6l7 6-7 6zM20 6l-7 6 7 6z"],
  ["other", "Moment", "M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"], ["dup", "Copy", "M8 8h11v11H8zM5 16V5h11"], ["freeze", "Freeze", "M12 2v20M4.9 7l14.2 10M4.9 17 19.1 7"],
  ["crop", "Crop", "M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14"], ["adjust", "Adjust", "M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"],
  ["rev", "Reverse", "M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-4"],
];
/** ✕ at the top of the editor (board 37's popup): the Reel is a draft already; Leave goes, Keep editing stays */
function LeaveAsk({ root }: { root: HTMLElement }) {
  const [open, setOpen] = useState(false), [keep, setKeep] = useState(false);
  useEffect(() => {
    // a Reel with Your Reel is ready (a copy open in the editor): no change goes straight back; a change asks Keep your edit?
    const on = () => {
      const st = rvOf(root);
      if (st?.rv?.seen && st.rv.editing) {
        if (!st.rvChanged?.()) { st.rvBack?.(); press(root, "#feditdone"); return; }
        setKeep(true); setOpen(true); return;
      }
      setKeep(false); setOpen(true);
    };
    window.addEventListener("edx-leave", on); return () => window.removeEventListener("edx-leave", on);
  }, [root]);
  useEffect(() => { if (!open) return; const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [open]);
  if (!open) return null;
  const done = (k: "keep" | "throw") => { setOpen(false); const st = rvOf(root); if (k === "keep") st?.rvKeep?.(); else st?.rvThrow?.(); press(root, "#feditdone"); };
  if (keep) return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center bg-black/50 lg:items-center" onClick={() => setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-labelledby="edxkeeph" onClick={(e) => e.stopPropagation()}
        className="grid w-full max-w-[420px] gap-3 rounded-t-[22px] bg-background p-5 pb-7 shadow-[0_-18px_40px_rgba(0,0,0,.35)] [animation:sheetUp_.22s_ease-out] lg:rounded-[22px] lg:pb-5">
        <h3 id="edxkeeph" className="m-0 font-display text-[17px] font-extrabold">Keep your edit?</h3>
        <p className="m-0 text-[13px] text-muted">Shubix&apos;s Reel stays as it is either way. Keep your edit as a second version, or throw it away.</p>
        <button type="button" autoFocus onClick={() => done("keep")} className="h-11 rounded-[12px] bg-gold text-[14px] font-extrabold text-[#1a1405]">Keep my edit</button>
        <button type="button" onClick={() => done("throw")} className="h-11 rounded-[12px] border border-foreground/15 text-[14px] font-bold">Throw away my edit</button>
        <button type="button" onClick={() => setOpen(false)} className="h-11 rounded-[12px] border border-foreground/15 text-[14px] font-bold">Keep editing</button>
      </div>
    </div>
  );
  return (
    <div className="fixed inset-0 z-[95] flex items-end justify-center bg-black/50 lg:items-center" onClick={() => setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-labelledby="edxleaveh" onClick={(e) => e.stopPropagation()}
        className="grid w-full max-w-[420px] gap-3 rounded-t-[22px] bg-background p-5 pb-7 shadow-[0_-18px_40px_rgba(0,0,0,.35)] [animation:sheetUp_.22s_ease-out] lg:rounded-[22px] lg:pb-5">
        <h3 id="edxleaveh" className="m-0 font-display text-[17px] font-extrabold">Leave the editor?</h3>
        <p className="m-0 text-[13px] text-muted">Your Reel is saved as a draft. Open it any time from My Reels.</p>
        <button type="button" autoFocus onClick={() => setOpen(false)} className="h-11 rounded-[12px] bg-gold text-[14px] font-extrabold text-[#1a1405]">Keep editing</button>
        <button type="button" onClick={() => { setOpen(false); press(root, "#tbback"); }} className="h-11 rounded-[12px] border border-foreground/15 text-[14px] font-bold">Leave</button>
      </div>
    </div>
  );
}

/** Export's Format (boards 38 / Desk-14): the shape the Reel is posted in (it is edited square, 1:1); the Reel's own shape
 * is chosen as the sheet opens */
const FORMATS: [string, string, string][] = [["9:16", "9:16", "Reels"], ["1:1", "1:1", "Post"], ["4:5", "4:5", "Feed"], ["16:9", "16:9", "YouTube"]];
function ExportFormat({ root }: { root: HTMLElement }) {
  const [box, setBox] = useState<HTMLElement | null>(null), [pick, setPick] = useState("");
  const now = () => root.querySelector<HTMLElement>('#aspect [aria-pressed="true"]')?.dataset.a ?? "1:1";
  useEffect(() => {
    const sheet = root.querySelector<HTMLElement>("#xsheet"), xsh = sheet?.querySelector(".xsh"), first = xsh?.querySelector(".xsh-l");
    if (!sheet || !xsh || !first) return;
    const d = document.createElement("div"); d.className = "grid gap-1.5"; d.dataset.neweditor = ""; xsh.insertBefore(d, first); setBox(d);
    const seen = () => { if (!sheet.hidden) setPick(now()); };
    const mo = new MutationObserver(seen); mo.observe(sheet, { attributes: true, attributeFilter: ["hidden"] }); seen();
    return () => { mo.disconnect(); d.remove(); setBox(null); };
  }, [root]);
  if (!box) return null;
  const choose = (a: string) => { setPick(a); if (a !== now()) press(root, `#aspect [data-a="${a}"]`); };
  return createPortal(
    <>
      <p className="xsh-l">Format</p>
      <div role="radiogroup" aria-label="Format" className="grid grid-cols-4 gap-2">
        {FORMATS.map(([a, n, sub]) => (
          <button key={n} type="button" role="radio" aria-checked={pick === a} onClick={() => choose(a)}
            className="grid min-h-[50px] content-center justify-items-center gap-0.5 rounded-[12px] border border-foreground/12 bg-foreground/5 text-[13.5px] font-bold aria-checked:!border-accent aria-checked:!bg-accent/15 aria-checked:!text-accent aria-checked:shadow-[0_0_0_1px_rgba(212,168,67,.8)]">
            {n}<small className="text-[10.5px] font-semibold text-muted">{sub}</small>
          </button>
        ))}
      </div>
    </>,
    box,
  );
}

function PhoneBar({ root, s }: { root: HTMLElement; s: EditorState }) {
  const [using, setUsing] = useState("");
  useEffect(() => { if (!s.sheet && !s.tool) setUsing(""); }, [s.sheet, s.tool]);
  // as VN: a big outline icon, its name in grey under it; the one in use in gold
  const item = "group relative grid w-[62px] flex-none justify-items-center gap-1 rounded-[12px] py-1 text-foreground disabled:opacity-30 aria-pressed:text-accent [&>span]:text-[11px] [&>span]:font-semibold [&>span]:text-muted aria-pressed:[&>span]:text-accent";
  // the shot's tools: the studio's own phone bar (#clipbar), so its popups open as before
  const cb = (k: string) => { setUsing(k); root.dataset.edxUsing = k; if (!press(root, `#clipbar [data-cb="${k}"]`)) press(root, `#shottoolgrid [data-st="${k}"]`); };
  if (s.picked) {
    const shown = new Set(PHONE_SHOT.map(([k]) => k)), rest = s.shotTools.filter((t) => !shown.has(t.act) && t.act !== "extract");
    return (
      <>
        <nav aria-label={s.shotTitle + " tools"} className="flex h-[72px] flex-none items-center gap-0.5 overflow-x-auto border-t border-foreground/8 px-1 [scrollbar-width:none]">
          <button type="button" aria-label="Back to the tools" title="Back to the tools" onClick={() => press(root, '#clipbar [data-cb="close"]')} className="grid size-10 flex-none place-items-center rounded-[12px] bg-foreground/8"><Line d="M15 18l-6-6 6-6" size={18} /></button>
          {/* every tool of the shot in this row (scroll it), as VN: Trim, Effect, Split, Delete, a line, then the rest; no More */}
          {PHONE_SHOT.map(([k, n, d], i) => (
            <Fragment key={k}>
              {i === 4 && <i aria-hidden="true" className="mx-1 h-9 w-px flex-none bg-foreground/15" />}
              <button type="button" aria-pressed={using === k} onClick={() => cb(k)} disabled={s.shotTools.find((t) => t.act === k)?.off}
                className={item}><Line d={d} size={24} /><span>{n}</span></button>
            </Fragment>
          ))}
          {rest.filter((t) => t.act !== "delete").map((t) => (
            <button key={t.act} type="button" aria-pressed={using === t.act} onClick={() => cb(t.act)} disabled={t.off}
              className={item}><Sign name={t.name} size={24} /><span className="max-w-[58px] truncate">{t.name}</span></button>
          ))}
        </nav>
      </>
    );
  }
  return (
    <nav aria-label="Editor tools" className="flex h-[72px] flex-none items-center gap-0.5 overflow-x-auto border-t border-foreground/8 px-1 [scrollbar-width:none]">
      <button type="button" onClick={() => press(root, "#tbchat")} className={`${item} !text-accent [&>span]:!text-accent`}><Line d={I.ask} size={24} /><span>Ask Shubix</span></button>
      {DOCK_CATEGORIES_DEF.map(([k, name, pro]) => (
        <button key={k} type="button" aria-pressed={railOn(root, s.tool, k)} onClick={() => press(root, `#dock .tool[data-tool="${k}"]`)}
          className={item}>
          <Sign name={name} size={24} /><span>{name}</span>
          {pro && <b className="absolute right-0.5 top-0.5 rounded-[4px] bg-accent px-[3px] py-px text-[7px] leading-[1.2] font-extrabold text-on-accent">PRO</b>}
        </button>
      ))}
    </nav>
  );
}
/** Speed (phone and computer, as VN): Regular / Curve, "Duration a → b", one slider (0.25× … 4×), Smooth slow-mo, Apply to
 * all shots. It changes the shot at once; ✕ (useSpeed) puts the Reel back as it was when Speed opened. */
type SpApi = { edit?: { start: number; end: number; sp?: { label?: string } }[]; segAt?: (t: number) => number; now?: number;
  shotCs?: () => { curve?: Record<string, number>; smooth?: number } | undefined; shotSet?: (p: Record<string, unknown> | null) => void };
type SnapApi = { snap?: () => unknown; unsnap?: (x: unknown) => void };
function useSpeed(root: HTMLElement) {
  const [sp, setSp] = useState<{ snap: unknown; n: number } | null>(null);
  useEffect(() => {
    const on = () => setSp((o) => ({ snap: (studioOf(root) as SnapApi | undefined)?.snap?.(), n: (o?.n ?? 0) + 1 }));
    root.addEventListener("edx-speed", on); return () => root.removeEventListener("edx-speed", on);
  }, [root]);
  const done = (keep: boolean) => { if (!keep && sp) (studioOf(root) as SnapApi | undefined)?.unsnap?.(sp.snap); setSp(null); };
  return { sp, done };
}
const SP_LO = 0.25, SP_HI = 4;
const spPos = (v: number) => (Math.log(Math.min(SP_HI, Math.max(SP_LO, v)) / SP_LO) / Math.log(SP_HI / SP_LO)) * 100;
const spOf = (p: number) => { const v = SP_LO * Math.pow(SP_HI / SP_LO, p / 100); return Math.abs(v - 1) < 0.04 ? 1 : Math.round(v * 20) / 20; };
const spTxt = (v: number) => (v < 1 ? v.toFixed(2).replace(/0$/, "") : v.toFixed(1).replace(/\.0$/, "")) + "×";
function SpeedPanel({ root }: { root: HTMLElement }) {
  const st = studioOf(root) as SpApi | undefined, i = Math.max(0, st?.segAt?.(st?.now ?? 0) ?? 0), e = st?.edit?.[i], cs = st?.shotCs?.(), cv = cs?.curve;
  const flat = cv && ["a", "b", "c", "d", "e"].every((k) => cv[k] === cv.a) ? cv.a : null;
  const was = flat ?? (+((e?.sp?.label || "").match(/([\d.]+)×/)?.[1] || "") || 1);
  const [v, setV] = useState(was), [smooth, setSmooth] = useState((cs?.smooth ?? 0) > 0), [all, setAll] = useState(false);
  const orig = e ? (e.end - e.start) * was : 0, vr = useRef(was);
  const put = () => { const x = vr.current; st?.shotSet?.({ curve: { a: x, b: x, c: x, d: x, e: x } }); };
  // boards 9 / Phone-6: Normal | Speed curve, the speed big in gold, "This shot: 2.1 s → 4.2 s", the slider, its marks
  const seg = "h-9 flex-1 rounded-[11px] text-[13px] font-bold text-muted aria-pressed:border aria-pressed:border-accent/60 aria-pressed:bg-accent/15 aria-pressed:text-accent";
  const len = (x: number) => (Math.round(x * 10) / 10).toFixed(1).replace(/\.0$/, "") + " s";
  return (
    <div className="grid gap-3 pb-1">
      <div className="flex gap-1 rounded-[13px] bg-foreground/5 p-1">
        <button type="button" aria-pressed="true" className={seg}>Normal</button>
        <button type="button" aria-pressed="false" className={seg} onClick={() => { root.dataset.edxUsing = "curve"; press(root, '#shottoolgrid [data-st="curve"]'); }}>Speed curve</button>
      </div>
      <div className="text-center">
        <b className="font-display text-[30px] leading-none font-extrabold text-accent">{spTxt(v)}</b>
        {orig > 0 && <p className="m-0 mt-1 text-[12px] text-muted">This shot: {len(orig)} → {len(orig / v)}</p>}
      </div>
      <div>
        <input type="range" min={0} max={100} step={0.5} value={spPos(v)} aria-label="Speed" className="w-full accent-[var(--accent)]"
          onChange={(ev) => { vr.current = spOf(+ev.target.value); setV(vr.current); }} onPointerUp={put} onKeyUp={put} onTouchEnd={put} />
        <div className="mt-1 flex justify-between text-[10.5px] font-semibold text-muted">{[0.25, 0.5, 1, 2, 4].map((x) => <span key={x}>{x}×</span>)}</div>
      </div>
      <label className="flex items-center gap-3 rounded-[14px] bg-foreground/5 px-3 py-[9px]">
        <span className="min-w-0 flex-1"><b className="block text-[13.5px]">Smooth slow-mo</b><small className="text-[11.5px] font-medium text-muted">Makes new frames so slow shots don&apos;t stutter</small></span>
        <input type="checkbox" role="switch" checked={smooth} onChange={(ev) => { setSmooth(ev.target.checked); st?.shotSet?.({ smooth: ev.target.checked ? 1 : 0 }); }}
          className="relative h-[26px] w-[46px] flex-none cursor-pointer appearance-none rounded-full bg-foreground/20 transition-colors checked:bg-accent before:absolute before:left-[3px] before:top-[3px] before:size-5 before:rounded-full before:bg-white before:transition-transform checked:before:translate-x-5" />
      </label>
      <button type="button" disabled={all} onClick={() => { st?.shotSet?.({ curve: { a: v, b: v, c: v, d: v, e: v }, all: true }); setAll(true); }} className="justify-self-center text-[12.5px] font-bold text-muted hover:text-foreground disabled:opacity-60">{all ? "Applied to all shots ✓" : "Apply to all shots"}</button>
    </div>
  );
}

/** boards 30 and 31: what a tap on the empty Music track or the Sounds track adds (a phone) */
function InsertSheet({ root, k, close, desk }: { root: HTMLElement; k: "music" | "sound"; close: () => void; desk?: boolean }) {
  const [tab, setTab] = useState(0), [added, setAdded] = useState("");
  const go = (sel: string) => { close(); press(root, sel); };
  const row = "flex w-full items-center gap-3 rounded-[14px] bg-foreground/6 px-3.5 py-3 text-left active:bg-foreground/10";
  const ic = "grid size-9 flex-none place-items-center rounded-[11px] bg-accent/15 text-accent";
  const sfx = [...root.querySelectorAll<HTMLButtonElement>("#sfxadd [data-sfx]")];
  const seg = "h-9 flex-1 rounded-[11px] text-[13px] font-bold text-muted aria-pressed:border aria-pressed:border-accent/60 aria-pressed:bg-accent/15 aria-pressed:text-accent";
  return (
    <div className={desk ? "flex min-h-0 flex-col border-r border-foreground/8" : "flex h-[46%] flex-none flex-col border-t border-foreground/8"}>
      {desk && <div className="flex items-center gap-2 px-4 pt-4"><h4 className="m-0 flex-1 font-display text-[17px] font-extrabold">{k === "music" ? "Add music" : "Add a sound"}</h4><button type="button" aria-label="Close" onClick={close} className="grid size-8 place-items-center rounded-[10px] bg-foreground/8 hover:bg-foreground/12"><Line d={I.close} size={14} /></button></div>}
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-3">
        {k === "music" ? (
          <div className="grid gap-2">
            {([["Your songs", "A song from your phone", "#mpick", "M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"], ["Shubix songs", "Free to use songs picked for Reels", "#mget", "M12 3l2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5z"], ["From a video", "Use the sound of one of your videos", "#mpick", "M4 5h16v14H4zM10 9l5 3-5 3z"]] as const).map(([n, d, sel, path]) => (
              <button key={n} type="button" onClick={() => go(sel)} className={row}>
                <span className={ic}><Line d={path} size={18} /></span>
                <span className="min-w-0 flex-1"><b className="block text-[14px]">{n}</b><small className="text-[12px] text-muted">{d}</small></span>
                <span className="text-muted" aria-hidden="true">›</span>
              </button>
            ))}
            <p className="m-0 mt-1 text-center text-[12px] leading-[1.45] text-muted">A new song: Shubix finds its beats and can cut your shots on them again.</p>
          </div>
        ) : (
          <div className="grid gap-2.5">
            <div role="group" aria-label="Kind of sound" className="flex gap-1.5">
              {["Effects", "Record", "AI voice"].map((n, i) => <button key={n} type="button" aria-pressed={tab === i} onClick={() => (i === 0 ? setTab(0) : go('#dock .tool[data-tool="voice"]'))} className={seg}>{n}</button>)}
            </div>
            {sfx.map((b) => (
              <div key={b.dataset.sfx} className="flex items-center gap-3 rounded-[14px] bg-foreground/6 px-3.5 py-2.5">
                <span className={ic}><Line d="M11 5L6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7" size={17} /></span>
                <b className="min-w-0 flex-1 truncate text-[14px]">{b.textContent}</b>
                <button type="button" onClick={() => { b.click(); setAdded(b.dataset.sfx ?? ""); }} className="h-8 rounded-[10px] border border-foreground/15 px-3.5 text-[12.5px] font-bold aria-pressed:border-accent aria-pressed:text-accent" aria-pressed={added === b.dataset.sfx}>{added === b.dataset.sfx ? "Added ✓" : "Add"}</button>
              </div>
            ))}
            <p className="m-0 text-center text-[12px] leading-[1.45] text-muted">It is added at the playhead. Record and AI voice are in the Voice tools.</p>
          </div>
        )}
      </div>
      {!desk && <PhoneKeep name={k === "music" ? "Add music" : "Add a sound"} onX={close} onOk={close} />}
    </div>
  );
}

/** board 18, the editor the first time: three tips over it (pinch the timeline, tap a shot, tap +), once; Got it closes them */
const TIPS_KEY = "shubix-edtips";
function PhoneTips({ box }: { box: RefObject<HTMLDivElement | null> }) {
  const [on, setOn] = useState(() => { try { return !localStorage.getItem(TIPS_KEY); } catch { return false; } });
  const [r, setR] = useState<DOMRect | null>(null);
  useLayoutEffect(() => { if (on && box.current) setR(box.current.getBoundingClientRect()); }, [on, box]);
  if (!on || !r) return null;
  const done = () => { try { localStorage.setItem(TIPS_KEY, "1"); } catch { /* private mode */ } setOn(false); };
  const note = "absolute z-[2] max-w-[230px] rounded-[12px] bg-gold px-3 py-2 text-[12.5px] leading-[1.3] text-[#1a1405] shadow-[0_8px_24px_rgba(0,0,0,.45)]";
  return (
    <div role="dialog" aria-label="How the editor works" className="fixed inset-0 z-[90] bg-black/70" onClick={done}>
      <button type="button" onClick={done} className="absolute left-1/2 h-12 -translate-x-1/2 -translate-y-1/2 rounded-[14px] bg-gold px-12 text-[16px] font-extrabold text-[#1a1405] shadow-[0_10px_30px_rgba(0,0,0,.5)]" style={{ top: r.top / 2 }}>Got it</button>
      <div className={note} style={{ top: r.top - 6, right: 14, transform: "translateY(-100%)" }}><b className="block text-[13px]">Pinch the timeline</b>to zoom in for small cuts</div>
      <div className={note} style={{ top: r.top + 44, left: "50%", transform: "translateX(-40%)" }}><b className="block text-[13px]">Tap a shot to edit it</b>Tap it again for Replace, Keyframe, Lock, Duplicate, Delete</div>
      <span className="absolute w-[30px] rounded-[10px] border-2 border-dashed border-accent" style={{ top: r.top + 4, left: 6, height: Math.min(r.height - 8, 190) }} />
      <div className={note} style={{ bottom: 80, left: 12 }}><b className="block text-[13px]">Tap + to add more</b>Clips, photos, text, music or sounds</div>
    </div>
  );
}

/** board 34, full screen on a phone: the Reel over the whole screen, a seek bar, the time, play / pause, back. The
 * editor's own (iPhone Safari lets only a video element go full screen, so the browser's way did nothing there) */
type FullApi = { now?: number; dur?: number; kfSeek?: (t: number) => unknown };
function FullBar({ root, playing, exit }: { root: HTMLElement; playing: boolean; exit: () => void }) {
  const [t, setT] = useState(0);
  useEffect(() => { let r = 0; const f = () => { setT((studioOf(root) as FullApi | undefined)?.now ?? 0); r = requestAnimationFrame(f); }; f(); return () => cancelAnimationFrame(r); }, [root]);
  const d = (studioOf(root) as FullApi | undefined)?.dur ?? 0, mm = (x: number) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}`;
  return (
    <div className="absolute inset-x-0 bottom-0 z-[5] grid gap-2 bg-gradient-to-t from-black/80 to-transparent px-4 pt-8 pb-[max(16px,env(safe-area-inset-bottom))] text-white">
      <input type="range" min={0} max={d || 1} step={0.01} value={Math.min(t, d)} aria-label="Where in the Reel" onChange={(e) => void (studioOf(root) as FullApi | undefined)?.kfSeek?.(+e.target.value)} className="w-full accent-[var(--accent)]" />
      <div className="flex items-center">
        <span className="flex-1 text-[13px] font-bold tabular-nums">{mm(t)} / {mm(d)}</span>
        <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={() => press(root, "#play")} className="grid size-11 place-items-center rounded-[12px] bg-accent text-on-accent">
          {playing ? <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg> : <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>}
        </button>
        <span className="flex flex-1 justify-end"><button type="button" aria-label="Leave full screen" onClick={exit} className="grid size-10 place-items-center rounded-[12px]"><Line d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" size={20} /></button></span>
      </div>
    </div>
  );
}

/** a phone's tool space: names and controls only, no long help lines (the owner, 2026-12-10) */
const QUIET = "[&_p]:!hidden [&_small]:!hidden [&_.hint]:!hidden [&_.cnote]:!hidden [&_.sheetDescription]:!hidden [&_.fname]:!hidden";

/** board 26: the song tapped on a phone: its tools in the bottom row */
const SONG_TOOLS: [string, string, string][] = [
  ["vol", "Volume", "M11 5L6 9H3v6h3l5 4zM15.5 8.5a5 5 0 0 1 0 7M18.5 6a9 9 0 0 1 0 12"],
  ["fade", "Fade", "M3 20L12 5l9 15"],
  ["beats", "Beats", "M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"],
  ["change", "Change", "M4 8h13l-3-3M20 16H7l3 3"],
  ["part", "Part", "M9 18V6l11-2v12M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z"],
];
const SONG_IDS = ["mvol", "mfin", "mfout"];
function songSet(root: HTMLElement, vals: string[]) {
  SONG_IDS.forEach((id, i) => { const r = root.querySelector<HTMLInputElement>("#" + id); if (!r || r.value === vals[i]) return; r.value = vals[i]; r.dispatchEvent(new Event("input", { bubbles: true })); r.dispatchEvent(new Event("change", { bubbles: true })); });
}

function PhoneEditor({ root, s, song, unsong }: { root: HTMLElement; s: EditorState; song: boolean; unsong: () => void }) {
  // the song's Volume / Fade panel: what it was when opened, for ✕
  const [songOpen, setSongOpen] = useState<string[] | null>(null);
  const songTool = (k: string) => {
    if (k === "change" || k === "part") { changeSong(root); return; }
    if (k === "beats") { press(root, '#dock .tool[data-tool="music"]'); return; }
    setSongOpen(SONG_IDS.map((id) => root.querySelector<HTMLInputElement>("#" + id)?.value ?? ""));
  };
  const tl = useRef<HTMLDivElement>(null), [full, setFull] = useState(false);
  // Cover, at the start of the timeline (views.ts: "edx-cover"): the picture where the playhead is, saved as the cover
  useEffect(() => {
    const on = () => { const b = root.querySelector<HTMLButtonElement>("#cover"), st = studioOf(root) as MenuApi | undefined; if (!b) return; b.dataset.at = String(st?.now ?? 0); b.click(); };
    root.addEventListener("edx-cover", on); return () => root.removeEventListener("edx-cover", on);
  }, [root]);
  const [ins, setIns] = useState<"music" | "sound" | null>(null);
  useEffect(() => {
    const on = (e: Event) => setIns((e as CustomEvent<{ k: "music" | "sound" }>).detail.k);
    root.addEventListener("edx-insert", on); return () => root.removeEventListener("edx-insert", on);
  }, [root]);
  useEffect(() => { if (s.tool || s.sheet) setIns(null); }, [s.tool, s.sheet]);
  // the Reel is edited square (1:1); its shape for posting is chosen in Export (ExportFormat)
  const speed = useSpeed(root);
  // a trim, split or delete on the timeline: Speed closes first, its unkept change put back (views.ts "edx-before-edit")
  const spClose = useRef(() => {}); spClose.current = () => { if (speed.sp) speed.done(false); };
  useEffect(() => { const on = () => spClose.current(); root.addEventListener("edx-before-edit", on); return () => root.removeEventListener("edx-before-edit", on); }, [root]);
  useEffect(() => { if ((s.tool || s.sheet) && speed.sp) speed.done(true); }, [s.tool, s.sheet]); // eslint-disable-line react-hooks/exhaustive-deps   // (another tool opened: the shape stays as it is)
  // the picture's box in pixels: the space there and the Reel's shape (Safari sized a box from its canvas's height as 0 wide)
  const stage = useRef<HTMLDivElement>(null), [fit, setFit] = useState<[number, number] | null>(null);
  useLayoutEffect(() => {
    const el = stage.current; if (!el) return;
    const size = () => {
      const c = root.querySelector<HTMLCanvasElement>("canvas#out"), a = c && c.width && c.height ? c.width / c.height : 9 / 16;
      const w = el.clientWidth - 24, h = el.clientHeight - 16; if (w <= 0 || h <= 0) return;
      const bw = Math.min(w, h * a), next: [number, number] = [Math.floor(bw), Math.floor(bw / a)];
      setFit((f) => (f && f[0] === next[0] && f[1] === next[1] ? f : next));
    };
    size();
    const ro = new ResizeObserver(size); ro.observe(el);
    const t = setInterval(size, 500);   // the Reel's shape changed (9:16, 1:1 ...): its canvas's size
    return () => { ro.disconnect(); clearInterval(t); };
  }, [root]);
  return (
    // 100dvh and the safe area: Safari's bars (top and the floating bottom one) never cover the tools
    <div className="fixed inset-x-0 top-0 z-[75] flex h-[100dvh] flex-col bg-background pb-[env(safe-area-inset-bottom)] text-foreground">
      <header hidden={!!ins || !!songOpen || !!speed.sp || !!s.tool || !!s.sheet} className="flex h-[52px] flex-none items-center gap-2 px-3">
        <button type="button" aria-label="Close the editor" title="Close the editor" onClick={() => window.dispatchEvent(new Event("edx-leave"))} className="grid size-9 flex-none place-items-center rounded-[11px] bg-foreground/8"><Line d={I.close} size={15} /></button>
        <div className="min-w-0 flex-1"><Title root={root} title={s.title} /></div>
        {s.rv.editing && <span className="flex-none whitespace-nowrap rounded-[8px] bg-[rgba(46,230,176,.14)] px-2 py-[3px] text-[11px] font-extrabold text-[#2EE6B0]">✎ My edit</span>}
        <LookMenu root={root} s={s} />{/* (board Phone-5: the look beside Export, as on a computer) */}
        <button type="button" onClick={() => press(root, "#topexport")} className="h-9 flex-none rounded-[11px] bg-gold px-3.5 text-[13.5px] font-extrabold text-[#1a1405]">Export</button>
      </header>
      <div ref={stage} className={`${full ? "!fixed !inset-0 !z-[95] !h-auto !bg-black !p-0" : ""} relative flex items-center justify-center overflow-hidden bg-black/25 px-3 py-2 in-data-[theme=light]:bg-black/5 ${ins || songOpen || speed.sp || s.tool || s.sheet ? "min-h-0 flex-1" : "min-h-[28%] flex-1"}`}>{/* the picture: the room the tracks leave (every track in view, the S24 Ultra too); a tool open: the room left */}
        <div className="relative" style={fit ? { width: fit[0], height: fit[1] } : { height: "100%", aspectRatio: "9 / 16" }}>
          <Live root={root} sel="#s3 .pvbox, .pvbox" className="size-full"
            add="!relative !m-0 !grid !size-full !max-w-full !place-items-center !overflow-hidden !rounded-[12px] !bg-black !p-0 !leading-none [&_canvas#out]:!size-full [&_canvas#out]:!rounded-none [&_canvas#out]:!shadow-none !shadow-none [&_.frameCounter]:!hidden [&_.previewPlay]:!hidden" />
          <span className="pointer-events-none absolute left-2 top-2 z-[4] rounded-[6px] bg-black/55 px-[7px] py-[3px] text-[10px] font-extrabold text-white">{s.look}</span>
          <PreviewNote loading={s.loading} />
          <button type="button" hidden={full} onClick={() => press(root, "#tbchat")} className="absolute bottom-2 right-2 z-[4] h-7 whitespace-nowrap rounded-[10px] bg-gold px-2.5 text-[11.5px] font-extrabold text-[#1a1405]">✦ Chat with Shubix</button>
        </div>
        {full && <FullBar root={root} playing={s.playing} exit={() => setFull(false)} />}
      </div>
      <div className="flex h-11 flex-none items-center gap-1 px-3">
        <Clock root={root} />
        <span className="flex-1" />
        <button type="button" aria-label="Previous shot" title="Previous shot" onClick={() => press(root, "#pshot")} className={ICON_BTN}><Line d={I.prev} size={15} /></button>
        <button type="button" aria-label={s.playing ? "Pause" : "Play"} title={s.loading ? "Preview loading…" : s.playing ? "Pause" : "Play"} disabled={s.loading} onClick={() => press(root, "#play")} className="grid size-[34px] place-items-center rounded-[10px] bg-accent text-on-accent">
          {s.playing ? <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg> : <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>}
        </button>
        <button type="button" aria-label="Next shot" title="Next shot" onClick={() => press(root, "#nshot")} className={ICON_BTN}><Line d={I.next} size={15} /></button>
        <span className="flex-1" />
        <button type="button" aria-label="Undo" title="Undo" disabled={!s.canUndo} onClick={() => press(root, "#undo")} className={ICON_BTN}><Line d={I.undo} size={15} /></button>
        <button type="button" aria-label="Redo" title="Redo" disabled={!s.canRedo} onClick={() => press(root, "#redo")} className={ICON_BTN}><Line d={I.redo} size={15} /></button>
        <button type="button" aria-label="Full screen" title="Full screen" onClick={() => setFull(true)} className={ICON_BTN}><Line d={I.full} size={15} /></button>
      </div>
      {songOpen && !s.tool && !s.sheet ? (
        <div className="flex h-[42%] flex-none flex-col border-t border-foreground/8">
          <div className={`grid min-h-0 flex-1 content-start gap-3 overflow-y-auto px-3 pt-3 pb-3 ${QUIET}`}><SongPanel root={root} /></div>
          <PhoneKeep name="Music" onX={() => { songSet(root, songOpen); setSongOpen(null); }} onOk={() => setSongOpen(null)} />
        </div>
      ) : ins && !s.tool && !s.sheet ? (
        <InsertSheet root={root} k={ins} close={() => setIns(null)} />
      ) : speed.sp && !s.tool && !s.sheet ? (
        <div className="flex h-[42%] flex-none flex-col border-t border-foreground/8">
          <div className={`min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-3 ${QUIET}`}><SpeedPanel key={speed.sp.n} root={root} /></div>
          <PhoneKeep name="Speed" onX={() => speed.done(false)} onOk={() => speed.done(true)} />
        </div>
      ) : s.tool || s.sheet ? (
        // a tool or a shot's popup: under the play row (the picture and play stay in view), ✕ puts back, ✓ keeps
        <div className="flex h-[42%] flex-none flex-col border-t border-foreground/8">
          <PhoneKeep name={s.tool ? DOCK_CATEGORIES_DEF.find(([k]) => k === s.tool)?.[1] ?? "" : (PHONE_SHOT.find(([k]) => k === root.dataset.edxUsing)?.[1] ?? s.shotTools.find((t) => t.act === root.dataset.edxUsing)?.name ?? s.shotTitle)}
            onX={() => (s.tool ? toolKeep(root, false) : popKeep(root, s.sheet, false))} onOk={() => (s.tool ? toolKeep(root, true) : popKeep(root, s.sheet, true))} />
          <div className={`order-first min-h-0 flex-1 overflow-y-auto px-3 pt-3 pb-3 ${QUIET}`}><div className="contents [&>section]:!border-0 [&>section]:!p-0 [&>section>h4]:!hidden">
            {s.tool ? <Panel root={root} s={s} /> : <div className="flex flex-col gap-3">
              {s.sheet === "tool" ? <ClipPanel key={root.dataset.edxUsing} root={root} k={root.dataset.edxUsing ?? ""} /> : <ShotTiles key={root.dataset.edxUsing} root={root} kind={root.dataset.edxUsing === "tr" ? "tr" : "fx"} />}
              {s.sheet === "tool" && root.dataset.edxUsing === "vol" && <VolumeExtras root={root} />}
            </div>}
          </div></div>
        </div>
      ) : (
        <>
          <div ref={tl} className="max-h-[58%] min-h-0 flex-none overflow-y-auto overflow-x-hidden border-t border-foreground/8">{/* as tall as its tracks, scrolls when the screen is short: the song is never under the tools */}
            <Live root={root} sel="#timelinecard .lanesbox, .lanesbox" add="!m-0 !border-0 !bg-transparent !p-0 [&_.lanes]:![touch-action:pan-y]" className="min-w-0" />
          </div>
          {song && !s.picked ? (
            <nav aria-label="Song tools" className="flex h-[72px] flex-none items-center gap-0.5 overflow-x-auto border-t border-foreground/8 px-1 [scrollbar-width:none]">
              <button type="button" aria-label="Back to the tools" title="Back to the tools" onClick={unsong} className="grid size-10 flex-none place-items-center rounded-[12px] bg-foreground/8"><Line d="M15 18l-6-6 6-6" size={18} /></button>
              <i aria-hidden="true" className="mx-1 h-9 w-px flex-none bg-foreground/15" />
              {SONG_TOOLS.map(([k, n, d]) => (
                <button key={k} type="button" onClick={() => songTool(k)} className="grid w-[62px] flex-none justify-items-center gap-1 rounded-[12px] py-1 text-foreground"><Line d={d} size={24} /><span className="text-[11px] font-semibold text-muted">{n}</span></button>
              ))}
            </nav>
          ) : <PhoneBar root={root} s={s} />}
          <PhoneTips box={tl} />
        </>
      )}
      <PictureBar root={root} />
    </div>
  );
}

/** Space play / pause, S split, Del delete (the Shortcuts card), on whatever is chosen */
function useEditKeys(root: HTMLElement, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || t?.closest?.("input, textarea, select, [contenteditable], [role=dialog]") || document.querySelector("[data-shotmenu]")) return;
      if (e.key === " ") { e.preventDefault(); press(root, "#play"); }
      else if (e.key.toLowerCase() === "s") { e.preventDefault(); void splitIt(root); }
      else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); deleteIt(root); }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [root, on]);
}

/** the keys the menu shows that the studio has no key for: K (keyframe), Ctrl D (duplicate) */
function useShotKeys(root: HTMLElement, on: boolean) {
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t?.closest?.("input, textarea, select, [contenteditable]") || !root.classList.contains("shotpick")) return;
      const act = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d" ? "dup" : !e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === "k" ? "kf" : "";
      if (!act) return;
      e.preventDefault(); press(root, `#shottoolgrid [data-st="${act}"]`);
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [root, on]);
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div data-popup="" className="fixed inset-0 z-[75] grid grid-cols-[72px_300px_minmax(0,1fr)_300px] grid-rows-[60px_minmax(0,1fr)_44px_206px] overflow-hidden bg-background text-foreground">
      {/* the soft colour light behind, as on the boards */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-70 in-data-[theme=light]:opacity-35 [background:radial-gradient(40%_50%_at_8%_0%,rgba(91,61,245,.35),transparent_70%),radial-gradient(40%_50%_at_100%_40%,rgba(194,48,122,.28),transparent_70%),radial-gradient(40%_40%_at_50%_100%,rgba(217,164,65,.14),transparent_70%)]" />
      {children}
    </div>
  );
}

export function NewEditor({ root }: { root: HTMLElement }) {
  const s = useEditorState(root);
  const wide = useWide();
  // a computer: + on the Music or Sounds track opens Add music / Add a sound in the left column (boards 29, 30)
  const [deskIns, setDeskIns] = useState<"music" | "sound" | null>(null);
  useEffect(() => {
    const on = (e: Event) => setDeskIns((e as CustomEvent<{ k: "music" | "sound" }>).detail.k);
    root.addEventListener("edx-insert", on); return () => root.removeEventListener("edx-insert", on);
  }, [root]);
  useEffect(() => { if (s.tool) setDeskIns(null); }, [s.tool]);
  // the Music tool in the rail: Add music (board 29: Your songs, Shubix songs, From a video); the song's beat markers
  // open from its Beats row on the right (board 28)
  const [beatMarks, setBeatMarks] = useState(false);
  useEffect(() => {
    const on = () => setBeatMarks(true);
    root.addEventListener("edx-beatmarks", on); return () => root.removeEventListener("edx-beatmarks", on);
  }, [root]);
  useEffect(() => { if (s.tool !== "music") setBeatMarks(false); }, [s.tool]);
  const closeTool = () => press(root, "#pclose");
  // straight into editing once the Reel is made (unless editing is a plan's tool this account lacks), the Media panel open
  const entered = useRef(false), opened = useRef(false);
  useEffect(() => {
    if (!s.made) { entered.current = false; opened.current = false; return; }
    // made: straight into the editor (computer and phone boards: Making -> Editor); a computer opens Media beside it
    // a Reel with Your Reel is ready shows that first (ReadyScreen); its copy left open in the editor opens there again
    if (!s.editing && !entered.current && !s.editLocked) { entered.current = true; const R = rvOf(root)?.rv; if (!R?.seen || R.editing) press(root, "#fedit"); return; }
    if (wide && s.editing && !s.tool && !opened.current) { opened.current = true; press(root, '#dock .tool[data-tool="media"]'); }
  }, [root, wide, s.made, s.editing, s.tool, s.editLocked]);
  const on = wide && s.made && s.editing, phoneOn = !wide && s.made && s.editing;
  const readyOn = s.made && !s.editing && s.rv.seen, phoneish = phoneOn || (!wide && readyOn);
  // what was last clicked on the timeline: the song or a photo show their settings on the right (a shot: its own)
  const [pick, setPick] = useState<"" | "song" | "photo">("");
  useEffect(() => {
    const box = root.querySelector<HTMLElement>(".lanesbox");
    if ((!on && !phoneOn) || !box) return;
    let at: [number, number] | null = null;
    const down = (e: PointerEvent) => { at = e.button === 0 ? [e.clientX, e.clientY] : null; };
    const up = (e: PointerEvent) => {
      if (!at || Math.hypot(e.clientX - at[0], e.clientY - at[1]) > 5) return;
      const h = lanesOf(root)?.hit(e.clientX, e.clientY);
      setPick(h?.kind === "music" ? "song" : h?.kind === "photo" ? "photo" : "");
    };
    const menu = (e: MouseEvent) => { const h = lanesOf(root)?.hit(e.clientX, e.clientY); setPick(h?.kind === "music" ? "song" : h?.kind === "photo" ? "photo" : ""); };
    box.addEventListener("pointerdown", down, true); box.addEventListener("pointerup", up, true); box.addEventListener("contextmenu", menu);
    return () => { box.removeEventListener("pointerdown", down, true); box.removeEventListener("pointerup", up, true); box.removeEventListener("contextmenu", menu); };
  }, [root, on, phoneOn]);
  useShotKeys(root, on);
  useEditKeys(root, on);
  // while it is open: no shade from the studio's popups behind it (they open in the right column here)
  useLayoutEffect(() => {
    if (!on && !readyOn) return;
    root.classList.add("before:!hidden");
    return () => root.classList.remove("before:!hidden");
  }, [root, on, readyOn]);
  // its own box inside the studio (the studio's styles still reach the parts moved in; React may not portal into an
  // element whose inside it sets as HTML)
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const hostOn = on || phoneOn || readyOn;
  useLayoutEffect(() => {
    if (!hostOn) return;
    const d = document.createElement("div"); d.dataset.neweditor = ""; root.append(d); setHost(d);
    return () => { d.remove(); setHost(null); };
  }, [root, hostOn]);
  // the studio's shot popups only keep what is open and its snapshot (✕ / ✓): the new editor draws them (ClipPanel, ShotTiles)
  useLayoutEffect(() => {
    if (!on && !phoneOn) return;
    const c = ["[&_#ctpop]:!hidden", "[&_#shotsheet]:!hidden"];
    root.classList.add(...c); return () => root.classList.remove(...c);
  }, [root, on, phoneOn]);
  // a phone: the studio's popups (tool sheets, the shot's) slide up over the phone editor; its own clip bar is ours here
  useLayoutEffect(() => {
    if (!phoneish) return;
    const c = ["[&_#clipbar]:!hidden",
      // the studio's popups show only once they are in the phone editor's panel (Volume flashed in its old place for a moment)
"[&_#s3]:![transform:none]", "before:!hidden", "[&_#panels]:!hidden",
      // Export (board 38): a sheet from the bottom over the editor, no big preview, the choices compact
      "[&_#xsheet]:!place-items-end", "[&_#xsheet]:!bg-black/50", "[&_#xprev]:!hidden",
      "[&_#xsheet_.xsh]:!min-h-0", "[&_#xsheet_.xsh]:!max-h-[88vh]", "[&_#xsheet_.xsh]:!overflow-y-auto", "[&_#xsheet_.xsh]:!rounded-t-[22px]", "[&_#xsheet_.xsh]:!gap-2", "[&_#xsheet_.xsh]:!pt-4",
      "[&_#xsheet_.xsh-l]:!m-0", "[&_#xsheet_.xsh-h]:!justify-between", "[&_#xshclose]:!order-none", "[&_#xshclose]:![background-image:none]", "[&_#xshclose]:!text-foreground", "[&_#xshclose]:!text-[15px]", "[&_#xshclose]:!size-8", "[&_#xsheet_.xtt_small]:!block", "[&_#xsheet_.xtt_small]:!text-[11.5px]", "[&_#xsheet_.xsh-l]:!text-[11px]", "[&_#xsheet_.xsh-h]:!order-none",
      "[&_#xsheet_[role=radiogroup]>button]:!min-h-[50px]", "[&_#xsheet_.xsh_>div>button]:!min-h-[50px]", "[&_#xsheet_.xsh_>div>button]:!text-[13.5px]"];   // (a transform there would keep the tool sheets under the editor; their own z is over it)
    root.classList.add(...c);
    return () => root.classList.remove(...c);
  }, [root, phoneish]);
  if (readyOn && host) return createPortal(<><ReadyScreen root={root} s={s} /><ExportFormat root={root} /></>, host);
  if (phoneOn && host) return createPortal(<><PhoneEditor root={root} s={s} song={pick === "song" && !s.picked} unsong={() => setPick("")} /><ShotMenu root={root} s={s} /><ExportFormat root={root} /><LeaveAsk root={root} /><AskSheet root={root} /><FirstTips phone /></>, host);
  if (!on || !host) return null;
  return createPortal(
    <Shell>
      <TopBar root={root} s={s} />
      <Rail root={root} s={s} />
      {/* Ask Shubix: the left panel while the chat is open (board 34), the tool's panel otherwise */}
      <AskSheet root={root} desk slot={s.tool === "music" && !beatMarks ? <InsertSheet root={root} k="music" close={closeTool} desk /> : s.tool ? <Panel root={root} s={s} /> : deskIns ? <InsertSheet root={root} k={deskIns} close={() => setDeskIns(null)} desk /> : <div className="border-r border-foreground/8" />} />
      <Stage root={root} s={s} />
      <Right root={root} s={s} pick={s.picked ? "" : pick} />
      <Controls root={root} s={s} />
      <Timeline root={root} />
      <ShotMenu root={root} s={s} />
      <PictureBar root={root} />
      <ExportFormat root={root} />
      <LeaveAsk root={root} />
      <FirstTips phone={false} />
    </Shell>,
    host,
  );
}
