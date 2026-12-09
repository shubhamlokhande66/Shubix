/** What the new Beat Sync screens need to know from the running studio (components/studio/engine.ts and flow.ts), read
 * from the studio's own page and its events. The studio stays the one doing the work; these screens only draw it.
 *
 * Fast on purpose: it watches only the few places that change what is drawn (the root's step, the clip cards, the song
 * button, the song numbers), batches every change into one read per frame, and hands React the same object while
 * nothing drawn has changed, so a busy engine (it redraws its own page all the time) never re-renders the screens. */
import { summarizeClips, type ClipLine, type ClipSummary } from "@shubix/core/lib/beat-sync";

export type FlowStep = "intro" | "choose" | "adjust" | "clips" | "analyse";
export interface StudioSnapshot {
  /** the Create flow is on screen (not the editor) */
  on: boolean;
  step: FlowStep;
  song: "none" | "reading" | "ready";
  songName: string;
  bpm: string;
  songLength: string;
  beats: string;
  /** the part of the song, from (seconds) */
  partStart: number;
  /** Auto: the song as long as the clips */
  auto: boolean;
  clips: ClipSummary;
  /** the clips one after another as added, or the best moments of all mixed (engine.ts #seq) */
  order: "order" | "mix";
  /** the Videos / Photos / Mix tab the studio is on */
  media: "videos" | "photos" | "mix";
  /** Shubix AI: on for this account, what a Reel costs, the balance (null: not known yet) */
  ai: { on: boolean; cost: number; chat: number; balance: number | null };
}

type Studio = { aiPrice?: () => { on: boolean; cost: number; chat?: number; balance: number | null }; songName?: string; section?: { start: number; len: number; auto: boolean; whole: number }; sources?: { status?: string; dur?: number; removed?: boolean; card?: HTMLElement }[] };

const EMPTY: StudioSnapshot = { on: false, step: "intro", song: "none", songName: "", bpm: "", songLength: "", beats: "", partStart: 0, auto: true, clips: summarizeClips([]), order: "order", media: "videos", ai: { on: false, cost: 0, chat: 0, balance: null } };

export function createStudioStore(root: HTMLElement) {
  const $ = (id: string) => root.querySelector<HTMLElement>("#" + id);
  const text = (id: string) => { const t = $(id)?.textContent?.trim() ?? ""; return t === "—" ? "" : t; };
  let snap = EMPTY, key = "", frame = 0;
  const listeners = new Set<() => void>();

  // phones go step by step (data-fstep); computers keep one page with one section open (data-fsec, flow.ts)
  const flowStep = (): FlowStep => {
    const f = (root.dataset.fstep as FlowStep) || "intro";
    if (f === "intro" || f === "analyse" || matchMedia("(max-width: 1023px)").matches) return f;
    return root.dataset.fsec === "s1" || !root.dataset.fsec ? "choose" : "clips";
  };
  const read = (): StudioSnapshot => {
    const st = (root as unknown as { __studio?: Studio }).__studio;
    const lines: ClipLine[] = [];
    for (const card of $("clips")?.children ?? []) {
      const s = card.querySelector(".clip-status");
      const state = s?.classList.contains("is-ready") ? "ready" : s?.classList.contains("is-failed") ? "bad" : "reading";
      const src = st?.sources?.find((x) => x.card === card);
      lines.push({ state, seconds: src?.dur ?? 0 });
    }
    const busy = $("mpick")?.classList.contains("busy") ?? false;
    const name = st?.songName ?? "";
    return {
      // a Beat Reel, or the same flow with photos (the Photos tab makes it a Photo Reel: flow.ts #ftabs)
      on: root.classList.contains("fopen") && (root.dataset.fkind === "music" || root.dataset.fkind === "photo"),
      step: flowStep(),
      song: busy ? "reading" : name ? "ready" : "none",
      songName: name,
      bpm: text("mbpm"),
      songLength: text("mdur"),
      beats: text("mbeatcount"),
      partStart: st?.section?.start ?? 0,
      auto: root.querySelector<HTMLInputElement>("#fitclips")?.checked ?? true,
      clips: summarizeClips(lines),
      media: (root.querySelector<HTMLElement>('#ftabs [aria-pressed="true"]')?.dataset.ft as StudioSnapshot["media"]) || "videos",
      order: root.querySelector('#seq [data-q="mix"]')?.getAttribute("aria-pressed") === "true" ? "mix" : "order",
      ai: (() => { const p = st?.aiPrice?.(); return p ? { on: p.on, cost: p.cost || 0, chat: p.chat || 0, balance: p.balance } : EMPTY.ai; })(),
    };
  };
  const refresh = () => {
    frame = 0;
    const next = read(), k = JSON.stringify(next);
    if (k === key) return;
    key = k; snap = next;
    for (const l of listeners) l();
  };
  const soon = () => { if (!frame) frame = requestAnimationFrame(refresh); };

  const watch = new MutationObserver(soon);
  const watchAll = () => {
    watch.disconnect();
    watch.observe(root, { attributes: true, attributeFilter: ["class", "data-fstep", "data-fkind", "data-fsec"] });
    const clips = $("clips"); if (clips) watch.observe(clips, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    const pick = $("mpick"); if (pick) watch.observe(pick, { attributes: true, attributeFilter: ["class"] });
    for (const id of ["seq", "ftabs"]) { const el = $(id); if (el) watch.observe(el, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] }); }
    for (const id of ["mbpm", "mdur", "mbeatcount"]) { const el = $(id); if (el) watch.observe(el, { childList: true, characterData: true, subtree: true }); }
  };
  const onTask = () => soon();   // (the task's own line can hold a file name: never shown here)
  let ac = new AbortController();

  return {
    subscribe(l: () => void) {
      if (listeners.size === 0) {
        ac = new AbortController();
        watchAll();
        root.addEventListener("studio-task", onTask, { signal: ac.signal });
        root.addEventListener("studio-ready", () => { watchAll(); soon(); }, { signal: ac.signal });
        root.addEventListener("change", soon, { signal: ac.signal });
        soon();
      }
      listeners.add(l);
      return () => { listeners.delete(l); if (listeners.size === 0) { watch.disconnect(); ac.abort(); cancelAnimationFrame(frame); frame = 0; } };
    },
    get: () => snap,
    getServer: () => EMPTY,
  };
}
