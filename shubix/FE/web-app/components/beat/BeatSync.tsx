"use client";
/** Beat Sync, the new design (the Beat Sync canvas, approved 2026-12-09): Start, Your song and Your clips, one set of
 * components for phones and computers (the layout changes at 1024 px, nothing else). It draws over the studio's own
 * Create flow (components/studio/flow.ts), which keeps doing the work: sign-in, the browser's Back, the song and clip
 * reading, Make. Every button here presses the studio's own control, and the studio's live parts (the clip cards with
 * their drag and remove, the song's waveform, the recent songs) are moved into this page as they are, so nothing is
 * done twice and nothing is slower. Words: Shared/core/src/lib/beat-sync.ts (the Android app draws the same).
 *
 * Behind a switch while it is checked on qa (FastStudio: ?beat=new, or localStorage "shubix-beat" = "new"). */
import { Activity, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BEAT_STEPS, CHAT_SUGGESTIONS, MAKING_STEPS, MAKING_TIPS, STEP_NAMES, chatLine, clock, makeButton, makeLine, makingPercent, plural, type MakeHow } from "@shubix/core/lib/beat-sync";
import { createStudioStore, type StudioSnapshot } from "./studioSnapshot";
import "./beat.css";

/** press one of the studio's own controls (a button the flow turned off is turned on for this press, as flow.ts does) */
function press(root: HTMLElement, selector: string) {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) return;
  if (el instanceof HTMLButtonElement && el.disabled) el.disabled = false;
  el.click();
}

/** puts one of the studio's live parts here while this is on screen, and back where it was after */
function Live({ root, id, className }: { root: HTMLElement; id: string; className?: string }) {
  "use memo";
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = root.querySelector<HTMLElement>("#" + id), box = slot.current;
    if (!el || !box) return;
    const home = el.parentNode, after = el.nextSibling;
    box.appendChild(el);
    window.dispatchEvent(new Event("resize"));   // the waveform redraws for its new width
    return () => { if (home?.isConnected) home.insertBefore(el, after && after.parentNode === home ? after : null); };
  }, [root, id]);
  return <div ref={slot} className={className} />;
}

const Ic = {
  music: <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18V6l11-2v12" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg>,
  back: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>,
  play: <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>,
};

function Beats({ n = 8, h = 24, className = "" }: { n?: number; h?: number; className?: string }) {
  return <span className={"bx-beats " + className} style={{ height: h }} aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} />)}</span>;
}

function Steps({ at }: { at: number }) {
  return (
    <ol className="bx-steps" aria-label="Steps">
      {BEAT_STEPS.map((s, i) => <li key={s} className={i < at ? "ok" : i === at ? "on" : ""} aria-current={i === at ? "step" : undefined}><b>{i < at ? "✓" : i + 1}</b><span>{STEP_NAMES[s]}</span></li>)}
    </ol>
  );
}

function AiStrip({ title, sub, chat }: { title: string; sub: string; chat?: () => void }) {
  return (
    <div className="bx-ai">
      <span className="bx-aic" aria-hidden="true">✦</span>
      <div><b>{title}</b><small>{sub}</small></div>
      {chat && <button type="button" className="bx-aichat" onClick={chat}>✦ Chat</button>}
    </div>
  );
}

type ChatPlace = "song" | "clips";
type ChatProps = { root: HTMLElement; s: StudioSnapshot; place: ChatPlace; close: () => void };

/** Chat with Shubix AI (the design's sheet on phones, the right-hand panel on computers). The talking is the studio's own
 * Ask Shubix box (engine.ts askBar: the same AI, its credits, its voice typing), moved in here while the chat is open, so
 * what is said here is used when the Reel is made, as before. Each message costs credits (the server's chat price). */
