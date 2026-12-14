"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { AiStrip, MatchPop, Screen } from "@/components/beat/BeatSync";
import * as X from "@/components/beat/bx";
import { confirmAction } from "@/components/molecules/ConfirmDialog";
import { useCredits } from "@/hooks/useApi";
import { toast } from "@/lib/toast";
import { needsSignIn, signInHere } from "@/lib/returnTo";
import { loadTts, speakStory, type TtsVoice } from "@/lib/tts/client";
import { safeMessage } from "@shubix/utils";
import { STORY_EXAMPLES, STORY_LOOKS, STORY_MAKING_STEPS, STORY_MAX_LETTERS, STORY_MAX_SCENES, STORY_OPTIONS, STORY_POPUPS, STORY_START, STORY_STEP_NAMES, STORY_STYLES, STORY_TIPS,
  scenesOf, sentencesOf, storyCost, storyCostLine, type StoryLook } from "@shubix/core/lib/story-style";
import type { Card, Palette } from "@/components/studio/cards";

/**
 * Story Maker (/create/story, the Story Maker canvas approved 2026-12-14): Your story, Look and voice (every choice before
 * making: Pictures or Text & shapes, the picture style, the narrator, captions, own clips or photos, a song), Making (the
 * pictures come in one by one), Your Reel is ready. The studio under it makes the video (engine.ts storyRun, autoExport):
 * the narration is the server's AI voice, charged once per story; the pictures are found (free) or made by AI (credits).
 */

type Studio = {
  storyRun: (text: string, voice: string, song: File | null, clips: File[], onStage: (stage: string, p: number) => void, per?: number,
    opts?: { speakAll?: (ss: string[]) => Promise<{ pcm: Float32Array; sr: number }[]>; cards?: (scenes: { a: number; b: number }[], dur: number, onP: (p: number) => void) => Promise<File[]> }) => Promise<void>;
  autoExport: () => Promise<Blob | null>;
  saveLast: () => void;
  work: { pending: number; songReady: boolean; speech: boolean; shots: number; ai: boolean; dir: boolean; exporting: boolean; exportP: number };
};
type View = "start" | "write" | "look" | "making" | "ready" | null;
type Voice = TtsVoice & { gender?: string; provider?: string };
type Pic = { url: string; credit?: string };
type Prog = { step: number; pct: number; detail: string };

const TEXT_KEY = "shubix-story-text";
const isPhoto = (f: File) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|hei[cf])$/i.test(f.name);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SCENES = [X.SCENE.s1, X.SCENE.s2, X.SCENE.s3];
const voiceGroup = (v: Voice): string => (v.provider === "sarvam" ? "Indian voices" : "Any language");

async function post<T>(url: string, body: unknown, fail: string): Promise<T> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (r.status === 402) window.dispatchEvent(new CustomEvent("credits:needed", { detail: j?.error?.message }));
  if (!r.ok) throw new Error(safeMessage(j?.error?.message, fail));
  return j as T;
}

