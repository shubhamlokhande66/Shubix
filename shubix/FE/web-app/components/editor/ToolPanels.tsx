"use client";
/** Style, Shots, Background, Layers, Voice and Motion as their boards (BS-Phone 11, BS-Desk 12-13), React and Tailwind.
 * Every control works on the studio's own element (a click, a value set), so the edit, Undo and saving are as before;
 * the deeper parts the boards leave out (a layer's settings, teaching styles, keyframe sliders) keep the generic look. */
import { useEffect, type ReactNode } from "react";
import { Canvas, Field, Pick, Switch, fire, txt, useLive, walk } from "./ToolPanel";

const q = <T extends Element = HTMLElement>(root: Element, s: string) => root.querySelector<T>(s);
const shown = (el: Element | null): el is HTMLElement => !!el && !(el as HTMLElement).hidden;
const pressed = (b: Element) => b.getAttribute("aria-pressed") === "true" || b.classList.contains("on");

export const EYEBROW = "m-0 mt-1 text-[10.5px] font-extrabold tracking-[.12em] text-accent uppercase";
const SEG_ON = "border-accent bg-accent/15 text-accent";
const SEG = "h-10 min-w-0 rounded-[12px] border px-2 text-[13px] font-bold disabled:opacity-40";
const CHIP = "rounded-[11px] px-[11px] py-[7px] text-[12px] font-bold";
const GOLD = "flex h-11 w-full items-center justify-center gap-2 rounded-[13px] bg-gold px-4 text-[13.5px] font-extrabold text-[#1a1405] disabled:opacity-50";
const LINK = "justify-self-center text-[12.5px] font-bold text-muted hover:text-foreground";
const DIM = "m-0 text-[12px] leading-[1.45] text-muted";

const Eyebrow = ({ children }: { children: ReactNode }) => <p className={EYEBROW}>{children}</p>;
const Note = ({ el }: { el: Element | null }) => (shown(el) && txt(el) ? <p className={DIM}>{txt(el)}</p> : null);

/** a row of the studio's buttons: equal parts (the chosen one gold) */
function Seg({ items, names }: { items: HTMLButtonElement[]; names?: Record<string, string> }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
      {items.map((b, i) => (
        <button key={i} type="button" disabled={b.disabled} aria-pressed={pressed(b)} onClick={() => b.click()}
          className={`${SEG} ${pressed(b) ? SEG_ON : "border-transparent bg-foreground/6"}`}>{names?.[txt(b)] ?? txt(b)}</button>
      ))}
    </div>
  );
}
/** a card: a title, a line under it, and what is on its right (a switch, a button, ›) */
function Card({ title, sub, right, onClick, pro }: { title: string; sub?: string; right?: ReactNode; onClick?: () => void; pro?: boolean }) {
  const inner = (
    <>
      <span className="min-w-0 flex-1"><b className="block text-[13.5px]">{title}{pro && <span className="ml-1.5 rounded-[6px] bg-accent/18 px-1.5 py-0.5 align-middle text-[9.5px] font-extrabold text-accent">PRO</span>}</b>
        {sub && <small className="block text-[11.5px] font-medium leading-snug text-muted">{sub}</small>}</span>
      {right ?? (onClick && <span aria-hidden="true" className="text-[18px] text-muted">›</span>)}
    </>
  );
  const cls = "flex w-full items-center gap-2.5 rounded-[14px] bg-foreground/5 px-3 py-2.5 text-left";
  return onClick ? <button type="button" onClick={onClick} className={`${cls} hover:bg-foreground/8`}>{inner}</button> : <div className={cls}>{inner}</div>;
}
/** a switch on a card, from the studio's checkbox */
function CardSwitch({ box, title, sub }: { box: HTMLInputElement | null; title: string; sub?: string }) {
  if (!box) return null;
  return <Card title={title} sub={sub} onClick={() => box.click()} right={
    <span aria-hidden="true" className={`relative h-[22px] w-[38px] flex-none rounded-full ${box.checked ? "bg-gold" : "bg-foreground/16"}`}>
      <i className={`absolute top-[3px] size-4 rounded-full ${box.checked ? "right-[3px] bg-[#1a1405]" : "left-[3px] bg-white"}`} /></span>} />;
}
/** picture tiles (the chosen one gold): a colour square over its name */
const TONES = ["#3a3a44,#22222a", "#5a7aa0,#2a3550", "#EBC66E,#8a6a20", "#c2307a,#5b3df5", "#2fd6f0,#333", "#8a7a5a,#2f2a22", "#5b3df5,#2fd6f0", "#e0508a,#3a68e0"];
function Tiles({ items, cols = 4 }: { items: HTMLButtonElement[]; cols?: number }) {
  return (
    <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {items.map((b, i) => { const pic = b.querySelector<HTMLElement>(".kfmimg")?.style.backgroundImage; return (   // (a ready-made move: the shot's own picture)
        <button key={i} type="button" disabled={b.disabled} aria-pressed={pressed(b)} onClick={() => b.click()} className="grid min-w-0 justify-items-center gap-1.5 text-[11.5px] font-bold disabled:opacity-40">
          <i className={`block aspect-square w-full rounded-[12px] bg-cover bg-center ${pressed(b) ? "outline-2 outline-offset-1 outline-accent" : ""}`} style={{ background: pic || `linear-gradient(135deg,${TONES[i % TONES.length]})`, backgroundSize: "cover" }} />
          <span className={`max-w-full truncate ${pressed(b) ? "text-accent" : ""}`}>{txt(b.querySelector(".kfmt") ?? b.querySelector("span:last-child") ?? b) || txt(b)}</span>
        </button>); })}
    </div>
  );
}
const btns = (root: Element, s: string) => [...root.querySelectorAll<HTMLButtonElement>(s)].filter((b) => !b.hidden);

