"use client";
/** The new editor (the Beat Sync boards, "Shubix flows: Beat Sync" computer 8-13): React + Tailwind, a full window.
 * The top bar (close, the Reel's name, Saved, undo, the look, Export), the tools down the left with the open tool's
 * panel, the preview in the middle, the shot's settings on the right, the play controls and the timeline across the
 * bottom. The studio (engine.ts, views.ts) keeps doing the work underneath: this presses its controls and shows its
 * live parts (the picture, the timeline, a tool's controls, a shot's options), so every tool works as before.
 * Computers for now (1024 px and wider); phones keep the studio's editor until the phone boards are built. */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { GLYPH_PATHS } from "@shubix/ui-web";
import { DOCK_CATEGORIES_DEF } from "@shubix/core/lib/editor-tools";
import { Live, press, studioOf, useEditorState, useWide, type EditorState } from "./studioLink";

const Sign = ({ name, size = 18 }: { name: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={GLYPH_PATHS[name] ?? "m12 3 2 6 6 3-6 2-2 7-2-7-6-2 6-3z"} />
  </svg>
);
const Line = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const I = {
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
  return <span className="text-[13px] font-bold tabular-nums">{f(t.now)} <span className="text-muted">/ {f(t.dur)}</span></span>;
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
      <button type="button" aria-label="Close the editor" onClick={() => press(root, "#tbback")} className="grid size-[38px] place-items-center rounded-[12px] bg-foreground/8 hover:bg-foreground/12"><Line d={I.close} size={16} /></button>
      <Title root={root} title={s.title} />
      <span className="text-[12px] font-semibold text-muted">{s.saved}</span>
      <span className="flex-1" />
      <button type="button" aria-label="Undo" disabled={!s.canUndo} onClick={() => press(root, "#undo")} className={ICON_BTN}><Line d={I.undo} /></button>
      <button type="button" aria-label="Redo" disabled={!s.canRedo} onClick={() => press(root, "#redo")} className={ICON_BTN}><Line d={I.redo} /></button>
      <LookMenu root={root} s={s} />
      <button type="button" onClick={() => press(root, "#topexport")}
        className="h-[38px] rounded-[14px] bg-gold px-[18px] text-[14px] font-extrabold text-[#1a1405] shadow-[0_8px_22px_-8px_rgba(217,164,65,.7)] hover:brightness-105">Export</button>
    </header>
  );
}

function Rail({ root, s }: { root: HTMLElement; s: EditorState }) {
  const item = "relative grid w-[62px] flex-none justify-items-center gap-[3px] rounded-[12px] py-[7px] text-[10px] font-bold transition";
  return (
    <nav aria-label="Editor tools" className="row-span-3 flex flex-col items-center gap-0.5 overflow-y-auto border-r border-foreground/8 py-2.5 [scrollbar-width:none]">
      <button type="button" onClick={() => press(root, "#tbchat")} className={`${item} text-accent hover:bg-foreground/8`}><Line d={I.ask} /><span>Ask Shubix</span></button>
      {DOCK_CATEGORIES_DEF.map(([k, name, pro]) => (
        <button key={k} type="button" aria-pressed={s.tool === k} onClick={() => press(root, `#dock .tool[data-tool="${k}"]`)}
          className={`${item} opacity-80 hover:bg-foreground/8 hover:opacity-100 aria-pressed:bg-accent/14 aria-pressed:text-accent aria-pressed:opacity-100`}>
          <Sign name={name} /><span>{name}</span>
          {pro && <b className="absolute right-0.5 top-0.5 rounded-[4px] bg-accent px-[3px] py-px text-[7px] leading-[1.2] font-extrabold text-on-accent">PRO</b>}
        </button>
      ))}
    </nav>
  );
}

/** the open tool's controls: the studio's own panel for that tool, here (its heading, then everything it has) */
function Panel({ root, s }: { root: HTMLElement; s: EditorState }) {
  if (!s.tool) return <div />;
  const name = DOCK_CATEGORIES_DEF.find(([k]) => k === s.tool)?.[1] ?? "";
  return (
    <section aria-label={name} className="flex min-h-0 min-w-0 flex-col gap-3 overflow-y-auto border-r border-foreground/8 p-4">
      <h4 className="m-0 font-display text-[17px] font-extrabold">{name}</h4>
      <Live key={s.tool} root={root} sel={`#panels .panel[data-panel="${s.tool}"], .panel[data-panel="${s.tool}"]`}
        add="!static !m-0 !flex !flex-col !gap-3 !border-0 !bg-transparent !p-0 !shadow-none [&_.sheetHeader]:!hidden" className="min-w-0" />
    </section>
  );
}

function Stage({ root, s }: { root: HTMLElement; s: EditorState }) {
  return (
    <div className="relative flex min-h-0 min-w-0 items-center justify-center overflow-hidden bg-black/25 p-3.5 in-data-[theme=light]:bg-black/5">
      <div className="relative h-full max-h-full">
        <Live root={root} sel="#s3 .pvbox, .pvbox" className="h-full"
          add="!relative !m-0 !grid !h-full !w-auto !max-w-full !place-items-center !overflow-hidden !rounded-[12px] !bg-black !p-0 !leading-none [&_canvas#out]:!h-full [&_canvas#out]:!w-auto [&_canvas#out]:!rounded-none [&_.frameCounter]:!hidden" />
        <span className="pointer-events-none absolute left-2.5 top-2.5 z-[4] rounded-[6px] bg-black/55 px-[7px] py-[3px] text-[10px] font-extrabold text-white">{s.look}</span>
        <button type="button" onClick={() => press(root, "#tbchat")}
          className="absolute bottom-2.5 right-2.5 z-[4] flex h-8 max-w-[calc(100%-20px)] items-center gap-1.5 truncate rounded-[11px] bg-gold px-3 text-[12px] font-extrabold whitespace-nowrap text-[#1a1405] shadow-[0_6px_18px_rgba(0,0,0,.4)]">✦ Chat with Shubix</button>
      </div>
    </div>
  );
}

