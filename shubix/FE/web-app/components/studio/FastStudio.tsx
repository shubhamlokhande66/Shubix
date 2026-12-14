"use client";
import { reportError } from "@/lib/useErrorReport";

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { STUDIO_HTML } from "@/components/studio/markup";
import { initViews } from "@/components/studio/views";
import { initSteps } from "@/components/studio/steps";
import { initAuto } from "@/components/studio/auto";
import { initFlow } from "@/components/studio/flow";
import { useAdmin, useTexts, useText } from "@/hooks/useApi";
import { STUDIO_KEYS } from "@shubix/core/lib/texts-all";
import { STUDIO_WORDS } from "@shubix/core/lib/studio-words";
import { useLang } from "@/lib/useLang";
import { startTextSwap } from "@/components/studio/textSwap";
import { ErrorBanner } from "@/components/molecules";
import { safeMessage } from "@shubix/utils";
import "./studio.css";

// the new Beat Sync screens (the 2026-12-09 design), loaded only when they are switched on (components/beat)
// (asked for as soon as this file runs on a Beat or Photo page, not after the first paint: the old screens never flash)
let beatChunk: Promise<typeof import("@/components/beat/BeatSync")> | null = null;
const loadBeat = () => (beatChunk ??= import("@/components/beat/BeatSync"));
if (typeof location !== "undefined" && /^\/create\/(music|photo)\b/.test(location.pathname)) void loadBeat().catch(() => {});
const BeatSync = lazy(() => loadBeat().then((m) => ({ default: m.BeatSync })));
import { OpeningScreen } from "@/components/beat/OpeningScreen";
import { Spinner } from "@/components/atoms/Spinner";
// Story Maker in the new design (the Story Maker canvas, 2026-12-14): its own screens over the studio, which makes the video
const StoryMaker = lazy(() => import("@/components/story/StoryMaker").then((m) => ({ default: m.StoryMaker })));
const NewEditor = lazy(() => import("@/components/editor/NewEditor").then((m) => ({ default: m.NewEditor })));

/**
 * Fast Studio: song + clips -> a finished, beat-synced Reel made entirely on this device (analysis, edit, GPU preview and a
 * WebCodecs MP4 export). Nothing is uploaded, so it is fast and costs no server time. The editor itself is plain DOM code
 * (components/studio/engine.ts) mounted into this page once; components/studio/views.ts lays out its one editor (every
 * tool in one bar, Pro tools tagged). It sits inside the app like every other page: the same sidebar, top bar, menu and footer.
 */

const SCRIPTS = ["/vendor/tracking/tracking-min.js", "/vendor/tracking/face-min.js"]; // face finder (BSD), loaded in order

function loadScript(src: string): Promise<void> {
  return new Promise((resolve) => {
    if (document.querySelector(`script[data-studio="${src}"]`)) return resolve();
    const s = document.createElement("script");
    s.src = src;
    s.async = false;
    s.dataset.studio = src;
    s.onload = () => resolve();
    s.onerror = () => resolve(); // faces are optional: the edit still works without them
    document.head.appendChild(s);
  });
}

/** `kind`: the Create flow's page (/create/music|talking|photo|copy) is drawn in its flow from the very first paint, so the
 * studio's home never shows before it (components/studio/flow.ts takes over once the studio has started). */
/** `engine`: the phone app's hidden engine page (app/engine): the phone works the studio through components/studio/bridge.ts. */
/** `manual`: a Manual edit's clips being put in (from=manual): the opening page with its own steps.
 * `opening`: a saved Reel is opened (?p=…): "Opening your Reel…" from the server's first paint, not a blank page while
 * the studio's code loads (Back from Pricing showed nothing for 2-3 s, 2026-11-28); the studio takes it off when it is open. */
