/** Beat Sync's flow brain, shared by the website and the Android app: which step is on screen, which popup is open,
 * which buttons work, what Make and Back do. A plain reducer (no React, no platform), so both apps run the same rules
 * and a test can walk the whole flow. Each app feeds it what its engine reports (the song read, the clips counted, the
 * AI started) and draws what it says. Words are in ./beat-sync.ts.
 *
 * Copied to FE/mobile-app/shared/core/src/lib/beat-flow.ts (FE/web-app/tests/shared-copies.test.ts keeps them alike). */
import type { BeatPopup, BeatStep, ClipSummary, MakeHow } from "./beat-sync";

export type SongIssue = "unreadable" | "too-short" | "no-beat" | "no-sound";
export type Making = "idle" | "before-ai" | "ai" | "done" | "failed";
export type ChatPlace = "song" | "clips" | "editor";

export interface BeatState {
  step: BeatStep;
  song: "none" | "reading" | "ready";
  clips: ClipSummary;
  how: MakeHow;
  /** the plan has Shubix AI */
  aiInPlan: boolean;
  /** a Free-plan user's first Reel: Shubix AI is on the house once */
  firstFreeReel: boolean;
  credits: number;
  /** credits a Shubix AI Reel costs (from the plan / Admin) */
  cost: number;
  making: Making;
  popup: BeatPopup | null;
  chat: ChatPlace | null;
  online: boolean;
}

export const emptyClips: ClipSummary = { total: 0, ready: 0, reading: 0, bad: 0, seconds: 0 };

export function startState(p: Partial<BeatState> = {}): BeatState {
  return { step: "song", song: "none", clips: emptyClips, how: "ai", aiInPlan: true, firstFreeReel: false, credits: 0, cost: 10, making: "idle", popup: null, chat: null, online: true, ...p };
}

export type BeatAction =
  | { type: "song-reading" }
  | { type: "song-ready" }
  | { type: "song-issue"; issue: SongIssue }
  | { type: "clips"; clips: ClipSummary }
  | { type: "how"; how: MakeHow }
  | { type: "next" }
  | { type: "go"; step: BeatStep }
  | { type: "make" }
  /** a button of the open popup, by its place in BEAT_POPUPS (0 = the main one); -1 = closed without a button */
  | { type: "popup"; button: number }
  | { type: "back" }
  | { type: "ai-started" }
  | { type: "made" }
  | { type: "make-failed" }
  | { type: "credits"; credits: number }
  | { type: "online"; online: boolean }
  | { type: "chat"; place: ChatPlace | null }
  | { type: "chat-no-credits" };

const ISSUE_POPUP: Record<SongIssue, BeatPopup> = { unreadable: "a-song-that-can-t-be-read", "too-short": "the-song-is-too-short", "no-beat": "no-clear-beat", "no-sound": "the-video-has-no-sound" };

/** the button under Your song works once the song is read */
export const canNext = (s: BeatState) => s.song === "ready";
/** Make works once there is a clip */
export const canMake = (s: BeatState) => s.song === "ready" && s.clips.total > 0;

/** checks the user already answered for this Make ("Continue without it", "Make a 12 s Reel") */
export interface MakeSkips { bad?: boolean; short?: boolean }

/** what pressing Make opens: the first thing in the way, or the last check before credits are used */
export function makePopup(s: BeatState, skip: MakeSkips = {}): BeatPopup | null {
  if (s.clips.bad > 0 && !skip.bad) return "a-clip-is-broken";
  if (s.clips.ready === 0 && s.clips.reading === 0 && !skip.short) return "too-little-good-video";
  if (s.how === "free") return null;
  if (!s.online) return "no-internet-while-shubix-ai-works";
  if (!s.aiInPlan) return s.firstFreeReel ? "free-plan-the-first-reel" : "choose-how-no-shubix-ai-in-the-plan";
  if (s.credits < s.cost) return "too-few-credits";
  return "shubix-ai-about-to-run";
}