function Chat({ root, s, place, close }: ChatProps) {
  "use memo";
  useLayoutEffect(() => {
    const bar = root.querySelector("#askbar"), y = scrollY;
    if (bar && !bar.classList.contains("open")) press(root, "#asktoggle");   // opens the box with its messages in it
    const keep = setTimeout(() => scrollTo({ top: y, behavior: "instant" }), 120);   // (the box scrolls itself into view: here it is already)
    const inp = root.querySelector<HTMLInputElement>("#askin"), was = inp?.placeholder ?? "";
    if (inp) inp.placeholder = "Tell Shubix AI, or type / for commands";
    const t = setTimeout(() => inp?.focus({ preventScroll: true }), 80);
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    addEventListener("keydown", key);
    return () => { clearTimeout(t); clearTimeout(keep); removeEventListener("keydown", key); if (inp) inp.placeholder = was; };
  }, [root, close, place]);
  const say = (text: string) => {
    const inp = root.querySelector<HTMLInputElement>("#askin"), form = root.querySelector<HTMLFormElement>("#askbar");
    if (!inp || !form) return;
    inp.value = text; form.requestSubmit();
  };
  const cost = s.ai.chat;
  return (
    <>
      <div className="bx-scrim" onClick={close} aria-hidden="true" />
      <section className="bx-chat" role="dialog" aria-label="Chat with Shubix AI">
        <span className="bx-grab" aria-hidden="true" />
        <div className="bx-chathd">
          <button type="button" className="bx-x" onClick={close} aria-label="Close">✕</button>
          <b>✦ Chat with Shubix AI</b>
          {s.ai.balance !== null ? <span className="bx-ccr">{plural(s.ai.balance, "credit")}</span> : <span className="bx-x0" />}
        </div>
        <p className="bx-chathi"><span className="bx-cav" aria-hidden="true">✦</span><span>{place === "song" ? "Hi, I'm Shubix AI. Want a different part of the song, or a feel for the Reel? Tell me." : "Hi, I'm Shubix AI. Tell me how your Reel should feel and I'll make it that way."}</span></p>
        <Live root={root} id="askbar" className="bx-askslot" />
        <div className="bx-cchips">{CHAT_SUGGESTIONS[place].map((c) => <button key={c} type="button" className="bx-chip" onClick={() => say(c)}>{c}</button>)}</div>
        <p className="bx-under">{cost ? chatLine({ perMessage: cost, balance: s.ai.balance ?? 0 }, place) : place === "song" ? "Shubix AI remembers this chat on Your clips and while making." : "Your words are used when Shubix AI makes the Reel."}</p>
      </section>
    </>
  );
}

function Screen({ title, heading, onBack, back, step, credits, side, foot, chat, children }: { title: string; heading?: string; onBack: () => void; back?: string; step: number | null; credits?: number | null; side?: ReactNode; foot?: ReactNode; chat?: ReactNode; children: ReactNode }) {
  return (
    <section className="bx-screen">
      <header className="bx-top">
        <button type="button" className="bx-bk" onClick={onBack} aria-label={back ? "Cancel" : "Back"}>{back ?? Ic.back}</button>
        {/* a phone: the screen's own name on top (boards BS-Phone), a computer: Beat Reel and the steps */}
        <b className="bx-title">{heading ? <><span className="lg:hidden">{heading}</span><span className="max-lg:hidden">{title}</span></> : title}</b>
        <span className="bx-grow" />
        {step !== null && <Steps at={step} />}
        <span className="bx-grow" />
        {credits != null && <span className="bx-badge">{plural(credits, "credit")}</span>}
      </header>
      <div className="bx-body">
        <div className="bx-main">{step !== null && heading && <div className="flex flex-none gap-1.5 lg:hidden" aria-hidden="true">{BEAT_STEPS.map((k, i) => <i key={k} className={"h-1 flex-1 rounded-sm " + (i <= step ? "bg-[var(--bx-gold)]" : "bg-[var(--bx-soft)]")} />)}</div>}{children}</div>
        {side && <aside className="bx-side" hidden={!!chat}>{side}</aside>}
        {chat}
      </div>
      {foot && <footer className="bx-foot">{foot}</footer>}
    </section>
  );
}

