/** What the new Beat Sync screens need to know from the running studio (components/studio/engine.ts and flow.ts), read
 * from the studio's own page and its events. The studio stays the one doing the work; these screens only draw it.
 *
 * Fast on purpose: it watches only the few places that change what is drawn (the root's step, the clip cards, the song
 * button, the song numbers), batches every change into one read per frame, and hands React the same object while
 * nothing drawn has changed, so a busy engine (it redraws its own page all the time) never re-renders the screens. */
import { summarizeClips, withoutFileNames, type ClipLine, type ClipSummary } from "@shubix/core/lib/beat-sync";

export type TaskState = { run: boolean; done: boolean; p: number | null; detail: string; at?: number };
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
  /** the part's length and the whole song's (seconds); where the song's first drop is in the whole song (null: none) */
  partLen: number;
  whole: number;
  drop: number | null;
  /** the length picked when Auto is off (engine #slen: "15" | "30" | "60" | "c" custom | "0" the whole song), and the custom seconds */
  len: string;
  custom: number;
  /** Auto: the song as long as the clips */
  auto: boolean;
  clips: ClipSummary;
  /** the clips one after another as added, or the best moments of all mixed (engine.ts #seq) */
  order: "order" | "mix";
  /** Shubix's opening words on the Reel (engine.ts autoHook, #htext): on (Auto) or off (None) */
  hook: boolean;
  /** the Videos / Photos / Mix tab the studio is on */
  media: "videos" | "photos" | "mix";
  /** Making your Reel: from Make until the Reel opens (flow.ts data-fhold); each step's state (the studio-task events),
   * the line on what Shubix AI uses (data-fcredit), and the popup's own buttons (tasks.ts: Stop, Discard Reel, Retry…) */
  making: { on: boolean; tasks: Record<string, TaskState>; credit: string; left: string; acts: { label: string; off: boolean }[] };
  /** Make was pressed while Shubix still reads the clips or makes its first cut (flow.ts wantGen / checking: #fgen
   * aria-busy): it goes on by itself, so the button says so (it looked ignored, QA 2026-12-14) */
  waiting: boolean;
  /** Shubix AI: on for this account, what a Reel costs, the balance (null: not known yet) */
  ai: { on: boolean; cost: number; chat: number; balance: number | null };
  /** a Beat (or Photo) Reel, or Match a Reel's Style (/create/copy) */
  kind: "beat" | "copy" | "talk";
  /** a Talking Reel: the studio's flow has started (it names the kind "talk"; the page's first paint says "talking"), and the
   * video from Vlog / Talking video is still being handed over (flow.ts .fhandoff) */
  talk: { started: boolean; handoff: boolean };
  /** Match a Reel's Style: the Reel to match, as the studio read it (engine.ts __studio.copy); its song taken from it
   * (flow.ts) or the creator's own (.pickown) */
  copy: CopyState;
}
export type CopyMatch = { total: number; rhythm: number; transitions: number; moves: number; look: number | null };
export interface CopyState {
  reading: boolean; failed: boolean; p: number; what: string; url: string; name: string; dur: number; shots: number; bpm: number;
  onBeat: number; sound: boolean; rows: [string, string][]; texts: { text: string; t0: number; t1: number }[] | null; stickers: number;
  textsBusy: boolean; textsLater: boolean; words: boolean; match: CopyMatch | null; own: boolean;
}

type Studio = { copy?: { now: Omit<CopyState, "own"> }; aiPrice?: () => { on: boolean; cost: number; chat?: number; balance: number | null }; songName?: string; section?: { start: number; asked?: number; len: number; auto: boolean; whole: number }; part?: { drops: number[] }; sources?: { status?: string; dur?: number; removed?: boolean; card?: HTMLElement }[] };

const EMPTY: StudioSnapshot = { on: false, step: "intro", song: "none", songName: "", bpm: "", songLength: "", beats: "", partStart: 0, partLen: 0, whole: 0, drop: null, len: "0", custom: 45, auto: true, waiting: false, clips: summarizeClips([]), order: "order", hook: false, media: "videos", making: { on: false, tasks: {}, credit: "", left: "", acts: [] }, ai: { on: false, cost: 0, chat: 0, balance: null }, kind: "beat", talk: { started: false, handoff: false }, copy: { reading: false, failed: false, p: 0, what: "", url: "", name: "", dur: 0, shots: 0, bpm: 0, onBeat: 0, sound: false, rows: [], texts: null, stickers: 0, textsBusy: false, textsLater: false, words: true, match: null, own: false } };