/** the right column: "Nothing selected", or the clicked shot's tools (chips) and the open tool's options under them */
const FIRST = ["sp", "vol", "tr", "fx", "adjust", "smooth"];
function Right({ root, s }: { root: HTMLElement; s: EditorState }) {
  const [all, setAll] = useState(false);
  const main = s.shotTools.filter((t) => FIRST.includes(t.act)).sort((a, b) => FIRST.indexOf(a.act) - FIRST.indexOf(b.act));
  const tools = all ? [...main, ...s.shotTools.filter((t) => !FIRST.includes(t.act))] : main;
  return (
    <aside aria-label="The shot's settings" className={`flex min-h-0 min-w-0 flex-col gap-3 border-l border-foreground/8 p-4 ${s.sheet ? "overflow-hidden" : "overflow-y-auto"}`}>
      {!s.picked ? (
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
              <button key={t.act} type="button" disabled={t.off} onClick={() => press(root, `#shottoolgrid [data-st="${t.act}"]`)}
                className={`h-8 rounded-[10px] border border-foreground/10 bg-foreground/5 px-[11px] text-[12.5px] font-bold hover:border-accent/60 disabled:opacity-40 ${t.act === "delete" ? "text-danger" : ""}`}>{t.name}</button>
            ))}
          </div>
          {s.sheet ? (
            <Live key={s.sheet} root={root} sel={s.sheet === "shot" ? "#shotsheet" : "#ctpop"} className="flex min-h-0 flex-1 flex-col"
              add="!static !inset-auto !m-0 !flex !h-auto !min-h-0 !max-h-none !w-full !max-w-none ![transform:none] !flex-1 !flex-col !rounded-[14px] !border !border-foreground/8 !bg-foreground/[.03] !p-0 !shadow-none !animate-none [&_.ss-body]:!min-h-0 [&_.ss-body]:!flex-1 [&_.ss-body]:!overflow-y-auto [&_.ss-grip]:!hidden [&_.ss-rs]:!hidden [&_.ss-head]:!hidden [&_#ssx]:!hidden [&_.sheetFooter]:!px-3 [&_.sheetFooter]:!py-2" />
          ) : (
            <button type="button" onClick={() => setAll((a) => !a)} className="flex-none self-start text-[12.5px] font-bold text-accent">{all ? "Fewer tools ‹" : "All tools for this shot ›"}</button>
          )}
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
      <button type="button" aria-label="Previous shot" onClick={() => press(root, "#pshot")} className={ICON_BTN}><Line d={I.prev} size={16} /></button>
      <button type="button" aria-label={s.playing ? "Pause" : "Play"} onClick={() => press(root, "#play")} className="grid size-[34px] place-items-center rounded-[10px] bg-accent text-on-accent">
        {s.playing ? <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg> : <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>}
      </button>
      <button type="button" aria-label="Next shot" onClick={() => press(root, "#nshot")} className={ICON_BTN}><Line d={I.next} size={16} /></button>
      <span className="flex-1" />
      <button type="button" aria-label="Undo" disabled={!s.canUndo} onClick={() => press(root, "#undo")} className={ICON_BTN}><Line d={I.undo} size={16} /></button>
      <button type="button" aria-label="Redo" disabled={!s.canRedo} onClick={() => press(root, "#redo")} className={ICON_BTN}><Line d={I.redo} size={16} /></button>
      <button type="button" aria-label="Full screen" onClick={() => press(root, "#pvfull")} className={ICON_BTN}><Line d={I.full} size={16} /></button>
      <span className="flex items-center gap-1 text-[12px] font-bold text-muted">Zoom
        <button type="button" aria-label="Zoom out" onClick={() => press(root, "#tlzo")} className="grid size-6 place-items-center rounded-md text-foreground hover:bg-foreground/8">−</button>
        <span className="size-1.5 rounded-full bg-foreground/60" />
        <button type="button" aria-label="Zoom in" onClick={() => press(root, "#tlzi")} className="grid size-6 place-items-center rounded-md text-foreground hover:bg-foreground/8">+</button>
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
  // straight into editing once the Reel is made (unless editing is a plan's tool this account lacks), the Media panel open
  const entered = useRef(false), opened = useRef(false);
  useEffect(() => {
    if (!wide || !s.made) { if (!s.made) { entered.current = false; opened.current = false; } return; }
    if (!s.editing && !entered.current && !s.editLocked) { entered.current = true; press(root, "#fedit"); return; }
    if (s.editing && !s.tool && !opened.current) { opened.current = true; press(root, '#dock .tool[data-tool="media"]'); }
  }, [root, wide, s.made, s.editing, s.tool, s.editLocked]);
  const on = wide && s.made && s.editing;
  // while it is open: no shade from the studio's popups behind it (they open in the right column here)
  useLayoutEffect(() => {
    if (!on) return;
    root.classList.add("before:!hidden");
    return () => root.classList.remove("before:!hidden");
  }, [root, on]);
  if (!on) return null;
  return createPortal(
    <Shell>
      <TopBar root={root} s={s} />
      <Rail root={root} s={s} />
      {s.tool ? <Panel root={root} s={s} /> : <div className="border-r border-foreground/8" />}
      <Stage root={root} s={s} />
      <Right root={root} s={s} />
      <Controls root={root} s={s} />
      <Timeline root={root} />
    </Shell>,
    root,
  );
}
