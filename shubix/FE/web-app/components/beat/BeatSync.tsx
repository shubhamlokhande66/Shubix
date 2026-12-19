"use client";
/** Beat Sync, the new design (the Beat Sync canvas, approved 2026-12-09): Start, Your song and Your clips, one set of
 * components for phones and computers (the layout changes at 1024 px, nothing else). It draws over the studio's own
 * Create flow (components/studio/flow.ts), which keeps doing the work: sign-in, the browser's Back, the song and clip
 * reading, Make. Every button here presses the studio's own control, and the studio's live parts (the clip cards with
 * their drag and remove, the song's waveform, the recent songs) are moved into this page as they are, so nothing is
 * done twice and nothing is slower. Words: Shared/core/src/lib/beat-sync.ts (the Android app draws the same).
 * They are the only Beat Sync screens: the old switch (?beat=old) is deleted. */
import { MakingHead, MakingNote, MakingSteps, MakingTips, type MakingArt, type MakingStage } from "@shubix/ui/making";
import { toast } from "@/lib/toast";
import { confirmAction } from "@/components/molecules/ConfirmDialog";
import { Activity, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { BEAT_MESSAGES, BEAT_STEPS, CHAT_SUGGESTIONS, MAKING_STEPS, MAKING_TIPS, STEP_NAMES, chatLine, clock, makeButton, makeLine, makingLeft, makingPercent, plural, type MakeHow } from "@shubix/core/lib/beat-sync";
import { makingNote, makingSteps, stopAsk } from "@shubix/core/lib/make-flow";
import { fill } from "@shubix/core/lib/texts";
import { MATCH_MAKING_STEPS, MATCH_NOTE, MATCH_POPUPS, MATCH_START, MATCH_STEPS, MATCH_STEP_NAMES, MATCH_TIPS, NOTHING_UPLOADED, READ_STEPS, readStepOf, refBarLine, shotsNeeded } from "@shubix/core/lib/match-style";
import { TALK_MAKING_MORE, TALK_MAKING_STEPS, TALK_POPUPS, TALK_STEPS, TALK_STEP_NAMES, TALK_TIPS } from "@shubix/core/lib/talk-style";
import { createStudioStore, type CopyState, type StudioSnapshot } from "./studioSnapshot";
import * as X from "./bx";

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
    return () => { if (box.contains(el) && home?.isConnected) home.insertBefore(el, after && after.parentNode === home ? after : null); };   // (only while still here: see studioLink's Live)
  }, [root, id]);
  return <div ref={slot} className={className} />;
}

const Ic = {
  music: <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 18V6l11-2v12" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg>,
  back: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>,
  play: <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>,
};

function Beats({ n = 8, h = 24, className = "" }: { n?: number; h?: number; className?: string }) {
  return <span className={X.BEATS + " " + className} style={{ height: h }} aria-hidden="true">{Array.from({ length: n }, (_, i) => <i key={i} className={X.BEAT(i + 1)} />)}</span>;
}

// (Match a Reel's Style: the Reel to match in place of the song, board MR-Desk)
const stepNames = (copy?: boolean): string[] => copy ? MATCH_STEPS.map((k) => MATCH_STEP_NAMES[k]) : BEAT_STEPS.map((k) => STEP_NAMES[k]);
// (Vlog / Talking video: Your video and Your Reel, board TV-Desk)
export const TALK_NAMES: readonly string[] = TALK_STEPS.map((k) => TALK_STEP_NAMES[k]);
function Steps({ at, copy, names }: { at: number; copy?: boolean; names?: readonly string[] }) {
  return (
    <ol className={X.STEPS} aria-label="Steps">
      {(names ?? stepNames(copy)).map((s, i) => { const st = i < at ? "ok" : i === at ? "on" : ""; return <li key={s} className={X.STEP(st)} aria-current={i === at ? "step" : undefined}><b className={X.STEP_N(st)}>{i < at ? "✓" : i + 1}</b><span>{s}</span></li>; })}
    </ol>
  );
}

export function AiStrip({ title, sub, chat }: { title: string; sub: string; chat?: () => void }) {
  return (
    <div className={X.AI}>
      <span className={X.AI_ICON} aria-hidden="true">✦</span>
      <div className={X.AI_TEXT}><b className={X.AI_B}>{title}</b><small className={X.AI_SMALL}>{sub}</small></div>
      {chat && <button type="button" className={X.AI_CHAT} onClick={chat}>✦ Chat</button>}
    </div>
  );
}

type ChatPlace = "song" | "clips";
type ChatProps = { root: HTMLElement; s: StudioSnapshot; place: ChatPlace; close: () => void; act?: ReactNode };

/** Chat with Shubix AI (the design's sheet on phones, the right-hand panel on computers). The talking is the studio's own
 * Ask Shubix box (engine.ts askBar: the same AI, its credits, its voice typing), moved in here while the chat is open, so
 * what is said here is used when the Reel is made, as before. Each message costs credits (the server's chat price). */
function Chat({ root, s, place, close, act }: ChatProps) {
  "use memo";
  // the ideas sit just above the typing box (boards Desk-2/3, Phone-2): a spot inside the studio's own chat box for them
  const [chipsAt, setChipsAt] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const field = root.querySelector("#askbody .askfield"); if (!field) return;
    const d = document.createElement("div"); field.before(d); setChipsAt(d);
    return () => { d.remove(); setChipsAt(null); };
  }, [root]);
  useLayoutEffect(() => {
    const bar = root.querySelector("#askbar"), y = scrollY;
    if (bar && !bar.classList.contains("open")) press(root, "#asktoggle");   // opens the box with its messages in it
    const keep = setTimeout(() => scrollTo({ top: y, behavior: "instant" }), 120);   // (the box scrolls itself into view: here it is already)
    const inp = root.querySelector<HTMLInputElement>("#askin"), was = inp?.placeholder ?? "";
    if (inp) inp.placeholder = "Tell Shubix AI…";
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
      <div className={X.SCRIM} onClick={close} aria-hidden="true" />
      <section className={X.CHAT} role="dialog" aria-label="Chat with Shubix AI">
        <span className={X.GRAB} aria-hidden="true" />
        <div className={X.CHAT_HD}>
          <button type="button" className={X.X} onClick={close} aria-label="Close">✕</button>
          <b className={X.CHAT_HD_B}>✦ Chat with Shubix AI</b>
          {s.ai.balance !== null ? <span className={X.CREDITS}>{plural(s.ai.balance, "credit")}</span> : <span className={X.X0} />}
        </div>
        <p className={X.CHAT_HI}><span className={X.CHAT_AV} aria-hidden="true">✦</span><span className={X.CHAT_HI_TEXT}>{place === "song" && s.song !== "ready" ? "Hi, I'm Shubix AI. Tell me the feel you want for your Reel, then add your song: I find its beats and the best part." : place === "song" ? "Hi, I'm Shubix AI. Want a different part of the song, or a feel for the Reel? Tell me." : "Hi, I'm Shubix AI. Tell me how your Reel should feel and I'll make it that way."}</span></p>
        <Live root={root} id="askbar" className={X.ASK} />
        {chipsAt && createPortal(<div className={X.CHAT_CHIPS}>{CHAT_SUGGESTIONS[place === "song" && s.song !== "ready" ? "clips" : place].map((c) => <button key={c} type="button" className={X.CHIP(false, "h-8 flex-none whitespace-nowrap")} onClick={() => say(c)}>{c}</button>)}</div>, chipsAt)}
        <p className={X.UNDER}>{cost ? chatLine({ perMessage: cost, balance: s.ai.balance ?? 0 }, place) : place === "song" ? "Shubix AI remembers this chat on Your clips and while making." : "Your words are used when Shubix AI makes the Reel."}</p>
        {act && <div className="grid flex-none gap-1.5 max-lg:hidden">{act}</div>}
      </section>
    </>
  );
}