export function createStudioStore(root: HTMLElement) {
  const $ = (id: string) => root.querySelector<HTMLElement>("#" + id);
  const text = (id: string) => { const t = $(id)?.textContent?.trim() ?? ""; return t === "—" ? "" : t; };
  let snap = EMPTY, key = "", frame = 0, held = false;
  const tasks: Record<string, TaskState> = {};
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
      on: root.classList.contains("fopen") && (root.dataset.fkind === "music" || root.dataset.fkind === "photo" || root.dataset.fkind === "copy" || root.dataset.fkind === "talk" || root.dataset.fkind === "talking"),
      kind: root.dataset.fkind === "copy" ? "copy" : root.dataset.fkind === "talk" || root.dataset.fkind === "talking" ? "talk" : "beat",
      talk: { started: root.dataset.fkind === "talk", handoff: root.classList.contains("fhandoff") },
      copy: root.dataset.fkind === "copy" && st?.copy ? { ...st.copy.now, own: root.classList.contains("pickown") } : EMPTY.copy,
      step: flowStep(),
      song: busy ? "reading" : name ? "ready" : "none",
      songName: name,
      bpm: text("mbpm") && String(Math.round(Number(text("mbpm"))) || text("mbpm")),   // 128, not 128.0 (as the design)
      songLength: text("mdur").replace(/\.\d+/g, ""),   // 1:12, not 1:12.00 (also "0:19 of 0:30")
      beats: text("mbeatcount"),
      // the start asked for (Start - / +, a drag) shows at once: the part's beats are read after it, seconds on a slow
      // phone, and Start said 0:00 all that time (QA 2026-12-14)
      partStart: (st?.section && !st.section.auto && st.section.len < st.section.whole - 0.3 ? st.section.asked ?? st.section.start : st?.section?.start) ?? 0,
      partLen: st?.section?.len ?? 0,
      whole: st?.section?.whole ?? 0,
      drop: name ? (st?.part?.drops?.[0] ?? null) : null,
      len: root.querySelector<HTMLElement>('#slen [aria-pressed="true"]')?.dataset.l ?? "0",
      custom: Number(root.querySelector<HTMLInputElement>("#slenc")?.value) || 45,
      auto: root.querySelector<HTMLInputElement>("#fitclips")?.checked ?? true,
      clips: summarizeClips(lines),
      waiting: $("fgen")?.getAttribute("aria-busy") === "true",
      media: (root.querySelector<HTMLElement>('#ftabs [aria-pressed="true"]')?.dataset.ft as StudioSnapshot["media"]) || "videos",
      making: (() => {
        const on = root.dataset.fhold === "1";
        if (on && !held) delete tasks.ai;   // a new Make: Shubix AI's step starts again (the song, beats and clips may be done already)
        held = on;
        const acts = [...root.querySelectorAll<HTMLButtonElement>(":scope > [data-tasks] [data-acts] button")].map((b) => ({ label: b.textContent?.trim() ?? "", off: b.disabled }));
        // the time left, as the popup works it out (tasks.ts: from this device's own last Reels)
        const left = /almost done|about \d+ (?:s|min) left|\d+(?:–\d+)? (?:s|min)/.exec(root.querySelector(":scope > [data-tasks] [data-list]")?.textContent ?? "")?.[0] ?? "";
        return { on, tasks: { ...tasks }, credit: root.dataset.fcredit ?? "", left, acts };
      })(),
      order: root.querySelector('#seq [data-q="mix"]')?.getAttribute("aria-pressed") === "true" ? "mix" : "order",
      hook: root.querySelector('#htext [data-h="auto"]')?.getAttribute("aria-pressed") === "true",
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
    watch.observe(root, { attributes: true, attributeFilter: ["class", "data-fstep", "data-fkind", "data-fsec", "data-fhold", "data-fcredit"] });
    const clips = $("clips"); if (clips) watch.observe(clips, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    const pick = $("mpick"); if (pick) watch.observe(pick, { attributes: true, attributeFilter: ["class"] });
    const gen = $("fgen"); if (gen) watch.observe(gen, { attributes: true, attributeFilter: ["aria-busy"] });
    for (const id of ["seq", "ftabs", "slen", "htext"]) { const el = $(id); if (el) watch.observe(el, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] }); }
    const box = root.querySelector(":scope > [data-tasks]"); if (box) watch.observe(box, { subtree: true, childList: true, attributes: true, attributeFilter: ["disabled", "hidden"], characterData: true });
    for (const id of ["mbpm", "mdur", "mbeatcount", "refinfo", "fstym"]) { const el = $(id); if (el) watch.observe(el, { childList: true, characterData: true, subtree: true }); }
  };
  const onTask = (e: Event) => {
    const d = (e as CustomEvent<{ id: string; state: string; p: number | null; detail?: string }>).detail;
    if (d?.id) {
      const t = tasks[d.id] ?? { run: false, done: false, p: null, detail: "" };
      // never back while the Reel is made: a step done stays done (Shubix AI checks the beats again while it plans, and the
      // Making screen went from ✓ and 100% back to 75%, QA 2026-12-14); a new Make starts its steps again (held, above)
      if (t.done && root.dataset.fhold === "1" && d.state !== "done") { soon(); return; }
      if (d.state === "start" || d.state === "progress") Object.assign(t, { run: true, done: false, p: d.p ?? t.p, detail: withoutFileNames(d.detail ?? ""), at: d.state === "start" || !t.run ? Date.now() : t.at });   // (never a file name on screen)
      else if (d.state === "done") Object.assign(t, { run: false, done: true, p: 1, detail: "" });
      else Object.assign(t, { run: false, detail: "" });
      tasks[d.id] = t;
    }
    soon();
  };
  let ac = new AbortController();

  return {
    subscribe(l: () => void) {
      if (listeners.size === 0) {
        ac = new AbortController();
        watchAll();
        root.addEventListener("studio-task", onTask, { signal: ac.signal });
        root.addEventListener("studio-ready", () => { watchAll(); soon(); }, { signal: ac.signal });
        root.addEventListener("studio-quiet", soon, { signal: ac.signal });
        root.addEventListener("change", soon, { signal: ac.signal });
        // the credits and prices arrive from the server with nothing changing on the page: read again now and then
        const tick = setInterval(soon, 2000);
        ac.signal.addEventListener("abort", () => clearInterval(tick));
        soon();
      }
      listeners.add(l);
      return () => { listeners.delete(l); if (listeners.size === 0) { watch.disconnect(); ac.abort(); cancelAnimationFrame(frame); frame = 0; } };
    },
    /** read again now (after a press that changes nothing on the studio's page, as Start − / +) */
    poke: () => setTimeout(soon, 60),
    get: () => snap,
    getServer: () => EMPTY,
  };
}