export function FastStudio({ kind, engine = false, opening = false, manual = false, story = false }: { kind?: "music" | "talking" | "photo" | "copy"; engine?: boolean; opening?: boolean; manual?: boolean; story?: boolean } = {}) {
  const root = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [beatRoot, setBeatRoot] = useState<HTMLDivElement | null>(null);
  const beatPage = (kind === "music" || kind === "photo" || kind === "copy" || kind === "talking") && !engine;   // (a Talking Reel: only its Making, 2026-12-14)   // (Photos is the same flow: its tab makes a Photo Reel; Match a Reel has its own screens in it, 2026-12-14)
  // the old Create flow is hidden from the first paint (class bnew-wait) until the new screens are drawn over it;
  // shown again only if the new ones could not load (the old switch ?beat=old is gone)
  // /editor (a Reel opened from My Reels, or after Making): the new screens too, so Back / Leave from the editor goes to
  // the new Your clips / Your song, not the old flow under them (they draw only for a Beat or Photo Reel, 2026-12-12)
  const beatMount = beatPage || (!kind && !engine && !story);
  const [storyRoot, setStoryRoot] = useState<HTMLDivElement | null>(null);
  useEffect(() => { if (story && root.current) setStoryRoot(root.current); }, [story]);
  useEffect(() => {
    if (!beatMount) return;
    const el = root.current;
    if (!el) return;
    try { localStorage.removeItem("shubix-beat"); } catch { /* private mode */ }   // (the old switch's leftover)
    loadBeat().then(() => setBeatRoot(el), () => el.classList.remove("bnew-wait"));
  }, [beatMount]);
  // the new editor (components/editor/NewEditor.tsx, the Beat Sync boards): on every studio page but the phone app's hidden engine
  const [edRoot, setEdRoot] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    const el = root.current;
    if (engine || !el) return;
    el.classList.add("edx"); setEdRoot(el);
    return () => el.classList.remove("edx");
  }, [engine]);
  const { admin, required } = useAdmin();
  const text = useText();
  // the administrator's wording for the studio (Admin → CMS → Studio …): swapped where it shows
  const texts = useTexts().data, lang = useLang();
  useEffect(() => {
    const swaps = new Map<string, string>();
    for (const [words, key] of STUDIO_KEYS) if (texts?.[key] !== undefined && texts[key] !== words) swaps.set(words, texts[key]);
    // Hindi / Marathi (the language switch): their words win over the administrator's English wording
    if (lang !== "en") for (const [words, to] of STUDIO_WORDS[lang]) swaps.set(words, to);
    return root.current ? startTextSwap(root.current, swaps) : undefined;
  }, [texts, lang]);
  // the style library (teaching the AI new styles) is the administrator's; plans open only for a real administrator
  // (an admin key or email set up), not for everyone on a server without one
  useEffect(() => {
    root.current?.classList.toggle("admin", admin);
    root.current?.classList.toggle("planadmin", admin && required);
  }, [admin, required]);

  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let cancelled = false;
    const el = root.current!;
    const v = initViews(el, () => {});
    const stopSteps = initSteps(el);
    const stopAuto = initAuto(el);   // Story -> Reel: the page shows the progress, then the video
    const stopFlow = initFlow(el);   // Music / Talking / Photo Reel: the Create flow (steps, preview, Generate)
    (async () => {
      try {
        // all at once: one after another they kept the studio's buttons waiting (a server asleep: 5 s each)
        // the AI voices and pictures are not waited for: the engine asks for them once it is open (loadVoices,
        // loadPictures), so a server waking up never keeps a saved Reel from opening (2026-12-12)
        const tts = null, aiPicture = null;
        // the face finder's fallback scripts (BlazeFace finds faces first) load beside it, in order, not waited for: 4-5 s
        // more before a saved Reel could open (2026-12-12)
        void (async () => { for (const src of SCRIPTS) await loadScript(src); })();
        const { initStudio } = await import("@/components/studio/engine");
        if (cancelled || !root.current) return;
        cleanup = initStudio(root.current, {
          loadMediabunny: () => import("mediabunny"),
          // AAC for the export on browsers whose WebCodecs has no AAC encoder (Safari before 26, i.e. most iPhones today)
          loadAacEncoder: () => import("@mediabunny/aac-encoder"),
          // the on-device AI beat tracker (Beat This!, ONNX Runtime WebAssembly, in a worker); loaded only when a song is
          beatThis: (mono: Float32Array, sr: number, onProgress?: (stage: "download" | "run", p: number) => void) =>
            import("@/lib/beatThis/client").then((m) => m.beatThisOnDevice(mono, sr, onProgress)),
          // where people speak in a clip (Silero VAD in a worker), for cutting the silences of talking videos
          speechProbs: (mono: Float32Array, sr: number) => import("@/lib/vad/client").then((m) => m.speechProbs(mono, sr)),
          // who is the person (background blur / replace, text behind the person) and where faces are (MediaPipe models)
          // voice noise cleanup (RNNoise, WebAssembly), loaded only for talking videos and voiceovers
          loadRnnoise: () => import("@shiguredo/rnnoise-wasm"),
          tts,
          aiPicture,
          loadVoices: () => import("@/lib/tts/client").then((m) => m.loadTts()),
          loadPictures: () => import("@/lib/broll/client").then((m) => m.loadAiPicture()),
          // My Reels: "Export & save" keeps the finished Reel in the account (straight to storage, lib/cloudReels.ts)
          cloud: {
            usage: () => import("@/lib/cloudReels").then((m) => m.cloudUsage()),
            save: (blob: Blob, meta: import("@/lib/cloudReels").SaveMeta, onProgress?: (p: number) => void) =>
              import("@/lib/cloudReels").then((m) => m.saveToCloud(blob, meta, onProgress)),
          },
          personMask: (rgba: Uint8ClampedArray) => import("@/lib/vision/client").then((m) => m.personMask(rgba)),
          findFaces: (squares: Uint8ClampedArray[]) => import("@/lib/vision/client").then((m) => m.findFaces(squares)),
          subjectMask: (rgba: Uint8ClampedArray) => import("@/lib/vision/client").then((m) => m.subjectMask(rgba)),
        });
        root.current.dispatchEvent(new Event("studio-ready"));   // (flow.ts: the buttons stop waiting)
        // the clips sent from Vlog / Talking video (/create/talking?from=clips): a moment cut out of a long video, or the
        // creator's own talking clips; they wait in this browser and are put in as the clips
        if (!engine && new URLSearchParams(location.search).get("from") === "clips") {
          const media = await import("@/lib/clips/media"), clips = await media.takeForStudio();
          const input = root.current?.querySelector<HTMLInputElement>("#vfile");
          if (clips.length && input && !cancelled) {
            // the choices made on the Vlog page (captions, language, pictures, dub): the studio does them by itself
            const prefs = media.takeTalkPrefs();
            if (prefs) (root.current as unknown as { __studio?: { setTalkPrefs?: (p: unknown) => void } }).__studio?.setTalkPrefs?.(prefs);
            const dt = new DataTransfer(); for (const c of clips) dt.items.add(c); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
            // one tap: the Reel is made as soon as the clip is read (the Generate button presses itself, once)
            const gen = root.current?.querySelector<HTMLButtonElement>("#fgen");
            void (async () => { for (let i = 0; gen && i < 240 && !cancelled; i++) { if (!gen.disabled) { gen.click(); break; } await new Promise((ok) => setTimeout(ok, 250)); } })();
          }
          else root.current?.dispatchEvent(new Event("studio-handoff-end"));   // nothing came over: the clips screen, to add them
          const u = new URL(location.href); u.searchParams.delete("from"); history.replaceState(history.state, "", u);
        }
        // Manual edit (the + sheet, /create/manual): the clips picked there go on the timeline whole, in that order, and the
        // editor opens on them; no song, nothing cut by Shubix
        if (!engine && new URLSearchParams(location.search).get("from") === "manual") {
          const toast = (kind: "info" | "error", t: string) => window.dispatchEvent(new CustomEvent("shubix-toast", { detail: { kind, text: t } }));
          const media = await import("@/lib/clips/media");
          let clips = await media.takeForStudio();
          const st = (root.current as unknown as { __studio?: { manualRun?: (f: File[]) => Promise<number> } } | null)?.__studio;
          if (!clips.length || !st?.manualRun) { toast("error", text("manual.lost")); location.replace("/create/manual"); return; }
          // the Opening page (OpeningScreen, its Manual edit steps) follows: reading the clips, then the timeline
          const step = (s: string) => root.current?.dispatchEvent(new CustomEvent("open-progress", { detail: { step: s } }));
          step("clips");
          try {
            const { photoClip, photosUnread } = await import("@/components/studio/steps"), out: File[] = [], bad: File[] = [];
            for (const f of clips) { if (/^image\//.test(f.type)) { try { out.push(await photoClip(f)); } catch { bad.push(f); } } else out.push(f); }
            if (bad.length) toast("error", photosUnread(bad));
            clips = out;
            if (!cancelled && clips.length) await st.manualRun(clips);
            if (!cancelled) toast("info", text("manual.ready"));
          } catch (e) { toast("error", safeMessage(e instanceof Error ? e.message : "", text("manual.failed"))); }
          root.current?.classList.remove("opening");
          const u = new URL(location.href); u.searchParams.delete("from"); history.replaceState(history.state, "", u);
        }
        // /editor?session=1 is a Reel live on this page only (flow.ts sets the address while it is open): loaded again, there is
        // nothing left to show, so My Reels (its draft is there) in place of an empty editor
        { const q = new URLSearchParams(location.search);
          if (!engine && location.pathname === "/editor" && q.get("session") === "1" && !q.get("from") && !q.get("p")) { location.replace("/reels"); return; } }
        if (engine && root.current) { const { initBridge } = await import("@/components/studio/bridge"); const stop = initBridge(root.current), stopStudio = cleanup; cleanup = () => { stop(); stopStudio?.(); }; }
      } catch (e) {
        root.current?.dispatchEvent(new Event("studio-ready"));
        root.current?.dispatchEvent(new Event("studio-handoff-end"));
        setFailed(e instanceof Error ? e.message : String(e));
        reportError("studio", "Fast Studio could not start: " + (e instanceof Error ? e.message : String(e)), e instanceof Error ? e.stack ?? "" : "");
      }
    })();
    return () => {
      cancelled = true;
      v.cleanup();
      stopSteps(); stopAuto(); stopFlow();
      cleanup?.();
    };
  }, [engine]);

  return (
    <>
      {failed && <ErrorBanner title={text("studio.failed")} message={failed} onRetry={() => location.reload()} />}
      {beatRoot && <Suspense fallback={null}><BeatSync root={beatRoot} /></Suspense>}
      {edRoot && <Suspense fallback={null}><NewEditor root={edRoot} /></Suspense>}
      {storyRoot && <Suspense fallback={<div className="fixed inset-0 z-[70] grid place-items-center bg-background" aria-busy="true"><Spinner size="lg" /></div>}><StoryMaker root={storyRoot} /></Suspense>}
      {story && !storyRoot && <div className="fixed inset-0 z-[70] grid place-items-center bg-background" aria-busy="true"><Spinner size="lg" /></div>}
      {!engine && <OpeningScreen rootRef={root} initial={opening} manual={manual} />}
      {/* the Beat Reel screens' code on its way (the old flow is hidden meanwhile): the app's loader, not a blank page */}
      {beatPage && !beatRoot && <div className="fixed inset-0 z-[70] grid place-items-center bg-background" aria-busy="true"><Spinner size="lg" /></div>}
      <div ref={root} className={(kind ? "brs fopen" : "brs") + (opening ? " opening" : "") + (beatPage ? " bnew-wait" : "")} data-fstep={kind ? "intro" : undefined} data-fkind={kind} dangerouslySetInnerHTML={{ __html: STUDIO_HTML }} />
    </>
  );
}
