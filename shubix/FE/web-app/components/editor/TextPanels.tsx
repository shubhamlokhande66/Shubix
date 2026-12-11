"use client";
/** Text (board 25) and Captions (board 33), React and Tailwind. They drive the studio's own controls (the text's row in
 * #ovlist, #caps, #tstyle, #caplang ...), so preview, export, Undo and saving work as before; the old panels are not shown. */
import { useEffect, useState } from "react";
import { press } from "./studioLink";

/** draws again when the studio changes what these read (a text added, chosen, its row drawn again) */
function useWatch(root: HTMLElement, sel: string) {
  const [, tick] = useState(0);
  useEffect(() => {
    const el = root.querySelector(sel); if (!el) return;
    const mo = new MutationObserver(() => tick((x) => x + 1));
    mo.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "aria-pressed", "hidden", "disabled"] });
    return () => mo.disconnect();
  }, [root, sel]);
}
const fire = (el: HTMLInputElement | HTMLSelectElement | null, v: string, ev = "change") => { if (el && el.value !== v) { el.value = v; el.dispatchEvent(new Event(ev, { bubbles: true })); } };
const opts = (s: HTMLSelectElement | null) => s ? [...s.options].map((o) => ({ v: o.value, n: o.text.replace(/^👑\s*/, "") })) : [];

const TAB = "h-8 flex-1 rounded-[10px] text-[12.5px] font-bold text-muted aria-pressed:bg-accent/15 aria-pressed:text-accent aria-pressed:border aria-pressed:border-accent/60";
const TILE = "grid min-h-[64px] content-center justify-items-center gap-1 rounded-[12px] border border-foreground/12 bg-foreground/5 px-1 text-[11.5px] font-bold text-muted aria-pressed:!border-accent aria-pressed:!bg-accent/15 aria-pressed:!text-accent";
const BTN = "h-10 flex-1 rounded-[12px] border border-foreground/12 bg-foreground/5 text-[13px] font-bold hover:border-accent/60";

/** the look of each text style on its tile (as the board: "Aa" drawn that way) */
const LOOK: Record<string, string> = {
  bold: "font-black text-[#FFD54A]", box: "rounded bg-white px-1 text-black", neon: "text-[#FF6FD8] [text-shadow:0_0_6px_#FF6FD8]",
  clean: "font-semibold text-foreground", tag: "rounded bg-accent px-1 text-on-accent", outline: "text-transparent [-webkit-text-stroke:1px_currentColor] !text-foreground",
  shadow: "font-black [text-shadow:2px_2px_0_#000]", bubble: "rounded-full bg-white px-1.5 text-black", glow: "[text-shadow:0_0_8px_#fff]",
  stack: "font-black [-webkit-text-stroke:1px_#FFD54A]", cutout: "font-black text-foreground/60",
};