export function beatReducer(s: BeatState, a: BeatAction): BeatState {
  switch (a.type) {
    case "song-reading": return { ...s, song: "reading" };
    case "song-ready": return { ...s, song: "ready" };
    case "song-issue": return a.issue === "no-beat" ? { ...s, song: "ready", popup: ISSUE_POPUP[a.issue] } : { ...s, song: "none", popup: ISSUE_POPUP[a.issue] };
    case "clips": return { ...s, clips: a.clips };
    case "how": return { ...s, how: a.how };
    case "next": return canNext(s) && s.step === "song" ? { ...s, step: "clips" } : s;
    case "go": return { ...s, step: a.step, chat: null };
    case "make": return canMake(s) ? make(s) : s;
    case "popup": return press(s, a.button);
    case "back": {
      if (s.popup) return press(s, -1);
      if (s.chat) return { ...s, chat: null };
      if (s.step === "making") return { ...s, popup: s.making === "ai" ? "cancel-back-or-while-shubix-ai-works" : "cancel-back-or-before-shubix-ai-starts" };
      if (s.step === "clips") return { ...s, step: "song" };
      if (s.step === "song" && (s.song !== "none" || s.clips.total > 0)) return { ...s, popup: "back-or-with-a-song-or-clips-in" };
      return s;
    }
    case "ai-started": return { ...s, making: "ai" };
    case "made": return { ...s, making: "done", step: "edit", popup: null };
    case "make-failed": return { ...s, making: "failed", popup: "making-failed" };
    case "credits": return { ...s, credits: a.credits };
    case "online": return !a.online && s.making === "ai" ? { ...s, online: false, popup: "no-internet-while-shubix-ai-works" } : { ...s, online: a.online };
    case "chat": return { ...s, chat: a.place };
    case "chat-no-credits": return { ...s, popup: "chat-with-no-credits-left" };
  }
}

const make = (s: BeatState, skip: MakeSkips = {}): BeatState => {
  const p = makePopup(s, skip);
  return p ? { ...s, popup: p } : { ...s, popup: null, step: "making", making: "before-ai" };
};
const making = (s: BeatState, how: MakeHow): BeatState => ({ ...s, popup: null, how, step: "making", making: "before-ai" });

/** what each popup's buttons lead to, by place (BEAT_POPUPS order). A button the app handles itself (open Pricing, pick
 * another song) just closes the popup here; the app does its part from the same press. */
function press(s: BeatState, i: number): BeatState {
  const shut = { ...s, popup: null };
  switch (s.popup) {
    case "shubix-ai-about-to-run":
    case "free-plan-the-first-reel":
      return i === 0 ? making(s, "ai") : shut;
    case "choose-how-no-shubix-ai-in-the-plan":   // Get Shubix AI · Free edit · Top up credits
    case "too-few-credits":                         // Get credits · Free edit
      return i === 1 ? making(s, "free") : shut;
    case "a-clip-is-broken":   // Continue without it · Go back
      return i === 0 ? make(shut, { bad: true }) : shut;
    case "too-little-good-video":   // Add clips · Make a 12 s Reel
      return i === 1 ? make(shut, { bad: true, short: true }) : shut;
    case "reading-was-stopped-before-make":   // Continue · Not now · Discard Reel
      return i === 2 ? reset(s) : shut;
    case "cancel-back-or-before-shubix-ai-starts":   // Keep making · Stop (nothing used)
    case "cancel-back-or-while-shubix-ai-works":     // Keep making · Stop (the credits used do not come back)
      return i === 1 ? { ...shut, step: "clips", making: "idle" } : shut;
    case "no-internet-while-shubix-ai-works":   // Try again · Make it with the Free edit
      return i === 1 ? making(s, "free") : i === 0 && !s.online ? s : shut;
    case "making-failed":   // Retry · Close
      return i === 0 ? making(s, s.how) : { ...shut, step: "clips", making: "idle" };
    case "back-or-with-a-song-or-clips-in":   // Discard Reel · Keep working
      return i === 0 ? reset(s) : shut;
    case "no-clear-beat":   // Use it anyway · Choose another song
      return i === 1 ? { ...shut, song: "none" } : shut;
    default:
      return shut;
  }
}

const reset = (s: BeatState) => startState({ aiInPlan: s.aiInPlan, firstFreeReel: s.firstFreeReel, credits: s.credits, cost: s.cost, online: s.online });