/* ---------- Style ---------- */
function StylePanel({ p }: { p: HTMLElement }) {
  const modes = btns(p, "#mode button").filter((b) => b.dataset.m !== "copy"), copy = q<HTMLButtonElement>(p, '#mode [data-m="copy"]');
  const ref = q(p, "#refbox"), learn = q(p, "#learnrow"), lcat = q<HTMLSelectElement>(p, "#lcat");
  return (
    <div className="grid gap-2.5">
      <Eyebrow>How Shubix cuts</Eyebrow>
      <Seg items={modes} names={{ Auto: "Shubix AI" }} />
      <Note el={q(p, "#modehelp")} />
      {shown(learn) && lcat && lcat.options.length > 0 && <>
        <Eyebrow>What is your Reel?</Eyebrow>
        <div className="flex flex-wrap gap-1.5">
          {[...lcat.options].map((o) => (
            <button key={o.value} type="button" aria-pressed={o.value === lcat.value} onClick={() => fire(lcat, o.value)}
              className={`${CHIP} ${o.value === lcat.value ? "bg-accent/16 text-accent shadow-[inset_0_0_0_1.5px_var(--accent)]" : "bg-foreground/6"}`}>{o.text.replace(/\s*\(.*\)$/, "")}</button>
          ))}
        </div>
      </>}
      {copy && <Card title="✦ Match a Reel's style" sub="Upload a Reel you like: Shubix copies its cuts, moves and texts" onClick={() => copy.click()} />}
      {shown(ref) && <div className="grid gap-2 rounded-[14px] bg-foreground/5 p-3">
        <Note el={q(p, "#refinfo")} /><Note el={q(p, "#refmatch")} />
        <CardSwitch box={q<HTMLInputElement>(p, "#refwords")} title="Copy its texts" sub="Its texts with their words (never its watermark or @name)" />
        {q(p, "#refchange") && <button type="button" onClick={() => q<HTMLButtonElement>(p, "#refchange")!.click()} className={LINK}>Change Reel</button>}
        {shown(q(p, "#stsaverow")) && <div className="grid gap-2">{walk(q(p, "#stsaverow")!, p, "sv")}</div>}
      </div>}
      {shown(learn) && lcat && <>
        <Card title={`Learned style · ${lcat.selectedOptions[0]?.text.replace(/\s*\(.*\)$/, "") ?? ""}`} sub={txt(q(p, "#linfo")) || txt(lcat.selectedOptions[0]) || undefined}
          right={<button type="button" onClick={() => q<HTMLButtonElement>(p, "#luse")?.click()} className="h-8 flex-none rounded-[11px] bg-gold px-3.5 text-[12.5px] font-extrabold text-[#1a1405]">Use</button>} />
        <Seg items={btns(p, "#lscope button")} />
        <CardSwitch box={q<HTMLInputElement>(p, "#lauto")} title="Use for my next Reels" />
        {[q(p, "#teach"), q(p, "#stmine")].filter(shown).map((d, i) => (
          <details key={i} className="rounded-[14px] bg-foreground/5 px-3 py-2.5 [&[open]>summary]:mb-2">
            <summary className="cursor-pointer text-[13px] font-bold">{txt(d.querySelector("summary"))}</summary>
            <div className="grid gap-2">{walk(d, p, "d" + i)}</div>
          </details>
        ))}
      </>}
    </div>
  );
}