function StartScreen({ root, credits }: { root: HTMLElement; credits: number | null }) {
  return (
    // a phone: Let's start at the bottom (board BS-Phone 1); a computer: under the list (BS-Desk 1)
    <Screen title="Beat Reel" onBack={() => press(root, "#fback")} step={null} credits={credits}
      foot={<button type="button" className="bx-btn gold lg" onClick={() => press(root, "#fintro [data-fnext], [data-fnext]")}>Let&apos;s start</button>}>
      <div className="bx-start">
        <div className="bx-hero" aria-hidden="true">
          <div className="bx-reel r1"><i className="s1" /></div>
          <div className="bx-reel r3"><i className="s3" /></div>
          <div className="bx-ringc"><div className="bx-reel"><i className="s2" /><span className="bx-person" /></div></div>
        </div>
        <div className="bx-start-t">
          <Beats n={10} h={26} className="max-lg:justify-self-center" />
          <h1 className="max-lg:text-center max-lg:text-[30px]! max-lg:leading-[1.1]!">Your clips,<br /><span className="bx-gold">cut on the beat</span></h1>
          <ul className="bx-checks">{["Add your own song", "Add your videos or photos", "Shubix edits on the beat", "Preview, make changes and export"].map((t) => <li key={t}><span>✓</span>{t}</li>)}</ul>
          <button type="button" className="bx-btn gold lg bx-startbtn max-lg:hidden!" onClick={() => press(root, "#fintro [data-fnext], [data-fnext]")}>Let&apos;s start</button>
        </div>
      </div>
    </Screen>
  );
}

type Part = { play(): void; readonly on: boolean; readonly at: number | null; nudge(d: number): void; peaks(n: number): number[] };
const partOf = (root: HTMLElement) => (root as unknown as { __studio?: { part?: Part } }).__studio?.part;

/** The song's waveform as the design draws it: gold bars from the song's own sound, the chosen part in a gold window
 * (dashed while Auto picks it) with its handle, the drop marked, a line where it is playing. The studio's own waveform
 * lies over it, unseen, so a tap plays and a drag moves the part exactly as before. */
function SongWave({ root, s, playing, poke }: { root: HTMLElement; s: StudioSnapshot; playing: boolean; poke: () => void }) {
  "use memo";
  const cv = useRef<HTMLCanvasElement>(null), line = useRef<HTMLElement>(null);
  const a = s.whole ? s.partStart / s.whole : 0, w = s.whole ? Math.min(1 - a, (s.partLen || s.whole) / s.whole) : 1;
  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    const draw = () => {
      const r = c.getBoundingClientRect(), dpr = devicePixelRatio || 1;
      if (!r.width) return;
      c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr);
      const g = c.getContext("2d"); if (!g) return;
      const gold = getComputedStyle(c).color, n = Math.floor(r.width / 5), pk = partOf(root)?.peaks(n) ?? [];
      g.clearRect(0, 0, c.width, c.height);
      for (let i = 0; i < n; i++) {
        const v = pk[i] ?? 0.3, h = Math.max(0.1, v) * r.height * 0.92, x = i * 5, inPart = i / n >= a && i / n <= a + w;
        g.globalAlpha = inPart ? 1 : 0.45; g.fillStyle = gold;
        g.fillRect(x * dpr, ((r.height - h) / 2) * dpr, 2 * dpr, h * dpr);
      }
    };
    draw();
    const ro = new ResizeObserver(draw); ro.observe(c);
    return () => ro.disconnect();
  }, [root, a, w, s.songName, s.whole]);
  // the line where the part is playing
  useEffect(() => {
    if (!playing) return;
    let f = 0;
    const tick = () => { const t = partOf(root)?.at, el = line.current; if (el && t != null && s.whole) { el.style.left = `${(t / s.whole) * 100}%`; el.hidden = false; } f = requestAnimationFrame(tick); };
    f = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(f); if (line.current) line.current.hidden = true; };
  }, [playing, root, s.whole]);
  return (
    <div className="bx-wv" onPointerUp={() => { poke(); setTimeout(poke, 400); }}>
      <canvas ref={cv} className="bx-wavec" aria-hidden="true" />
      <span className={"bx-win" + (s.auto ? " auto" : "")} style={{ left: `${a * 100}%`, width: `${w * 100}%` }} aria-hidden="true"><i className="bx-hd" /></span>
      <i ref={line} className="bx-phd" hidden aria-hidden="true" />
      {s.drop != null && s.whole > 0 && <span className="bx-drop" style={{ left: `${(s.drop / s.whole) * 100}%` }}>DROP</span>}
      <Live root={root} id="mwave" className="bx-wave" />
    </div>
  );
}