export function Screen({ title, heading, onBack, back, step, credits, side, foot, chat, copy, names, children }: { title: string; heading?: string; onBack: () => void; back?: string; step: number | null; credits?: number | null; side?: ReactNode; foot?: ReactNode; chat?: ReactNode; copy?: boolean; names?: readonly string[]; children: ReactNode }) {
  return (
    <section className={X.SCREEN}>
      <header className={X.TOP}>
        <button type="button" className={X.BACK} onClick={onBack} aria-label={back ? "Cancel" : "Back"}>{back ?? Ic.back}</button>
        {/* a phone: the screen's own name on top (boards BS-Phone), a computer: Beat Reel and the steps */}
        <b className={X.TITLE}>{heading ? <><span className="lg:hidden">{heading}</span><span className="max-lg:hidden">{title}</span></> : title}</b>
        <span className={X.GROW} />
        {step !== null && <Steps at={step} copy={copy} names={names} />}
        <span className={X.GROW} />
        {credits != null && <span className={X.BADGE}>{plural(credits, "credit")}</span>}
      </header>
      <div className={X.BODY}>
        <div className={X.MAIN}>{step !== null && heading && <div className={X.DOTS} aria-hidden="true">{BEAT_STEPS.map((k, i) => <i key={k} className={X.DOT(i <= step)} />)}</div>}{children}</div>
        {side && <aside className={X.SIDE + (chat ? " hidden!" : "")}>{side}</aside>}
        {chat}
      </div>
      {foot && <footer className={X.FOOT}>{foot}</footer>}
    </section>
  );
}

function StartScreen({ root, credits }: { root: HTMLElement; credits: number | null }) {
  const start = () => press(root, "#fintro [data-fnext], [data-fnext]");
  return (
    // a phone: Let's start at the bottom (board BS-Phone 1); a computer: under the list (BS-Desk 1)
    <Screen title="Beat Reel" onBack={() => press(root, "#fback")} step={null} credits={credits}
      foot={<button type="button" className={X.BTN("gold", "lg")} onClick={start}>Let&apos;s start</button>}>
      <div className={X.START}>
        <div className={X.HERO} aria-hidden="true">
          <div className={X.SIDE_REEL(false)}><i className={X.SCENE.s1} /></div>
          <div className={X.SIDE_REEL(true)}><i className={X.SCENE.s3} /></div>
          <div className={X.RING}><div className={X.RING_REEL}><i className={X.SCENE.s2} /><span className={X.PERSON} /></div></div>
        </div>
        <div className={X.START_T}>
          <Beats n={10} h={26} className="max-lg:justify-self-center" />
          <h1 className={X.START_H1}>Your clips,<br /><span className={X.GOLD}>cut on the beat</span></h1>
          <ul className={X.CHECKS}>{["Add your own song", "Add your videos or photos", "Shubix edits on the beat", "Preview, make changes and export"].map((t) => <li key={t} className={X.CHECK}><span className={X.CHECK_MARK}>✓</span>{t}</li>)}</ul>
          <button type="button" className={X.BTN("gold", "lg") + " lg:w-[240px]! max-lg:hidden!"} onClick={start}>Let&apos;s start</button>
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
    <div className={X.WV} onPointerUp={() => { poke(); setTimeout(poke, 400); }}>
      <canvas ref={cv} className={X.WAVE_CANVAS} aria-hidden="true" />
      <span className={X.WIN(s.auto)} style={{ left: `${a * 100}%`, width: `${w * 100}%` }} aria-hidden="true"><i className={X.HANDLE} /></span>
      <i ref={line} className={X.PLAYHEAD} hidden aria-hidden="true" />
      {s.drop != null && s.whole > 0 && <span className={X.DROP} style={{ left: `${(s.drop / s.whole) * 100}%` }}>DROP</span>}
      <Live root={root} id="mwave" className={X.WAVE_LIVE} />
    </div>
  );
}