/* ---------- Shots ---------- */
function ShotsPanel({ root }: { root: HTMLElement }) {
  const rows = [...root.querySelectorAll<HTMLTableRowElement>("#edl tr")];
  if (!rows.length) return <p className={DIM}>Your shots show here once the Reel is made.</p>;
  const val = (s: HTMLSelectElement | null) => (s ? txt(s.selectedOptions[0]).replace(/^👑\s*/, "") : "");
  return (
    <div className="grid gap-2">
      <p className={DIM}>Every shot of the Reel, on the beat. Tap one to change its transition, effect or speed.</p>
      {rows.map((tr, i) => {
        const cur = tr.classList.contains("cur"), [t, ty, clip, trc, fx, sp] = [...tr.children];
        const s = [trc, fx, sp].map((c) => c?.querySelector("select") ?? null), other = clip?.querySelector("button");
        const time = `${(t?.childNodes[0]?.textContent ?? "").trim()} · ${txt(t?.querySelector("span")).replace(/s$/, " s")}`;   // its start (before the <br>) and its length
        return (
          <div key={i} className={`grid gap-2 rounded-[13px] p-2 ${cur ? "bg-accent/12 shadow-[inset_0_0_0_1.5px_var(--accent)]" : "bg-foreground/5"}`}>
            <button type="button" onClick={() => tr.click()} className="flex items-center gap-2.5 text-left">
              <span className="grid size-10 flex-none place-items-center rounded-[10px] bg-foreground/10 text-[12px] font-extrabold">{i + 1}</span>
              <span className="min-w-0 flex-1"><b className="block text-[13px]">Shot {i + 1} · {time}</b>
                <small className="block truncate text-[11px] text-muted">{[txt(ty).replace(/[^\p{L}\p{N} &-]/gu, "").trim(), val(s[0]), val(s[1])].filter((x) => x && x !== "—").join(" · ")}</small></span>
              <span className="text-[11px] text-muted">{val(s[2])}</span>
            </button>
            {cur && <div className="grid gap-2">
              {(["Transition", "Effect", "Speed"] as const).map((n, k) => s[k] && (
                <label key={n} className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-2 text-[12.5px] font-bold"><span className="text-muted">{n}</span><Pick sel={s[k]!} /></label>
              ))}
              {other && <button type="button" onClick={() => other.click()} className={LINK}>↻ Use another moment</button>}
            </div>}
          </div>
        );
      })}
    </div>
  );
}

/* ---------- Background ---------- */
function BgPanel({ p }: { p: HTMLElement }) {
  const row = q(p, "#bgrow"), colors = btns(p, "#bgcolors button"), photo = q<HTMLButtonElement>(p, "#bgpick");
  return (
    <div className="grid gap-2.5">
      <p className={DIM}>What is behind the person: Shubix finds them in each shot and changes only what is behind.</p>
      <Tiles items={btns(p, "#bgmode button")} />
      {shown(row) && shown(q(p, "#bgcolors")) && colors.length > 0 && <div className="flex flex-wrap gap-2">
        {colors.map((b, i) => <button key={i} type="button" aria-label={b.title || b.getAttribute("aria-label") || "Colour"} aria-pressed={pressed(b)} onClick={() => b.click()}
          className={`size-9 rounded-full ${pressed(b) ? "outline-2 outline-offset-2 outline-accent" : ""}`} style={{ background: b.style.background }} />)}
      </div>}
      {shown(row) && shown(photo) && <button type="button" onClick={() => photo.click()} className={GOLD}>Choose photo</button>}
      <Note el={q(p, "#bgstat")} />
    </div>
  );
}

