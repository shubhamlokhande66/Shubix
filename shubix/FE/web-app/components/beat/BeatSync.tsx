"use client";
/** Beat Sync, the new design (the Beat Sync canvas, approved 2026-12-09): Start, Your song and Your clips, one set of
 * components for phones and computers (the layout changes at 1024 px, nothing else). It draws over the studio's own
 * Create flow (components/studio/flow.ts), which keeps doing the work: sign-in, the browser's Back, the song and clip
 * reading, Make. Every button here presses the studio's own control, and the studio's live parts (the clip cards with
 * their drag and remove, the song's waveform, the recent songs) are moved into this page as they are, so nothing is
 * done twice and nothing is slower. Words: Shared/core/src/lib/beat-sync.ts (the Android app draws the same).
 *
 * Behind a switch while it is checked on qa (FastStudio: ?beat=new, or localStorage "shubix-beat" = "new"). */
import { Activity, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BEAT_STEPS, CHAT_SUGGESTIONS, STEP_NAMES, chatLine, clock, makeButton, makeLine, plural, type MakeHow } from "@shubix/core/lib/beat-sync";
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

function Beats({ n = 8, h = 24 }: { n?: number; h?: number }) {
  return <span className="bx-beats" style={{ height: h }} aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} style={{ animationDelay: `${(i % 4) * -0.18}s` }} />)}</span>;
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
    if (inp) inp.placeholder = place === "song" ? "Tell Shubix AI…" : "Tell Shubix AI how it should feel…";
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

function Screen({ title, onBack, step, side, foot, chat, children }: { title: string; onBack: () => void; step: number | null; side?: ReactNode; foot?: ReactNode; chat?: ReactNode; children: ReactNode }) {
  return (
    <section className="bx-screen">
      <header className="bx-top">
        <button type="button" className="bx-bk" onClick={onBack} aria-label="Back">{Ic.back}</button>
        <b className="bx-title">{title}</b>
        {step !== null && <Steps at={step} />}
      </header>
      <div className="bx-body">
        <div className="bx-main">{children}</div>
        {side && <aside className="bx-side" hidden={!!chat}>{side}</aside>}
        {chat}
      </div>
      {foot && <footer className="bx-foot">{foot}</footer>}
    </section>
  );
}

function StartScreen({ root }: { root: HTMLElement }) {
  return (
    <Screen title="Beat Reel" onBack={() => press(root, "#fback")} step={null}>
      <div className="bx-start">
        <div className="bx-hero" aria-hidden="true"><i className="r1" /><i className="r2" /><i className="r3" /></div>
        <div className="bx-start-t">
          <Beats n={10} h={26} />
          <h1>Your clips,<br /><span className="bx-gold">cut on the beat</span></h1>
          <ul className="bx-checks">{["Add your own song", "Add your videos or photos", "Shubix edits on the beat", "Preview, make changes and export"].map((t) => <li key={t}><span>✓</span>{t}</li>)}</ul>
          <button type="button" className="bx-btn gold lg" onClick={() => press(root, "#fintro [data-fnext], [data-fnext]")}>Let&apos;s start</button>
        </div>
      </div>
    </Screen>
  );
}