function SongScreen({ root, s, chat, setChat, poke, copy, toStyle }: { root: HTMLElement; s: StudioSnapshot; chat: boolean; setChat: (p: ChatPlace | null) => void; poke: () => void; copy?: CopyState; toStyle?: () => void }) {
  "use memo";
  const ready = s.song === "ready";
  // the song from a video (board Desk-1 screen 3): its own words while its sound is taken
  const [fromVideo, setFromVideo] = useState(false);
  useEffect(() => { if (s.song === "none" && fromVideo) { const t = setTimeout(() => setFromVideo(false), 4000); return () => clearTimeout(t); } }, [s.song, fromVideo]);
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
  const back = s.clips.total > 0;   // back on the song after adding clips (board Desk-6)
  const next = <button type="button" className={X.BTN(ready ? "gold" : "off", "lg")} disabled={!ready} onClick={() => press(root, "#fchnext")}>{back ? "Back to your clips" : "Next: your clips"}</button>;
  const nudgeOff = s.partLen <= 0 || s.partLen >= s.whole;
  return (
    <Screen title={copy ? MATCH_START.title : "Beat Reel"} heading="Your song" onBack={() => (copy && toStyle ? toStyle() : press(root, "#fback"))} step={copy ? 1 : 0} copy={!!copy} credits={s.ai.balance}
      side={<><p className={X.EYEBROW}>{ready ? "Reel length" : "Next"}</p><p className={X.MUTED}>{ready ? (s.auto ? "✦ Auto is on: the song plays as long as your clips." : "Auto is off: pick how long the Reel is.") : "Add a song first. Shubix finds its beats and picks the best part."}</p>
        {!chat && <div className="mt-3"><AiStrip title="Chat with Shubix AI" sub={ready ? "Ask for another part of the song, or a feel for the Reel" : "Say how you want your Reel: the feel, the pace, the moments"} chat={() => setChat("song")} /></div>}<span className={X.GROW} /><div className={X.SIDEBTN}>{next}</div></>}
      foot={next} chat={chat && <Chat root={root} s={s} place="song" close={() => setChat(null)} act={next} />}>
      <h2 className={X.H}>Your song</h2>
      {/* Match a Reel: its Reel had no song, or another song was asked for (board MR-Phone-2) */}
      {copy && <p role="status" className={copy.sound ? X.MATCH_INFO : X.MATCH_WARN}>{copy.sound ? MATCH_POPUPS.differentSong : MATCH_POPUPS.noSong}</p>}
      {!chat && <button type="button" className={X.AIFAB + " lg:hidden!"} onClick={() => setChat("song")}>✦ Chat with Shubix AI</button>}
      {!ready ? (
        <>
          <button type="button" className={X.ADD(s.song === "reading")} onClick={() => press(root, "#mpick")} aria-busy={s.song === "reading"}>
            <span className={X.ADDIC}>{Ic.music}</span>
            <b className={X.ADD_B}>{s.song === "reading" ? (fromVideo ? "✦ Taking the song from your video…" : "Reading the song…") : "Add your song"}</b>
            <small className={X.ADD_SMALL}>{s.song === "reading" && fromVideo ? "Only the sound is used. The video is not added to your clips. When it is done, Shubix finds its beats and the best part, like any song." : "An MP3, M4A or WAV song file."}</small>
            <span className={X.TAG}>✦ Shubix AI finds its beats and the best part</span>
          </button>
          {s.song === "reading" && fromVideo && <p className={X.MUTED_SM + " text-center"}>The song is ready in a moment.</p>}
          <button type="button" className={X.ROW} onClick={() => { setFromVideo(true); press(root, "#mpick"); }}>
            <span className={X.VID} aria-hidden="true">{Ic.play}</span>
            <span className={X.ROW_TEXT}><b>Use the song from a video</b><small className={X.ROW_SMALL}>A Reel you saved, a WhatsApp video: only its sound is used</small></span><span aria-hidden="true">›</span>
          </button>
          <Live root={root} id="recent" className={X.RECENT} />
          <p className={X.MUTED + " text-center"}>No song? <button type="button" className={X.LINK} onClick={() => press(root, "#mget")}>Get songs</button></p>
          {!chat && <span className="block h-12 lg:hidden" aria-hidden="true" />}{/* (room under it: the Chat button stood over Get songs) */}
        </>
      ) : (
        <div className={X.SONG}>
          <div className={X.SONG_HD}><span className={X.DISC} aria-hidden="true" /><div className={X.SONG_HD_TEXT}><b className={X.SONG_HD_B}>{s.songName}</b><small className={X.SONG_HD_SMALL}>{[s.bpm && `${s.bpm} BPM`, s.songLength].filter(Boolean).join(" · ")}</small></div><button type="button" className={X.LINK} onClick={() => press(root, "#mpick")}>Change</button></div>
          {s.auto && s.clips.seconds > 0 ? (
            // back after adding clips (board Desk-6): Auto fitted the song to them
            <AiStrip title="Shubix AI fitted the song to your clips" sub={`Your clips are ${Math.round(s.partLen)} s, so the song plays ${Math.round(s.partLen)} s${dropIn ? ", with the drop inside" : ""}. Add clips and it follows.`} />
          ) : <AiStrip title="Shubix AI picked the best part" sub={[s.bpm && `${s.bpm} BPM`, s.beats && `${s.beats} beats`, dropIn ? `the drop at ${clock(s.drop!)} goes on your best moment` : `from ${clock(s.partStart)}`].filter(Boolean).join(" · ")} />}
          <SongWave root={root} s={s} playing={playing} poke={poke} />
          <div className={X.TM}>
            <div className={X.TBOX}><small className={X.TBOX_SMALL}>Start</small><div className={X.TBOX_ROW}><button type="button" className={X.TBOX_BTN} onClick={() => nudge(-1)} aria-label="Start 1 second earlier" disabled={nudgeOff}>−</button><b className={X.TBOX_B}>{clock(s.partStart)}</b><button type="button" className={X.TBOX_BTN} onClick={() => nudge(1)} aria-label="Start 1 second later" disabled={nudgeOff}>+</button></div></div>
            <div className={X.TBOX}><small className={X.TBOX_SMALL}>End</small><div className={X.TBOX_ROW}>{s.auto ? <b className={X.TBOX_B + " " + X.GOLD}>Auto</b> : <b className={X.TBOX_B}>{clock(s.partStart + s.partLen)}</b>}</div></div>
          </div>
          <div className={X.PLAYROW}>
            <button type="button" className={X.BTN("gold", "sm")} onClick={play} aria-pressed={playing}>{playing ? "❚❚ Pause" : "▶ Play this part"}</button>
            <b className={X.PLAYROW_B + (s.auto ? " " + X.GOLD : "")}>{s.auto ? "Auto" : clock(s.partLen)}</b>
          </div>
          <div className={X.AUTOROW}>
            <div className={X.AUTOROW_TEXT}><b>✦ Auto</b><small className={X.AUTOROW_SMALL}>{s.auto ? "The song is as long as your clips" : "Pick a length below"}</small></div>
            <button type="button" role="switch" aria-checked={s.auto} className={X.SWITCH(s.auto)} onClick={() => press(root, "#fitclips")} aria-label="Auto: the song as long as the clips" />
          </div>
          <div className={X.LENS(s.auto)} role="group" aria-label="Reel length">
            {[["15", "15 s"], ["30", "30 s"], ["60", "1 min"], ["c", "Custom"]].map(([l, t]) => { const on = !s.auto && s.len === l; return <button key={l} type="button" disabled={s.auto} aria-pressed={on} className={X.LEN(on)} onClick={() => pickLen(l)}>{t}</button>; })}
          </div>
          {!s.auto && s.len === "c" && <label className={X.CUSTOM}>Length <input type="number" inputMode="numeric" min={5} max={180} step={1} className={X.CUSTOM_IN} defaultValue={s.custom} onChange={(e) => { const v = +e.currentTarget.value; if (v >= 5 && v <= 180) setCustom(v); }} /> seconds</label>}
          <p className={X.MUTED_SM}>{s.auto ? (back ? "Add or remove clips and the song follows. Drag End to set it yourself (Auto turns off)." : "Switch Auto off to pick 15 s, 30 s, 1 min or your own length.") : "Drag on the waveform to choose the part yourself."}</p>
        </div>
      )}
    </Screen>
  );
}