function SongScreen({ root, s, chat, setChat, poke }: { root: HTMLElement; s: StudioSnapshot; chat: boolean; setChat: (p: ChatPlace | null) => void; poke: () => void }) {
  "use memo";
  const ready = s.song === "ready";
  // Play this part: the studio plays it (engine playPart); its state is read while it may be playing
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => { if (!partOf(root)?.on) setPlaying(false); }, 250);
    return () => clearInterval(t);
  }, [playing, root]);
  const play = () => { const p = partOf(root); if (!p) return; p.play(); setPlaying(p.on); };
  const nudge = (d: number) => { partOf(root)?.nudge(d); poke(); };
  const pickLen = (l: string) => press(root, `#slen [data-l="${l}"]`);
  const setCustom = (v: number) => { const inp = root.querySelector<HTMLInputElement>("#slenc"); if (!inp) return; inp.disabled = false; inp.value = String(v); inp.dispatchEvent(new Event("change", { bubbles: true })); poke(); };
  const dropIn = s.drop != null && s.partLen > 0 && s.drop >= s.partStart && s.drop <= s.partStart + s.partLen;
  const next = <button type="button" className={"bx-btn lg " + (ready ? "gold" : "off")} disabled={!ready} onClick={() => press(root, "#fchnext")}>Next: your clips</button>;
  return (
    <Screen title="Beat Reel" heading="Your song" onBack={() => press(root, "#fback")} step={0} credits={s.ai.balance}
      side={<><p className="bx-eyebrow">{ready ? "Reel length" : "Next"}</p><p className="bx-muted">{ready ? (s.auto ? "✦ Auto is on: the song plays as long as your clips." : "Auto is off: pick how long the Reel is.") : "Add a song first. Shubix finds its beats and picks the best part."}</p><span className="bx-grow" /><div className="bx-sidebtn">{next}</div></>}
      foot={next} chat={chat && <Chat root={root} s={s} place="song" close={() => setChat(null)} />}>
      <h2 className="bx-h max-lg:hidden!">Your song</h2>
      {ready && !chat && <button type="button" className="bx-aifab" onClick={() => setChat("song")}>✦ Chat with Shubix AI</button>}
      {!ready ? (
        <>
          <button type="button" className={"bx-add" + (s.song === "reading" ? " busy" : "")} onClick={() => press(root, "#mpick")} aria-busy={s.song === "reading"}>
            <span className="bx-addic">{Ic.music}</span>
            <b>{s.song === "reading" ? "Reading the song…" : "Add your song"}</b>
            <small>An MP3, M4A or WAV song file.</small>
            <span className="bx-tag">✦ Shubix AI finds its beats and the best part</span>
          </button>
          <button type="button" className="bx-row" onClick={() => press(root, "#mpick")}>
            <span className="bx-vid" aria-hidden="true">{Ic.play}</span>
            <span><b>Use the song from a video</b><small>A Reel you saved, a WhatsApp video: only its sound is used</small></span><span aria-hidden="true">›</span>
          </button>
          <Live root={root} id="recent" className="bx-recent [&_.rplay]:size-9! [&_.rplay]:bg-none! [&_.rplay]:border! [&_.rplay]:border-[var(--bx-line2)]! [&_.rplay]:text-[var(--bx-fg)]! [&_.rpick]:after:border-0! [&_.rpick]:after:bg-none! [&_.rpick]:after:p-0! [&_.rpick]:after:shadow-none!" />
          <p className="bx-muted bx-center">No song? <button type="button" className="bx-link" onClick={() => press(root, "#mget")}>Get songs</button></p>
        </>
      ) : (
        <div className="bx-song">
          <div className="bx-songhd"><span className="bx-disc" aria-hidden="true" /><div><b>{s.songName}</b><small>{[s.bpm && `${s.bpm} BPM`, s.songLength].filter(Boolean).join(" · ")}</small></div><button type="button" className="bx-link" onClick={() => press(root, "#mpick")}>Change</button></div>
          <AiStrip title="Shubix AI picked the best part" sub={[s.bpm && `${s.bpm} BPM`, s.beats && `${s.beats} beats`, dropIn ? `the drop at ${clock(s.drop!)} goes on your best moment` : `from ${clock(s.partStart)}`].filter(Boolean).join(" · ")} />
          <SongWave root={root} s={s} playing={playing} poke={poke} />
          <div className="bx-tm">
            <div className="bx-tbox"><small>Start</small><div><button type="button" onClick={() => nudge(-1)} aria-label="Start 1 second earlier" disabled={s.partLen <= 0 || s.partLen >= s.whole}>−</button><b>{clock(s.partStart)}</b><button type="button" onClick={() => nudge(1)} aria-label="Start 1 second later" disabled={s.partLen <= 0 || s.partLen >= s.whole}>+</button></div></div>
            <div className="bx-tbox"><small>End</small><div>{s.auto ? <b className="bx-gold">Auto</b> : <b>{clock(s.partStart + s.partLen)}</b>}</div></div>
          </div>
          <div className="bx-playrow">
            <button type="button" className="bx-btn gold sm" onClick={play} aria-pressed={playing}>{playing ? "❚❚ Pause" : "▶ Play this part"}</button>
            <b className={s.auto ? "bx-gold" : ""}>{s.auto ? "Auto" : clock(s.partLen)}</b>
          </div>
          <div className="bx-autorow">
            <div><b>✦ Auto</b><small>{s.auto ? "The song is as long as your clips" : "Pick a length below"}</small></div>
            <button type="button" role="switch" aria-checked={s.auto} className={"bx-switch" + (s.auto ? " on" : "")} onClick={() => press(root, "#fitclips")} aria-label="Auto: the song as long as the clips" />
          </div>
          <div className={"bx-lens" + (s.auto ? " dim" : "")} role="group" aria-label="Reel length">
            {[["15", "15 s"], ["30", "30 s"], ["60", "1 min"], ["c", "Custom"]].map(([l, t]) => <button key={l} type="button" disabled={s.auto} aria-pressed={!s.auto && s.len === l} className={!s.auto && s.len === l ? "on" : ""} onClick={() => pickLen(l)}>{t}</button>)}
          </div>
          {!s.auto && s.len === "c" && <label className="bx-custom">Length <input type="number" inputMode="numeric" min={5} max={180} step={1} defaultValue={s.custom} onChange={(e) => { const v = +e.currentTarget.value; if (v >= 5 && v <= 180) setCustom(v); }} /> seconds</label>}
          <p className="bx-muted bx-small">{s.auto ? "Switch Auto off to pick 15 s, 30 s, 1 min or your own length." : "Drag on the waveform to choose the part yourself."}</p>
        </div>
      )}
    </Screen>
  );
}

