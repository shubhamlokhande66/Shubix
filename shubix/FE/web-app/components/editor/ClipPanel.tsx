"use client";
/** A shot's tools (Volume, Crop, Adjust, Mask, Curves …) in the new editor, React and Tailwind. Every control is a field of
 * the shot's settings (the engine's shotCs / shotSet), so preview, export, Undo and saved Reels keep it; ✕ / ✓ stay the
 * studio's (its snapshot when the tool opened). It replaces the old studio's HTML panels (clipTools.ts), deleted. */
import { useState, type ReactNode } from "react";
import { MASKS, type ClipApi, type ClipCs, type Mask } from "@/components/studio/clipTools";
import { studioOf } from "./studioLink";

type Api = ClipApi & { shotSet: (p: Partial<ClipCs> & { all?: boolean } | null) => void };
const CV_ID = [0, 0.25, 0.5, 0.75, 1];
const CV_CH: [string, string][] = [["m", "All"], ["r", "Red"], ["g", "Green"], ["b", "Blue"]];
const CV_PRESETS: [string, Record<string, number[]>][] = [
  ["More contrast", { m: [0, 0.18, 0.5, 0.82, 1] }], ["Faded film", { m: [0.1, 0.3, 0.52, 0.76, 0.94] }], ["Brighter mids", { m: [0, 0.32, 0.6, 0.83, 1] }],
  ["Moody", { m: [0, 0.2, 0.45, 0.72, 0.95], b: [0.05, 0.28, 0.52, 0.75, 0.97] }], ["Cross process", { r: [0, 0.2, 0.55, 0.85, 1], g: [0, 0.25, 0.52, 0.8, 1], b: [0.12, 0.3, 0.48, 0.66, 0.85] }],
];
const HSL_BANDS: [string, string, string][] = [["red", "Red", "#ff3b30"], ["orange", "Orange", "#ff9500"], ["yellow", "Yellow", "#ffcc00"], ["green", "Green", "#34c759"], ["aqua", "Aqua", "#32d2e6"], ["blue", "Blue", "#0a84ff"], ["purple", "Purple", "#8e5cf7"]];
const PATS: [string, string][] = [["blur", "Blur"], ["color", "Colour"], ["grad", "Gradient"], ["stripes", "Stripes"], ["dots", "Dots"], ["grid", "Grid"], ["checker", "Checker"]];
const SWATCH = ["#000000", "#ffffff", "#f3ede3", "#d4b07a", "#e85d75", "#4f7cff", "#1db954", "#ff9f1c"];
const DEF_MZ = { x: 0.3, y: 0.25, w: 0.4, h: 0.25, s: 0.035 }, DEF_MG = { x: 0.5, y: 0.45, r: 0.18, z: 2 };
const DEF_MK: Mask = { s: "circle", x: 0.5, y: 0.5, w: 0.7, h: 0.7, a: 0, f: 0.04, inv: false, c: "#000000" };
const KEYS: [string, string][] = [["green", "#00FF00"], ["blue", "#0000FF"], ["white", "#FFFFFF"], ["black", "#000000"]];

const show = (v: number, u: string) => u === "°" ? `${Math.round(v)}°` : u === "st" ? `${v > 0 ? "+" : ""}${Math.round(v)}` : u === "s" ? `${v.toFixed(1)} s` : u === "x" ? `${v.toFixed(1)}×` : u === "%" ? `${Math.round(v * 100)}%` : `${v > 0 ? "+" : ""}${Math.round(v * 100)}`;
const CHIP = "h-8 rounded-[10px] border border-foreground/12 bg-foreground/5 px-3 text-[12.5px] font-bold disabled:opacity-40 aria-pressed:border-accent aria-pressed:bg-accent/15 aria-pressed:text-accent";