/** files dropped on the clips box: given to the studio's own picker (#vfile), as if browsed; only what its tab takes */
function dropFiles(root: HTMLElement, files: File[]) {
  const input = root.querySelector<HTMLInputElement>("#vfile"); if (!input || !files.length) return;
  const takes = (f: File) => input.accept.split(",").some((a) => { a = a.trim().toLowerCase(); return a.endsWith("/*") ? f.type.startsWith(a.slice(0, -1)) : a.startsWith(".") ? f.name.toLowerCase().endsWith(a) : f.type === a; });
  const ok = files.filter(takes); if (!ok.length) return;
  const dt = new DataTransfer(); ok.forEach((f) => dt.items.add(f)); input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function ClipsScreen({ root, s, how, setHow, chat, setChat, copy, toStyle }: { root: HTMLElement; s: StudioSnapshot; how: MakeHow; setHow: (h: MakeHow) => void; chat: boolean; setChat: (p: ChatPlace | null) => void; copy?: CopyState; toStyle?: () => void }) {
  const has = s.clips.total > 0;
  const [short, setShort] = useState(false);
  // photos are made ready (turned, made smaller) before their cards come: ~10 s for a few on a computer with nothing on
  // screen, so they looked not taken (QA 2026-12-14)
  const prep = !has && !!(s.making.tasks.photos?.run || s.making.tasks.clips?.run);
  const [drag, setDrag] = useState(0);
  const tab = s.media;   // (the studio's own tab: Photos makes it a Photo Reel, the same screens)
  const pickTab = (t: typeof tab) => { if (t !== tab) press(root, `#ftabs [data-ft="${t}"]`); };
  const what = tab === "photos" ? { add: "Add your photos", more: "+ Add more" } : tab === "mix" ? { add: "Add your videos and photos", more: "+ Add more" } : { add: "Add your videos", more: "+ Add more" };
  const cost = s.ai.cost, balance = s.ai.balance ?? 0;
  const wait = has && s.waiting;
  const go = () => { root.dataset.how = how; press(root, "#fgen"); };
  // Match a Reel: clips much shorter than its Reel (all read) ask first: more clips, or a shorter Reel (board MR-Phone-2)
  const tooShort = !!copy && !s.clips.reading && s.clips.seconds > 0 && copy.dur > 0 && s.clips.seconds < copy.dur * 0.6;
  const make = <button type="button" className={X.BTN(has ? "gold" : "off", "lg")} disabled={!has || wait} aria-busy={wait} onClick={() => (tooShort ? setShort(true) : go())}>{wait ? "✦ Getting your Reel ready…" : has ? (copy && how === "ai" ? "✦ Match with Shubix AI" : makeButton(how)) : copy ? "Match the Reel" : "Make my Reel"}</button>;
  const under = <p className={X.UNDER}>{!has ? "Add your clips first" : wait ? "Shubix is finishing your clips. Your Reel starts by itself." : how === "ai" && !cost ? "In your plan · a failed Reel costs nothing" : makeLine(how, cost, balance)}</p>;
  const ai = copy ? <AiStrip title={has && s.clips.reading ? "Shubix AI is reading your clips" : "Shubix AI matches its shots"} sub={shotsNeeded(copy.shots, s.clips.total)} chat={has ? () => setChat("clips") : undefined} />
    : has
    ? <AiStrip title={s.clips.reading ? "Shubix AI is reading your clips" : "Shubix AI read your clips"} sub={s.clips.reading ? `Best moments found in ${s.clips.ready} of ${s.clips.total}` : `Best moments found in ${s.clips.ready === s.clips.total ? "all " : `${s.clips.ready} of `}${plural(s.clips.total, "clip")}`} chat={() => setChat("clips")} />
    : <AiStrip title="Shubix AI reads every clip" sub="It finds the best moments as soon as you add them. 5 or more clips works well." />;
  // Your Reel: the clips' order and Shubix's opening words (the studio's own #seq and #htext, pressed from here);
  // in the computer's side panel a box, on a phone one plain row (board BS-Phone 2)
  const reelBox = (row: boolean) => (
    <div className={X.REELBOX(row)}>
      <div className={X.OPTROW(row, false)}><b className={X.OPTROW_B(row)}><span className="max-lg:hidden">Clip order</span><span className="lg:hidden">Order</span></b>{!row && <span className={X.GROW} />}{(["order", "mix"] as const).map((q) => <button key={q} type="button" aria-pressed={s.order === q} className={X.CHIP(s.order === q, "h-[30px]")} onClick={() => press(root, `#seq [data-q="${q}"]`)}>{q === "order" ? "In my order" : "Mix"}</button>)}</div>
      <div className={X.OPTROW(row, true)}><b className={X.OPTROW_B(row)}>Opening text</b>{!row && <span className={X.GROW} />}<button type="button" role="switch" aria-checked={s.hook} aria-label="Opening text" className={X.SWITCH(s.hook)} onClick={() => press(root, `#htext [data-h="${s.hook ? "none" : "auto"}"]`)} /></div>
    </div>
  );
  const howBox = (side: boolean) => (
    <div className={X.HOW(side)} role="radiogroup" aria-label="How to make it">
      <button type="button" role="radio" aria-checked={how === "ai"} className={X.HOW_BTN(how === "ai")} onClick={() => setHow("ai")}><span><b className={X.HOW_B}><span className={X.GOLD}>✦</span> Shubix AI <em className={X.HOW_EM(false)}>{cost ? plural(cost, "credit") : "In your plan"}</em></b><small className={X.HOW_SMALL}>Best moments, beat transitions, captions, colour</small></span></button>
      <button type="button" role="radio" aria-checked={how === "free"} className={X.HOW_BTN(how === "free")} onClick={() => setHow("free")}><span><b className={X.HOW_B}>Free edit <em className={X.HOW_EM(true)}>Free</em></b><small className={X.HOW_SMALL}>A quick cut on the beat, now</small></span></button>
    </div>
  );
  return (
    <Screen title={copy ? MATCH_START.title : "Beat Reel"} heading="Add your clips" onBack={() => (copy && toStyle ? toStyle() : press(root, "#fback"))} step={1} copy={!!copy} credits={s.ai.balance}
      side={<><p className={X.EYEBROW}>Your Reel</p>{has && reelBox(false)}{ai}{has && <><p className={X.EYEBROW}>How to make it</p>{howBox(true)}</>}<span className={X.GROW} /><div className={X.SIDEBTN}>{make}{under}</div></>}
      foot={<>{make}{under}</>} chat={chat && <Chat root={root} s={s} place="clips" close={() => setChat(null)} act={<>{make}{under}</>} />}>
      <h2 className={X.H}>Add your clips</h2>
      {short && copy && <MatchPop {...MATCH_POPUPS.shortClips(s.clips.seconds, copy.dur)} close={() => setShort(false)} acts={[
        { label: "Add more clips", gold: true, on: () => { setShort(false); press(root, "#addv"); } },
        { label: `Make a shorter Reel · ${clock(s.clips.seconds)}`, on: () => { setShort(false); go(); } },
      ]} />}
      {copy ? (
        // the Reel being matched, over the clips (board MR-6): back to its style
        <button type="button" className={X.SONGBAR} onClick={toStyle}>
          <span className={X.REFTHUMB} aria-hidden="true">{copy.url && <video src={copy.url} muted playsInline preload="metadata" className="size-full object-cover" />}</span>
          <span className={X.SONGBAR_TEXT}><b className="truncate">{copy.name || "The Reel"}</b><small className={X.SONGBAR_SMALL}>{refBarLine(copy.dur, copy.shots)} · <b className={X.GOLD}>Style read ✓</b>{(copy.own || !copy.sound) && s.songName ? ` · ${s.songName}` : ""}</small></span><span className={X.CHANGE}><span className="max-lg:hidden">Style </span>›</span>
        </button>
      ) : (
      <button type="button" className={X.SONGBAR} onClick={() => press(root, "#fback")}>
        <Beats n={5} h={20} /><span className={X.SONGBAR_TEXT}><b>{s.songName || "Your song"}{s.song === "ready" ? ` · from ${clock(s.partStart)}` : ""}</b><small className={X.SONGBAR_SMALL}>{s.auto ? <><b className={X.GOLD}>✦ Auto</b> · as long as your clips</> : `${clock(s.partLen)} of the song`}</small></span><span className={X.CHANGE}><span className="max-lg:hidden">Change </span>›</span>
      </button>
      )}
      {!copy && <div className={X.TABS} role="group" aria-label="Videos, photos or both">
        {(["videos", "photos", "mix"] as const).map((t) => <button key={t} type="button" aria-pressed={tab === t} className={X.TAB(tab === t)} onClick={() => pickTab(t)}>{t === "mix" ? "Mix" : t[0].toUpperCase() + t.slice(1)}</button>)}
      </div>}
      {/* drag videos in from the computer (board Desk-2/3): the box lights up, then they go to the studio's own picker */}
      <div className={X.CLIPS(has) + (drag ? " outline-2 outline-dashed outline-accent bg-accent/[0.06]" : "")}
        onDragOver={(e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); setDrag(e.dataTransfer.items.length || 1); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(0); }}
        onDrop={(e) => { e.preventDefault(); setDrag(0); dropFiles(root, [...e.dataTransfer.files]); }}>
        {drag > 0 && <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-[inherit] bg-black/55 text-[17px] font-extrabold text-accent">Drop to add {plural(drag, tab === "photos" ? "photo" : "video")}</div>}
        <Live root={root} id="clips" className={X.CLIP_CARDS} />
        <button type="button" className={X.ADDCLIP(has)} onClick={() => press(root, "#addv")}>
          {has ? what.more : prep ? <><span className={X.ADDIC + " animate-pulse"}>✦</span><b className={X.ADD_B}>{tab === "photos" ? "Preparing your photos…" : "Reading your clips…"}</b><small className={X.ADD_SMALL}>They show here in a moment.</small></> : <><span className={X.ADDIC}>+</span><b className={X.ADD_B}>{what.add}</b><small className={X.ADD_SMALL}><span className="max-lg:hidden">Drag your {tab === "photos" ? "photos" : "videos"} here or browse your computer. </span>Pick them in the order they should play.</small><span className={X.TAG}>{tab === "photos" ? "✦ Shubix AI moves each photo on the beat" : "✦ Shubix AI finds the best moment in each"}</span></>}
        </button>
      </div>
      {has && s.clips.total > 1 && <p className={X.MUTED_SM}>{s.clips.ready} of {s.clips.total} read{s.partLen > 0 ? ` · Reel of about ${Math.round(s.partLen)} s` : ""}{s.clips.bad ? ` · ${s.clips.bad} can't read` : ""}</p>}
      <div className={X.PHONE}>{ai}</div>
      {has && <div className={X.PHONE + " " + X.OPTS}>{reelBox(true)}{howBox(false)}</div>}
    </Screen>
  );
}

/** the Making page's two moving parts, as the website draws them (bx.ts: a CSS conic ring, the turning mark) */
const MAKING_ART: MakingArt = {
  Ring: ({ pct }) => (
    <div className={X.MK_RING} style={{ "--p": pct } as CSSProperties}>
      <div className={X.MK_IN}><i className={X.MK_SCENE} /><i className={X.MK_SCAN} /><b className={X.MK_PCT}>{pct}%</b></div>
    </div>
  ),
  Spin: () => <span className={X.STAGE_MK("now")} aria-hidden="true" />,
};

/** a Talking Reel's last step on Making (the Android app's Tasks.tsx TALK_FINISH, same words) */
const TALK_FINISH = ["finish", "Shubix AI putting your Reel together"] as const;
/** Making your Reel (step 3): the studio's own work, shown as the design draws it. Its buttons are the studio popup's own
 * (tasks.ts: Stop = Cancel, nothing is lost; Retry when Shubix AI stalls), pressed from here. */
function MakingScreen({ root, s, how, copy, talk }: { root: HTMLElement; s: StudioSnapshot; how: MakeHow; copy?: CopyState; talk?: boolean }) {
  "use memo";
  const m = s.making;
  // a Talking Reel: its own steps (the captions and the dub only once they run: board TV-Phone 6)
  // and its last step (as the Android app's Tasks.tsx TALK_FINISH): once every step is green the Reel is still being put
  // together for some seconds; that step spins then, never 100% with nothing running (owner, 2026-12-19)
  const steps: readonly (readonly [string, string])[] = talk ? [...TALK_MAKING_STEPS, ...TALK_MAKING_MORE.filter(([id]) => m.tasks[id]), how === "ai" ? TALK_FINISH : [TALK_FINISH[0], "Putting your Reel together"]]
    : copy && how === "ai" ? MATCH_MAKING_STEPS(copy.shots) : makingSteps(how);   // (the shared flow: Shared/core make-flow.ts, as the Android app
  const TIPS: readonly (readonly [string, string])[] = talk ? TALK_TIPS : copy ? MATCH_TIPS : MAKING_TIPS;
  const router = useRouter();
  // the circle and the time left move every second (a step that cannot say how far it is creeps on with its time)
  const [now, setNow] = useState(() => Date.now()), [began] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  // never back (2026-12-19: 50% then 38% when a step that starts later, the captions, joined the list): the most reached
  const allDone = talk && steps.every(([id]) => id === TALK_FINISH[0] || m.tasks[id]?.done), [doneAt, setDoneAt] = useState(0);
  if (allDone && !doneAt) setDoneAt(Date.now());
  const tasks: typeof m.tasks = talk ? { ...m.tasks, [TALK_FINISH[0]]: { done: false, run: !!allDone, p: null, detail: "", at: doneAt || undefined } } : m.tasks;
  const raw = makingPercent(steps.map(([id]) => id), tasks, now), [peak, setPeak] = useState(0);
  if (raw > peak) setPeak(raw);
  const pct = Math.max(raw, peak), left = m.left || makingLeft((now - began) / 1000, pct, steps.some(([id]) => tasks[id]?.run && !tasks[id]?.done && tasks[id]?.p == null));
  const running = steps.reduce((at, [id], i) => (tasks[id]?.run ? i : at), -1);
  // between two steps nothing says it runs, the work goes on all the same: the next step spins, never a still empty circle
  // (owner, 2026-12-14: "Cutting the pauses" stood still for 12 s after Hearing every word)
  const next = running >= 0 ? -1 : steps.findIndex(([id]) => !tasks[id]?.done);
  const actBtn = (i: number) => press(root, `:scope > [data-tasks] [data-acts] button:nth-child(${i + 1})`);
  const acts = m.acts.map((a, i) => ({ ...a, i })).filter((a) => !/discard/i.test(a.label));
  const cancel = acts.find((a) => /stop/i.test(a.label));
  const buttons = (desk: boolean) => <div className={X.MK_ACTS(desk)}>{acts.map((a) => <button key={a.i} type="button" className={X.BTN(/stop/i.test(a.label) ? "ghost" : "gold", "lg")} disabled={a.off} onClick={() => (/stop/i.test(a.label) ? void stop() : actBtn(a.i))}>{/stop/i.test(a.label) ? "Cancel" : a.label}</button>)}</div>;
  // (board Desk-7/8 on a computer: the tab; board Phone-4: the app and the screen)
  const desk = typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches;
  const spent = how === "ai" && steps.findIndex(([id]) => id === "ai") >= 0 && running >= steps.findIndex(([id]) => id === "ai");
  // the note and the Stop question come from the shared flow (Shared/core make-flow.ts), as the Android app's
  const note = ((n) => fill(n.t, n.v))(makingNote({ how, spent, desk, credit: m.credit || undefined }));
  // Cancel, Back or ✕ asks first (boards Desk-8 / Phone-4): before Shubix AI starts nothing is lost; after, the credits are
  const stop = async () => {
    if (!cancel) { if (talk) router.replace("/create/vlog"); return; }   // (a Talking Reel still being handed over: back to its page)
    const lost = spent ? s.ai.cost : 0;
    const a = stopAsk({ lost, how, talk }), say = (x: { t: string; v?: Record<string, string | number> }) => fill(x.t, x.v);
    const ok = await confirmAction({ title: say(a.title), body: say(a.body), ok: say(a.ok), cancel: say(a.cancel), ...(a.danger ? { danger: true } : { keep: true }) });
    if (ok) actBtn(cancel.i);
  };
  // the page's body is ONE copy with the Android app's (Shared/ui making): the ring and spinner are the website's own CSS
  const tips = <MakingTips tips={TIPS} title="While you wait" />;
  const stages: MakingStage[] = steps.map(([id, words], i) => {
    const t = tasks[id], ok = !!t?.done || (!t?.run && i < running), now = (!!t?.run || i === next) && !ok;
    return { id, text: words, st: ok ? "ok" : now ? "now" : "wt", p: now && t ? t.p : null, detail: now ? t?.detail || undefined : undefined, credits: id === "ai" && how === "ai" && !ok };
  });
  return (
    <Screen title={copy ? "Matching the Reel" : "Making your Reel"} onBack={() => void stop()} back="✕" step={2} copy={!!copy} names={talk ? TALK_NAMES : undefined} side={tips} foot={buttons(false)}>
      <MakingHead art={MAKING_ART} pct={pct} head={talk ? "Making your Talking Reel" : copy ? "Matching the Reel" : "Crafting your Reel"}
        line={(talk ? "Pauses out, captions in." : copy ? "Its cuts, moves and look on your clips." : "Every beat, every clip, every moment.") + (left ? ` · ${left}` : "")} />
      <MakingSteps art={MAKING_ART} stages={stages} credits="Credits are used from here" />
      <div className={X.PHONE}>{tips}</div>
      <MakingNote text={note} />
      <div className={X.DESK}>{buttons(true)}</div>
    </Screen>
  );
}

/* ---- Match a Reel's Style (the Match a Reel canvas, approved 2026-12-14): Start, the Reel being read, its style found,
 * its texts; then the same Your clips, Making and Ready as a Beat Reel, with the Reel's own words. The studio's Copy a Reel
 * does the work (flow.ts pickRef, engine.ts #reffile / refProfile); these screens draw it. ---- */

/** a choice with two or three ways out: a sheet on phones, a dialog in the middle on computers (board MR-Phone-2) */
type PopAct = { label: string; gold?: boolean; on: () => void };
export function MatchPop({ title, body, acts, close }: { title: string; body: string; acts: PopAct[]; close: () => void }) {
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") close(); }; addEventListener("keydown", k); return () => removeEventListener("keydown", k); }, [close]);
  return (
    <>
      <div className={X.POP_SCRIM} onClick={close} aria-hidden="true" />
      <section role="dialog" aria-modal="true" aria-label={title} className={X.POP}>
        <span className={X.GRAB + " lg:hidden"} aria-hidden="true" />
        <b className="text-[18px] font-extrabold">{title}</b>
        <p className={X.MUTED}>{body}</p>
        <div className="mt-1 grid gap-2">{acts.map((a) => <button key={a.label} type="button" className={X.BTN(a.gold ? "gold" : "ghost", "lg")} onClick={a.on}>{a.label}</button>)}</div>
      </section>
    </>
  );
}

/** the Reel being matched, playing without sound (its card on Reading and Style found, the Original on Ready) */
function RefReel({ c, scan = false, className = "" }: { c: CopyState; scan?: boolean; className?: string }) {
  return (
    <div className={X.REFREEL + " " + className}>
      {c.url ? <video src={c.url} muted loop playsInline autoPlay className="size-full object-cover" /> : <i className={X.SCENE.s2} />}
      {scan && <i className={X.MK_SCAN} aria-hidden="true" />}
    </div>
  );
}

/** the Reel is picked from the computer by dropping it here (board MR-Desk-1): as if browsed */
function dropRef(root: HTMLElement, files: File[]) {
  const f = files.find((x) => x.type.startsWith("video/")), input = root.querySelector<HTMLInputElement>("#reffile");
  if (!f || !input) { if (files.length) toast.info("Drop a video: the Reel you want to match."); return; }
  const dt = new DataTransfer(); dt.items.add(f); input.files = dt.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

function MatchStart({ root, credits, pick }: { root: HTMLElement; credits: number | null; pick: () => void }) {
  const [drag, setDrag] = useState(false);
  return (
    <Screen title={MATCH_START.title} onBack={() => press(root, "#fback")} step={null} credits={credits}
      foot={<button type="button" className={X.BTN("gold", "lg")} onClick={pick}>{MATCH_START.button}</button>}>
      <div className={X.START}>
        <div className={X.HERO} aria-hidden="true">
          <div className={X.SIDE_REEL(false)}><i className={X.SCENE.s1} /></div>
          <div className={X.SIDE_REEL(true)}><i className={X.SCENE.s3} /></div>
          <div className={X.RING}><div className={X.RING_REEL}><i className={X.SCENE.s2} /><span className={X.PERSON} /></div></div>
        </div>
        <div className={X.START_T}>
          <h1 className={X.START_H1}>{MATCH_START.h1[0]}<br /><span className={X.GOLD}>{MATCH_START.h1[1]}</span></h1>
          <ul className={X.CHECKS}>{MATCH_START.checks.map((t) => <li key={t} className={X.CHECK}><span className={X.CHECK_MARK}>✓</span>{t}</li>)}</ul>
          {/* a computer: drop the Reel here, or browse */}
          <button type="button" className={X.DROPREF(drag)} onClick={pick}
            onDragOver={(e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); setDrag(true); } }}
            onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); dropRef(root, [...e.dataTransfer.files]); }}>
            <span className={X.ADDIC}>+</span><b className={X.ADD_B}>{drag ? "Drop the Reel" : MATCH_START.button}</b><small className={X.ADD_SMALL}>{MATCH_START.drop}</small>
          </button>
          <p className={X.MUTED_SM}>{MATCH_NOTE}</p>
        </div>
      </div>
    </Screen>
  );
}

