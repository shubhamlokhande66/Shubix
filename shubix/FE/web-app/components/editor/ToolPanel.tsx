"use client";
/** Every other tool's panel (Style, Music, Background, Layers, Voice, Motion, Shots ...) drawn in React and Tailwind from the
 * studio's own controls: rows of choices become tiles (the chosen one gold), sliders, switches, menus and text boxes keep
 * working on the studio's elements, so the edit, Undo and saving are as before. The old panel itself is never shown. */
import { useEffect, useState, type ReactNode } from "react";

const isHidden = (el: Element, stop: Element) => { for (let e: Element | null = el; e && e !== stop; e = e.parentElement) if ((e as HTMLElement).hidden || e.classList.contains("sheetHeader")) return true; return false; };
export const txt = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
export const fire = (el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, v: string) => { el.value = v; el.dispatchEvent(new Event("input", { bubbles: true })); el.dispatchEvent(new Event("change", { bubbles: true })); };

const H = "mt-1 text-[11.5px] font-bold tracking-[.06em] text-muted uppercase";
const CHIP = "min-h-9 rounded-[11px] border border-foreground/12 bg-foreground/5 px-3 py-1.5 text-[12.5px] font-bold disabled:opacity-40 aria-pressed:!border-accent aria-pressed:!bg-accent/15 aria-pressed:!text-accent hover:border-accent/60";
const BIG = "flex min-h-11 w-full items-center justify-center gap-2 rounded-[12px] border border-foreground/12 bg-foreground/5 px-3 text-[13.5px] font-bold hover:border-accent/60 disabled:opacity-40 [&_svg]:size-4";
const FIELD = "w-full rounded-[12px] border border-foreground/12 bg-foreground/5 px-3 py-2 text-[13.5px] outline-none focus:border-accent";

export function Slider({ input, name }: { input: HTMLInputElement; name: string }) {
  const [v, setV] = useState(input.value);
  useEffect(() => setV(input.value), [input.value]);
  const out = input.parentElement?.querySelector("output");
  return (
    <label className="grid grid-cols-[96px_minmax(0,1fr)_48px] items-center gap-2.5 text-[12.5px] font-bold">
      <span className="truncate text-muted">{name}</span>
      <input type="range" min={input.min} max={input.max} step={input.step} value={v} onChange={(e) => { setV(e.target.value); fire(input, e.target.value); }}
        onDoubleClick={() => { const d = input.defaultValue; setV(d); fire(input, d); }} className="accent-[var(--accent)]" />
      <output className="text-right text-[12px] tabular-nums text-muted">{txt(out) || v}</output>
    </label>
  );
}
export function Switch({ box, name }: { box: HTMLInputElement; name: string }) {
  return (
    <button type="button" role="switch" aria-checked={box.checked} disabled={box.disabled} onClick={() => box.click()}
      className="flex min-h-11 items-center gap-3 rounded-[12px] border border-foreground/10 bg-foreground/5 px-3 text-left text-[13px] font-bold disabled:opacity-50">
      <span className="flex-1">{name}</span>
      <span aria-hidden="true" className={`relative h-6 w-11 flex-none rounded-full transition ${box.checked ? "bg-accent" : "bg-foreground/20"}`}><i className={`absolute top-0.5 size-5 rounded-full bg-white transition-all ${box.checked ? "left-[22px]" : "left-0.5"}`} /></span>
    </button>
  );
}
export function Field({ el }: { el: HTMLInputElement | HTMLTextAreaElement }) {
  const [v, setV] = useState(el.value);
  const p = { value: v, placeholder: el.placeholder, maxLength: el.maxLength > 0 ? el.maxLength : undefined, "aria-label": el.getAttribute("aria-label") ?? el.placeholder, className: FIELD,
    onChange: (e: { target: { value: string } }) => { setV(e.target.value); fire(el, e.target.value); } };
  return el.tagName === "TEXTAREA" ? <textarea rows={3} {...p} /> : <input type="text" {...p} />;
}
export function Pick({ sel }: { sel: HTMLSelectElement }) {
  return (
    <select value={sel.value} disabled={sel.disabled} aria-label={sel.getAttribute("aria-label") ?? ""} onChange={(e) => fire(sel, e.target.value)}
      className="h-11 w-full rounded-[12px] border border-foreground/12 bg-foreground/5 px-3 text-[13px] font-bold outline-none focus:border-accent">
      {[...sel.options].map((o) => <option key={o.value + o.text} value={o.value} disabled={o.disabled}>{o.text.replace(/^👑\s*/, "")}</option>)}
    </select>
  );
}
const Btn = ({ b, big }: { b: HTMLButtonElement; big?: boolean }) => (
  <button type="button" disabled={b.disabled} aria-pressed={b.hasAttribute("aria-pressed") ? b.getAttribute("aria-pressed") === "true" : b.classList.contains("on") || undefined}
    title={b.title || undefined} onClick={() => b.click()} className={big ? BIG : CHIP}
    style={b.style.background ? { background: b.style.background, minWidth: 36 } : undefined}>{b.style.background ? "" : txt(b) || b.getAttribute("aria-label") || ""}</button>
);