export function TextPanel({ root }: { root: HTMLElement }) {
  useWatch(root, "#ovlist");
  useWatch(root, "#emojis");
  const [tab, setTab] = useState<"style" | "font" | "colour" | "anim">("style");
  // typed on the picture (NewEditor PictureBar): this box shows the new words
  const [typed, setTyped] = useState(0);
  useEffect(() => { const on = () => setTyped((n) => n + 1); root.addEventListener("edx-typed", on); return () => root.removeEventListener("edx-typed", on); }, [root]);
  const row = root.querySelector<HTMLElement>("#ovlist .ov.sel") ?? (root.querySelectorAll("#ovlist .ov").length === 1 ? root.querySelector<HTMLElement>("#ovlist .ov") : null);
  const $ = <T extends Element>(c: string) => row?.querySelector<T>(c) ?? null;
  const tpl = opts(root.querySelector<HTMLSelectElement>("#ovtpl")).filter((o) => o.v), ready = opts(root.querySelector<HTMLSelectElement>("#ovpreset")).filter((o) => o.v);

  const em = root.querySelector<HTMLElement>("#emojis"), stickers = em && !em.hidden ? [...em.querySelectorAll<HTMLButtonElement>("button")] : [];
  if (!row) return (
    <div className="grid gap-3">
      {stickers.length > 0 && <>
        <b className="text-[11.5px] tracking-[.06em] text-muted uppercase">Stickers</b>
        <div className="grid grid-cols-5 gap-2">{stickers.map((b, i) => (
          <button key={i} type="button" title={b.title || undefined} aria-label={b.getAttribute("aria-label") ?? b.title ?? ""} onClick={() => b.click()}
            className="grid aspect-square place-items-center rounded-[12px] border border-foreground/12 bg-foreground/5 text-[24px] hover:border-accent/60 [&_canvas]:max-h-9 [&_img]:max-h-9 [&_svg]:max-h-9"
            dangerouslySetInnerHTML={{ __html: b.innerHTML }} />))}</div>
      </>}
      <div className="flex gap-2">
        <button type="button" className={BTN} onClick={() => press(root, "#ovtext")}>+ Text</button>
        <button type="button" className={BTN} onClick={() => press(root, "#ovsticker")}>+ Sticker</button>
      </div>
      {tpl.length > 0 && <>
        <b className="text-[11.5px] tracking-[.06em] text-muted uppercase">Templates</b>
        <div className="grid grid-cols-3 gap-2">{tpl.map((o) => <button key={o.v} type="button" className={TILE} onClick={() => fire(root.querySelector("#ovtpl"), o.v)}>{o.n}</button>)}</div>
      </>}
      {ready.length > 0 && <>
        <b className="text-[11.5px] tracking-[.06em] text-muted uppercase">Ready-made</b>
        <div className="flex flex-wrap gap-1.5">{ready.map((o) => <button key={o.v} type="button" className="h-8 rounded-[10px] border border-foreground/12 bg-foreground/5 px-2.5 text-[12.5px] font-bold hover:border-accent/60" onClick={() => fire(root.querySelector("#ovpreset"), o.v)}>{o.n}</button>)}</div>
      </>}
    </div>
  );

  const ti = $<HTMLInputElement>(".ovt"), emoji = !!ti?.readOnly;
  const st = $<HTMLSelectElement>(".ovs"), ft = $<HTMLSelectElement>(".ovf"), an = $<HTMLSelectElement>(".ova"), out = $<HTMLSelectElement>(".ovo");
  const sz = $<HTMLInputElement>(".ovsz input"), cols = [...(row.querySelectorAll<HTMLButtonElement>(".ovc .sw"))], pick = $<HTMLInputElement>(".ovcol");
  const tabs: [typeof tab, string][] = emoji ? [["anim", "Animation"]] : [["style", "Style"], ["font", "Font"], ["colour", "Colour"], ["anim", "Animation"]];
  const on = emoji ? "anim" : tab;
  return (
    <div className="grid gap-3">
      <input key={[...root.querySelectorAll("#ovlist .ov")].indexOf(row) + ":" + typed} defaultValue={ti?.value} readOnly={emoji} placeholder="Write your text" maxLength={80} aria-label="Text"
        onChange={(e) => fire(ti, e.target.value, "input")}
        className="h-11 rounded-[12px] border border-accent/60 bg-foreground/5 px-3 text-[15px] font-bold outline-none focus:border-accent" />
      <div role="tablist" className="flex gap-1">{tabs.map(([k, n]) => <button key={k} type="button" role="tab" aria-pressed={on === k} onClick={() => setTab(k)} className={TAB}>{n}</button>)}</div>
      {on === "style" && (
        <div className="grid grid-cols-4 gap-2">{opts(st).map((o) => (
          <button key={o.v} type="button" aria-pressed={st?.value === o.v} onClick={() => fire(st, o.v)} className={TILE}>
            <span className={`text-[17px] ${LOOK[o.v] ?? ""}`}>Aa</span><span className="w-full truncate text-center">{o.n}</span>
          </button>))}</div>
      )}
      {on === "font" && <>
        <div className="grid grid-cols-3 gap-2">{opts(ft).map((o) => (
          <button key={o.v} type="button" aria-pressed={ft?.value === o.v} onClick={() => fire(ft, o.v)} className={TILE}><span className="w-full truncate text-center text-[13px]">{o.n}</span></button>))}</div>
        {sz && <label className="flex items-center gap-3 text-[12.5px] font-bold text-muted">Size
          <input type="range" min={sz.min} max={sz.max} step={sz.step} defaultValue={sz.value} onChange={(e) => fire(sz, e.target.value, "input")} className="flex-1 accent-[var(--accent)]" /></label>}
      </>}
      {on === "colour" && (
        <div className="flex flex-wrap items-center gap-2.5">
          {cols.map((b) => <button key={b.title} type="button" aria-label={b.getAttribute("aria-label") ?? ""} aria-pressed={b.classList.contains("on")} onClick={() => b.click()}
            className="size-9 rounded-full border border-foreground/20 aria-pressed:outline-2 aria-pressed:outline-offset-2 aria-pressed:outline-accent" style={{ background: b.title }} />)}
          {pick && <label className="grid size-9 cursor-pointer place-items-center rounded-full border border-dashed border-foreground/30 text-[16px] font-bold" title="Any colour">+
            <input type="color" className="sr-only" onChange={(e) => fire(pick, e.target.value, "input")} /></label>}
        </div>
      )}
      {on === "anim" && <>
        <b className="text-[11.5px] tracking-[.06em] text-muted uppercase">In</b>
        <div className="grid grid-cols-3 gap-2">{opts(an).map((o) => <button key={o.v} type="button" aria-pressed={an?.value === o.v} onClick={() => fire(an, o.v)} className={TILE}><span className="w-full truncate text-center">{o.n}</span></button>)}</div>
        <b className="text-[11.5px] tracking-[.06em] text-muted uppercase">Out</b>
        <div className="grid grid-cols-3 gap-2">{opts(out).map((o) => <button key={o.v} type="button" aria-pressed={out?.value === o.v} onClick={() => fire(out, o.v)} className={TILE}><span className="w-full truncate text-center">{o.n}</span></button>)}</div>
      </>}
      <div className="flex gap-2">
        <button type="button" className={BTN} onClick={() => press(root, "#ovtext")}>+ Another text</button>
        <button type="button" className={`${BTN} text-red-400`} onClick={() => $<HTMLButtonElement>(".ovdel")?.click()}>Delete</button>
      </div>
    </div>
  );
}