/** reading the Reel (board MR-3): its card with the scan, the reader's steps, Cancel */
function MatchReading({ c, cancel }: { c: CopyState; cancel: () => void }) {
  const at = c.reading ? READ_STEPS.findIndex(([k]) => k === readStepOf(c.what)) : c.textsBusy ? 3 : 4;
  const pct = c.reading ? Math.round(c.p * 90) : c.textsBusy ? 95 : 100;
  const cancelBtn = <button type="button" className={X.BTN("ghost", "lg")} onClick={cancel}>Cancel</button>;
  return (
    <Screen title={MATCH_START.title} heading="Reading the Reel" onBack={cancel} back="✕" step={0} copy side={<><p className={X.EYEBROW}>Private</p><p className={X.MUTED}>{NOTHING_UPLOADED}</p><span className={X.GROW} /><div className={X.SIDEBTN}>{cancelBtn}</div></>} foot={cancelBtn}>
      <div className={X.MK_HEAD}>
        <RefReel c={c} scan className="w-[110px] lg:w-[150px]" />
        <div><p className={X.EYEBROW}>Shubix AI</p><h2 className={X.MK_H}>Reading the Reel</h2><p className={X.MUTED}>{pct}% · its style, shot by shot</p></div>
      </div>
      <ol className={X.STAGES} aria-label="Steps">
        {READ_STEPS.map(([k, words], i) => {
          const st = i < at ? "ok" : i === at ? "now" : "wt";
          return (
            <li key={k} className={X.STAGE(st)}>
              <span className={X.STAGE_MK(st)} aria-hidden="true">{st === "ok" ? "✓" : ""}</span>
              {st === "now" ? <div className={X.STNOW}><b>{words}</b>{k === "texts" && <small className={X.STNOW_SMALL}>Shubix AI looks at 10 small pictures of it</small>}{c.reading && <span className={X.STNOW_BAR}><i className={X.STNOW_FILL} style={{ width: `${pct}%` }} /></span>}</div> : <span>{words}</span>}
            </li>
          );
        })}
      </ol>
      <p className={X.MK_NOTE + " lg:hidden"}>{NOTHING_UPLOADED}</p>
      <div className={X.DESK}>{cancelBtn}</div>
    </Screen>
  );
}