function ClipsScreen({ root, s, how, setHow, chat, setChat }: { root: HTMLElement; s: StudioSnapshot; how: MakeHow; setHow: (h: MakeHow) => void; chat: boolean; setChat: (p: ChatPlace | null) => void }) {
  const has = s.clips.total > 0;
  const tab = s.media;   // (the studio's own tab: Photos makes it a Photo Reel, the same screens)
  const pickTab = (t: typeof tab) => { if (t !== tab) press(root, `#ftabs [data-ft="${t}"]`); };
  const what = tab === "photos" ? { add: "Add your photos", more: "+ Add more", one: "clip" } : tab === "mix" ? { add: "Add your videos and photos", more: "+ Add more", one: "clip" } : { add: "Add your videos", more: "+ Add more", one: "clip" };
  const cost = s.ai.cost, balance = s.ai.balance ?? 0;
  const make = <button type="button" className={"bx-btn lg " + (has ? "gold" : "off")} disabled={!has} onClick={() => { root.dataset.how = how; press(root, "#fgen"); }}>{has ? makeButton(how) : "Make my Reel"}</button>;
  const under = <p className="bx-under">{!has ? "Add your clips first" : how === "ai" && !cost ? "In your plan · a failed Reel costs nothing" : makeLine(how, cost, balance)}</p>;
  const ai = has
    ? <AiStrip title={s.clips.reading ? "Shubix AI is reading your clips" : "Shubix AI read your clips"} sub={s.clips.reading ? `Best moments found in ${s.clips.ready} of ${s.clips.total}` : `Best moments found in ${s.clips.ready === s.clips.total ? "all " : `${s.clips.ready} of `}${plural(s.clips.total, "clip")}`} chat={() => setChat("clips")} />
    : <AiStrip title="Shubix AI reads every clip" sub="It finds the best moments as soon as you add them. 5 or more clips works well." />;
  // Your Reel: the clips' order and Shubix's opening words (the studio's own #seq and #htext, pressed from here)
  const reelBox = (
    <div className="bx-reelbox">
      <div className="bx-optrow"><b><span className="max-lg:hidden">Clip order</span><span className="lg:hidden">Order</span></b><span className="bx-grow" />{(["order", "mix"] as const).map((q) => <button key={q} type="button" aria-pressed={s.order === q} className={"bx-chip" + (s.order === q ? " on" : "")} onClick={() => press(root, `#seq [data-q="${q}"]`)}>{q === "order" ? "In my order" : "Mix"}</button>)}</div>
      <div className="bx-optrow"><b>Opening text</b><span className="bx-grow" /><button type="button" role="switch" aria-checked={s.hook} aria-label="Opening text" className={"bx-switch" + (s.hook ? " on" : "")} onClick={() => press(root, `#htext [data-h="${s.hook ? "none" : "auto"}"]`)} /></div>
    </div>
  );
  const howBox = (
    <div className="bx-how" role="radiogroup" aria-label="How to make it">
      <button type="button" role="radio" aria-checked={how === "ai"} className={(how === "ai" ? "on" : "") + " before:size-[18px] before:flex-none before:mt-px before:rounded-full before:border-2 before:border-[var(--bx-line2)] before:content-[''] aria-checked:before:border-[5px] aria-checked:before:border-[var(--bx-gold)]"} onClick={() => setHow("ai")}><span><b><span className="bx-gold">✦</span> Shubix AI <em>{cost ? plural(cost, "credit") : "In your plan"}</em></b><small>Best moments, beat transitions, captions, colour</small></span></button>
      <button type="button" role="radio" aria-checked={how === "free"} className={(how === "free" ? "on" : "") + " before:size-[18px] before:flex-none before:mt-px before:rounded-full before:border-2 before:border-[var(--bx-line2)] before:content-[''] aria-checked:before:border-[5px] aria-checked:before:border-[var(--bx-gold)]"} onClick={() => setHow("free")}><span><b>Free edit <em className="fr">Free</em></b><small>A quick cut on the beat, now</small></span></button>
    </div>
  );
  return (
    <Screen title="Beat Reel" heading="Add your clips" onBack={() => press(root, "#fback")} step={1} credits={s.ai.balance}
      side={<><p className="bx-eyebrow">Your Reel</p>{has && reelBox}{ai}{has && <><p className="bx-eyebrow">How to make it</p>{howBox}</>}<span className="bx-grow" /><div className="bx-sidebtn">{make}{under}</div></>}
      foot={<>{make}{under}</>} chat={chat && <Chat root={root} s={s} place="clips" close={() => setChat(null)} />}>
      <h2 className="bx-h max-lg:hidden!">Add your clips</h2>
      <button type="button" className="bx-songbar" onClick={() => press(root, "#fback")}>
        <Beats n={5} h={20} /><span><b>{s.songName || "Your song"}{s.song === "ready" ? ` · from ${clock(s.partStart)}` : ""}</b><small>{s.auto ? <><b className="bx-gold">✦ Auto</b> · as long as your clips</> : `${clock(s.partLen)} of the song`}</small></span><span className="bx-change"><span className="max-lg:hidden">Change </span>›</span>
      </button>
      <div className="bx-tabs" role="group" aria-label="Videos, photos or both">
        {(["videos", "photos", "mix"] as const).map((t) => <button key={t} type="button" aria-pressed={tab === t} className={tab === t ? "on" : ""} onClick={() => pickTab(t)}>{t === "mix" ? "Mix" : t[0].toUpperCase() + t.slice(1)}</button>)}
      </div>
      <div className={"bx-clips" + (has ? "" : " empty max-lg:[&_.bx-addclip]:h-[300px]!")}>
        <Live root={root} id="clips" className="bx-grid" />
        <button type="button" className="bx-addclip" onClick={() => press(root, "#addv")}>
          {has ? what.more : <><span className="bx-addic">+</span><b>{what.add}</b><small>Pick them in the order they should play.</small><span className="bx-tag">{tab === "photos" ? "✦ Shubix AI moves each photo to the beat" : "✦ Shubix AI finds the best moment in each"}</span></>}
        </button>
      </div>
      <div className="bx-phoneonly">{ai}</div>
      {has && <div className="bx-phoneonly bx-opts [&_.bx-reelbox]:flex! [&_.bx-reelbox]:items-center [&_.bx-reelbox]:gap-1.5! [&_.bx-reelbox]:border-0! [&_.bx-reelbox]:bg-none! [&_.bx-reelbox]:bg-transparent! [&_.bx-reelbox]:p-0! [&_.bx-reelbox_.bx-grow]:hidden [&_.bx-reelbox>.bx-optrow:last-child]:flex-1 [&_.bx-reelbox>.bx-optrow:last-child]:justify-end [&_.bx-reelbox_.bx-optrow_b]:text-[12.5px]!">{reelBox}{howBox}</div>}
    </Screen>
  );
}

