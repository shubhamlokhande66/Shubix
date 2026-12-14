"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { KindStory } from "@/components/molecules/KindStory";
import { AiStrip, MatchPop, Screen, TALK_NAMES } from "@/components/beat/BeatSync";
import * as X from "@/components/beat/bx";
import { TALK_OPTIONS, TALK_POPUPS, TALK_START, TALK_WAYS } from "@shubix/core/lib/talk-style";
import { toast } from "@/lib/toast";
import { signInHere } from "@/lib/returnTo";
import { cutClip, fmt, keepForStudio, keepTalkPrefs, PART_SECONDS, probe, voiceParts } from "@/lib/clips/media";

/**
 * Vlog / Talking video (also Clips from a Video): one entry for talking videos. Up to 3 minutes of talking (one video,
 * or several clips): one Reel, made at once in the Talking Reel studio (pauses cut, captions, music). A longer video: its
 * best moments, each a Reel (below). A video of 45 s to 3 minutes can go either way.
 *
 * Clips from a Video (like Opus Clip): one long video (a podcast, a talk, a vlog, a class) in, its best moments out as
 * Reels. The voice is read on this phone part by part and transcribed (/api/studio/transcribe); Shubix finds the moments
 * that stand on their own (/api/studio/moments: a score, a title and a hook each). Every moment plays right here; "Make
 * Reel" cuts it out on the phone and opens it in the Talking Reel studio (pauses cut, captions, music, face framing);
 * "Download" saves the cut clip. The long video is never uploaded.
 */

type Word = { text: string; start: number; end: number };
type Moment = { start: number; end: number; text: string; score: number; title: string; hook: string; reason: string };
type Length = "short" | "medium" | "long";
type Stage = { label: string; pct: number } | null;

const LENGTHS: { value: Length; label: string }[] = [{ value: "short", label: "15–35 s" }, { value: "medium", label: "30–60 s" }, { value: "long", label: "55–90 s" }];
/** AI dub: the talk said again in another language by an AI voice (the studio's own list) */
const DUBS = [["", "Off"], ["hi", "Hindi"], ["mr", "Marathi"], ["en", "English"], ["hinglish", "Hinglish"], ["gu", "Gujarati"], ["bn", "Bengali"], ["ta", "Tamil"], ["te", "Telugu"], ["pa", "Punjabi"]] as const;
const LANGS = [["", "Auto"], ["en", "English"], ["hi", "Hindi"], ["mr", "Marathi"], ["gu", "Gujarati"], ["ta", "Tamil"], ["te", "Telugu"], ["bn", "Bengali"]] as const;
const MAX_MINUTES = 120, ONE_REEL_MAX = 180;   // one Reel: up to 3 minutes of talking (its captions are read in one part)
type Way = "one" | "many";

async function api<T>(url: string, init: RequestInit, signal: AbortSignal): Promise<T> {
  for (let n = 1; ; n++) {
    let r: Response | null = null;
    try { r = await fetch(url, { ...init, signal }); } catch (e) { if ((e as Error).name === "AbortError") throw e; }
    if (r && (r.ok || !(r.status === 408 || r.status === 429 || r.status >= 500) || n >= 3)) {
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j?.error?.message || `Something went wrong (${r.status}). Please try again.`), { status: r.status, code: j?.error?.code });
      return j as T;
    }
    if (!r && n >= 3) throw new Error("No connection. Check your internet and try again.");
    await new Promise((ok) => setTimeout(ok, 1500 * n));
  }
}

const isVideo = (f: File) => f.type.startsWith("video/") || /\.(mp4|mov|m4v|webm|mkv)$/i.test(f.name);
const scoreTone = (s: number) => (s >= 80 ? "text-emerald-400" : s >= 60 ? "text-[var(--bx-gold)]" : "text-[var(--bx-muted)]");