export function StoryMaker({ root }: { root: HTMLElement }) {
  const router = useRouter();
  const host = useMemo(() => { const d = document.createElement("div"); d.className = "smx"; return d; }, []);
  const [view, setView] = useState<View>("start");
  const [text, setText] = useState(() => { try { return localStorage.getItem(TEXT_KEY) ?? ""; } catch { return ""; } });
  const [look, setLook] = useState<StoryLook>("pictures");
  const [style, setStyle] = useState("classical");
  const [styles, setStyles] = useState<{ id: string; name: string; free: boolean }[]>(STORY_STYLES.filter((s) => s.free));
  const [prices, setPrices] = useState({ voice: 0, picture: 0 });
  const [voices, setVoices] = useState<Voice[] | null>(null), [voice, setVoice] = useState("");
  const [signedOut, setSignedOut] = useState(false);
  const [caps, setCaps] = useState(true);
  const [clips, setClips] = useState<File[]>([]), [song, setSong] = useState<File | null>(null);
  const [pop, setPop] = useState<ReactNode>(null), [voiceSheet, setVoiceSheet] = useState(false);
  const [prog, setProg] = useState<Prog>({ step: 0, pct: 0, detail: "" });
  const [pics, setPics] = useState<(Pic | null)[]>([]);
  const [done, setDone] = useState<{ url: string; secs: number; scenes: number; credits: string[] } | null>(null);
  const [error, setError] = useState("");
  const clipIn = useRef<HTMLInputElement>(null), songIn = useRef<HTMLInputElement>(null);
  const credits = useCredits().data;
  const balance = credits?.enabled ? credits.balance : null;

  // over the studio's page: its own parts hidden while these screens show (as the Beat Reel screens do)
  useLayoutEffect(() => {
    root.appendChild(host);
    return () => { host.remove(); };
  }, [root, host]);
  const on = view !== null;
  useLayoutEffect(() => {
    // (everything else of the studio off screen, studio.css .smxing: the editor that opens once the story is made and the
    // studio's work popup came up over these screens; its export shows here, in Making)
    root.classList.toggle("smxing", on);
    const html = document.documentElement.style;
    if (on) html.setProperty("overflow", "hidden", "important"); else html.removeProperty("overflow");
    return () => { root.classList.remove("smxing"); html.removeProperty("overflow"); };
  }, [root, on]);
  // in the editor: its Back and Leave (✕ → Leave presses #tbback → #fback) come back to the story's own screens. The studio's
  // Back reopened its old Clips step under /create/music, the old design (QA 2026-12-14)
  useEffect(() => {
    if (on) return;
    const stop = (e: Event) => {
      const t = e.target as Element | null;
      if (!t?.closest?.("#tbback, #fback")) return;
      e.preventDefault(); e.stopImmediatePropagation();
      setView(done ? "ready" : "look");
    };
    root.addEventListener("click", stop, true);
    return () => root.removeEventListener("click", stop, true);
  }, [root, on, done]);
  useEffect(() => { try { localStorage.setItem(TEXT_KEY, text); } catch { /* private mode */ } }, [text]);

  // the styles, prices and voices this person can use (signed out: none until signed in)
  useEffect(() => {
    void (async () => {
      try { const r = await fetch("/api/studio/story"); if (r.ok) { const j = await r.json(); if (Array.isArray(j.styles)) setStyles(j.styles); if (j.prices) setPrices(j.prices); } } catch { /* the free styles stay */ }
    })();
    void loadVoices();
  }, []);
  async function loadVoices() {
    const out = await needsSignIn().catch(() => false);
    setSignedOut(out);
    if (out) { setVoices([]); return; }
    let list: Voice[] = [];
    try { const r = await fetch("/api/studio/speak"); if (r.ok) list = ((await r.json()).voices ?? []) as Voice[]; } catch { /* below */ }
    if (!list.length) list = (await loadTts().catch(() => null))?.voices ?? [];
    setVoices(list);
    setVoice((v) => (v && list.some((x) => x.key === v) ? v : list[0]?.key ?? ""));
  }

  const sentences = sentencesOf(text), scenes = scenesOf(sentences.length);
  const styleRow = styles.find((s) => s.id === style), aiStyle = styleRow ? !styleRow.free : false;
  const cost = storyCost({ scenes, voice: prices.voice, picture: prices.picture, aiStyle, ownClips: clips.length > 0, look });
  const voiceRow = voices?.find((v) => v.key === voice);
  const S = () => (root as unknown as { __studio?: Studio }).__studio;

  // ---------------- making (the same work as before: auto.ts, now drawn here)
  async function make() {
    if (signedOut) {
      setPop(<MatchPop {...STORY_POPUPS.signIn} acts={[{ label: STORY_POPUPS.signIn.ok, gold: true, on: () => { setPop(null); signInHere(() => { void loadVoices().then(() => setSignedOut(false)); }); } }, { label: STORY_POPUPS.signIn.cancel, on: () => setPop(null) }]} close={() => setPop(null)} />);
      return;
    }
    if (!voice) { toast.info("Choose a narrator first."); setVoiceSheet(true); return; }
    if (balance !== null && cost.total > balance) {
      const p = STORY_POPUPS.credits(cost.total, balance);
      setPop(<MatchPop title={p.title} body={p.body} acts={[{ label: p.ok, gold: true, on: () => { router.push("/pricing"); } }, { label: p.cancel, on: () => setPop(null) }]} close={() => setPop(null)} />);
      return;
    }
    let st = S();
    for (let i = 0; !st && i < 60; i++) { await wait(250); st = S(); }   // (the studio may still be starting)
    if (!st) { toast.error("The studio could not start. Please open this page again."); return; }
    setError(""); setPics([]); setDone(null); setProg({ step: 0, pct: 1, detail: "" }); setView("making");
    const say = (step: number, pct: number, detail = "") => setProg({ step, pct: Math.round(Math.max(0, Math.min(100, pct))), detail });
    const found: string[] = [];
    try {
      let own = clips, per = 0, design: { per: number; cards: Card[]; palette: Palette } | null = null;
      if (look === "text") {
        say(0, 3, "Shubix AI designs each card");
        const j = await post<{ per: number; cards: Card[]; palette: Palette }>("/api/studio/story", { sentences, style, look: "text" }, "Shubix could not design the cards right now. Try again.");
        if (!Array.isArray(j.cards)) throw new Error("Shubix could not design the cards right now. Try again.");
        const { cardStill } = await import("@/components/studio/cards");
        setPics(j.cards.map((c) => ({ url: cardStill(c, j.palette) })));
        design = { per: j.per, cards: j.cards, palette: j.palette }; per = j.per; say(1, 12);
      } else if (!own.length) {
        const r = await findPictures(say, found); own = r.files; per = r.per;
      }
      root.querySelector<HTMLButtonElement>('#kind [data-k="music"]')?.click();
      // your own photos become short moving clips first (the same as Photos to Reel)
      if (own.some(isPhoto)) {
        const { photoClip, photosUnread } = await import("@/components/studio/steps"), out: File[] = [], bad: File[] = [];
        for (let i = 0; i < own.length; i++) { say(0, 2 + 20 * i / own.length, "Preparing your photos"); try { out.push(isPhoto(own[i]) ? await photoClip(own[i]) : own[i]); } catch { bad.push(own[i]); } }
        if (bad.length && !out.length) throw new Error(photosUnread(bad));
        if (bad.length) toast.error(photosUnread(bad));
        own = out;
      }
      const vStep = 1, base = look === "text" ? 12 : own === clips ? 25 : 30;
      const d = design;
      await st.storyRun(text, voice, song, own, (stage, p) => {
        if (stage === "voice") say(vStep, base + 15 * p, voiceRow?.label ?? "");
        else if (stage === "cards") say(2, base + 15 + 10 * p, "");
        else say(2, base + 25, "");
      }, per || undefined, { speakAll: (ss) => speakStory(ss, voice), ...(d ? { cards: (sc, dur, onP) => animateCards(d, sc, dur, onP, say) } : {}) });
      // captions off: the story's words stay off the pictures (Text & shapes has its words on the cards)
      if (look === "pictures" && !caps) { const c = root.querySelector<HTMLInputElement>("#caps"); if (c?.checked) { c.checked = false; c.dispatchEvent(new Event("change", { bubbles: true })); } }
      // the studio works through it: every part settled before the export
      const t0 = Date.now(); let quiet = 0;
      for (;;) {
        await wait(400); const w = st.work;
        const busy = w.pending > 0 || !w.songReady || w.speech || !w.shots || w.ai || w.dir;
        say(2, Math.min(68, Math.max(base + 25, 50 + (Date.now() - t0) / 1000)), look === "pictures" ? "Captions in" : "");
        quiet = busy ? 0 : quiet + 1;
        if (quiet >= 3) break;
        if (Date.now() - t0 > 10 * 60_000) throw new Error("This is taking too long. Try a shorter story.");
      }
      say(3, 70);
      const tick = setInterval(() => { const w = st.work; if (w.exporting) say(3, 70 + 30 * w.exportP, `${Math.round(w.exportP * 100)}%`); }, 300);
      let blob: Blob | null = null; try { blob = await st.autoExport(); } finally { clearInterval(tick); }
      if (!blob) throw new Error("The video could not be made on this device.");
      const url = URL.createObjectURL(blob);
      const secs = await new Promise<number>((ok) => { const v = document.createElement("video"); v.preload = "metadata"; v.onloadedmetadata = () => ok(v.duration || 0); v.onerror = () => ok(0); v.src = url; });
      say(4, 100);
      setDone({ url, secs, scenes, credits: found }); setView("ready");
      window.dispatchEvent(new Event("brs-credits"));
    } catch (e) {
      setView("look"); window.dispatchEvent(new Event("brs-credits"));
      const msg = safeMessage((e as Error)?.message, "Please try again.");
      setError(msg); toast.error(`${STORY_POPUPS.failed} ${msg}`);
    }
  }

  /** Pictures: Shubix plans the scenes, then finds (or makes) a picture for each; they come into the strip one by one */
  async function findPictures(say: (step: number, pct: number, detail?: string) => void, found: string[]) {
    say(0, 2, "Reading your story");
    const plan = await post<{ scenes: unknown[]; characters: unknown; per: number }>("/api/studio/story", { sentences, style }, "Shubix could not find pictures right now. Try again, or add your own photos.");
    const { photoClip } = await import("@/components/studio/steps"), n = plan.scenes.length, reelId = "story" + Date.now().toString(36), seen: string[] = [], out: File[] = [];
    const strip: (Pic | null)[] = Array.from({ length: n }, () => null); setPics([...strip]);
    for (let i = 0; i < n; i++) {
      say(0, 3 + 22 * i / n, `Scene ${i + 1} of ${n} · ${styleRow?.name ?? ""}`);
      let pic: { image: string; ref: string; credit: string } | null = null;
      try { pic = await post("/api/studio/story/picture", { scene: plan.scenes[i], style, characters: plan.characters, skip: seen, reelId, i }, "Shubix could not find pictures right now. Try again, or add your own photos."); }
      catch (e) { if (!out.length) throw e; }   // a scene without a picture keeps the one before it
      if (!pic) { strip[i] = strip[i - 1] ?? null; setPics([...strip]); out.push(out[out.length - 1]); continue; }
      if (pic.ref) seen.push(pic.ref);
      found.push(`Scene ${i + 1}: ${pic.credit}`);
      strip[i] = { url: pic.image, credit: pic.credit }; setPics([...strip]);
      const blob = await (await fetch(pic.image)).blob();
      out.push(await photoClip(new File([blob], `scene-${i + 1}.jpg`, { type: "image/jpeg" })));
    }
    return { files: out, per: plan.per };
  }
  /** Text & shapes: the cards as short videos, each as long as its scenes are spoken (known once the narration is made) */
  async function animateCards(d: { per: number; cards: Card[]; palette: Palette }, sc: { a: number; b: number }[], dur: number, onP: (p: number) => void, say: (step: number, pct: number, detail?: string) => void) {
    const { cardClip } = await import("@/components/studio/cards"), at = (j: number) => (j ? (sc[j - 1].b + sc[j].a) / 2 : 0), out: File[] = [], per = d.per || 1;
    for (let g = 0; g < d.cards.length; g++) {
      const first = g * per, last = Math.min(sc.length, first + per) - 1; if (first > last) break;
      const start = at(first), end = last < sc.length - 1 ? at(last + 1) : dur, secs = end - start + (last === sc.length - 1 ? 3 : 1);
      say(2, 27 + 25 * g / d.cards.length, `Card ${g + 1} of ${d.cards.length}`);
      out.push(await cardClip(d.cards[g], d.palette, secs, start, `card-${g + 1}`)); onP((g + 1) / d.cards.length);
    }
    return out;
  }

  // ---------------- screens
  const back = () => {
    if (view === "write") { setView("start"); return; }
    if (view === "start") { if (history.length > 1) history.back(); else router.push("/"); return; }
    if (view === "look") setView(window.matchMedia("(min-width: 1024px)").matches ? "start" : "write");
  };
  const tooLong = sentences.length > STORY_MAX_SCENES;
  const sceneTag = <span className={X.BADGE}>{scenes === 1 ? "1 scene" : `${scenes} scenes`}</span>;
  const writeBox = (
    <div className="grid gap-2">
      <div className="flex items-center gap-2"><b className="flex-1 text-[15px] font-extrabold">Your story</b>{sceneTag}</div>
      <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, STORY_MAX_LETTERS))} rows={10} maxLength={STORY_MAX_LETTERS} aria-label="Your story"
        placeholder="Write your story… Each sentence becomes a scene: a picture, the narration and the captions."
        className="min-h-[220px] w-full resize-y rounded-2xl border border-[var(--bx-line2)] bg-[var(--bx-card)] p-3.5 text-[14px] leading-[1.55] text-[var(--bx-fg)] outline-none focus:border-[var(--bx-gold)]" />
      <div className="flex flex-wrap items-center gap-1.5 text-[12px]"><span className="text-[var(--bx-dim)]">Try one:</span>
        {STORY_EXAMPLES.map(([n, t]) => <button key={n} type="button" className={X.CHIP(false)} onClick={() => setText(t)}>{n}</button>)}</div>
      {tooLong ? <p className={X.MATCH_WARN}>{STORY_POPUPS.tooLong(sentences.length, scenes)}</p> : <p className={X.MUTED_SM}>Up to {STORY_MAX_SCENES} scenes ({STORY_MAX_LETTERS} letters). Short sentences make lively Reels.</p>}
    </div>
  );
  const canNext = text.trim().length >= 10 && sentences.length > 0;
  const nextBtn = <button type="button" className={X.BTN(canNext ? "gold" : "off", "lg")} disabled={!canNext} onClick={() => setView("look")}>{canNext ? "Next: look and voice" : "Write a few sentences first"}</button>;

  const startScreen = (
    <Screen title={STORY_START.title} onBack={back} step={null}
      side={<><p className={X.EYEBROW}>Your story</p>{writeBox}<span className={X.GROW} /><div className={X.SIDEBTN}>{nextBtn}<p className={X.UNDER}>{scenes ? `${scenes} scenes · up to ${STORY_MAX_SCENES}` : STORY_START.under}</p></div></>}
      foot={<><button type="button" className={X.BTN("gold", "lg")} onClick={() => setView("write")}>{STORY_START.button}</button><p className={X.UNDER}>{STORY_START.under}</p></>}>
      <div className={X.START}>
        <div className={X.HERO} aria-hidden="true">
          <div className={X.SIDE_REEL(false)}><i className={X.SCENE.s1} /></div>
          <div className={X.SIDE_REEL(true)}><i className={X.SCENE.s2} /></div>
          <div className={X.RING}><div className={X.RING_REEL}><i className={X.SCENE.s3} /><CapWords words={["the", "thirsty", "crow"]} /></div></div>
        </div>
        <div className={X.START_T}>
          <p className={X.EYEBROW + " max-lg:text-center"}>Story Maker</p>
          <h1 className={X.START_H1}>{STORY_START.h1}<br /><span className={X.GOLD}>{STORY_START.h1b}</span></h1>
          <ul className={X.CHECKS}>{STORY_START.checks.map((c) => <li key={c} className={X.CHECK}><span className={X.CHECK_MARK} aria-hidden="true">✓</span>{c}</li>)}</ul>
        </div>
      </div>
    </Screen>
  );

  const writeScreen = (
    <Screen title={STORY_START.title} heading="Your story" onBack={back} step={0} names={STORY_STEP_NAMES} foot={nextBtn}>
      <h2 className={X.H}>Your story</h2>
      <div className="lg:max-w-[760px]">{writeBox}</div>
    </Screen>
  );

  const row = (icon: string, [t, s]: readonly [string, string], right: ReactNode, opts: { credits?: boolean; optional?: boolean; first?: boolean } = {}) => (
    <div className={`flex items-center gap-2.5 py-2.5 ${opts.first ? "" : "border-t border-[var(--bx-line)]"}`}>
      <span className="grid size-8 flex-none place-items-center rounded-[10px] bg-[rgba(var(--bx-gold-rgb),.16)] text-[14px] font-extrabold text-[var(--bx-gold)]" aria-hidden="true">{icon}</span>
      <div className="grid min-w-0 flex-1"><b className="text-[13px]">{t}{opts.optional && <span className="font-medium text-[var(--bx-dim)]"> optional</span>}{opts.credits && <span className="ml-1.5 rounded-[5px] bg-[rgba(185,166,255,.2)] px-1.5 py-px align-[1px] text-[9.5px] font-extrabold text-[#b9a6ff]">Credits</span>}</b><small className="truncate text-[11px] text-[var(--bx-muted)]">{s}</small></div>
      {right}
    </div>
  );
  const lookCard = (k: StoryLook) => (
    <button key={k} type="button" role="radio" aria-checked={look === k} onClick={() => { setLook(k); if (k === "text") setClips([]); }}
      className={`grid gap-1.5 rounded-[14px]! border-[1.5px]! p-2! text-left ${look === k ? "border-[var(--bx-gold)]! bg-[rgba(var(--bx-gold-rgb),.08)]!" : "border-[var(--bx-line2)]!"}`}>
      <span className="relative isolate h-16 overflow-hidden rounded-[10px]">{k === "pictures" ? <i className={X.SCENE.s3} /> : <CardArt small />}</span>
      <b className="text-[12.5px]">{STORY_LOOKS[k][0]}</b><small className="text-[10.5px] leading-[1.3] text-[var(--bx-muted)]">{STORY_LOOKS[k][1]}</small>
    </button>
  );
  const styleGrid = (
    <div className="grid grid-cols-4 gap-1.5 pb-2.5 lg:grid-cols-7" role="radiogroup" aria-label="Picture style">
      {STORY_STYLES.map((s, i) => {
        const can = styles.some((x) => x.id === s.id), onIt = style === s.id;
        return (
          <button key={s.id} type="button" role="radio" aria-checked={onIt} disabled={clips.length > 0}
            onClick={() => { if (can) { setStyle(s.id); return; } const p = STORY_POPUPS.locked(s.name); setPop(<MatchPop title={p.title} body={p.body} acts={[{ label: p.ok, gold: true, on: () => { router.push("/pricing"); } }, { label: p.cancel, on: () => setPop(null) }]} close={() => setPop(null)} />); }}
            className={`grid gap-1 text-center text-[10.5px] font-bold ${can ? "" : "opacity-55"} disabled:opacity-40`}>
            <span className={`relative isolate aspect-square overflow-hidden rounded-[10px] border-[1.5px] ${onIt ? "border-[var(--bx-gold)] shadow-[0_0_0_2px_rgba(var(--bx-gold-rgb),.35)]" : "border-transparent"}`}>
              <i className={SCENES[i % 3]} />
              {!s.free && <span className="absolute right-1 top-1 rounded-[5px] bg-[var(--bx-gold)] px-1 text-[9px] font-extrabold text-[var(--bx-on-gold)]">{can ? "AI" : "Pro"}</span>}
            </span>{s.name}
          </button>
        );
      })}
    </div>
  );
  const optionsPanel = (
    <div className="grid rounded-2xl border border-[var(--bx-line)] bg-[var(--bx-card)] px-3.5 lg:px-[18px]">
      <div className="flex items-baseline gap-2 pt-2.5 pb-2"><b className="flex-1 text-[15px] font-extrabold">How it looks</b><small className="text-[11px] text-[var(--bx-dim)]">Change any of it later</small></div>
      <div className="grid grid-cols-2 gap-2 pb-2.5" role="radiogroup" aria-label="How the story looks">{lookCard("pictures")}{lookCard("text")}</div>
      {look === "pictures" && <>{row("▦", STORY_OPTIONS.style, null, { credits: aiStyle && !clips.length })}{styleGrid}</>}
      {row("🎙", [STORY_OPTIONS.narrator[0], voiceRow ? `${voiceRow.label} · ${voiceGroup(voiceRow)}` : signedOut ? "Sign in to choose a voice" : voices ? "No voices right now" : "Loading the voices…"] as const,
        <button type="button" className={X.CHIP(false)} disabled={!voices?.length} onClick={() => setVoiceSheet(true)}>Change</button>, { credits: true })}
      {look === "pictures" && row("Aa", STORY_OPTIONS.captions, <button type="button" role="switch" aria-checked={caps} aria-label="Captions" className={X.SWITCH(caps)} onClick={() => setCaps((c) => !c)} />)}
      {look === "pictures" && row("▶", [STORY_OPTIONS.clips[0], clips.length ? `${clips.length} ${clips.length > 1 ? "files" : "file"} · ${clips.map((f) => f.name).slice(0, 2).join(", ")}${clips.length > 2 ? "…" : ""}` : STORY_OPTIONS.clips[1]] as const,
        clips.length ? <button type="button" className={X.CHIP(false)} onClick={() => setClips([])}>Remove</button> : <button type="button" className={X.CHIP(false)} onClick={() => clipIn.current?.click()}>+ Add</button>, { optional: true })}
      {row("♪", [STORY_OPTIONS.song[0], song ? song.name : STORY_OPTIONS.song[1]] as const,
        song ? <button type="button" className={X.CHIP(false)} onClick={() => setSong(null)}>Remove</button> : <button type="button" className={X.CHIP(false)} onClick={() => songIn.current?.click()}>+ Add</button>, { optional: true })}
    </div>
  );
  const first = sentences[0] ?? "";
  const preview = (
    <div className="grid flex-none justify-items-center gap-2 max-lg:hidden">
      <div className={X.REFREEL + " isolate w-[260px]"}>{look === "text" ? <CardArt words={first} /> : <><i className={X.SCENE.s3} />{caps && <CapWords words={first.split(/\s+/).slice(0, 6)} />}</>}<span className="absolute left-2 top-2 z-3 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-extrabold text-white">Scene 1 of {Math.max(1, scenes)}</span></div>
      <button type="button" className={X.CHIP(false)} onClick={() => setView("start")}>✎ Your story</button>
    </div>
  );
  const costLine = storyCostLine(cost, scenes);
  const makeBtn = <button type="button" className={X.BTN("gold", "lg")} onClick={() => void make()}>✦ Make the story Reel</button>;
  const under = `${scenes} scenes${costLine ? ` · ${cost.total} credits` : ""}${balance !== null && cost.total ? ` · you have ${balance}` : ""}`;
  const lookScreen = (
    <Screen title={STORY_START.title} heading="Look and voice" onBack={back} step={1} names={STORY_STEP_NAMES}
      side={<><p className={X.EYEBROW}>Your story Reel</p><AiStrip title={`${scenes} scenes, ${look === "text" ? "Text & shapes" : clips.length ? "your own clips" : `${styleRow?.name ?? ""} pictures`}`} sub={`${voiceRow ? `Narrated by ${voiceRow.label}` : "Choose a narrator"}${look === "pictures" && caps ? " · captions in" : ""}${song ? " · your song under it" : ""}`} />
        {costLine && <p className={X.MUTED_SM}>{costLine}</p>}<span className={X.GROW} /><div className={X.SIDEBTN}>{makeBtn}<p className={X.UNDER}>{under}</p></div></>}
      foot={<>{makeBtn}<p className={X.UNDER}>{under}</p></>}>
      <h2 className={X.H}>Look and voice</h2>
      <div className="flex gap-10 max-lg:flex-col max-lg:gap-3">
        {preview}
        <div className="grid min-w-0 flex-1 content-start gap-3 lg:max-w-[640px]">
          {error && <p className={X.MATCH_WARN}>{STORY_POPUPS.failed} {error}</p>}
          {optionsPanel}
          {costLine && <p className={X.MUTED_SM + " lg:hidden"}>{costLine}</p>}
        </div>
      </div>
    </Screen>
  );

  const steps = STORY_MAKING_STEPS[look];
  const [tip, setTip] = useState(0);
  useEffect(() => { if (view !== "making") return; const t = setInterval(() => setTip((n) => (n + 1) % STORY_TIPS.length), 4500); return () => clearInterval(t); }, [view]);
  const tips = (
    <div className={X.TIPS}><p className={X.EYEBROW}>While you wait</p>
      <div className={X.TIP} key={tip}><b>{STORY_TIPS[tip][0]}</b> {STORY_TIPS[tip][1]}</div>
      <div className={X.TIP_DOTS} aria-hidden="true">{STORY_TIPS.map((_, i) => <i key={i} className={X.TIP_DOT(i === tip)} />)}</div>
    </div>
  );
  const strip = pics.length > 0 && (
    <div className="flex gap-1.5">
      {pics.map((p, i) => <span key={i} className={`relative aspect-[9/16] flex-1 overflow-hidden rounded-[7px] bg-cover bg-center ${p ? "" : "border border-dashed border-[var(--bx-line2)] bg-[var(--bx-soft)]"}`} style={p ? { backgroundImage: `url("${p.url}")` } : undefined} title={p?.credit}>
        <b className="absolute left-0.5 top-0.5 rounded bg-black/55 px-1 text-[9px] font-extrabold text-white">{i + 1}</b></span>)}
    </div>
  );
  const cancel = async () => {
    const ok = await confirmAction({ title: "Stop making your story?", body: "Your story stays as you wrote it. Credits already used for the narration or AI pictures do not come back.", ok: "Stop", cancel: "Keep making", keep: true });
    if (ok) location.reload();   // (the studio under it starts fresh; the story stays: it is kept in this browser)
  };
  const poster = pics.filter(Boolean).slice(-1)[0];
  const makingScreen = (
    <Screen title="Making your story" onBack={() => void cancel()} back="✕" step={2} names={STORY_STEP_NAMES} side={tips}
      foot={<button type="button" className={X.BTN("ghost", "lg")} onClick={() => void cancel()}>Cancel</button>}>
      <div className={X.MK_HEAD}>
        <div className={X.MK_RING} style={{ "--p": prog.pct } as CSSProperties}>
          <div className={X.MK_IN}>{poster ? <i className="absolute inset-0 z-0 bg-cover bg-center opacity-80" style={{ backgroundImage: `url("${poster.url}")` }} /> : <i className={X.MK_SCENE} />}<i className={X.MK_SCAN} /><b className={X.MK_PCT}>{prog.pct}%</b></div>
        </div>
        <div><p className={X.EYEBROW}>Shubix Studio</p><h2 className={X.MK_H}>Making your story</h2><p className={X.MUTED}>{look === "text" ? "Words that move." : "Scene by scene."}</p></div>
      </div>
      <ol className={X.STAGES} aria-label="Steps">
        <li className={X.STAGE("ok")}><span className={X.STAGE_MK("ok")} aria-hidden="true">✓</span>Reading your story · {scenes} scenes</li>
        {steps.map(([id, words], i) => {
          const skip = look === "pictures" && id === "pics" && clips.length > 0;
          const st = skip || i < prog.step ? "ok" : i === prog.step ? "now" : "wt";
          return (
            <li key={id} className={X.STAGE(st)}>
              <span className={X.STAGE_MK(st)} aria-hidden="true">{st === "ok" ? "✓" : ""}</span>
              {st === "now" ? <div className={X.STNOW}><b>{words}</b>{prog.detail && <small className={X.STNOW_SMALL}>{prog.detail}</small>}{(id === "pics" || id === "plan" || id === "cards") && strip}</div> : skip ? "Your own clips and photos" : words}
            </li>
          );
        })}
      </ol>
      <div className={X.PHONE}>{tips}</div>
      <p className={X.MK_NOTE}>Keep this tab open. Narration and video are made on this device.</p>
      <div className={X.DESK}><div className={X.MK_ACTS(true)}><button type="button" className={X.BTN("ghost", "lg")} onClick={() => void cancel()}>Cancel</button></div></div>
    </Screen>
  );

  const made = done && (
    <div className="grid gap-2 rounded-[14px] border border-[rgba(var(--bx-gold-rgb),.35)] bg-[rgba(var(--bx-gold-rgb),.08)] p-3">
      <div className="flex items-center gap-2"><b className="flex-1 text-[14px] font-extrabold">What Shubix made</b><span className="rounded-lg bg-[rgba(46,230,176,.16)] px-2 py-0.5 text-[12px] font-extrabold text-[#2ee6b0]">{done.scenes} scenes · {Math.floor(done.secs / 60)}:{String(Math.round(done.secs % 60)).padStart(2, "0")}</span></div>
      {strip}
      <p className={X.MUTED_SM}>{[voiceRow && `Narrated by ${voiceRow.label}`, look === "text" ? "Text & shapes" : clips.length ? "your own clips" : `${styleRow?.name ?? ""} pictures`, look === "pictures" && caps && "captions in", song && "your song under it"].filter(Boolean).join(" · ")}</p>
      {done.credits.length > 0 && <details className="text-[11.5px] text-[var(--bx-muted)]"><summary className={X.LINK + " text-[11.5px]!"}>Picture credits</summary><ol className="m-0 mt-1 grid gap-0.5 pl-4">{done.credits.map((c) => <li key={c}>{c}</li>)}</ol></details>}
    </div>
  );
  const readyActs = (
    <div className="grid gap-2 lg:grid-cols-3">
      <button type="button" className={X.BTN("gold", "lg")} onClick={() => {
        // the export screen as for every Reel (Format, quality, then save): the studio's own Export, over its editor; "‹ Your story
        // Reel" comes back here. It saved the file at once before, with no export screen (QA 2026-12-14)
        setView(null);
        setTimeout(() => { const b = root.querySelector<HTMLButtonElement>("#topexport"); if (b && !b.disabled) b.click(); else S()?.saveLast(); }, 120);
      }}>Export</button>
      <button type="button" className={X.BTN("ghost", "lg")} onClick={() => setView(null)}>✎ Edit</button>
      <button type="button" className={X.BTN("ghost", "lg")} onClick={() => location.reload()}>Make another</button>
    </div>
  );
  const readyScreen = done && (
    <Screen title="Your Reel is ready" heading="Your Reel is ready" onBack={() => setView("look")} back="✕" step={3} names={STORY_STEP_NAMES}
      foot={<>{readyActs}<p className={X.UNDER}>Editing opens it in the editor · <a className={X.LINK} href="/contact?topic=reels&amp;message=Report%20this%20AI%20content%3A%20">Report this AI content</a></p></>}>
      <div className="flex items-center gap-14 max-lg:flex-col max-lg:gap-3 lg:px-10">
        <div className={X.REFREEL + " w-[200px] flex-none lg:w-[290px]"}><video src={done.url} controls autoPlay loop playsInline className="size-full bg-black object-contain" /></div>
        <div className="grid w-full max-w-[520px] gap-3">
          <span className={X.BADGE + " justify-self-start"}>✦ Made by Shubix AI</span>
          <h2 className={X.MK_H + " max-lg:hidden"}>Your Reel is ready</h2>
          {made}
          <div className="max-lg:hidden">{readyActs}<p className={X.MUTED_SM + " mt-2"}>Editing opens it in the editor. · <a className={X.LINK} href="/contact?topic=reels&amp;message=Report%20this%20AI%20content%3A%20">Report this AI content</a></p></div>
        </div>
      </div>
    </Screen>
  );

  const groups = [...new Set((voices ?? []).map(voiceGroup))];
  const [group, setGroup] = useState("");
  const shownGroup = group && groups.includes(group) ? group : voiceRow ? voiceGroup(voiceRow) : groups[0] ?? "";
  const voicePicker = voiceSheet && (
    <>
      <div className={X.POP_SCRIM} onClick={() => setVoiceSheet(false)} aria-hidden="true" />
      <section role="dialog" aria-modal="true" aria-label="Narrator" className={X.POP}>
        <span className={X.GRAB + " lg:hidden"} aria-hidden="true" />
        <b className="text-[18px] font-extrabold">Narrator</b>
        <p className={X.MUTED}>Indian voices speak Hindi, Marathi and English well; the others speak any language.</p>
        {groups.length > 1 && <div className="flex flex-wrap gap-1.5">{groups.map((g) => <button key={g} type="button" className={X.CHIP(g === shownGroup)} onClick={() => setGroup(g)}>{g}</button>)}</div>}
        <div className="grid max-h-[46dvh] gap-0.5 overflow-y-auto" role="radiogroup" aria-label="Voices">
          {(voices ?? []).filter((v) => voiceGroup(v) === shownGroup).map((v) => (
            <button key={v.key} type="button" role="radio" aria-checked={v.key === voice} onClick={() => setVoice(v.key)}
              className={`flex items-center gap-2.5 rounded-[11px] px-2.5 py-2 text-left text-[13px] ${v.key === voice ? "bg-[rgba(var(--bx-gold-rgb),.14)]" : ""}`}>
              <span className={`size-[18px] flex-none rounded-full ${v.key === voice ? "border-[5px] border-[var(--bx-gold)]" : "border-[1.5px] border-[var(--bx-line2)]"}`} aria-hidden="true" />
              <span className="grid"><b>{v.label}</b>{v.gender && <small className="text-[11px] text-[var(--bx-muted)]">{v.gender === "female" ? "Female" : v.gender === "male" ? "Male" : v.gender}</small>}</span>
            </button>))}
        </div>
        <div className="mt-1 grid gap-2"><button type="button" className={X.BTN("gold", "lg")} onClick={() => setVoiceSheet(false)}>Use this voice</button></div>
      </section>
    </>
  );

  if (!on) return createPortal(<button type="button" className={"fixed bottom-[calc(16px+env(safe-area-inset-bottom))] left-4 z-[60] " + X.BTN("ghost", "sm") + " bg-[var(--bx-sheet,#16131f)]! shadow-lg"} onClick={() => setView("ready")}>‹ Your story Reel</button>, host);
  return createPortal(
    <div className={X.ROOT}>
      <div className={X.AURORA} aria-hidden="true">{X.GLOWS.map((g, i) => <i key={i} className={g} />)}</div>
      {view === "start" ? startScreen : view === "write" ? writeScreen : view === "look" ? lookScreen : view === "making" ? makingScreen : readyScreen || lookScreen}
      <input ref={clipIn} type="file" hidden multiple accept="video/*,image/*,.mov,.mp4,.m4v,.jpg,.jpeg,.png,.webp,.heic,.heif"
        onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) setClips(f); }} />
      <input ref={songIn} type="file" hidden accept="audio/*,video/*,.mp3,.m4a,.aac,.wav"
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) setSong(f); }} />
      {pop}{voicePicker}
    </div>,
    host,
  );
}