/** Making your Reel (step 3): the studio's own work, shown as the design draws it. Its buttons are the studio popup's own
 * (tasks.ts: Stop = Cancel, nothing is lost; Retry when Shubix AI stalls), pressed from here. */
function MakingScreen({ root, s, how }: { root: HTMLElement; s: StudioSnapshot; how: MakeHow }) {
  "use memo";
  const steps = MAKING_STEPS[how], m = s.making;
  const pct = makingPercent(steps.map(([id]) => id), m.tasks);
  const running = steps.reduce((at, [id], i) => (m.tasks[id]?.run ? i : at), -1);
  const [tip, setTip] = useState(0);
  useEffect(() => { const t = setInterval(() => setTip((n) => (n + 1) % MAKING_TIPS.length), 4500); return () => clearInterval(t); }, []);
  // the first clip's picture in the ring, as the design shows it
  const [poster, setPoster] = useState("");
  useEffect(() => { try { const c = root.querySelector<HTMLCanvasElement>("#clips .clip canvas.th"); if (c && c.width) setPoster(c.toDataURL("image/jpeg", 0.7)); } catch { /* no picture: the ring is plain */ } }, [root]);
  const actBtn = (i: number) => press(root, `:scope > [data-tasks] [data-acts] button:nth-child(${i + 1})`);
  const acts = m.acts.map((a, i) => ({ ...a, i })).filter((a) => !/discard/i.test(a.label));
  const cancel = acts.find((a) => /stop/i.test(a.label));
  const buttons = <div className="bx-mkacts">{acts.map((a) => <button key={a.i} type="button" className={"bx-btn lg " + (/stop/i.test(a.label) ? "ghost" : "gold")} disabled={a.off} onClick={() => actBtn(a.i)}>{/stop/i.test(a.label) ? "Cancel" : a.label}</button>)}</div>;
  const note = m.credit || (how === "ai" ? "Keep Shubix open and the screen on. If it fails, no credits are used." : "Free edit · no credits used · made on this device, no internet needed.");
  const tips = (
    <div className="bx-tips"><p className="bx-eyebrow">While you wait</p>
      <div className="bx-tip" key={tip}><b>{MAKING_TIPS[tip][0]}</b> {MAKING_TIPS[tip][1]}</div>
      <div className="bx-dots" aria-hidden="true">{MAKING_TIPS.map((_, i) => <i key={i} className={i === tip ? "on" : ""} />)}</div>
    </div>
  );
  return (
    <Screen title="Making your Reel" onBack={() => cancel && actBtn(cancel.i)} back="✕" step={2} credits={s.ai.balance} side={tips} foot={buttons}>
      <div className="bx-mkhead">
        <div className="bx-ring" style={{ "--p": pct } as CSSProperties}>
          <div className="in">{poster && <img src={poster} alt="" />}<i className="scan" /><b>{pct}%</b></div>
        </div>
        <div><p className="bx-eyebrow">Shubix Studio</p><h2 className="bx-mkh">Crafting your Reel</h2><p className="bx-muted">Every beat, every clip, every moment.{m.left ? ` · ${m.left}` : ""}</p></div>
      </div>
      <ol className="bx-stages" aria-label="Steps">
        {steps.map(([id, words], i) => {
          const t = m.tasks[id], ok = !!t?.done || (!t?.run && i < running), now = !!t?.run && !ok;
          return (
            <li key={id} className={ok ? "ok" : now ? "now" : "wt"}>
              <span className="mk" aria-hidden="true">{ok ? "✓" : ""}</span>
              {now ? <div className="bx-stnow"><b>{words}</b>{t.detail && <small>{t.detail}</small>}{t.p !== null && <span className="bar"><i style={{ width: `${Math.round((t.p ?? 0) * 100)}%` }} /></span>}</div> : <span>{words}</span>}
            </li>
          );
        })}
      </ol>
      <div className="bx-phoneonly">{tips}</div>
      <p className="bx-muted bx-small bx-mknote">{note}</p>
      <div className="bx-deskonly">{buttons}</div>
    </Screen>
  );
}