function SongScreen({ root, s, chat, setChat }: { root: HTMLElement; s: StudioSnapshot; chat: boolean; setChat: (p: ChatPlace | null) => void }) {
  const ready = s.song === "ready";
  const next = <button type="button" className={"bx-btn lg " + (ready ? "gold" : "off")} disabled={!ready} onClick={() => press(root, "#fchnext")}>Next: your clips</button>;
  return (
    <Screen title="Beat Reel" onBack={() => press(root, "#fback")} step={0}
      side={<><p className="bx-eyebrow">{ready ? "Reel length" : "Next"}</p><p className="bx-muted">{ready ? (s.auto ? "✦ Auto is on: the song plays as long as your clips." : "Auto is off: pick how long the Reel is.") : "Add a song first. Shubix finds its beats and picks the best part."}</p><span className="bx-grow" /><div className="bx-sidebtn">{next}</div></>}
      foot={next} chat={chat && <Chat root={root} s={s} place="song" close={() => setChat(null)} />}>
      <h2 className="bx-h">Your song</h2>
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
          <Live root={root} id="recent" className="bx-recent" />
          <p className="bx-muted bx-center">No song? <button type="button" className="bx-link" onClick={() => press(root, "#mget")}>Get songs</button></p>
        </>
      ) : (
        <div className="bx-song">
          <div className="bx-songhd"><span className="bx-disc" aria-hidden="true" /><div><b>{s.songName}</b><small>{[s.bpm && `${s.bpm} BPM`, s.songLength].filter(Boolean).join(" · ")}</small></div><button type="button" className="bx-link" onClick={() => press(root, "#mpick")}>Change</button></div>
          <AiStrip title="Shubix AI picked the best part" sub={[s.bpm && `${s.bpm} BPM`, s.beats && `${s.beats} beats`, `from ${clock(s.partStart)}`].filter(Boolean).join(" · ")} />
          <Live root={root} id="mwave" className="bx-wave" />
          <div className="bx-autorow">
            <div><b>✦ Auto</b><small>{s.auto ? "The song is as long as your clips" : "Pick a length below"}</small></div>
            <button type="button" role="switch" aria-checked={s.auto} className={"bx-switch" + (s.auto ? " on" : "")} onClick={() => press(root, "#fitclips")} aria-label="Auto: the song as long as the clips" />
          </div>
          <div className={"bx-lens" + (s.auto ? " dim" : "")} role="group" aria-label="Reel length">
            {[["15", "15 s"], ["30", "30 s"], ["60", "1 min"]].map(([l, t]) => <button key={l} type="button" disabled={s.auto} onClick={() => press(root, `#slen [data-l="${l}"]`)}>{t}</button>)}
          </div>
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
  const make = <button type="button" className={"bx-btn lg " + (has ? "gold" : "off")} disabled={!has} onClick={() => { root.dataset.how = how; press(root, "#fgen"); }}>{makeButton(how)}</button>;
  const under = <p className="bx-under">{!has ? "Add your clips first" : how === "ai" && !cost ? "In your plan · a failed Reel costs nothing" : makeLine(how, cost, balance)}</p>;
  const ai = has
    ? <AiStrip title={s.clips.reading ? "Shubix AI is reading your clips" : "Shubix AI read your clips"} sub={`${s.clips.ready} of ${plural(s.clips.total, "clip")} read`} chat={() => setChat("clips")} />
    : <AiStrip title="Shubix AI reads every clip" sub="It finds the best moments as soon as you add them. 5 or more clips works well." chat={() => setChat("clips")} />;
  const howBox = (
    <div className="bx-how" role="radiogroup" aria-label="How to make it">
      <button type="button" role="radio" aria-checked={how === "ai"} className={how === "ai" ? "on" : ""} onClick={() => setHow("ai")}><span><b><span className="bx-gold">✦</span> Shubix AI <em>{cost ? plural(cost, "credit") : "In your plan"}</em></b><small>Best moments, beat transitions, captions, colour</small></span></button>
      <button type="button" role="radio" aria-checked={how === "free"} className={how === "free" ? "on" : ""} onClick={() => setHow("free")}><span><b>Free edit <em className="fr">Free</em></b><small>A quick cut on the beat, now</small></span></button>
    </div>
  );
  return (
    <Screen title="Beat Reel" onBack={() => press(root, "#fback")} step={1}
      side={<><p className="bx-eyebrow">Your Reel</p>{ai}{has && <><p className="bx-eyebrow">How to make it</p>{howBox}</>}<span className="bx-grow" /><div className="bx-sidebtn">{make}{under}</div></>}
      foot={<>{make}{under}</>} chat={chat && <Chat root={root} s={s} place="clips" close={() => setChat(null)} />}>
      <h2 className="bx-h">Add your clips</h2>
      <button type="button" className="bx-songbar" onClick={() => press(root, "#fback")}>
        <Beats n={5} h={20} /><span><b>{s.songName || "Your song"}</b><small><b className="bx-gold">✦ Auto</b> · as long as your clips</small></span><span aria-hidden="true">›</span>
      </button>
      <div className="bx-tabs" role="group" aria-label="Videos, photos or both">
        {(["videos", "photos", "mix"] as const).map((t) => <button key={t} type="button" aria-pressed={tab === t} className={tab === t ? "on" : ""} onClick={() => pickTab(t)}>{t === "mix" ? "Mix" : t[0].toUpperCase() + t.slice(1)}</button>)}
      </div>
      {has && <div className="bx-sum"><b>{plural(s.clips.total, what.one)}{s.clips.seconds ? ` · ${clock(s.clips.seconds)}` : ""}</b><span><i className="g" />{s.clips.ready} ready</span>{s.clips.reading > 0 && <span><i className="y" />{s.clips.reading} reading</span>}{s.clips.bad > 0 && <span><i className="r" />{s.clips.bad} can&apos;t read</span>}</div>}
      <div className={"bx-clips" + (has ? "" : " empty")}>
        <Live root={root} id="clips" className="bx-grid" />
        <button type="button" className="bx-addclip" onClick={() => press(root, "#addv")}>
          {has ? what.more : <><span className="bx-addic">+</span><b>{what.add}</b><small>Pick them in the order they should play.</small><span className="bx-tag">{tab === "photos" ? "✦ Shubix AI moves each photo to the beat" : "✦ Shubix AI finds the best moment in each"}</span></>}
        </button>
      </div>
      <div className="bx-phoneonly">{ai}</div>
      {has && <div className="bx-phoneonly bx-opts">
        <div className="bx-optrow"><b>Order</b>{(["order", "mix"] as const).map((q) => <button key={q} type="button" aria-pressed={s.order === q} className={"bx-chip" + (s.order === q ? " on" : "")} onClick={() => press(root, `#seq [data-q="${q}"]`)}>{q === "order" ? "In my order" : "Mix"}</button>)}</div>
        {howBox}
      </div>}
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
  const mine = s.on && s.step !== "analyse";
  useLayoutEffect(() => { root.classList.toggle("bnew-on", mine); }, [root, mine]);
  return createPortal(
    <div className="bx" hidden={!mine}>
      {/* each step keeps its state while another is on screen (React 19 Activity): Back is instant, nothing is read again */}
      <Activity mode={s.step === "intro" ? "visible" : "hidden"}><StartScreen root={root} /></Activity>
      <Activity mode={s.step === "choose" || s.step === "adjust" ? "visible" : "hidden"}><SongScreen root={root} s={s} chat={chat === "song"} setChat={setChat} /></Activity>
      <Activity mode={s.step === "clips" ? "visible" : "hidden"}><ClipsScreen root={root} s={s} how={how} setHow={setHow} chat={chat === "clips"} setChat={setChat} /></Activity>
    </div>,
    host,
  );
}