/** captions as the Reel shows them (the board's word by word, its key word in gold) */
function CapWords({ words }: { words: string[] }) {
  const key = words.reduce((k, w, i) => (w.length > (words[k]?.length ?? 0) ? i : k), 0);
  return (
    <div className="absolute inset-x-2 bottom-[18%] z-3 flex flex-wrap justify-center gap-1" aria-hidden="true">
      {words.map((w, i) => <span key={i} className={`font-[family-name:var(--font-display)] text-[14px] font-black uppercase leading-[1.1] ${i === key ? "rounded-[5px] bg-[var(--bx-gold)] px-1 text-[#0a0910]" : "text-white [text-shadow:0_2px_0_rgba(0,0,0,.6)]"}`}>{w.replace(/[.,!?।]/g, "")}</span>)}
    </div>
  );
}
/** a Text & shapes card (the board's: big words, a ring, a line) */
function CardArt({ words = "", small = false }: { words?: string; small?: boolean }) {
  const w = words.split(/\s+/).filter(Boolean).slice(0, 4);
  return (
    <span className="absolute inset-0 z-0 grid place-items-center bg-[linear-gradient(160deg,#3b2470,#10394d)]" aria-hidden="true">
      <i className={`px-3 text-center font-[family-name:var(--font-display)] font-black uppercase not-italic leading-[1.05] text-white ${small ? "text-[18px]" : "text-[22px]"}`}>{small ? "Big" : w.length ? w.map((x, i) => <span key={i} className={i === 1 ? "text-[var(--bx-gold)]" : ""}>{x.replace(/[.,!?।]/g, "")} </span>) : "Your story"}</i>
      <em className={`absolute rounded-full border-[#2ee6b0] ${small ? "right-3.5 top-2.5 size-[22px] border-[3px]" : "right-[18px] top-[22%] size-[34px] border-4"}`} />
      <u className={`absolute rounded-[3px] bg-[var(--bx-gold)] ${small ? "bottom-3 left-3.5 h-[5px] w-10" : "bottom-[26%] left-[18px] h-1.5 w-[60px]"}`} />
    </span>
  );
}