/** its texts (board MR-5): each with its time on the Reel, and the switch that copies them */
function TextsSheet({ root, c, close }: { root: HTMLElement; c: CopyState; close: () => void }) {
  return (
    <>
      <div className={X.POP_SCRIM} onClick={close} aria-hidden="true" />
      <section role="dialog" aria-modal="true" aria-label="Its texts" className={X.POP}>
        <span className={X.GRAB + " lg:hidden"} aria-hidden="true" />
        <b className="text-[18px] font-extrabold">Its texts</b>
        <ol className="m-0 grid max-h-[46vh] gap-1.5 overflow-auto p-0">
          {(c.texts ?? []).map((t, i) => <li key={i} className={X.TEXTROW}><small className={X.GOLD + " w-[78px] flex-none font-bold"}>{clock(t.t0)}–{clock(t.t1)}</small><span className="min-w-0 flex-1">{t.text || "A text (its words are yours)"}</span></li>)}
        </ol>
        <div className={X.AUTOROW}><div className={X.AUTOROW_TEXT}><b>Copy its texts</b><small className={X.AUTOROW_SMALL}>Same places, styles and timing. Write your own words in the editor.</small></div>
          <button type="button" role="switch" aria-checked={c.words} aria-label="Copy its texts" className={X.SWITCH(c.words)} onClick={() => press(root, "#refwords")} /></div>
        <button type="button" className={X.BTN("gold", "lg")} onClick={close}>Done</button>
      </section>
    </>
  );
}