/* ---------- Layers ---------- */
function LayersPanel({ p }: { p: HTMLElement }) {
  const handle = q<HTMLInputElement>(p, "#brhandle"), logo = q<HTMLImageElement>(p, "#brlogo"), br = q(p, "#brbox"), pop = q(p, "#poprow");
  return (
    <div className="grid gap-2.5">
      <button type="button" onClick={() => q<HTMLButtonElement>(p, "#lyadd")?.click()} className={GOLD}>+ Add a video or photo on top</button>
      <p className={DIM}>It starts at the playhead: picture in picture, split screen, a shape, a logo.</p>
      {shown(q(p, "#lylist")) && q(p, "#lylist")!.children.length > 0 && <div className="grid gap-2">{walk(q(p, "#lylist")!, p, "ly")}</div>}
      <Eyebrow>My brand · on every Reel</Eyebrow>
      <div className="flex items-center gap-2.5 rounded-[14px] bg-foreground/5 px-3 py-2.5">
        <button type="button" onClick={() => q<HTMLButtonElement>(p, "#brlogobtn")?.click()} aria-label="Choose your logo"
          className="grid size-9 flex-none place-items-center overflow-hidden rounded-[10px] bg-foreground/10 text-[10px] font-extrabold">
          {shown(logo) && logo.src ? <img src={logo.src} alt="" className="size-full object-contain" /> : "LOGO"}</button>
        <span className="min-w-0 flex-1">{handle && <Field el={handle} />}</span>
        {shown(q(p, "#brlogodel")) && <button type="button" onClick={() => q<HTMLButtonElement>(p, "#brlogodel")?.click()} className="text-[12px] font-bold text-muted">Remove</button>}
      </div>
      <CardSwitch box={q<HTMLInputElement>(p, "#brmark")} title="My logo" sub="Small in the corner of the Reel" />
      <CardSwitch box={q<HTMLInputElement>(p, "#brend")} title="End card" sub='My logo, my @handle and "Follow for more"' />
      {(shown(br) || shown(pop)) && <Eyebrow>Made by AI</Eyebrow>}
      {shown(br) && <div className="grid gap-2 rounded-[14px] bg-foreground/5 p-3">
        <b className="text-[13.5px]">AI picture (B-roll)</b>
        {q<HTMLTextAreaElement>(br, "#brtext") && <Field el={q<HTMLTextAreaElement>(br, "#brtext")!} />}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">{q<HTMLSelectElement>(br, "#brstyle") && <Pick sel={q<HTMLSelectElement>(br, "#brstyle")!} />}
          {shown(q(br, "#brhdwrap")) && <Switch box={q<HTMLInputElement>(br, "#brhd")!} name="HD" />}</div>
        <button type="button" onClick={() => q<HTMLButtonElement>(br, "#bradd")?.click()} className={GOLD}>Make and add at the playhead</button>
      </div>}
      {shown(pop) && <Card title="Pop out the subject" sub="A car, a bike or a person cut out of a shot, growing until the Reel cuts to it" onClick={() => q<HTMLButtonElement>(p, "#popout")?.click()} />}
    </div>
  );
}

/* ---------- Voice ---------- */
function VoicePanel({ p }: { p: HTMLElement }) {
  const rec = q<HTMLButtonElement>(p, "#vorec"), del = q<HTMLButtonElement>(p, "#vodel"), tts = q(p, "#ttsbox"), text = q<HTMLTextAreaElement>(p, "#ttstext"), voice = q<HTMLSelectElement>(p, "#ttsvoice");
  const recording = !!rec && /stop/i.test(txt(rec));
  return (
    <div className="grid gap-2.5">
      {rec && <button type="button" onClick={() => rec.click()} disabled={rec.disabled} className={GOLD}>
        <span aria-hidden="true" className={`size-3 rounded-full bg-[#c2307a] ${recording ? "animate-pulse" : ""}`} />{txt(rec) || "Record a voiceover"}</button>}
      <Note el={q(p, "#vostat")} />
      {shown(del) && <button type="button" onClick={() => del.click()} className={LINK}>Remove voiceover</button>}
      {shown(tts) && getComputedStyle(tts).display !== "none" && <div className="grid gap-2 rounded-[14px] bg-foreground/5 p-3">
        <b className="text-[13.5px]">Text to speech · AI voice</b>
        {text && <Field el={text} />}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">{voice && <Pick sel={voice} />}
          <button type="button" onClick={() => q<HTMLButtonElement>(p, "#ttsadd")?.click()} className="h-11 rounded-[12px] bg-gold px-3.5 text-[13px] font-extrabold text-[#1a1405]">Add at the playhead</button></div>
        {q(p, "#ttslist") && q(p, "#ttslist")!.children.length > 0 && <div className="grid gap-2">{walk(q(p, "#ttslist")!, p, "tts")}</div>}
      </div>}
      {shown(q(p, "#vfx")) && getComputedStyle(q(p, "#vfx")!).display !== "none" && <>
        <Eyebrow>Voice changer</Eyebrow>
        <Tiles items={btns(p, "#vfx button").filter((b) => b.dataset.f !== "enhance")} cols={3} />
        {q<HTMLButtonElement>(p, '#vfx [data-f="enhance"]') && (() => { const b = q<HTMLButtonElement>(p, '#vfx [data-f="enhance"]')!; return (
          <Card title="Enhance voice" sub="Clearer and fuller, as a studio mic" onClick={() => b.click()} right={
            <span aria-hidden="true" className={`relative h-[22px] w-[38px] flex-none rounded-full ${pressed(b) ? "bg-gold" : "bg-foreground/16"}`}><i className={`absolute top-[3px] size-4 rounded-full ${pressed(b) ? "right-[3px] bg-[#1a1405]" : "left-[3px] bg-white"}`} /></span>} />); })()}
      </>}
      <CardSwitch box={q<HTMLInputElement>(p, "#dn2")} title="Clean up noise" sub="Wind, traffic and hum taken out of the voiceover" />
    </div>
  );
}