/** the studio panel's controls, in order */
export function walk(el: Element, stop: Element, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  [...el.children].forEach((c, i) => {
    const k = key + "." + i, h = c as HTMLElement;
    if (isHidden(c, stop) || c.matches("p, .hint, .fname, .note, img, input[type=file], [aria-hidden=true]:not(button)")) return;
    if (c.matches("label.cslide")) { const r = c.querySelector<HTMLInputElement>("input[type=range]"), s = c.querySelector("select"); const n = txt(c.querySelector("span"));
      if (r) out.push(<Slider key={k} input={r} name={n} />); else if (s) out.push(<div key={k} className="grid gap-1"><span className="text-[12.5px] font-bold text-muted">{n}</span><Pick sel={s} /></div>); return; }
    if (c.matches("label") && c.querySelector("input[type=checkbox]")) { const b = c.querySelector<HTMLInputElement>("input[type=checkbox]")!; if (!b.hidden) out.push(<Switch key={k} box={b} name={txt(c)} />); return; }
    if (c.matches(".label, summary")) { out.push(<b key={k} className={H}>{txt(c)}</b>); return; }
    if (c.matches("button")) { out.push(<Btn key={k} b={c as HTMLButtonElement} big />); return; }
    if (c.matches("select")) { out.push(<Pick key={k} sel={c as HTMLSelectElement} />); return; }
    if (c.matches("textarea, input[type=text], input:not([type])")) { out.push(<Field key={k + (h.id || "")} el={c as HTMLInputElement} />); return; }
    if (c.matches("input[type=range]")) { out.push(<Slider key={k} input={c as HTMLInputElement} name={c.getAttribute("aria-label") ?? ""} />); return; }
    if (c.matches("canvas")) { out.push(<Canvas key={k} c={c as HTMLCanvasElement} />); return; }
    // a row of choices: tiles that wrap (the chosen one gold)
    const kids = [...c.children].filter((x) => !isHidden(x, stop));
    if (kids.length > 1 && kids.every((x) => x.matches("button"))) { out.push(<div key={k} className="flex flex-wrap gap-1.5">{kids.map((b, j) => <Btn key={j} b={b as HTMLButtonElement} />)}</div>); return; }
    out.push(...walk(c, stop, k));
  });
  return out;
}
/** a canvas of the studio's (the keyframes' timeline): drawn again here, as it is */
export function Canvas({ c }: { c: HTMLCanvasElement }) {
  const [mine, setMine] = useState<HTMLCanvasElement | null>(null);
  useEffect(() => {
    if (!mine) return;
    const draw = () => { if (!c.width || !c.height) return; mine.width = c.width; mine.height = c.height; mine.getContext("2d")?.drawImage(c, 0, 0); };
    draw(); const t = setInterval(draw, 300); return () => clearInterval(t);
  }, [mine, c]);
  return <canvas ref={setMine} aria-label={c.getAttribute("aria-label") ?? ""} className="block h-16 w-full rounded-[12px] border border-foreground/10" />;
}

/** re-draws when the studio changes the panel (a choice made, a row shown, a value set) */
export function useLive(panel: Element | null) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!panel) return;
    const mo = new MutationObserver(() => tick((x) => x + 1));
    mo.observe(panel, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-pressed", "hidden", "disabled", "class", "value", "src", "open"] });
    const t = setInterval(() => tick((x) => x + 1), 700);   // values the studio sets without a change in the page (a slider's number, a box ticked)
    return () => { mo.disconnect(); clearInterval(t); };
  }, [panel]);
}

export function ToolPanel({ root, sel }: { root: HTMLElement; sel: string }) {
  const panel = root.querySelector(sel);
  useLive(panel);
  if (!panel) return null;
  return <div className="grid gap-2.5">{walk(panel, panel, "p")}</div>;
}