export function BeatSync({ root }: { root: HTMLElement }) {
  "use memo";
  const store = useMemo(() => createStudioStore(root), [root]);
  const s = useSyncExternalStore(store.subscribe, store.get, store.getServer);
  const [how, setHow] = useState<MakeHow>("ai");
  const [chat, setChat] = useState<ChatPlace | null>(null);
  const host = useMemo(() => { const d = document.createElement("div"); d.className = "bsx"; return d; }, []);
  useLayoutEffect(() => {
    root.appendChild(host);
    root.classList.add("bnew");
    return () => { host.remove(); root.classList.remove("bnew"); };
  }, [root, host]);
  // the new screens cover the flow's song and clip steps; Making (the old Analysing screen for now) and the editor show as they were
  const making = s.on && s.making.on;
  const mine = s.on && (making || s.step !== "analyse");
  useLayoutEffect(() => {
    root.classList.toggle("bnew-on", mine); root.classList.toggle("bmaking", making);
    if (s.on) root.classList.remove("bnew-wait");   // (FastStudio hid the old flow until the studio's state is read here)
  }, [root, mine, making, s.on]);
  return createPortal(
    <div className="bx" hidden={!mine}>
      <div className="bx-aurora" aria-hidden="true"><i /><i /><i /></div>
      {/* each step keeps its state while another is on screen (React 19 Activity): Back is instant, nothing is read again */}
      {making && <MakingScreen root={root} s={s} how={root.dataset.how === "free" || !s.ai.on ? "free" : how} />}
      <Activity mode={!making && s.step === "intro" ? "visible" : "hidden"}><StartScreen root={root} credits={s.ai.balance} /></Activity>
      <Activity mode={!making && (s.step === "choose" || s.step === "adjust") ? "visible" : "hidden"}><SongScreen root={root} s={s} chat={chat === "song"} setChat={setChat} poke={store.poke} /></Activity>
      <Activity mode={!making && s.step === "clips" ? "visible" : "hidden"}><ClipsScreen root={root} s={s} how={how} setHow={setHow} chat={chat === "clips"} setChat={setChat} /></Activity>
    </div>,
    host,
  );
}