/* ---------- Motion ---------- */
function MotionPanel({ p }: { p: HTMLElement }) {
  const box = q<HTMLDetailsElement>(p, "#kfbox");
  useEffect(() => { const d = p.querySelector("#kfbox"); if (d instanceof HTMLDetailsElement && !d.open) d.setAttribute("open", ""); }, [p]);   // (its keyframes are drawn only while open)
  if (!box) return null;
  const b = (id: string) => q<HTMLButtonElement>(p, "#" + id), click = (id: string) => () => b(id)?.click();
  const moves = btns(p, "#kfmoves button"), ease = q<HTMLSelectElement>(p, "#kfease"), preset = q<HTMLSelectElement>(p, "#kfpreset");
  const SMALL = "h-[38px] rounded-[12px] border border-foreground/12 bg-foreground/5 text-[13px] font-bold disabled:opacity-40";
  return (
    <div className="grid gap-2.5">
      <p className={DIM}>Move, zoom, turn or fade a shot or a text over time. Shubix adds moves on the beat by itself; change them here.</p>
      <Note el={q(p, "#kftarget")} />
      <Eyebrow>Ready-made moves</Eyebrow>
      {moves.length > 0 ? <Tiles items={moves} /> : preset && <Pick sel={preset} />}
      <Eyebrow>Keyframes · at the playhead</Eyebrow>
      {q<HTMLCanvasElement>(p, "#kftl") && <Canvas c={q<HTMLCanvasElement>(p, "#kftl")!} />}
      <div className="grid grid-cols-[44px_minmax(0,1fr)_44px] gap-2">
        <button type="button" aria-label="Previous keyframe" disabled={b("kfprev")?.disabled} onClick={click("kfprev")} className={SMALL}>◀</button>
        <button type="button" disabled={b("kfadd")?.disabled} onClick={click("kfadd")} className="h-[38px] rounded-[12px] bg-gold text-[13px] font-extrabold text-[#1a1405] disabled:opacity-50">◆ Add keyframe</button>
        <button type="button" aria-label="Next keyframe" disabled={b("kfnext")?.disabled} onClick={click("kfnext")} className={SMALL}>▶</button>
      </div>
      {ease && ease.options.length > 0 && <label className="grid grid-cols-[84px_minmax(0,1fr)] items-center gap-2 text-[12.5px] font-bold"><span className="text-muted">Ease</span><Pick sel={ease} /></label>}
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-1">
        {([["kfcopy", "Copy"], ["kfpaste", "Paste"], ["kfdel", "Delete ◆"], ["kfclear", "Clear all"]] as const).map(([id, n]) => (
          <button key={id} type="button" disabled={b(id)?.disabled} onClick={click(id)} className="text-[12.5px] font-bold text-muted hover:text-foreground disabled:opacity-40">{n}</button>))}
      </div>
      {q(p, "#kfsliders") && q(p, "#kfsliders")!.children.length > 0 && <div className="grid gap-2">{walk(q(p, "#kfsliders")!, p, "kfs")}</div>}
      <Note el={q(p, "#kfinfo")} />
    </div>
  );
}

const PANELS: Record<string, (a: { p: HTMLElement; root: HTMLElement }) => ReactNode> = {
  style: ({ p }) => <StylePanel p={p} />, shots: ({ root }) => <ShotsPanel root={root} />, bg: ({ p }) => <BgPanel p={p} />,
  layers: ({ p }) => <LayersPanel p={p} />, voice: ({ p }) => <VoicePanel p={p} />, motion: ({ p }) => <MotionPanel p={p} />,
};
export const hasBoardPanel = (tool: string) => tool in PANELS;

/** the open tool's board panel; it re-draws as the studio changes its panel */
export function BoardPanel({ root, tool }: { root: HTMLElement; tool: string }) {
  const p = root.querySelector<HTMLElement>(`#panels .panel[data-panel="${tool}"], .panel[data-panel="${tool}"]`);
  useLive(tool === "shots" ? root.querySelector("#edl") : p);
  if (!p || !PANELS[tool]) return null;
  return <>{PANELS[tool]({ p, root })}</>;
}
