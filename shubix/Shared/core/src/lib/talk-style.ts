/** Vlog / Talking video, the new design (the Vlog / Talking video canvas, approved 2026-12-14): the words both the website
 * (components/organisms/ClipsFinder.tsx, components/beat/BeatSync.tsx) and the Android app (components/organisms/TalkStyle.tsx)
 * show, so they say the same. The work is the studio's own Talking Reel (engine.ts buildTalk / talk.ts); these are only its
 * screens' words. */
import { clock } from "./beat-sync";

/** a computer's steps on top (board TV-Desk) */
export const TALK_STEPS = ["video", "reel", "making", "edit"] as const;
export type TalkStep = (typeof TALK_STEPS)[number];
export const TALK_STEP_NAMES: Record<TalkStep, string> = { video: "Your video", reel: "Your Reel", making: "Making", edit: "Edit and export" };

/** one video up to 120 minutes; one Reel of the whole talk up to 3 minutes; several Reels from 45 s */
export const TALK_MAX_MINUTES = 120, TALK_ONE_MAX = 180, TALK_MANY_MIN = 45;

/** Several Reels from a long video: the moments Shubix finds in it, how long and how many */
export type Moment = { start: number; end: number; text: string; score: number; title: string; hook: string; reason: string };
export type MomentLength = "short" | "medium" | "long";
export const MOMENT_LENGTHS: readonly (readonly [MomentLength, string])[] = [["short", "15–35 s"], ["medium", "30–60 s"], ["long", "55–90 s"]];
export const MOMENT_COUNTS = [3, 4, 5, 6, 8, 10] as const;

export const TALK_START = {
  title: "Vlog / Talking video",
  eyebrow: "Talking Reel",
  h1: ["Talk.", "We'll make it pop"],
  checks: ["Up to 3 minutes: one Reel at once", "Longer: its best moments, each a Reel", "Pauses cut, captions in your language", "Preview, make changes and export"],
  tags: ["Pauses cut", "Captions", "♪ Music under"],
  button: "Add your talking video",
  drop: "Drop your video here",
  dropTag: "✦ A vlog, tutorial, review, podcast",
  under: `One video up to ${TALK_MAX_MINUTES} minutes, or a few clips. It stays on this device; your original is exported.`,
} as const;

/** Hearing your video (board TV-Phone 2) */
export const HEAR_STEPS = [
  ["read", "Reading your video"],
  ["voice", "Listening for your voice"],
] as const;

/** the steps as the shared Making list draws them: the first while the video is read, then the voice */
export const hearStages = (heard: boolean) => HEAR_STEPS.map(([id, text], i) => ({ id, text, st: (heard ? (i ? "now" : "ok") : i ? "wt" : "now") as "ok" | "now" | "wt", p: null, detail: id === "read" ? "Its length and its sound" : undefined, credits: false }));

/** Your Reel (board TV-Phone 3): every choice is made here, before making */
export const TALK_OPTIONS = {
  captions: ["Captions", "What you say, word by word"],
  aiCaps: ["Shubix AI designs the captions", "Key words big and coloured, never over your face"],
  script: ["Your script", "Names and numbers spelled exactly"],
  lang: ["Language you speak", "Auto finds it; picking it is more exact"],
  broll: ["Pictures for what you say", "A picture over you where it fits your words"],
  dub: ["AI dub", "Your talk said again in another language"],
} as const;
export const TALK_WAYS = { one: "One Reel of it all", many: "Several Reels" } as const;

/** Making (board TV-Phone 6): the studio's task ids (tasks.ts TALK_STEPS: clips, then ai); the captions and the dub are
 * their own tasks and are shown only once they run (a Reel with no captions or dub does not wait on them) */
export const TALK_MAKING_STEPS = [
  ["clips", "Hearing every word"],
  ["ai", "Cutting the pauses, music under your voice"],
] as const;
export const TALK_MAKING_MORE = [
  ["caps", "Shubix AI writing your captions"],
  ["dub", "AI dub: your talk in another voice"],
] as const;
export const TALK_TIPS = [
  ["Every take stays in order.", "Only the silences between your sentences go."],
  ["Fix a word in a tap.", "In the editor, tap a caption and write it your way."],
  ["Your face stays in frame.", "A wide video is fitted, never cut at the sides."],
] as const;

/** What Shubix did (board TV-Phone 7): the talk before and after, the pauses cut, the captions */
export type TalkDone = { total: number; talk: number; cut: number; kept: [number, number][]; lines: number; lang: string; retakes: number };
export function talkDidLine(d: TalkDone): string {
  return [d.cut >= 1 ? `${Math.round(d.cut)} s of pauses cut` : "", d.retakes ? `${d.retakes} retake${d.retakes > 1 ? "s" : ""} left out` : "",
    d.lines ? `${d.lines} caption lines` : "", d.lang].filter(Boolean).join(" · ");
}
export const talkBeforeAfter = (d: TalkDone) => `${clock(d.total)} → ${clock(d.talk)}`;

/** the popups and messages (board TV-Phone 2) */
export const TALK_POPUPS = {
  noVoice: { title: "No voice in this video", body: "Pick a video where someone talks: a vlog, a tutorial, a review. For a video with music, make a Beat Reel.", ok: "Pick another video", other: "Make a Beat Reel", cancel: "Cancel" },
  tooLong: (minutes: number) => ({ title: `This video is ${minutes} minutes`, body: `Pick one up to ${TALK_MAX_MINUTES} minutes. Several clips together can be up to 3 minutes; one long video can be cut into many Reels.`, ok: "Pick another video", cancel: "Cancel" }),
  tooMany: (total: string) => ({ title: `These clips are ${total} in all`, body: "One Reel takes up to 3 minutes of talking. Pick fewer clips, or one long video to cut into several Reels.", ok: "Pick other clips", cancel: "Cancel" }),
  unreadable: "This video couldn't be read. Try an MP4 or MOV.",
  fewWords: "Only a few words were heard. Captions may miss some: add your script to fix them.",
  notMade: "Your Reel couldn't be made from this video. Try another video where you talk.",
} as const;

/** a caption line as the Android renderer draws it (the website draws them in engine.ts drawLine): from a to b on the
 * Reel, y its height (0..1), st its style, ac / bx its colours, sh the shape on its key words, sz its size, its words */
export type CapLine = { a: number; b: number; y: number; st: string; ac?: string; bx?: string; sh?: string; sz?: string; words: { t: string; s: number; e: number; k?: boolean }[] };