/** its style found (board MR-4): the Reel, what was read, its texts and its song, Next: your clips */
function StyleFound({ root, s, c, next, onward }: { root: HTMLElement; s: StudioSnapshot; c: CopyState; next: () => void; onward: () => void }) {
  const [texts, setTexts] = useState(false);
  const nextBtn = <button type="button" className={X.BTN("gold", "lg")} onClick={next}>{s.clips.total ? "Back to your clips" : "Next: your clips"}</button>;
  const nTexts = c.texts?.length ?? 0;
  const panel = (
    <div className={X.MATCH_PANEL}>
      {(c.texts || c.textsBusy || c.textsLater) && <div className={X.OPTROW(true, false)}>
        <b className={X.OPTROW_B(true)}>Its texts</b>
        <small className={X.MUTED_SM + " flex-1"}>{c.textsLater ? "Read when Shubix AI makes your Reel" : c.textsBusy ? "Reading…" : `${nTexts} found${c.stickers ? ` · ${plural(c.stickers, "sticker")}` : ""}`}</small>
        {nTexts > 0 && <button type="button" className={X.LINK} onClick={() => setTexts(true)}>See them</button>}
        <button type="button" role="switch" aria-checked={c.words} aria-label="Copy its texts" className={X.SWITCH(c.words)} onClick={() => press(root, "#refwords")} />
      </div>}
      <div className={X.OPTROW(true, true)}>
        <b className={X.OPTROW_B(true)}>Its song</b>
        <small className={X.MUTED_SM + " flex-1 truncate"}>{c.own && s.songName ? `Your song · ${s.songName}` : !c.sound ? "No song to take" : c.own ? "Your own song" : [c.bpm && `${c.bpm} BPM`, c.onBeat ? `${Math.round(c.onBeat * 100)}% cuts on the beat` : ""].filter(Boolean).join(" · ") || "Its own song"}</small>
        {/* its own song back (#frefsong), or another song (#frefother: the song screen) */}
        {c.own && c.sound ? <button type="button" className={X.LINK} onClick={() => press(root, "#frefsong")}>Use its song</button>
          : <button type="button" className={X.LINK} onClick={() => { press(root, "#frefother"); onward(); }}>{c.own && s.songName ? "Change" : c.sound ? "Different song" : "Add your song"}</button>}
      </div>
    </div>
  );
  return (
    <Screen title={MATCH_START.title} heading="Style found" onBack={() => press(root, "#fback")} step={0} copy credits={s.ai.balance}
      side={<><p className={X.EYEBROW}>Next</p><p className={X.MUTED}>Add your clips: Shubix puts its style on them.</p><span className={X.GROW} /><div className={X.SIDEBTN}>{nextBtn}<p className={X.UNDER}>{MATCH_NOTE}</p></div></>}
      foot={<>{nextBtn}<p className={X.UNDER}>{MATCH_NOTE}</p></>}>
      <h2 className={X.H}>Style found</h2>
      <div className={X.STYLE}>
        <div className="grid flex-none justify-items-center gap-1.5">
          <RefReel c={c} className="w-[96px] lg:w-[180px]" />
          <button type="button" className={X.LINK + " text-[12px]!"} onClick={() => press(root, "#frefpick")}>Change the Reel</button>
        </div>
        <div className="grid min-w-0 flex-1 content-start gap-1">
          <b className="truncate text-[15px] font-extrabold">{c.name || "The Reel"}</b>
          <small className={X.MUTED_SM}>{refBarLine(c.dur, c.shots)} · <span className={X.GOLD}>Style read ✓</span></small>
          <dl className={X.STYLE_ROWS}>{c.rows.map(([k, v]) => <div key={k} className={X.STYLE_ROW}><dt className="text-[var(--bx-dim)]">{k}</dt><dd className="m-0 text-right font-bold">{v}</dd></div>)}</dl>
        </div>
      </div>
      {panel}
      {!c.sound && !s.songName && <p role="status" className={X.MATCH_WARN}>{MATCH_POPUPS.noSong}</p>}
      {texts && <TextsSheet root={root} c={c} close={() => setTexts(false)} />}
    </Screen>
  );
}