function Slide({ name, v, min, max, step, u = "", set }: { name: string; v: number; min: number; max: number; step: number; u?: string; set: (v: number) => void }) {
  const [x, setX] = useState(v);
  return (
    // boards 10 / Phone-6: the name and its value on a line, the slider, its marks (0 · 100% · 200%) under it
    <label className="grid gap-1.5 rounded-[14px] bg-foreground/5 px-3 py-2.5">
      <span className="flex justify-between text-[13px] font-bold">{name}<output className="text-[12px] font-semibold text-muted">{show(x, u)}</output></span>
      <input type="range" min={min} max={max} step={step} value={x} onChange={(e) => { setX(+e.target.value); set(+e.target.value); }} className="w-full accent-[var(--accent)]" />
      <span className="flex justify-between text-[10.5px] font-bold text-muted">{[min, (min + max) / 2, max].map((t, i) => <span key={i}>{t === 0 ? "0" : show(t, u)}</span>)}</span>
    </label>
  );
}
const Chips = ({ children }: { children: ReactNode }) => <div className="flex flex-wrap gap-1.5">{children}</div>;
/* board BS-Phone 12 (the shot tools in All tools): a line of help, ready-made choices as a row or as tiles, Apply to all */
const Hint = ({ children }: { children: ReactNode }) => <p className="m-0 text-[12px] leading-[1.45] text-muted">{children}</p>;
const near = (a: number | undefined, b: number) => Math.abs((a ?? 0) - b) < 0.02;
function Row({ items, on, pick }: { items: [string, number][]; on?: number; pick: (v: number) => void }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map(([n, v]) => <button key={n} type="button" aria-pressed={near(on, v)} onClick={() => pick(v)}
        className="h-10 min-w-0 truncate rounded-[12px] border border-transparent bg-foreground/6 px-1 text-[11.5px] font-bold sm:text-[12px] aria-pressed:border-accent aria-pressed:bg-accent/15 aria-pressed:text-accent">{n}</button>)}
    </div>
  );
}
const TONE = ["#3a3a44,#22222a", "#EBC66E,#5a2e2a", "#c2307a,#5b3df5", "#2fd6f0,#2a3550", "#8a7a5a,#2f2a22", "#5b3df5,#2fd6f0"];
function Tiles({ items, on, pick }: { items: { n: string; top?: string; bg?: string }[]; on?: string; pick: (n: string) => void }) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {items.map((t, i) => <button key={t.n} type="button" aria-pressed={on === t.n} onClick={() => pick(t.n)} className="group grid min-w-0 justify-items-center gap-1.5 text-[11.5px] font-bold">
        <i className="grid aspect-square w-full place-items-center rounded-[12px] text-[20px] font-black not-italic text-white group-aria-pressed:outline-2 group-aria-pressed:outline-offset-1 group-aria-pressed:outline-accent"
          style={{ background: t.bg ?? `linear-gradient(135deg,${TONE[i % TONE.length]})` }}>{t.top ?? ""}</i>
        <span className="max-w-full truncate group-aria-pressed:text-accent">{t.n}</span></button>)}
    </div>
  );
}
const AllShots = ({ on }: { on: () => void }) => <button type="button" onClick={on} className="justify-self-center text-[12.5px] font-bold text-muted hover:text-foreground">Apply to all shots</button>;
const CURVES: [string, Record<"a" | "b" | "c" | "d" | "e", number>][] = [["None", { a: 1, b: 1, c: 1, d: 1, e: 1 }], ["Montage", { a: 1.8, b: 2.4, c: 1, d: 2.4, e: 1.8 }],
  ["Hero moment", { a: 1.8, b: 1.2, c: 0.45, d: 0.7, e: 1.8 }], ["Bullet", { a: 0.45, b: 0.8, c: 2.8, d: 2.2, e: 1.4 }], ["Smooth", { a: 0.85, b: 0.95, c: 1, d: 1.05, e: 1.15 }]];
const BORDERS: [string, string][] = [["Fine white", "#ffffff"], ["Gold frame", "#d4b07a"], ["Soft frame", "#f3ede3"]];
function Swatches({ cur, set }: { cur: string; set: (c: string) => void }) {
  return <Chips>{SWATCH.map((c) => <button key={c} type="button" aria-label={`Colour ${c}`} aria-pressed={c === cur} onClick={() => set(c)} className="size-8 rounded-full border-2 border-foreground/15 aria-pressed:border-accent" style={{ background: c }} />)}</Chips>;
}