export function ClipsFinder() {
  const router = useRouter();
  const [files, setFiles] = useState<File[]>([]);
  const file = files[0] ?? null;
  const [meta, setMeta] = useState<{ duration: number; audio: boolean } | null>(null);
  const [way, setWay] = useState<Way>("one");
  const [length, setLength] = useState<Length>("medium");
  const [count, setCount] = useState(6);
  const [lang, setLang] = useState("");
  // the Reel's settings, chosen here before it is made (the studio does them by itself): captions on, no pictures, no dub
  const [caps, setCaps] = useState(true), [broll, setBroll] = useState(false), [dub, setDub] = useState(""), [dubVoice, setDubVoice] = useState("");
  const [aiCaps, setAiCaps] = useState(true), [script, setScript] = useState(""), [scriptOpen, setScriptOpen] = useState(false);
  const keepPrefs = () => keepTalkPrefs({ captions: caps, lang, broll, dub, dubVoice, aiCaps, script: script.trim() });
  // the AI voices an AI dub can speak in (the studio's own list, /api/studio/speak): read once a dub is chosen
  // (asked here, not by the studio's quick 5 s check: a sleeping server takes longer to answer the first time, qa 2026-12-03)
  type Voice = { key: string; label: string; gender?: string };
  const [voices, setVoices] = useState<Voice[] | null>(null), [voicesErr, setVoicesErr] = useState(""), [voicesTry, setVoicesTry] = useState(0), [gender, setGender] = useState("");
  useEffect(() => {
    if (!dub || voices) return;
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 45_000);
    api<{ available?: boolean; voices?: Voice[] }>("/api/studio/speak", { credentials: "include" }, ctl.signal)
      .then((j) => { const v = j.available ? j.voices ?? [] : []; setVoices(v); setVoicesErr(v.length ? "" : "AI voices are not on right now: the studio uses its own."); setDubVoice((x) => x || v[0]?.key || ""); })
      .catch((e) => { if (ctl.signal.aborted && !(e as Error).message) return; setVoicesErr((e as { status?: number }).status === 401 ? "Sign in to choose a voice." : "The voices could not be loaded."); })
      .finally(() => clearTimeout(t));
    return () => { clearTimeout(t); ctl.abort(); };
  }, [dub, voices, voicesTry]);
  const shown = (voices ?? []).filter((v) => !gender || v.gender === gender);
  const voiceName = voices?.find((v) => v.key === dubVoice)?.label;
  const summary = [caps ? (aiCaps ? "Captions designed by Shubix AI" : "Captions on") : "No captions", caps && script.trim() ? "Your script" : "", (LANGS.find(([v]) => v === lang) ?? LANGS[0])[1] === "Auto" ? "Language: auto" : (LANGS.find(([v]) => v === lang) ?? LANGS[0])[1],
    broll ? "Pictures on" : "", dub ? `Dub: ${(DUBS.find(([v]) => v === dub) ?? DUBS[0])[1]}${voiceName ? `, ${voiceName}` : ""}` : ""].filter(Boolean).join(" · ");
  const [stage, setStage] = useState<Stage>(null);
  const [pop, setPop] = useState<"noVoice" | "tooLong" | "tooMany" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clips, setClips] = useState<Moment[] | null>(null);
  const [by, setBy] = useState<"ai" | "simple" | null>(null);
  const [busy, setBusy] = useState<number | null>(null);
  const [cutPct, setCutPct] = useState(0);
  const [playing, setPlaying] = useState<number | null>(null);
  const words = useRef<{ key: string; words: Word[] } | null>(null);
  const ac = useRef<AbortController | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const url = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => () => ac.current?.abort(), []);
  const key = file ? `${file.name}|${file.size}|${file.lastModified}` : "";

  async function pick(fs: File[]) {
    ac.current?.abort(); setClips(null); setError(null); setMeta(null); setBy(null); words.current = null; setFiles(fs);
    try {
      const all = await Promise.all(fs.map((f) => probe(f)));
      const m = { duration: all.reduce((a, x) => a + x.duration, 0), audio: all.some((x) => x.audio) };
      // up to 3 minutes: one Reel at once; longer: its best moments (one video only: several clips over 3 minutes are too
      // long for one Reel and are not one talk to cut into moments)
      // (the popups of board TV-Phone 2)
      if (!m.audio) setPop("noVoice");
      else if (fs.length > 1 && m.duration > ONE_REEL_MAX) setPop("tooMany");
      else if (m.duration > MAX_MINUTES * 60) setPop("tooLong");
      setWay(m.duration <= ONE_REEL_MAX ? "one" : "many");
      setMeta(m);
    } catch { setFiles([]); toast.error(TALK_POPUPS.unreadable); }
  }
  // one Reel of the whole talk: the clips go to the Talking Reel studio as they are, and it is made at once
  async function oneReel() {
    if (!files.length) return;
    setBusy(-1);
    try {
      await keepForStudio(files); keepPrefs();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the studio needs a full load (isolated page)
      location.assign("/create/talking?from=clips");
    } catch (e) { setError((e as Error).message || "The videos could not be handed to the studio. Please try again."); setBusy(null); }
  }
  const canOne = !!meta && meta.duration <= ONE_REEL_MAX, canMany = !!meta && files.length === 1 && meta.duration >= 45;

  async function find() {
    if (!file || !meta) return;
    ac.current?.abort();
    const ctl = new AbortController(); ac.current = ctl;
    setError(null); setClips(null);
    try {
      // 1. the words (once per video and language: changing the length or the number does not read it again)
      const wkey = `${key}|${lang}`;
      if (words.current?.key !== wkey) {
        const all: Word[] = [], parts = Math.max(1, Math.ceil(meta.duration / PART_SECONDS));
        let done = 0;
        setStage({ label: "Listening to the video…", pct: 2 });
        for await (const part of voiceParts(file, ctl.signal)) {
          const r = await api<{ words: Word[] }>(`/api/studio/transcribe?lang=${encodeURIComponent(lang)}`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: part.wav }, ctl.signal);
          for (const w of r.words ?? []) all.push({ text: w.text, start: +(w.start + part.from).toFixed(2), end: +(w.end + part.from).toFixed(2) });
          done++;
          setStage({ label: `Listening to the video… ${fmt(part.to)} of ${fmt(meta.duration)}`, pct: 2 + (done / parts) * 78 });
        }
        if (all.length < 20) throw new Error("Hardly any talking was found in this video. Clips are found from what people say.");
        words.current = { key: wkey, words: all };
      }
      // 2. the moments
      setStage({ label: "Shubix AI is finding the best moments…", pct: 85 });
      const r = await api<{ clips: Moment[]; by: "ai" | "simple"; charged: number }>("/api/studio/moments", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ words: words.current.words, duration: meta.duration, length, count, key }),
      }, ctl.signal);
      setStage(null); setClips(r.clips); setBy(r.by);
      if (!r.clips.length) setError("No moment of this length stands on its own. Try another length.");
    } catch (e) {
      setStage(null);
      if ((e as Error).name === "AbortError") return;
      const st = (e as { status?: number }).status;
      if (st === 401) return signInHere(() => void find());   // signed in, it goes on by itself
      setError(st === 402 || st === 403 ? (e as Error).message || "Clips from a Video is part of the Editor and Pro plans." : (e as Error).message);
    }
  }

  // a moment plays in the big video on a computer, in its own card on a phone (the big one is not shown there)
  const thumbs = useRef<(HTMLVideoElement | null)[]>([]);
  const playEl = (i: number) => (matchMedia("(min-width: 1024px)").matches ? video.current : thumbs.current[i] ?? null);
  function play(i: number) {
    if (playing !== null && playing !== i) playEl(playing)?.pause();
    const v = playEl(i), c = clips?.[i];
    if (!v || !c) return;
    if (playing === i && !v.paused) { v.pause(); setPlaying(null); return; }
    v.muted = false; v.currentTime = c.start; void v.play(); setPlaying(i);
    if (v === video.current) v.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }
  useEffect(() => {
    const v = playing === null ? null : playEl(playing);
    if (!v || playing === null || !clips) return;
    const end = clips[playing].end;
    const tick = () => { if (v.currentTime >= end) { v.pause(); setPlaying(null); } };
    v.addEventListener("timeupdate", tick);
    return () => v.removeEventListener("timeupdate", tick);
  }, [playing, clips]);

  async function use(i: number, how: "studio" | "download") {
    const c = clips?.[i];
    if (!file || !c || busy !== null) return;
    if (playing !== null) playEl(playing)?.pause(); setPlaying(null);
    setBusy(i); setCutPct(0);
    try {
      const out = await cutClip(file, c.start, c.end, (p) => setCutPct(Math.round(p * 100)));
      if (how === "download") {
        const a = document.createElement("a"); a.href = URL.createObjectURL(out); a.download = out.name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
        toast.success("Clip saved");
      } else {
        await keepForStudio(out); keepPrefs();
        // the studio is a full page load (its own isolated page); the clip waits for it in this browser
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the studio needs a full load (isolated page)
        location.assign("/create/talking?from=clips");
        return;
      }
    } catch (e) {
      setError((e as Error).message || "The clip could not be cut. Please try again.");
    }
    setBusy(null);
  }

  const another = () => { ac.current?.abort(); setFiles([]); setClips(null); setError(null); setStage(null); setPop(null); };
  const working = !!stage;
  const ready = !!(file && meta?.audio && !pop && (canOne || canMany));
  const input = useRef<HTMLInputElement>(null);
  // the page under these screens does not scroll (as Beat Reel's and Match a Reel's)
  useEffect(() => { const h = document.documentElement.style; h.setProperty("overflow", "hidden", "important"); return () => { h.removeProperty("overflow"); }; }, []);
  const [drag, setDrag] = useState(false);
  const browse = () => input.current?.click();
  const take = (all: File[]) => { const fs = all.filter(isVideo); if (fs.length) void pick(fs); else if (all.length) toast.error("That is not a video. Pick an MP4, MOV or WebM."); };
  const leave = () => (window.history.length > 1 ? router.back() : router.push("/"));
  const view = !files.length ? "start" : !meta ? "hear" : "reel";
  const many = ready && canMany && (way === "many" || !canOne);

  // the popups (board TV-Phone 2): no voice, too long, too many clips
  const popup = pop === "noVoice" ? <MatchPop {...TALK_POPUPS.noVoice} close={another} acts={[{ label: TALK_POPUPS.noVoice.ok, gold: true, on: () => { another(); browse(); } }, { label: TALK_POPUPS.noVoice.other, on: () => router.push("/create/music") }, { label: TALK_POPUPS.noVoice.cancel, on: another }]} />
    : pop === "tooLong" && meta ? (() => { const p = TALK_POPUPS.tooLong(Math.round(meta.duration / 60)); return <MatchPop {...p} close={another} acts={[{ label: p.ok, gold: true, on: () => { another(); browse(); } }, { label: p.cancel, on: another }]} />; })()
    : pop === "tooMany" && meta ? (() => { const p = TALK_POPUPS.tooMany(fmt(meta.duration)); return <MatchPop {...p} close={another} acts={[{ label: p.ok, gold: true, on: () => { another(); browse(); } }, { label: p.cancel, on: another }]} />; })()
    : null;

  // Your Reel's settings (board TV-Phone 3): all chosen here, before making
  const opt = (icon: string, [title, hint]: readonly [string, string], right: React.ReactNode, credits = false) => (
    <div className="flex items-center gap-2.5 border-t border-[var(--bx-line)] py-2.5 first:border-t-0">
      <span className="grid size-8 flex-none place-items-center rounded-[10px] bg-[rgba(var(--bx-gold-rgb),.16)] text-[14px] font-extrabold text-[var(--bx-gold)]" aria-hidden="true">{icon}</span>
      <div className="grid min-w-0 flex-1"><b className="text-[13px] font-bold">{title}{credits && <span className="ml-1.5 rounded-[5px] bg-[rgba(185,166,255,.2)] px-1.5 py-px align-[1px] text-[9.5px] font-extrabold text-[#B9A6FF]">Credits</span>}</b><small className="text-[11px] text-[var(--bx-muted)]">{hint}</small></div>
      {right}
    </div>
  );
  const sw = (on: boolean, set: (v: boolean) => void, label: string) => <button type="button" role="switch" aria-checked={on} aria-label={label} className={X.SWITCH(on)} disabled={working} onClick={() => set(!on)} />;
  const chips = (list: readonly (readonly [string, string])[], val: string, set: (v: string) => void, label: string) => (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1.5 pb-2.5 pl-[42px]">{list.map(([v, l]) => <button key={v} type="button" aria-pressed={val === v} disabled={working} className={X.CHIP(val === v)} onClick={() => set(v)}>{l}</button>)}</div>
  );
  const settings = (title = "Your Reel") => (
    <div className="grid rounded-[14px] border border-[var(--bx-line)] bg-[var(--bx-card)] px-3.5 lg:max-w-[760px]" aria-label="Your Reel's settings">
      <div className="flex items-baseline gap-2 pt-2.5 pb-0.5"><b className="flex-1 text-[15px] font-extrabold">{title}</b><small className="text-[11px] text-[var(--bx-muted)]">Change any of it later</small></div>
      {opt("Aa", TALK_OPTIONS.captions, sw(caps, setCaps, "Captions"))}
      {caps && opt("✦", TALK_OPTIONS.aiCaps, sw(aiCaps, setAiCaps, "Shubix AI designs the captions"), true)}
      {caps && opt("✎", TALK_OPTIONS.script, <button type="button" className={X.CHIP(!!script.trim())} disabled={working} onClick={() => setScriptOpen(true)}>{script.trim() ? "Edit" : "+ Add"}</button>)}
      {opt("🎙", TALK_OPTIONS.lang, null)}
      {chips(LANGS, lang, setLang, "Language you speak")}
      {opt("▦", TALK_OPTIONS.broll, sw(broll, setBroll, "Pictures for what you say"), true)}
      {opt("〜", TALK_OPTIONS.dub, null, !!dub)}
      {chips(DUBS, dub, (v) => { setDub(v); if (v) setVoiceOpen(true); }, "AI dub")}
      {dub && <div className="flex items-center gap-2 pb-2.5 pl-[42px] text-[12px]"><span className="text-[var(--bx-muted)]">Voice:</span><b className="truncate">{voiceName?.split(" · ")[0] ?? "Shubix picks one"}</b><button type="button" className={X.LINK + " text-[12px]!"} onClick={() => setVoiceOpen(true)}>Change</button></div>}
    </div>
  );
  const [voiceOpen, setVoiceOpen] = useState(false);
  const scriptSheet = scriptOpen && (
    <>
      <div className={X.POP_SCRIM} onClick={() => setScriptOpen(false)} aria-hidden="true" />
      <section role="dialog" aria-modal="true" aria-label="Your script" className={X.POP}>
        <span className={X.GRAB + " lg:hidden"} aria-hidden="true" />
        <b className="text-[18px] font-extrabold">Your script</b>
        <p className={X.MUTED}>Paste what you say. A rough script is fine: it only fixes the spelling of names, brands and numbers.</p>
        <textarea value={script} onChange={(e) => setScript(e.target.value)} maxLength={6000} rows={6} aria-label="Your script" autoFocus
          placeholder="Paste the words you say in the video, in the language you speak them"
          className="w-full resize-y rounded-[14px] border border-[var(--bx-line)] bg-[var(--bx-card)] p-3 text-[14px] text-[var(--bx-fg)] outline-none focus:border-[var(--bx-gold)]" />
        <button type="button" className={X.BTN("gold", "lg")} onClick={() => setScriptOpen(false)}>Done</button>
      </section>
    </>
  );
  const voiceSheet = voiceOpen && dub && (
    <>
      <div className={X.POP_SCRIM} onClick={() => setVoiceOpen(false)} aria-hidden="true" />
      <section role="dialog" aria-modal="true" aria-label="AI dub voice" className={X.POP}>
        <span className={X.GRAB + " lg:hidden"} aria-hidden="true" />
        <b className="text-[18px] font-extrabold">AI dub · {(DUBS.find(([v]) => v === dub) ?? DUBS[0])[1]}</b>
        <p className={X.MUTED}>Each sentence is said again where you said it.</p>
        {voices?.length ? (
          <>
            <div className="flex gap-1.5">{[["", "All"], ["female", "Female"], ["male", "Male"]].map(([g, l]) => <button key={g} type="button" aria-pressed={gender === g} className={X.CHIP(gender === g)} onClick={() => setGender(g)}>{l}</button>)}</div>
            <div role="radiogroup" aria-label="AI dub voice" className="grid max-h-[40vh] gap-0.5 overflow-y-auto">
              {shown.map((v) => { const [name, ...about] = v.label.split(" · "), on = dubVoice === v.key; return (
                <button key={v.key} type="button" role="radio" aria-checked={on} onClick={() => setDubVoice(v.key)}
                  className={"flex items-center gap-2.5 rounded-[11px] px-2.5 py-2 text-left text-[13px] " + (on ? "bg-[rgba(var(--bx-gold-rgb),.14)]" : "")}>
                  <span className={"size-[18px] flex-none rounded-full border-[1.5px] " + (on ? "border-[5px] border-[var(--bx-gold)]" : "border-[var(--bx-line2)]")} />
                  <span className="grid min-w-0"><b>{name}</b>{about.length > 0 && <small className="truncate text-[11px] text-[var(--bx-muted)]">{about.join(" · ")}</small>}</span>
                </button>); })}
            </div>
          </>
        ) : voicesErr ? (
          <p className={X.MUTED}>{voicesErr} {!voicesErr.startsWith("AI voices") && <button type="button" className={X.LINK} onClick={() => { setVoicesErr(""); setVoices(null); setVoicesTry((n) => n + 1); }}>Try again</button>}</p>
        ) : <p className={X.MUTED + " animate-pulse"}>Getting the voices…</p>}
        <button type="button" className={X.BTN("gold", "lg")} onClick={() => setVoiceOpen(false)}>Use this voice</button>
        <button type="button" className={X.BTN("ghost", "lg")} onClick={() => { setDub(""); setVoiceOpen(false); }}>No dub</button>
      </section>
    </>
  );

  const fileInput = <input ref={input} type="file" accept="video/*" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => { const all = [...(e.target.files ?? [])]; e.target.value = ""; take(all); }} />;

  // ---- Start (board TV-Phone 1, TV-Desk 1)
  const startScreen = (
    <Screen title={TALK_START.title} onBack={leave} step={null}
      foot={<><button type="button" className={X.BTN("gold", "lg")} onClick={browse}>{TALK_START.button}</button><p className={X.UNDER}>{TALK_START.under}</p></>}>
      <div className={X.START}>
        <div className={X.HERO} aria-hidden="true">
          <div className={X.RING}><div className={X.RING_REEL}><i className={X.SCENE.s2} /><span className={X.PERSON} />
            <span className="absolute inset-x-2 bottom-[22%] z-3 flex flex-wrap justify-center gap-1 text-[13px] font-black uppercase text-white [text-shadow:0_2px_0_rgba(0,0,0,.6)]"><span>this</span><span>one</span><span className="rounded-[5px] bg-[var(--bx-gold)] px-1 text-[var(--bx-on-gold)]">trick</span><span>saved</span><span>me</span></span>
          </div></div>
          {TALK_START.tags.map((t, i) => <span key={t} className={X.CHIP(true) + " absolute! " + ["left-[4%] top-[18%]", "right-[2%] top-[44%]", "left-[8%] bottom-[14%]"][i]}>{t}</span>)}
        </div>
        <div className={X.START_T}>
          <p className={X.EYEBROW + " max-lg:hidden"}>{TALK_START.eyebrow}</p>
          <h1 className={X.START_H1}>{TALK_START.h1[0]}<br /><span className={X.GOLD}>{TALK_START.h1[1]}</span></h1>
          <ul className={X.CHECKS}>{TALK_START.checks.map((t) => <li key={t} className={X.CHECK}><span className={X.CHECK_MARK}>✓</span>{t}</li>)}</ul>
          <button type="button" className={X.DROPREF(drag)} onClick={browse}
            onDragOver={(e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); setDrag(true); } }}
            onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); take([...e.dataTransfer.files]); }}>
            <span className={X.ADDIC}>+</span><b className={X.ADD_B}>{drag ? "Drop your video" : TALK_START.drop}</b><small className={X.ADD_SMALL}>or browse your computer</small><span className={X.TAG}>{TALK_START.dropTag}</span>
          </button>
          <p className={X.MUTED_SM + " max-lg:hidden"}>{TALK_START.under}</p>
        </div>
      </div>
    </Screen>
  );

  // ---- Hearing your video (board TV-Phone 2): its length and that someone talks
  const hearScreen = (
    <Screen title={TALK_START.title} heading="Your video" onBack={another} back="✕" step={0} names={TALK_NAMES}
      foot={<><button type="button" className={X.BTN("ghost", "lg")} onClick={another}>Cancel</button><p className={X.UNDER}>Nothing is uploaded: your original is exported at the end.</p></>}>
      <div className={X.MK_HEAD}>
        <div className={X.REFREEL + " w-[110px] lg:w-[150px]"}>{url ? <video src={url} muted playsInline autoPlay loop className="size-full object-cover" /> : <i className={X.SCENE.s2} />}<i className={X.MK_SCAN} /></div>
        <div><p className={X.EYEBROW}>Shubix Studio</p><h2 className={X.MK_H}>Hearing your video</h2><p className={X.MUTED}>{files.length > 1 ? `${files.length} clips` : file?.name.replace(/\.[^.]+$/, "")}</p></div>
      </div>
      <ol className={X.STAGES} aria-label="Steps">
        <li className={X.STAGE("now")}><span className={X.STAGE_MK("now")} aria-hidden="true" /><div className={X.STNOW}><b>Reading your video</b><small className={X.STNOW_SMALL}>Its length and its sound</small></div></li>
        <li className={X.STAGE("wt")}><span className={X.STAGE_MK("wt")} aria-hidden="true" /><span>Listening for your voice</span></li>
      </ol>
      <p className={X.MK_NOTE}>Nothing is uploaded: your original is exported at the end.</p>
    </Screen>
  );

  // ---- Your Reel (board TV-Phone 3 / 8 / 9, TV-Desk 2 / 5)
  const ways = canOne && canMany && (
    <div role="radiogroup" aria-label="What to make" className="grid grid-cols-2 gap-1 rounded-[14px] bg-[var(--bx-card)] p-1 lg:max-w-[380px]">
      {(["one", "many"] as const).map((w) => <button key={w} type="button" role="radio" aria-checked={way === w} disabled={working} onClick={() => setWay(w)}
        className={"rounded-[10px] px-1.5 py-2.5 text-[12.5px] font-bold " + (way === w ? "bg-[var(--bx-gold)] text-[var(--bx-on-gold)]" : "text-[var(--bx-muted)]")}>{TALK_WAYS[w]}</button>)}
    </div>
  );
  const vidCard = (
    <div className="grid flex-none justify-items-center gap-1.5 max-lg:hidden">
      <div className={X.REFREEL + " w-[230px]"}><video ref={video} src={url} controls playsInline preload="metadata" className="size-full bg-black object-contain" /></div>
      <button type="button" className={X.LINK + " text-[12px]!"} disabled={working || busy !== null} onClick={another}>Another video</button>
    </div>
  );
  const vidBar = (
    <div className="flex items-center gap-2.5 rounded-[14px] border border-[var(--bx-line)] bg-[var(--bx-card)] px-2.5 py-2 lg:hidden">
      <div className="relative aspect-[9/16] w-[44px] flex-none overflow-hidden rounded-[9px] bg-black shadow-[0_0_0_2px_rgba(var(--bx-gold-rgb),.6)]"><video src={url} muted playsInline preload="metadata" className="size-full object-cover" /></div>
      <div className="grid min-w-0 flex-1"><b className="truncate text-[13px]">{files.length > 1 ? `${files.length} clips` : file?.name} · {meta ? fmt(meta.duration) : ""}</b>
        <small className="text-[11px] text-[var(--bx-muted)]">{meta?.audio ? "Voice heard ✓" : ""} · <button type="button" className={X.LINK + " text-[11px]!"} disabled={working || busy !== null} onClick={another}>Another video</button></small></div>
    </div>
  );
  const makeBtn = <button type="button" className={X.BTN(busy === -1 ? "off" : "gold", "lg")} disabled={busy !== null} onClick={() => void oneReel()}>{busy === -1 ? "Opening the studio…" : "✦ Make the Reel"}</button>;
  const findBtn = <button type="button" className={X.BTN(working || busy !== null ? "off" : "gold", "lg")} disabled={working || busy !== null || !meta || meta.duration > MAX_MINUTES * 60} onClick={() => void find()}>{working ? "Finding the moments…" : clips ? "Find again" : "✦ Find the best moments"}</button>;
  const momentsPart = many && (
    <div className="grid gap-2.5 lg:max-w-[760px]">
      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]"><b className="mr-1">Length</b>{LENGTHS.map((l) => <button key={l.value} type="button" aria-pressed={length === l.value} disabled={working} className={X.CHIP(length === l.value)} onClick={() => setLength(l.value)}>{l.label}</button>)}</div>
      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]"><b className="mr-1">How many</b>{[3, 4, 5, 6, 8, 10].map((n) => <button key={n} type="button" aria-pressed={count === n} disabled={working} className={X.CHIP(count === n)} onClick={() => setCount(n)}>{n}</button>)}</div>
      {stage && <>
        <AiStrip title="Shubix AI is finding your best moments" sub={`${stage.label} · ${Math.round(stage.pct)}%`} />
        <div className="h-[74px] animate-pulse rounded-[14px] bg-[var(--bx-card)]" /><div className="h-[74px] animate-pulse rounded-[14px] bg-[var(--bx-card)] [animation-delay:.1s]" />
        <button type="button" className={X.BTN("ghost", "md")} onClick={() => { ac.current?.abort(); setStage(null); }}>Stop</button>
      </>}
      {error && <p className={X.MATCH_WARN}>{error}</p>}
      {clips && clips.length > 0 && <>
        <div className="flex items-baseline"><b className="flex-1 text-[15px] font-extrabold">{clips.length} moments found</b><small className="text-[11.5px] text-[var(--bx-muted)]">{by === "ai" ? "Picked by Shubix AI · best first" : "Quick picks · best first"}</small></div>
        {clips.map((c, i) => (
          <div key={`${c.start}-${c.end}`} className="grid grid-cols-[62px_1fr] gap-2.5 rounded-[14px] border border-[var(--bx-line)] bg-[var(--bx-card)] p-2">
            <button type="button" aria-label={playing === i ? "Pause" : "Play this moment"} onClick={() => play(i)} className="relative aspect-[9/16] overflow-hidden rounded-[9px] bg-black">
              <video ref={(el) => { thumbs.current[i] = el; }} src={`${url}#t=${c.start}`} muted playsInline preload="metadata" className="size-full object-cover" />
              <span className="absolute inset-0 grid place-items-center text-[18px] text-white [text-shadow:0_1px_4px_rgba(0,0,0,.7)]">{playing === i ? "❚❚" : "▶"}</span>
            </button>
            <div className="grid min-w-0 content-start gap-1">
              <b className="text-[13px] leading-snug">“{c.title}”</b>
              <small className="text-[11px] text-[var(--bx-muted)]">{fmt(c.start)}–{fmt(c.end)} · {Math.round(c.end - c.start)} s{c.hook && c.hook !== c.title ? ` · Hook: “${c.hook}”` : ""}</small>
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={"rounded-[6px] bg-[rgba(46,230,176,.14)] px-1.5 py-0.5 text-[10px] font-extrabold " + scoreTone(c.score)}>Hook {c.score}</span>
                <span className="flex-1" />
                {busy === i ? <small className="text-[11.5px] font-bold text-[var(--bx-gold)]">Cutting… {cutPct}%</small> : <>
                  <button type="button" className={X.CHIP(false)} disabled={busy !== null} onClick={() => void use(i, "download")}>Download</button>
                  <button type="button" className={X.CHIP(true)} disabled={busy !== null} onClick={() => void use(i, "studio")}>✦ Make</button>
                </>}
              </div>
            </div>
          </div>
        ))}
      </>}
      <p className={X.MUTED_SM}>Each Reel gets your settings: captions, language, pictures, dub.</p>
    </div>
  );
  const summaryStrip = <AiStrip title="Pauses cut, your face kept in frame" sub={summary || "Quiet music under your voice"} />;
  const reelScreen = ready && (
    <Screen title={TALK_START.title} heading="Your Reel" onBack={another} step={1} names={TALK_NAMES}
      side={<>{many ? <><p className={X.EYEBROW}>For each Reel</p>{settings("Your Reels")}</> : <><p className={X.EYEBROW}>{TALK_WAYS.one}</p>{summaryStrip}</>}<span className={X.GROW} /><div className={X.SIDEBTN}>{many ? findBtn : makeBtn}<p className={X.UNDER}>{many ? "Then make the ones you like, one by one" : "If it fails, no credits are used."}</p></div></>}
      foot={<>{many ? findBtn : makeBtn}<p className={X.UNDER}>{many ? "Then make the ones you like, one by one" : summary}</p></>}>
      <h2 className={X.H}>{many && clips?.length ? `${clips.length} moments found` : "Your Reel"}</h2>
      <div className="flex gap-6 max-lg:flex-col max-lg:gap-3">
        {vidCard}
        <div className="grid min-w-0 flex-1 content-start gap-3">
          {vidBar}
          {ways}
          {many ? <>{momentsPart}<div className="lg:hidden">{settings("Your Reels")}</div></> : settings()}
        </div>
      </div>
    </Screen>
  );

  return (
    <>
      <div className={X.ROOT}>
        <div className={X.AURORA} aria-hidden="true">{X.GLOWS.map((g, i) => <i key={i} className={g} />)}</div>
        {view === "start" ? startScreen : view === "hear" ? hearScreen : reelScreen || hearScreen}
        {fileInput}
        {popup}{scriptSheet}{voiceSheet}
      </div>
      {/* (under the screens: what Vlog / Talking video is, for search engines and the site's readers) */}
      <div className="mx-auto w-full max-w-6xl px-4 md:px-0" aria-hidden="true">
        <KindStory name="Vlog / Talking video"
          how={[["Upload your talk", "From your phone or computer. Shubix makes a light copy to work fast and exports from your original."], ["Shubix hears every word", "Captions are written word by word in the language you speak. With your script, names and numbers are spelled exactly."], ["AI designs the captions", "Each line gets its own place, style and colours, never over your face, with the key word circled or highlighted."]]}
          tips={[["Look at the camera", "Captions sit away from your face, so a steady face gives them more room."], ["Speak in short sentences", "Short lines make captions easier to read and more dramatic."], ["Paste your script", "Even a rough script fixes the spelling of names, brands and numbers."]]}
          faq={[["Which languages are supported?", "Hindi, Marathi, English, Tamil, Telugu, Bengali, Gujarati, Kannada, Malayalam, Punjabi and Hinglish."], ["What is AI dub?", "Your talk said again in another language by a natural Indian voice, each sentence where you said it."], ["Can I make many clips from one video?", "Yes. Choose “Several Reels” and Shubix finds the best moments, each one a ready-to-post Reel."]]} />
      </div>
    </>
  );
}