/** Match a Reel's Style: which of its screens is on (the flow's steps, and here: the Reel's reading and its style) */
function MatchFlow({ root, s, how, setHow, chat, setChat, poke }: { root: HTMLElement; s: StudioSnapshot; how: MakeHow; setHow: (h: MakeHow) => void; chat: ChatPlace | null; setChat: (p: ChatPlace | null) => void; poke: () => void }) {
  "use memo";
  const router = useRouter();
  const c = s.copy;
  // the style is looked at before the clips (board MR-4); Back on Your clips shows it again. Cancel while it is read: Start
  const [seen, setSeen] = useState(""), [home, setHome] = useState(false);
  const [oneShot, setOneShot] = useState("");
  const pick = () => { setHome(false); setSeen(""); press(root, c.name || c.failed ? "#frefpick" : "#fintro [data-fnext], [data-fnext]"); };
  const key = c.url;   // a new Reel: its style is shown first
  const picked = !!c.url && !home;
  const view = !picked || (s.step === "intro" && !c.reading && !c.name) ? "start"
    : c.reading || c.failed || (c.textsBusy && seen !== key) ? "read"
    : seen !== key ? "style"
    : (c.own || !c.sound) && (s.step === "choose" || s.step === "adjust" || s.song !== "ready") ? "song" : "clips";
  return (
    <>
      <Activity mode={view === "start" ? "visible" : "hidden"}><MatchStart root={root} credits={s.ai.balance} pick={pick} /></Activity>
      {view === "read" && <MatchReading c={c} cancel={() => setHome(true)} />}
      {view === "read" && c.failed && <MatchPop {...MATCH_POPUPS.unreadable} close={() => setHome(true)} acts={[{ label: MATCH_POPUPS.unreadable.ok, gold: true, on: pick }, { label: MATCH_POPUPS.unreadable.cancel, on: () => setHome(true) }]} />}
      {view === "style" && <StyleFound root={root} s={s} c={c} onward={() => setSeen(key)} next={() => { if (c.shots <= 1 && oneShot !== key) { setOneShot(key); return; } setSeen(key); }} />}
      {view === "style" && c.shots <= 1 && oneShot === key && <MatchPop {...MATCH_POPUPS.oneShot} close={() => setOneShot("")} acts={[
        { label: MATCH_POPUPS.oneShot.ok, gold: true, on: () => setSeen(key) },
        { label: MATCH_POPUPS.oneShot.other, on: () => router.push("/create/music") },
        { label: MATCH_POPUPS.oneShot.cancel, on: () => { setOneShot(""); pick(); } },
      ]} />}
      <Activity mode={view === "song" ? "visible" : "hidden"}><SongScreen root={root} s={s} chat={chat === "song"} setChat={setChat} poke={poke} copy={c} toStyle={() => setSeen("")} /></Activity>
      <Activity mode={view === "clips" ? "visible" : "hidden"}><ClipsScreen root={root} s={s} how={how} setHow={setHow} chat={chat === "clips"} setChat={setChat} copy={c} toStyle={() => setSeen("")} /></Activity>
    </>
  );
}

/** Vlog / Talking video (the Vlog / Talking video canvas, approved 2026-12-14): its own page (components/organisms/
 * ClipsFinder.tsx) chooses everything and hands the video here (/create/talking?from=clips), where the studio makes it at
 * once: only Making is drawn here. The studio's old talking screens are never shown: without a video handed over (an old
 * link, a Reel that could not be made) the page goes back to Vlog / Talking video. */
function TalkMaking({ root, s }: { root: HTMLElement; s: StudioSnapshot }) {
  "use memo";
  const router = useRouter();
  const [was, setWas] = useState(false);
  if (s.making.on && !was) setWas(true);
  // (made: the flow is on "analyse" while the Reel opens; it is not sent away)
  const away = s.on && s.talk.started && !s.talk.handoff && !s.making.on && s.step !== "analyse";
  // only once it has stayed so for a moment: between two steps (Hearing every word done, the cut not started yet) nothing
  // runs for an instant, and going away then stopped a Reel that was being made (local check, 2026-12-19)
  useEffect(() => {
    if (!away) return;
    // never under the studio's own question (too few credits: the page went away with its popup after 2 s, local check
    // 2026-12-19): it waits for the answer, stays while Pricing opens (data-topay), and the video is not blamed for it
    let since = Date.now(), asked = false;
    const t = setInterval(() => {
      const ask = root.querySelector<HTMLElement>("#cconf");
      if ((ask && !ask.hidden) || root.dataset.topay) { asked = true; since = Date.now(); return; }
      if (Date.now() - since < 2000) return;
      clearInterval(t);
      if (was && !asked) toast.error(TALK_POPUPS.notMade);
      router.replace("/create/vlog");
    }, 200);
    return () => clearInterval(t);
  }, [away, was, router, root]);
  return s.step === "analyse" && !s.making.on ? null : <MakingScreen root={root} s={s} how={!s.ai.on ? "free" : "ai"} talk />;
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
  // the internet goes while choosing the song or the clips: a message at the top, by itself (boards 2, 5: "No internet")
  const onSteps = s.on && !s.making.on;
  useEffect(() => {
    if (!onSteps) return;
    const off = () => toast.info(s.step === "choose" || s.step === "adjust"
      ? (s.song === "reading" ? "No internet. Taking the song from the video goes on: it happens on this device." : "No internet. Shubix AI needs the internet to make the Reel; you can still add your song and clips.")
      : BEAT_MESSAGES["no-internet"].text);
    window.addEventListener("offline", off);
    return () => window.removeEventListener("offline", off);
  }, [onSteps]);
  // the new screens cover the flow's song and clip steps; Making (the old Analysing screen for now) and the editor show as they were
  const making = s.on && s.making.on;
  const mine = s.on && (making || s.step !== "analyse");
  useLayoutEffect(() => {
    root.classList.toggle("bnew-on", mine); root.classList.toggle("bmaking", making);
    // while these screens are on, the studio's own page under them is hidden (its Create flow, its chat button) and does
    // not scroll; while Making shows, so is the studio's own work popup (its buttons are pressed from here)
    for (const c of X.ROOT_ON) root.classList.toggle(c, mine);
    for (const c of X.ROOT_MAKING) root.classList.toggle(c, making);
    const html = document.documentElement.style;
    if (mine && !making) html.setProperty("overflow", "hidden", "important"); else html.removeProperty("overflow");
    if (s.on) root.classList.remove("bnew-wait");   // (FastStudio hid the old flow until the studio's state is read here)
  }, [root, mine, making, s.on]);
  useLayoutEffect(() => () => {
    for (const c of [...X.ROOT_ON, ...X.ROOT_MAKING]) root.classList.remove(c);
    document.documentElement.style.removeProperty("overflow");
  }, [root]);
  return createPortal(
    <div className={X.ROOT + (mine ? "" : " hidden!")}>
      <div className={X.AURORA} aria-hidden="true">{X.GLOWS.map((g, i) => <i key={i} className={g} />)}</div>
      {/* each step keeps its state while another is on screen (React 19 Activity): Back is instant, nothing is read again */}
      {s.kind === "talk" ? <TalkMaking root={root} s={s} /> : making && <MakingScreen root={root} s={s} how={root.dataset.how === "free" || !s.ai.on ? "free" : how} copy={s.kind === "copy" ? s.copy : undefined} />}
      {s.kind === "talk" ? null : s.kind === "copy" ? <Activity mode={making ? "hidden" : "visible"}><MatchFlow root={root} s={s} how={how} setHow={setHow} chat={chat} setChat={setChat} poke={store.poke} /></Activity> : <>
      <Activity mode={!making && s.step === "intro" ? "visible" : "hidden"}><StartScreen root={root} credits={s.ai.balance} /></Activity>
      <Activity mode={!making && (s.step === "choose" || s.step === "adjust") ? "visible" : "hidden"}><SongScreen root={root} s={s} chat={chat === "song"} setChat={setChat} poke={store.poke} /></Activity>
      <Activity mode={!making && s.step === "clips" ? "visible" : "hidden"}><ClipsScreen root={root} s={s} how={how} setHow={setHow} chat={chat === "clips"} setChat={setChat} /></Activity>
      </>}
    </div>,
    host,
  );
}