export function ClipPanel({ root, k }: { root: HTMLElement; k: string }) {
  const [, tick] = useState(0), [cvCh, setCvCh] = useState("m"), [band, setBand] = useState("red");
  const A = studioOf(root) as Api | undefined, c = A?.shotCs?.();
  if (!A || !c) return null;
  const set = (p: Partial<ClipCs> & { all?: boolean } | null, redraw = false) => { A.shotSet(p); if (redraw) tick((n) => n + 1); };
  const sub = <O extends "mz" | "mg" | "mk" | "ck">(o: O, f: string) => (v: number) => set({ [o]: { ...(c[o] as object), [f]: v } } as Partial<ClipCs>);
  const S = (key: string, name: string, v: number, min: number, max: number, step: number, u = "", fn?: (v: number) => void) =>
    <Slide key={key} name={name} v={v} min={min} max={max} step={step} u={u} set={fn ?? ((x) => set({ [key]: x } as Partial<ClipCs>))} />;
  const btn = (name: string, on: () => void, pressed?: boolean, off?: boolean) => <button type="button" className={CHIP} aria-pressed={pressed} disabled={off} onClick={() => { on(); tick((n) => n + 1); }}>{name}</button>;
  const fitFirst = <Chips>{btn("Fit the whole picture first", () => set({ fit: true }))}</Chips>;
  let body: ReactNode = null;
  switch (k) {
    case "vol": body = <>{S("vol", "Clip sound", c.vol, 0, 2, 0.05, "%")}{S("pitch", "Pitch", (c as { pitch?: number }).pitch ?? 0, -12, 12, 1, "st")}{S("mus", "Music under this shot", (c as { mus?: number }).mus ?? 1, 0, 2, 0.05, "%")}<Chips>{btn("Enhance voice", () => set({ enh: !c.enh }), !!c.enh)}</Chips></>; break;
    case "extract": body = <Chips>{btn("Use this clip's sound as the song", () => void A.shotExtract())}</Chips>; break;
    case "crop": body = <>{S("zoom", "Zoom", c.zoom, 1, 3, 0.05, "x")}{S("cx", "Across", c.cx ?? 0.5, 0, 1, 0.01, "%", (v) => set({ cx: v, cy: c.cy ?? 0.5 }))}{S("cy", "Down", c.cy ?? 0.5, 0, 1, 0.01, "%", (v) => set({ cx: c.cx ?? 0.5, cy: v }))}
      <Chips>{btn(c.cx == null ? "Following the face" : "Follow the face", () => set({ zoom: 1, cx: null, cy: null }), c.cx == null)}</Chips></>; break;
    case "canvas": body = !c.fit ? fitFirst : <><Chips>{PATS.map(([v, n]) => <Fragmentless key={v}>{btn(n, () => set({ bg: v }), c.bg === v)}</Fragmentless>)}</Chips>{c.bg !== "blur" && <Swatches cur={c.bgc} set={(x) => { set({ bgc: x }); tick((n) => n + 1); }} />}</>; break;
    case "border": { const cur = !c.fit || !c.bd ? "None" : BORDERS.find(([, col]) => col === c.bdc)?.[0];
      body = <><Tiles items={[{ n: "None", top: "⊘" }, ...BORDERS.map(([n, col]) => ({ n, top: "▢", bg: `linear-gradient(135deg,${col},#555)` }))]} on={cur}
        pick={(n) => { const b = BORDERS.find((x) => x[0] === n); set(b ? { fit: true, bd: c.bd || 0.25, bdc: b[1] } : { bd: 0 }, true); }} />
        {c.fit && !!c.bd && <>{S("bd", "Width", c.bd, 0, 1, 0.05, "%")}<Swatches cur={c.bdc} set={(x) => { set({ bdc: x }); tick((n) => n + 1); }} /></>}
        {cur !== "None" && <AllShots on={() => set({ fit: true, bd: c.bd, bdc: c.bdc, all: true } as Partial<ClipCs> & { all: boolean })} />}</>; break; }
    case "adjust": body = <>{S("bri", "Brightness", c.bri, -1, 1, 0.05)}{S("con", "Contrast", c.con, -1, 1, 0.05)}{S("sat", "Saturation", c.sat, -1, 1, 0.05)}{S("warm", "Warmth", c.warm, -1, 1, 0.05)}
      {S("hi", "Highlights", c.hi ?? 0, -1, 1, 0.05)}{S("sh", "Shadows", c.sh ?? 0, -1, 1, 0.05)}{S("hue", "Hue", c.hue ?? 0, -1, 1, 0.02)}{S("sharp", "Sharpen", c.sharp ?? 0, 0, 1, 0.05, "%")}{S("vig", "Vignette", c.vig ?? 0, 0, 1, 0.05, "%")}</>; break;
    case "curve": { const cv = (c as { curve?: Record<string, number> }).curve, cur = CURVES.find(([, v]) => (["a", "b", "c", "d", "e"] as const).every((p) => near(cv?.[p] ?? 1, v[p])))?.[0];
      body = <><Hint>A speed that changes inside the shot: fast, slow at its best moment, fast again.</Hint>
        <Tiles items={CURVES.map(([n]) => ({ n, top: ({ None: "⊘", Montage: "⇅", "Hero moment": "◡", Bullet: "◠", Smooth: "～" } as Record<string, string>)[n] }))} on={cur} pick={(n) => set({ curve: { ...CURVES.find((x) => x[0] === n)![1] } } as Partial<ClipCs>, true)} />
        {(["a", "b", "c", "d", "e"] as const).map((p, i) => S("curve." + p, ["Start", "¼", "Middle", "¾", "End"][i], cv?.[p] ?? 1, 0.2, 4, 0.1, "x", (v) => set({ curve: { a: 1, b: 1, c: 1, d: 1, e: 1, ...(cv ?? {}), [p]: v } } as Partial<ClipCs>)))}
        {cv && <AllShots on={() => set({ curve: cv, all: true } as Partial<ClipCs> & { all: boolean })} />}</>; break; }
    case "kf": body = <><Hint>Pause where the change starts and add a keyframe; move the playhead, change the shot (Adjust, Volume, Crop, Mask) and add another. The shot glides between them.</Hint>
      <button type="button" disabled={!!c.kxHere} onClick={() => { set({ kxOp: "add" }); tick((n) => n + 1); }} className="h-11 rounded-[13px] bg-gold text-[13.5px] font-extrabold text-[#1a1405] disabled:opacity-50">◆ Add keyframe</button>
      <div className="flex justify-center gap-5">{c.kxHere && <button type="button" onClick={() => { set({ kxOp: "del" }); tick((n) => n + 1); }} className="text-[12.5px] font-bold text-muted">Delete ◆</button>}
        {!!c.kx && <button type="button" onClick={() => { set({ kxOp: "clear" }); tick((n) => n + 1); }} className="text-[12.5px] font-bold text-muted">Clear all ({c.kx})</button>}</div></>; break;
    case "smooth": body = <><Hint>Makes new frames between the real ones, so a slowed shot plays smooth, not in jumps.</Hint>
      <Row items={[["Off", 0], ["Light", 0.4], ["Smooth", 0.75], ["Smoothest", 1]]} on={c.smooth ?? 0} pick={(v) => set({ smooth: v }, true)} />
      {S("smooth", "Smooth slow-mo", c.smooth ?? 0, 0, 1, 0.05, "%")}<AllShots on={() => set({ smooth: c.smooth ?? 0, all: true } as Partial<ClipCs> & { all: boolean })} /></>; break;
    case "stab": body = <><Hint>Takes the shake out of a shot filmed by hand. Stronger crops a little more.</Hint>
      <Row items={[["Off", 0], ["Light", 0.25], ["Balanced", 0.55], ["Strong", 0.85]]} on={c.stab ?? 0} pick={(v) => set({ stab: v }, true)} />
      {S("stab", "Stabilize", c.stab ?? 0, 0, 1, 0.05, "%")}<AllShots on={() => set({ stab: c.stab ?? 0, all: true } as Partial<ClipCs> & { all: boolean })} /></>; break;
    case "beauty": body = <><Hint>Smooth skin and brighter faces, only where Shubix finds a face.</Hint>
      <Row items={[["Off", 0], ["Natural", 0.2], ["Soft", 0.45], ["Smooth", 0.7]]} on={c.beauty ?? 0} pick={(v) => set({ beauty: v }, true)} />
      {S("beauty", "Strength", c.beauty ?? 0, 0, 1, 0.05, "%")}<AllShots on={() => set({ beauty: c.beauty ?? 0, all: true } as Partial<ClipCs> & { all: boolean })} /></>; break;
    case "fade": { const fi = (c as { fin?: number }).fin ?? 0, fo = (c as { fout?: number }).fout ?? 0, l = Math.max(fi, fo) || 0.5;
      const cur = !fi && !fo ? "No fade" : fi && fo ? "Both" : fi ? "Fade in" : "Fade out";
      body = <><Tiles items={[{ n: "No fade", top: "⊘" }, { n: "Fade in", top: "◢" }, { n: "Fade out", top: "◣" }, { n: "Both", top: "◆" }]} on={cur}
        pick={(n) => set({ fin: n === "Fade in" || n === "Both" ? l : 0, fout: n === "Fade out" || n === "Both" ? l : 0 } as Partial<ClipCs>, true)} />
      {S("fin", "Fade in", (c as { fin?: number }).fin ?? 0, 0, 1.5, 0.1, "s")}{S("fout", "Fade out", (c as { fout?: number }).fout ?? 0, 0, 1.5, 0.1, "s")}<Chips>{btn("Same fades on every shot", () => set({ ...({ fin: (c as { fin?: number }).fin, fout: (c as { fout?: number }).fout } as Partial<ClipCs>), all: true }))}</Chips></>; break; }
    case "mosaic": body = <><Hint>Hide a face, a number plate or a logo in small squares.</Hint>{!c.mz ? <Chips>{btn("Add mosaic", () => set({ mz: { ...DEF_MZ } }))}</Chips> : <>{S("mz.x", "Left", c.mz.x, 0, 0.95, 0.01, "%", sub("mz", "x"))}{S("mz.y", "Top", c.mz.y, 0, 0.95, 0.01, "%", sub("mz", "y"))}{S("mz.w", "Width", c.mz.w, 0.05, 1, 0.01, "%", sub("mz", "w"))}{S("mz.h", "Height", c.mz.h, 0.05, 1, 0.01, "%", sub("mz", "h"))}{S("mz.s", "Block size", c.mz.s, 0.01, 0.1, 0.005, "%", sub("mz", "s"))}<Chips>{btn("Remove mosaic", () => set({ mz: null }))}</Chips></>}</>; break;
    case "lens": body = <><Hint>A round lens that zooms into one part of the picture.</Hint>{!c.mg ? <Chips>{btn("Add magnifier", () => set({ mg: { ...DEF_MG } }))}</Chips> : <>{S("mg.x", "Across", c.mg.x, 0, 1, 0.01, "%", sub("mg", "x"))}{S("mg.y", "Down", c.mg.y, 0, 1, 0.01, "%", sub("mg", "y"))}{S("mg.r", "Size", c.mg.r, 0.05, 0.45, 0.01, "%", sub("mg", "r"))}{S("mg.z", "Zoom", c.mg.z, 1.2, 4, 0.1, "x", sub("mg", "z"))}<Chips>{btn("Remove magnifier", () => set({ mg: null }))}</Chips></>}</>; break;
    case "mask": body = <><Chips>{MASKS.map(([s, n]) => <Fragmentless key={s}>{btn(n, () => set({ mk: { ...(c.mk ?? DEF_MK), s } }), c.mk?.s === s)}</Fragmentless>)}</Chips>
      {c.mk && <>{S("mk.x", "Across", c.mk.x, 0, 1, 0.01, "%", sub("mk", "x"))}{S("mk.y", "Down", c.mk.y, 0, 1, 0.01, "%", sub("mk", "y"))}{S("mk.w", "Width", c.mk.w, 0.05, 1.5, 0.01, "%", sub("mk", "w"))}{S("mk.h", "Height", c.mk.h, 0.05, 1.5, 0.01, "%", sub("mk", "h"))}
        {S("mk.a", "Turn", c.mk.a, -180, 180, 1, "°", sub("mk", "a"))}{S("mk.f", "Soft edge", c.mk.f, 0, 0.3, 0.01, "%", sub("mk", "f"))}<Swatches cur={c.mk.c} set={(x) => { set({ mk: { ...c.mk!, c: x } }); tick((n) => n + 1); }} />
        <Chips>{btn("Invert", () => set({ mk: { ...c.mk!, inv: !c.mk!.inv } }), c.mk.inv)}{btn("Remove mask", () => set({ mk: null }))}</Chips></>}</>; break;
    case "curves": { const pts = c.cv?.[cvCh as "m"] ?? CV_ID;
      body = <><Chips>{CV_CH.map(([v, n]) => <Fragmentless key={v}>{btn(n, () => setCvCh(v), cvCh === v)}</Fragmentless>)}</Chips>
        {["Shadows", "Darks", "Middle", "Lights", "Highlights"].map((n, i) => S(`cv.${cvCh}.${i}`, n, pts[i], 0, 1, 0.01, "%", (v) => { const base = { ...(c.cv ?? {}) } as Record<string, number[]>, arr = [...(base[cvCh] ?? CV_ID)]; arr[i] = v; base[cvCh] = arr; set({ cv: base }); }))}
        <Chips>{CV_PRESETS.map(([n, p]) => <Fragmentless key={n}>{btn(n, () => set({ cv: { ...p } }))}</Fragmentless>)}{btn("Reset", () => set({ cv: null }))}</Chips></>; break; }
    case "hsl": { const v = c.hsl?.[band] ?? [0, 0, 0];
      body = <><Chips>{HSL_BANDS.map(([b, n, col]) => <button key={b} type="button" className={CHIP} aria-pressed={band === b} onClick={() => setBand(b)}><span className="mr-1.5 inline-block size-2.5 rounded-full" style={{ background: col }} />{n}</button>)}</Chips>
        {["Hue", "Saturation", "Lightness"].map((n, i) => S(`hsl.${band}.${i}`, n, v[i], -1, 1, 0.02, "", (x) => { const base = { ...(c.hsl ?? {}) } as Record<string, number[]>, arr = [...(base[band] ?? [0, 0, 0])]; arr[i] = x; base[band] = arr; set({ hsl: base }); }))}
        <Chips>{btn("Reset", () => set({ hsl: null }))}</Chips></>; break; }
    case "chroma": body = <><Hint>Takes out a green or blue screen behind the person.</Hint>
      <Tiles items={[{ n: "Off", top: "⊘" }, ...KEYS.map(([n, col]) => ({ n: n[0].toUpperCase() + n.slice(1), top: "●", bg: `radial-gradient(circle,${col} 0 30%,#2a2a33 31%)` }))]}
        on={!c.ck ? "Off" : KEYS.find(([, col]) => col === c.ck!.c)?.[0].replace(/^./, (x) => x.toUpperCase())}
        pick={(n) => { const k2 = KEYS.find(([x]) => x === n.toLowerCase()); set(k2 ? { ck: { tol: 0.35, bg: "#000000", ...(c.ck ?? {}), c: k2[1] } } : { ck: null }, true); }} />
      {c.ck && <>{S("ck.tol", "Strength", c.ck.tol, 0.05, 0.9, 0.01, "%", sub("ck", "tol"))}<Swatches cur={c.ck.bg} set={(x) => { set({ ck: { ...c.ck!, bg: x } }); tick((n) => n + 1); }} /><Chips>{btn("Remove", () => set({ ck: null }))}</Chips></>}</>; break;
    case "slip": body = <Chips>{([[-1, "◀ 1 s"], [-0.25, "◀ ¼ s"], [0.25, "¼ s ▶"], [1, "1 s ▶"]] as const).map(([d, n]) => <Fragmentless key={d}>{btn(n, () => A.shotSlip(d))}</Fragmentless>)}</Chips>; break;
    case "trim": body = <Chips>{btn("Shorter by a beat", () => A.shotTrim(-1))}{btn("Longer by a beat", () => A.shotTrim(1))}</Chips>; break;
    default: body = null;
  }
  return <div key={k} className="grid gap-2.5">{body}<button type="button" onClick={() => set(null, true)} className="justify-self-start text-[12.5px] font-bold text-muted">Reset this shot</button></div>;
}
const Fragmentless = ({ children }: { children: ReactNode }) => <>{children}</>;
