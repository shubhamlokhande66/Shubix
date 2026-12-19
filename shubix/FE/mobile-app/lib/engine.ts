import { safeMessage } from "@mobile/utils";
import type { CapLine, TalkDone } from "@mobile/core/lib/talk-style";
import { AppRegistry, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { askAction, tasks, tell, type TaskKind } from "@mobile/ui-mobile";
import { ShubixVideo } from "../modules/shubix-video";
import { clipDuration, type ChatLine, type ProjectClip, type ReelProject } from "@mobile/validations";
import { buildSpeedRampSegments, type ClipAdvice, type ExportVerdict, type MediaPick } from "@mobile/video-engine";
import { tokenStore } from "./device";
import { API_URL } from "./session";
import { fitShot } from "./shotFit";
import { fetch as nativeFetch } from "expo/fetch";
import { File } from "expo-file-system";
import { createNativeEngine, pcmOf } from "./nativeEngine";

/** The phone's own engine makes its Reels: the brain in the app's own JS (lib/nativeEngine.ts, engine/brain), with the
 * phone's code doing the heavy work through the app's little server (modules/shubix-video FileServer.kt). It does not
 * come from the website, so changing or deploying the website does not change the phone. It needs the app's own build (not Expo Go). */
export const SITE_URL = (process.env.EXPO_PUBLIC_SITE_URL || "http://localhost:3001").replace(/\/$/, "");
export type AiPlan = { story: string; lines: string[] };
export type SongAnalysis = { duration: number; bpm: number; beats: number; beatTimes: number[]; beatAccents: { t: number; strength: number; level: "strong" | "medium" | "weak" }[]; drumHits: { t: number; band: "kick" | "snare" | "hihat"; strength: number }[]; drops: number; breaks: number };
/** a shot of the Reel as the studio made it (its state(): the clip, where in it, the transition into it, its effect, its speed) */
export type EngineShot = { start: number; end: number; type: string; tr?: string; trRev?: boolean; efx?: string; sp: string; src: number; in: number; cs?: Record<string, unknown>; uk?: NonNullable<ProjectClip["keyframes"]> };
export type EngineReel = { work: { clips: number; shots: number }; state: { edit: EngineShot[]; mode?: string } & Record<string, unknown> };
/** the website's Export sheet: quality, frame rate, the watermark, without the song */
/** the Reel's look as the studio's shader takes it (brain host.ts lookGrade) */
export type ReelLook = { con: number; sat: number; bri: number; teal: number; mono: number; grain: number; warm: number; lift: number; vig: number; tsh: number[]; thi: number[] };
export type StudioExportPlan = { look?: ReelLook; watermark: boolean; res: string; fps: number; bitrate: number; scale: number; stabs: ({ t: number[]; dx: number[]; dy: number[] } | null)[]; beats: number[][]; beatCam: unknown[]; follow: (number[][] | null)[] };
export type ExportChoice = { res?: "720" | "1080" | "4k"; fps?: 25 | 30 | 60; noWatermark?: boolean; noSong?: boolean; myReels?: boolean; fixLocked?: boolean };
export type ExportOptions = { res: Record<"720" | "1080" | "4k", { locked: boolean; off: boolean }>; fps60Locked: boolean; watermarkOff: boolean;
  size: string; fileName: string; myReels: boolean; myReelsNote: string; locked: { name: string; need: string }[] };

let held = "", clipRead: ((name: string, ok: boolean, best?: number | null) => void) | null = null;
/** told as each clip is read: its card shows it */
export const onClipRead = (fn: typeof clipRead) => { clipRead = fn; };
/** The person's work goes on while they are away (the screen off, another app): a notification says so, the screen stays on
 * while they watch. Counted: it ends when the last job has ended. The JS task only keeps the app's timers running. */
let working = 0, endTask: (() => void) | null = null, awake = false, ending: ReturnType<typeof setTimeout> | null = null;
const titles: string[] = [];   // the jobs running now, newest last: the notice names the newest (2026-12-17: it kept the first job's words)
if (Platform.OS === "android") AppRegistry.registerHeadlessTask("ShubixWork", () => () => new Promise<void>((done) => { endTask = done; }));
// the first job starts the work (the notice, the screen on, the JS task); a later job only changes the notice's words
const showWork = (title: string) => { try { if (awake) ShubixVideo?.workTitle?.(title); else ShubixVideo?.keepAwake?.(true, title); } catch { /* an older build: nothing */ } };
export const keepAwake = (on: boolean, title = "Shubix is working on your Reel") => {
  working = Math.max(0, working + (on ? 1 : -1));
  if (on) titles.push(title); else titles.pop();
  if (on) {
    if (ending) { clearTimeout(ending); ending = null; }
    showWork(title);   // a new job: its own words
    awake = true;
    return;
  }
  if (working) { if (titles.length) showWork(titles[titles.length - 1]); return; }   // another job goes on: its words
  // the end a few seconds later: Android closes the whole app when its work notice is taken down before it is up (a job
  // that ended at once, an export that failed at its start: 2026-12-16), and a job right after keeps it on
  if (ending) clearTimeout(ending);
  ending = setTimeout(() => {
    ending = null; if (working) return;
    awake = false;
    try { ShubixVideo?.keepAwake?.(false, title); } catch { /* an older build: nothing */ }
    endTask?.(); endTask = null;
  }, 4000);
};
/** what the notice says while an engine step runs away from the app (not "working" for everything) */
const WORK_WORDS: Record<string, string> = {
  song: "Shubix is listening to your song", songAgain: "Shubix is listening to your song", part: "Shubix is finding the best part of your song",
  clips: "Shubix is reading your clips", footage: "Shubix is reading your clips", ai: "Shubix AI is looking at your clips", aiPlan: "Shubix AI is planning your Reel",
  edit: "Shubix is making your Reel", remix: "Shubix is making another mix", story: "Shubix is making your story", talk: "Shubix is finding where you speak",
  talkMix: "Shubix is mixing your voice", chat: "Shubix is changing your Reel", caps: "Shubix is writing your captions", look: "Shubix is colouring your Reel",
  copies: "Shubix is copying the Reel's style", refNow: "Shubix is reading the Reel to copy", refWords: "Shubix is reading the Reel to copy",
  exportMix: "Shubix is exporting your Reel", checkExport: "Shubix is checking your Reel", saveToMyReels: "Shubix is saving your Reel",
};
const files = ShubixVideo ? ShubixVideo.fileServer(API_URL) : null;

/** whether this phone can make Reels with the studio (the app's own build, not Expo Go or the web) */
export const engineOn = Platform.OS !== "web" && !!files;

/** Ask Shubix's change in the editor: its progress line goes to the chat panel (onChatStat) while it works */
let chatting = false;
const chatSays = new Set<(text: string) => void>();
export function onChatStat(f: (text: string) => void) { chatSays.add(f); return () => { chatSays.delete(f); }; }

const native = files ? createNativeEngine({
  base: `http://127.0.0.1:${files.port}`, key: files.key, fetch: nativeFetch as never, token: () => tokenStore.get(),
  ask: async (q) => { const v = await askAction({ title: q.title, body: [q.text, q.bal == null ? "" : `You have ${q.bal} credits`].filter(Boolean).join(" · "), list: q.list, ok: q.ok, ...(q.no ? { cancel: q.no } : {}) }); return v === 0 ? true : v === 1 && q.no ? false : null; },
  // (during an Ask Shubix change the editor stays usable: its line goes to the chat panel, not a full-screen popup)
  stat: (text, err) => { if (chatting) { chatSays.forEach((f) => f(text && !err ? text.replace(/…$/, "") : "")); return; } if (!text) return tasks.clear("ai"); if (text.endsWith("…")) { tasks.start("ai", "ai", "Shubix at work", text.slice(0, -1)); return; } if (err) tasks.fail("ai", text); else tasks.done("ai", text); },
  clipDone: (name, ok, best) => clipRead?.(name, ok, best),
  // await the read before close(): readBytes is async, so returning it unawaited lets finally close the handle first ("file handle is closed")
  readBytes: async (path, at, length) => { const h = new File(`file://${path}`).open(); try { h.offset = at; return await h.readBytes(length); } finally { h.close(); } },
  tell: (text) => tell(text, "danger"),
  freeSpace: () => ShubixVideo?.freeSpace?.() ?? -1,
  task: (state, id, title, detail, kind, p) => onTask({ event: "task", id, state, p: p ?? null, title, detail, kind: kind as TaskKind | undefined }),
}) : null;

/** My brand: the @handle and the logo (a file kept on the phone), on every Reel made here: the logo small in a corner and
 * an end card (the brain's brandFinish, as the website's). Kept in the app's storage; the engine gets it at start. */
const BRAND_KEY = "shubix.brand";
export type MyBrand = { handle: string; logoPath: string | null; logoW?: number; logoH?: number; mark: boolean; end: boolean };
export async function brandGet(): Promise<MyBrand | null> { try { return JSON.parse((await AsyncStorage.getItem(BRAND_KEY)) || "null") as MyBrand | null; } catch { return null; } }
export async function brandSave(b: MyBrand | null) {
  const keep = b && (b.handle.trim() || b.logoPath) ? b : null;
  if (keep) await AsyncStorage.setItem(BRAND_KEY, JSON.stringify(keep)); else await AsyncStorage.removeItem(BRAND_KEY);
  if (native) await native.call("brandSet", (keep ?? {}) as Record<string, unknown>);
  return keep;
}
if (native) void brandGet().then((b) => (b ? native.call("brandSet", b as unknown as Record<string, unknown>) : null)).catch(() => {});

async function call<T>(op: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!native) throw new Error("Making Reels needs the Shubix app (not Expo Go).");
  // whatever takes more than a moment (Ask Shubix, captions, Remix, a tool) goes on in another app and with the screen off
  let held = false;
  const t = setTimeout(() => { held = true; keepAwake(true, WORK_WORDS[op]); }, 400);
  try { return await (native.call(op, args) as Promise<T>); } finally { clearTimeout(t); if (held) keepAwake(false); }
}
/** the studio's texts as the phone keeps them (its own: a number id, t0 / t1, size as a multiple of 36); every setting kept */
export function textsOf(list: unknown): ReelProject["overlays"] | undefined {
  if (!Array.isArray(list)) return undefined;
  return (list as Record<string, unknown>[]).filter((o) => typeof o.text === "string" && o.kind !== "squareFrame").map((o) => {
    const start = Math.max(0, Number(o.start ?? o.t0) || 0), size = Number(o.size) || 1;
    const { box: _b, t0: _a, t1: _z, all: _l, ...rest } = o;
    return { ...rest, id: String(o.id), text: String(o.text).slice(0, 300), start, end: Math.max(start + 0.05, Number(o.end ?? o.t1) || start + 3), color: String(o.color || "#FFFFFF"),
      size: Math.max(8, Math.min(120, size > 4 ? size : Math.round(size * 36))) } as ReelProject["overlays"][number];
  });
}
const pathOf = (uri: string) => decodeURIComponent(uri.replace(/^file:\/\//, ""));

/** Match a Reel's Style: the Reel to match as read (nativeEngine.ts refSummary, the website's __studio.copy) */
export type RefMatch = { total: number; rhythm: number; transitions: number; moves: number; look: number | null };
export interface RefNow { dur: number; onBeat: number; sound: boolean; rows: [string, string][]; texts: { text: string; t0: number; t1: number }[] | null; stickers: number; textsBusy: boolean; textsLater?: boolean; words: boolean; match: RefMatch | null }
export const engine = {
  /** the song: the website analyses it (beats, drops, breaks) and checks its beats */
  /** keepCuts: a new song in the editor, "Keep my cuts" (boards Phone-7 / Desk-11): the shots keep their lengths */
  song: (uri: string, name: string, keepCuts = false) => call<SongAnalysis>("song", { path: pathOf(uri), name, keepCuts }),
  /** Copy a Reel: the Reel to match is read (its cuts, transitions, moves and look: video-engine refReader.ts, as the website) */
  /** Copy a Reel's "Copy its texts": on, its texts with their words; off, none of them */
  refWords: (on: boolean) => call("refWords", { on }).catch(() => undefined),
  smoothSlow: (on: boolean) => call("smoothSlow", { on }).catch(() => undefined),
  ref: (uri: string, name: string) => call<{ cuts: number; shots: number; bpm: number; trans: Record<string, number> } & RefNow>("ref", { path: pathOf(uri), name }),
  /** Match a Reel: what was read of it, its texts once read, the match of the Reel made (null: none yet) */
  refNow: () => call<RefNow>("refNow", {}),
  /** the Reel's choices, as the website's buttons: length (0 = the whole song), clip order, format, style */
  choose: (c: { length?: number; order?: "mix" | "order"; fit?: boolean; text?: "auto" | "none"; aspect?: string; mode?: "auto" | "smooth" | "fast"; template?: string }) => call<{ start: number }>("choose", c),
  /** the song's part moved on the waves: the Reel uses the song from `start` */
  part: (start: number) => call<{ start: number }>("part", { start }),
  /** how many clips this song's part asks for: videos, photos, or either under Mix (video-engine clipAdvice.ts); null: no song yet */
  advice: (pick: MediaPick) => call<ClipAdvice | null>("advice", { pick }),
  /** the clips: the website reads them (motion, scenes, faces) and makes the Reel on the beats */
  clips: (list: { uri: string; name: string }[]) => call<{ clips: number; names: string[] }>("clips", { paths: list.map((c) => ({ path: pathOf(c.uri), name: c.name })) }),
  /** a Talking Reel, as the website makes it: the clips' voice with its pauses cut, the song quietly under it, captions */
  talk: (o: { pace?: "tight" | "natural" | "relaxed" | "off"; music?: number; captions?: boolean; lang?: string; words?: boolean; dub?: string; aiCaps?: boolean; script?: string } = {}) =>
    call<{ duration: number; shots: number; parts: number; retakes: number; mute: number; captions: boolean; done?: TalkDone | null; caps?: CapLine[] }>("talk", o),
  /** the caption lines as the phone's renderer draws them (kept in the Reel as settings.caps) */
  caps: () => call<CapLine[]>("caps").catch(() => [] as CapLine[]),
  /** Story Maker: the scenes laid on the narration (loaded as the song), the story's words as captions */
  story: (o: { scenes: { a: number; b: number; text: string }[]; words: { text: string; start: number; end: number }[]; dur: number; per: number; captions: boolean }) => call<EngineReel>("story", o),
  /** a Talking Reel's sound (its voice and the song under it) as a WAV file on the phone; null: not a Talking Reel */
  talkMix: (name: string) => call<{ path: string | null }>("talkMix", { name }).then((r) => r.path),
  /** once the Reel is made: its shots (`id`: the phone's draft, which the studio now holds) */
  ready: (id: string) => call<EngineReel>("ready").then((r) => { held = id; return r; }),
  /** whether the studio holds this draft as it made it (then the website's export makes it, with its transitions and effects) */
  holds: (id: string) => engineOn && held === id,
  /** the Reel as the phone's editor changed it, back in the studio (its order, trims, speeds, transitions, effects), so
   * the website's export still makes it; false when the studio cannot make it so (a new clip, a turned or mirrored clip,
   * a filter: then the phone's export makes it) */
  edit: async (p: ReelProject) => {
    if (!engine.holds(p.id)) return false;
    const list = [];
    let t = 0;
    for (const c of p.clips) {
      const from = made.get(c.id) ?? [...made.values()].find((candidate) => candidate.clip.uri === c.uri && candidate.clip.kind === c.kind);
      if (!from || KEEP.some((k) => c[k] !== from.clip[k])) return false;
      const len = clipDuration(c);
      const hasRamp = !!c.speedRamp?.length;
      const sp = hasRamp ? "curve" : (from.clip.speed === c.speed ? from.shot.sp : Object.keys(SPEED).find((k) => SPEED[k] === c.speed));
      if (!sp) return false; // a fixed speed the studio has not (it has slow, normal, fast)
      const base = from.shot;
      const cs = { ...(base.cs ?? {}) };
      if (hasRamp) {
        const segments = buildSpeedRampSegments(c.speedRamp!, c.end - c.start, { fallbackSpeed: c.speed, maxSegmentDuration: 0.2 });
        const sample = (timelineTime: number) => {
          const segment = segments.find((item) => timelineTime <= item.outputEnd + 0.0001) ?? segments[segments.length - 1];
          return segment?.speed ?? c.speed;
        };
        cs.curve = { a: sample(0), b: sample(len * 0.25), c: sample(len * 0.5), d: sample(len * 0.75), e: sample(len) };
      }
      if (c.reverse !== from.clip.reverse) cs.rev = c.reverse;
      if (c.rotation !== from.clip.rotation) cs.rot = c.rotation;
      if (c.mirror !== from.clip.mirror) cs.fh = c.mirror;
      if (c.flip !== from.clip.flip) cs.fv = c.flip;
      if (c.fit !== from.clip.fit) cs.fit = c.fit === "contain";
      if (c.muted !== from.clip.muted || c.volume !== from.clip.volume) cs.vol = c.muted ? 0 : c.volume;
      list.push({ ...from.shot, ...(Object.keys(cs).length ? { cs } : {}), start: t, end: t + len, in: c.start, sp, tr: c.transition === "hard" ? undefined : c.transition, efx: c.effect, uk: c.keyframes ?? from.shot.uk });
      t += len;
    }
    return (await call<{ ok: boolean }>("edit", { shots: list, overlays: p.overlays })).ok;
  },
  /** a tool opened in the editor: the studio keeps the Reel as it is now (its ✕ brings it back); false: an older website */
  keepPoint: async () => { if (!held) return false; try { return (await call<{ ok: boolean }>("keepPoint")).ok; } catch { return false; } },
  /** the tool's ✕: the studio's Reel back as it was when the tool opened (shots with their own looks, texts, layers) */
  backToPoint: async () => {
    if (!held) return { ok: false as const };
    const result = await call<{ ok: boolean; state?: { edit?: EngineShot[]; overlays?: ReelProject["overlays"] } }>("backToPoint").catch(() => ({ ok: false, state: undefined }));
    if (!result.ok || !Array.isArray(result.state?.edit)) return { ok: false as const };
    return { ok: true as const, clips: shotsOf(result.state.edit, sources), overlays: textsOf(result.state.overlays) };
  },
  /** Studio history (including advanced tools) mapped back into the phone's clip model. */
  undo: async () => {
    if (!held) return { ok: false as const };
    const result = await call<{ ok: boolean; state?: { edit?: EngineShot[]; overlays?: ReelProject["overlays"] } }>("undo");
    if (!result.ok || !Array.isArray(result.state?.edit)) return { ok: false as const };
    return { ok: true as const, clips: shotsOf(result.state.edit, sources), overlays: textsOf(result.state.overlays) };
  },
  redo: async () => {
    if (!held) return { ok: false as const };
    const result = await call<{ ok: boolean; state?: { edit?: EngineShot[]; overlays?: ReelProject["overlays"] } }>("redo");
    if (!result.ok || !Array.isArray(result.state?.edit)) return { ok: false as const };
    return { ok: true as const, clips: shotsOf(result.state.edit, sources), overlays: textsOf(result.state.overlays) };
  },
  /** Ask Studio for another locally generated edit, then map its shots back to the native clip model. */
  remix: async () => {
    if (!held) return { ok: false as const };
    const result = await call<{ ok: boolean; state?: { edit?: EngineShot[]; overlays?: ReelProject["overlays"] } }>("remix");
    if (!result.ok || !Array.isArray(result.state?.edit)) return { ok: false as const };
    return { ok: true as const, clips: shotsOf(result.state.edit, sources), overlays: textsOf(result.state.overlays) };
  },
  /** a choice in one of the editor's tools, made in the studio as on the website (its button `attr`=`value` in `box`,
   * or its input `box` set to `value`), the editor's changes sent first: the Reel's clips after it; null when the studio
   * does not hold this Reel as it is (then the phone does what it can) */
  tool: (op: string, args: Record<string, unknown> = {}) => call<Record<string, unknown>>(op, args),
  /** the creator's own beat markers (add at `time`, del the one there, clear): the Reel's clips after the edit is made again */
  mark: async (p: ReelProject, op: "add" | "del" | "clear", time: number) => {
    if (!(await engine.edit(p))) return null;
    const r = await call<{ ok: boolean; state?: { edit?: EngineShot[] } }>("mark", { op, time });
    return r.ok && Array.isArray(r.state?.edit) ? shotsOf(r.state!.edit!, sources) : null;
  },
  addLayer: (uri: string, name: string) => call<Record<string, unknown>>("layerAdd", { path: pathOf(uri), name }),
  set: async (p: ReelProject, box: string, value: string | boolean, attr?: string) => {
    if (!(await engine.edit(p))) return null;
    return shotsOf((await call<EngineReel>("set", { box, value, ...(attr ? { attr } : {}) })).state.edit, sources);
  },
  /** for the native export: the Reel's whole sound as a WAV on the phone (null: no sound), and what the studio decided from the plan and these choices */
  exportMix: (name: string, o: ExportChoice = {}) => call<{ path: string | null; plan: StudioExportPlan; tip?: string | null }>("exportMix", { name, ...o }),
  /** the finished video read back and checked against the edit: retake says making it again should fix it */
  checkExport: (uri: string) => call<{ verdict: ExportVerdict | null }>("checkExport", { path: pathOf(uri) }),
  /** a finished Reel saved to My Reels too */
  saveToMyReels: (uri: string, name: string) => call("saveToMyReels", { path: pathOf(uri), name }),
  /** the website's Export sheet with these choices: what the plan and the phone allow, the size, the file name, My Reels */
  exportOptions: (o: ExportChoice = {}) => call<ExportOptions>("exportOptions", o),
  /** the Reel's look now (its colour grade), for the editor's player; null: the studio does not hold this Reel */
  look: () => call<ReelLook>("look").catch(() => null),
  /** the Reel's picture at `t` exactly as the studio makes it (null: it could not) */
  frame: (t: number) => call<{ src: string }>("frame", { t }).then((r) => r.src || null).catch(() => null),
  /** Proceed after a Cancel: the song goes on from where it stopped */
  songAgain: () => call<SongAnalysis>("songAgain"),
  /** The popup's Cancel: the studio stops what is running; what is done stays done */
  cancel: () => call<{ ok: boolean }>("cancel"),
  /** Next after the clips: Shubix AI's question, then its work; false when the person closed the question or cancelled */
  /** Shubix AI edits the Reel; `free`: the Free edit chosen before Make (board BS-Phone 2): the phone's own cut on the beat, no credits */
  ai: (free = false) => call<{ went: boolean }>("ai", { free }).then((r) => r.went),
  /** Make new Reel: charged as a new Reel; Keep old Reel: the studio holds that Reel again */
  newReel: () => call<{ ok: boolean }>("newReel"),
  keptOldReel: () => call<{ ok: boolean }>("keptOldReel"),
  /** the good footage in the clips read (whole seconds; `exact`: not rounded), the Reel's length, and the song's beat (seconds apart, 0: none) */
  // `order`: the clips' order the Reel is made in ("order": In my order, "mix"): measured for it, so the length set from it is
  // the one the Reel can fill (measured as Mix, then made In my order, the clips were slowed to 0.34x to fill the song)
  footage: (order?: string) => call<{ have: number; need: number; exact?: number; period?: number; clips?: number }>("footage", order ? { order } : {}),
  /** Shubix AI's price for this Reel and the balance */
  aiPrice: () => call<{ on: boolean; cost: number; balance: number | null; paid: boolean }>("aiPrice"),
  /** whether this person's plan has Shubix AI */
  aiOn: () => call<{ on: boolean }>("aiState").then((r) => r.on),
  /** a new Reel: nothing of the Reel before it stays (song, clips, edit, AI, cards) */
  fresh: () => restart(),
  /** what Shubix AI planned for the Reel the studio holds: its story and a line per shot; null when it did not edit it */
  aiPlan: () => call<AiPlan | null>("aiPlan"),
  /** what Shubix AI did to the Reel the studio holds (looked at the clips, the pace, the plan, could not), with its time */
  history: () => call<ChatLine[]>("history"),
  /** everything the studio is doing stops (the person left the screen that asked for it) */
  stop: () => restart(),
  /** the clips' smooth copies the studio made (4K / HDR / 60 fps / a changing frame rate), saved on the phone: the
   * phone's preview and export play these, so heavy footage never stutters or stalls (`name`: the clip as sent) */
  copies: () => call<{ name: string; path: string; w: number; h: number; photo?: number }[]>("copies").catch(() => []),
  /** the clips' small preview copies, by the clip's name (null: none), waited for at most `wait` seconds */
  previews: (wait = 180) => call<Record<string, string | null>>("previews", { wait }).catch(() => ({} as Record<string, string | null>)),
  /** Ask Shubix from the editor: the website's own AI chat on the Reel the studio holds; its plan is applied there and
   * the Reel's clips come back (null: the studio does not hold this Reel) */
  chat: async (p: ReelProject, text: string) => {
    if (!engine.holds(p.id)) return null;
    // the studio's copy could not be brought to this Reel (a change it cannot hold): its answer would put older shots
    // back over the ones on the phone, so the phone's own changes answer instead
    if (!(await engine.edit(p).catch(() => false))) return null;
    chatting = true;
    const r = await call<{ answer: string; applied: boolean; state?: { edit?: EngineShot[]; overlays?: ReelProject["overlays"] } }>("chat", { text }).finally(() => { chatting = false; chatSays.forEach((f) => f("")); });
    return { answer: r.answer, clips: r.applied && Array.isArray(r.state?.edit) ? shotsOf(r.state!.edit!, sources) : null, overlays: textsOf(r.state?.overlays) };
  },
};

// the studio's speeds as the phone plays them (ramps, freezes and curves play at 1× here; the studio's export keeps them)
const SPEED: Record<string, number> = { normal: 1, slow: 0.5, fast: 1.6 };
// each clip the studio made: its shot (engine.edit sends it back changed) and the clip as made (what the studio cannot change)
const made = new Map<string, { shot: EngineShot; clip: ProjectClip }>();
let sources: ProjectClip[] = [];
const KEEP = ["uri", "filter"] as const;
/** The Reel's shots as the phone editor's clips: each shot its part of its clip (from `in`, as long as the shot at its
 * speed), the transition into it and its effect. `list`: the clips the studio kept, in its order (its `src`). */
export function shotsOf(shots: EngineShot[], list: ProjectClip[]): ProjectClip[] {
  made.clear(); sources = list;
  return shots.map((e, i) => {
    const c = list[e.src] ?? list[0], timeline = e.end - e.start;
    const { start, end, speed } = c.kind === "image" ? { start: 0, end: timeline, speed: 1 } : fitShot(timeline, SPEED[e.sp] ?? 1, c.sourceDuration, e.in);
    // the shot's own sound, as the website (csVoiced): it plays only when the studio gave it a volume (talk, a kept
    // moment, a volume keyframe); otherwise the song alone (the clip kept its full sound under the song before)
    const cs = (e.cs ?? {}) as { vol?: number; kx?: { vol?: number }[] }, vol = Number(cs.vol) || 0;
    const voiced = vol > 0 || (Array.isArray(cs.kx) && cs.kx.some((k) => Number(k?.vol) > 0));
    const sound = c.kind === "image" ? {} : { muted: !voiced, volume: voiced ? Math.min(1, vol || 1) : 1 };
    const clip = { ...c, id: `${c.id}-s${i}`, start, end, duration: end - start, speed, transition: e.tr || "hard", ...(e.tr === "whip" && e.trRev ? { trRev: true } : {}), effect: e.efx || undefined, keyframes: e.uk, ...sound, ...(e.cs ? { cs: e.cs } : {}) };
    made.set(clip.id, { shot: e, clip });
    return clip;
  });
}

// the studio's task cards ("studio-task") on the phone's
type TaskEvent = { event: "task"; id: string; kind?: TaskKind; state: "start" | "progress" | "done" | "fail" | "clear"; p: number | null; title?: string; detail?: string };
const shown = new Set<string>(); // the studio's cards on screen now (cleared when it starts again)
/** the editor's own screens show the reading of the song and the clips (Opening your Reel, the timeline): no "Reading your
 * clips" popup over a Reel opened from My Reels (QA 2026-12-14). The AI's and the export's cards still show. */
let readQuiet = false;
export function quietReading(on: boolean) { readQuiet = on; }
/** Match a Reel's own screens follow the Reel's reading (its "ref" task) and show it themselves: no task popup for it */
type RefTask = { id: string; state: string; p: number | null; detail: string };
const refWatch = new Set<(t: RefTask) => void>();
export function watchRef(cb: (t: RefTask) => void) { refWatch.add(cb); return () => { refWatch.delete(cb); }; }
function onTask(t: TaskEvent) {
  if ((t.id === "ref" || t.id === "reflook") && refWatch.size) {
    refWatch.forEach((f) => f({ id: t.id, state: t.state, p: t.p ?? null, detail: t.detail ?? t.title ?? "" }));
    if (shown.delete(t.id)) tasks.clear(t.id);
    return;
  }
  if (readQuiet && (t.kind === "clips" || t.kind === "music" || t.id === "clips" || t.id === "song")) { if (shown.delete(t.id)) tasks.clear(t.id); return; }
  if (t.state === "start" || t.state === "progress") shown.add(t.id); else shown.delete(t.id);
  if (t.state === "start") tasks.start(t.id, t.kind ?? "ai", t.title ?? "", t.detail ?? "");
  else if (t.state === "progress") tasks.update(t.id, t.p, t.detail, t.title);
  else if (t.state === "done") tasks.done(t.id, t.title);
  else if (t.state === "fail") tasks.fail(t.id, safeMessage(t.title ?? ""));   // our words, never a path or a system error
  else tasks.clear(t.id);
}
// everything starts again: what it was doing stops, no card stays
function restart() {
  native?.fresh(); held = ""; shown.forEach((id) => tasks.clear(id)); shown.clear();
}

/* Several Reels from a long video (the website's ClipsFinder, board TV-Phone 5-6): the voice is read on this phone part by
 * part (FileServer /voice16), each part transcribed by Shubix (/api/studio/transcribe), then Shubix AI finds the moments
 * that stand on their own (/api/studio/moments). A moment is cut out on the phone (/copy with a and z) and made as a
 * Talking Reel. */
export type Moment = { start: number; end: number; text: string; score: number; title: string; hook: string; reason: string };
export type MomentLength = "short" | "medium" | "long";
export const MOMENT_LENGTHS: readonly (readonly [MomentLength, string])[] = [["short", "15–35 s"], ["medium", "30–60 s"], ["long", "55–90 s"]];
type Word = { text: string; start: number; end: number };
const PART_SECONDS = 170;
/** an answer that is not a Reel: our words only, and the status (401 sign in, 402/403 the plan) */
class MomentError extends Error { constructor(msg: string, public status = 0) { super(msg); } }
export const momentStatus = (e: unknown) => (e instanceof MomentError ? e.status : 0);
const heard = new Map<string, Word[]>();   // a video's words per language: a new length or number does not read it again
export async function serverCall(path: string, init: { method: string; headers: Record<string, string>; body: unknown }, signal?: AbortSignal) {
  if (!files) throw new MomentError("Making Reels needs the Shubix app (not Expo Go).");
  const token = await tokenStore.get();
  for (let n = 1; ; n++) {
    let r: Response | null = null;
    try { r = await nativeFetch(`http://127.0.0.1:${files.port}${path}`, { ...init, headers: { ...init.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, signal } as never) as unknown as Response; }
    catch (e) { if ((e as { name?: string })?.name === "AbortError") throw e; }
    if (r && (r.ok || !(r.status === 408 || r.status === 429 || r.status >= 500))) {
      if (r.ok) return r.json();
      const j = await r.json().catch(() => ({})) as { error?: string; message?: string };
      throw new MomentError(r.status === 401 ? "Please sign in to find the moments." : safeMessage(j.error || j.message || "", "Our team is working on it. Please try again in a little while. No credits were used."), r.status);
    }
    if (n >= 3) throw new MomentError("Our team is working on it. Please try again in a little while. No credits were used.", r?.status ?? 0);
    await new Promise((ok) => setTimeout(ok, 1000 * n));
  }
}
export async function findMoments(o: { uri: string; seconds: number; lang: string; length: MomentLength; count: number; onStage: (label: string, pct: number) => void; signal?: AbortSignal }) {
  if (!files) throw new MomentError("Making Reels needs the Shubix app (not Expo Go).");
  const path = pathOf(o.uri), wkey = `${path}|${o.lang}`, fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  keepAwake(true, "Shubix is finding your best moments");
  try {
    let words = heard.get(wkey);
    if (!words) {
      const all: Word[] = [], parts = Math.max(1, Math.ceil(o.seconds / PART_SECONDS));
      o.onStage("Listening to the video…", 2);
      for (let i = 0; i < parts; i++) {
        const a = i * PART_SECONDS, z = Math.min(o.seconds, a + PART_SECONDS);
        if (z - a < 0.5) break;
        const res = await nativeFetch(`http://127.0.0.1:${files.port}/voice16?k=${files.key}&p=${encodeURIComponent(path)}&a=${a.toFixed(2)}&z=${z.toFixed(2)}`, { signal: o.signal } as never) as unknown as Response;
        if (!res.ok) throw new MomentError("The voice of this video could not be read. Please try another video.");
        const wav = new Uint8Array(await res.arrayBuffer());
        const r = await serverCall(`/api/studio/transcribe?lang=${encodeURIComponent(o.lang)}`, { method: "POST", headers: { "Content-Type": "audio/wav" }, body: wav }, o.signal) as { words?: Word[] };
        for (const w of r.words ?? []) all.push({ text: w.text, start: +(w.start + a).toFixed(2), end: +(w.end + a).toFixed(2) });
        o.onStage(`Listening to the video… ${fmt(z)} of ${fmt(o.seconds)}`, 2 + ((i + 1) / parts) * 78);
      }
      if (all.length < 20) throw new MomentError("Hardly any talking was found in this video. Clips are found from what people say.");
      words = all; heard.set(wkey, all);
    }
    o.onStage("Shubix AI is finding the best moments…", 85);
    const r = await serverCall("/api/studio/moments", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ words, duration: o.seconds, length: o.length, count: o.count, key: wkey }) }, o.signal) as { clips: Moment[]; by: "ai" | "simple" };
    return r;
  } finally { keepAwake(false); }
}
/** a moment cut out of the video on this phone, its sound kept, at the video's own size (up to 1080 on the short side) */
export async function cutMoment(uri: string, m: { start: number; end: number }) {
  if (!files) throw new MomentError("Making Reels needs the Shubix app (not Expo Go).");
  const pr = await nativeFetch(`http://127.0.0.1:${files.port}/probe?k=${files.key}&p=${encodeURIComponent(pathOf(uri))}`) as unknown as Response;
  if (!pr.ok) throw new MomentError("This moment could not be cut. Please try again.");
  const size = await pr.json() as { w: number; h: number };
  const sc = Math.min(1, 1080 / Math.max(1, Math.min(size.w, size.h)));
  const w = Math.max(2, Math.round(size.w * sc / 2) * 2), h = Math.max(2, Math.round(size.h * sc / 2) * 2);
  const b = Math.round(Math.min(20e6, Math.max(4e6, w * h * 30 * 0.2)));
  keepAwake(true, "Shubix is cutting your moment");
  try {
    const res = await nativeFetch(`http://127.0.0.1:${files.port}/copy?k=${files.key}&p=${encodeURIComponent(pathOf(uri))}&w=${w}&h=${h}&fps=30&b=${b}&gop=0.5&a=${m.start.toFixed(2)}&z=${m.end.toFixed(2)}`, { method: "POST" } as never) as unknown as Response;
    if (!res.ok) throw new MomentError("This moment could not be cut. Please try again.");
    const p = (await res.json() as { path: string }).path;
    return { uri: p.startsWith("file://") ? p : `file://${p}`, w, h, seconds: m.end - m.start };
  } finally { keepAwake(false); }
}

/** a file's sound, one channel (Story Maker's song under the narration), read by the phone */
export async function readMono(uri: string) {
  if (!files) throw new Error("Making Reels needs the Shubix app (not Expo Go).");
  const res = await nativeFetch(`http://127.0.0.1:${files.port}/sound?k=${files.key}&p=${encodeURIComponent(pathOf(uri))}&mono=1`) as unknown as Response;
  if (!res.ok) throw new Error("This song has no sound we can read. Try an MP3, M4A or WAV.");
  const p = pcmOf(await res.arrayBuffer());
  return { mono: p.mono, sr: p.sampleRate };
}