/** Captions (board 33): on / off, the style, the language */
const CAP_STYLES: [string, string, string][] = [["pop", "WOW", "Word pop"], ["clean", "Aa", "Clean"], ["box", "Aa", "Box"], ["karaoke", "la la", "Karaoke"], ["bold", "GO", "Bold"]];
export function CaptionsPanel({ root }: { root: HTMLElement }) {
  useWatch(root, '.panel[data-panel="captions"]');
  useWatch(root, "#tstyle");
  const caps = root.querySelector<HTMLInputElement>("#caps"), wrap = root.querySelector<HTMLElement>("#capwrap"), lang = root.querySelector<HTMLSelectElement>("#caplang");
  const tstyle = root.querySelector<HTMLElement>('#tstyle [aria-pressed="true"]')?.dataset.t ?? "pop";
  const can = !!caps && !wrap?.hidden && !caps.disabled;
  return (
    <div className="grid gap-3">
      <p className="m-0 text-[12.5px] text-muted">Show the spoken words on screen, word by word.</p>
      <button type="button" role="switch" aria-checked={!!caps?.checked} disabled={!can} onClick={() => caps?.click()}
        className="flex items-center gap-3 rounded-[14px] border border-foreground/10 bg-foreground/5 p-3 text-left disabled:opacity-50">
        <span className="grid flex-1 gap-0.5"><b className="text-[14px]">Auto captions</b><small className="text-[12px] text-muted">{can ? "From the voice in your clips" : wrap?.title || "No words found in this song or video"}</small></span>
        <span aria-hidden="true" className={`relative h-6 w-11 flex-none rounded-full transition ${caps?.checked ? "bg-accent" : "bg-foreground/20"}`}><i className={`absolute top-0.5 size-5 rounded-full bg-white transition-all ${caps?.checked ? "left-[22px]" : "left-0.5"}`} /></span>
      </button>
      <div className="grid grid-cols-5 gap-1.5">{CAP_STYLES.map(([k, a, n]) => (
        <button key={k} type="button" aria-pressed={tstyle === k} onClick={() => press(root, `#tstyle [data-t="${k}"]`)} className={TILE}>
          <span className="text-[15px] font-black">{a}</span><span>{n}</span>
        </button>))}</div>
      {lang && (
        <label className="flex items-center gap-3 rounded-[14px] border border-foreground/10 bg-foreground/5 px-3 py-2 text-[13.5px] font-bold">Language
          <select value={lang.value} onChange={(e) => fire(lang, e.target.value)} className="ml-auto bg-transparent text-right text-[13px] font-bold text-accent outline-none">
            {opts(lang).map((o) => <option key={o.v} value={o.v}>{o.v ? o.n : "Same as spoken"}</option>)}
          </select>
        </label>
      )}
    </div>
  );
}
