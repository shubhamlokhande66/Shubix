/** Match a Reel's Style, the new design (the Match a Reel canvas, approved 2026-12-14): the words both the website
 * (components/beat/BeatSync.tsx) and the Android app (components/organisms/MatchStyle.tsx) show, so they say the same.
 * The work is the studio's own Copy a Reel (engine.ts refProfile / ES.ref…); these are only its screens' words. */
import { clock, plural } from "./beat-sync";

/** a computer's steps on top (board MR-Desk): the Reel first, in place of the song */
export const MATCH_STEPS = ["reel", "clips", "making", "edit"] as const;
export type MatchStep = (typeof MATCH_STEPS)[number];
export const MATCH_STEP_NAMES: Record<MatchStep, string> = { reel: "Reel to match", clips: "Your clips", making: "Making", edit: "Edit and export" };

export const MATCH_START = {
  title: "Match a Reel's Style",
  h1: ["Love a Reel?", "Make yours just like it"],
  checks: ["Pick the Reel you love", "Shubix reads its cuts, moves and texts", "Add your own clips", "Your Reel, in the same style"],
  button: "Pick the Reel to match",
  drop: "Drop the Reel here or browse your computer",
} as const;

/** reading the Reel (board MR-3), in the order the studio reads it: the song, the cuts, the moves and colour (all on this
 * device), then its texts and stickers (Shubix AI looks at 10 small frames) */
export const READ_STEPS = [
  ["song", "Its song and beats"],
  ["cuts", "Its cuts and shots"],
  ["look", "Its moves, speed and colour"],
  ["texts", "Its texts and stickers"],
] as const;
export type ReadStep = (typeof READ_STEPS)[number][0];
/** which step the reader is on, from what it says it is doing ("listening to its music", "finding its cuts", …) */
export function readStepOf(what: string): ReadStep {
  const w = what.toLowerCase();
  if (!w || /music|beat|sound|song/.test(w)) return "song";   // (nothing said yet: it starts with its song)
  if (/cut|shot|scene|transition/.test(w)) return "cuts";
  if (/text|sticker|caption/.test(w)) return "texts";
  return "look";
}

/** reading the Reel as the shared Making list draws it: how far, and each step done, running or to come. `what`, `p`: the
 * reader's own progress; textsBusy: Shubix AI is on its texts */
export function readingView(a: { reading: boolean; what: string; p: number; textsBusy: boolean }) {
  const at = a.reading ? READ_STEPS.findIndex(([k]) => k === readStepOf(a.what)) : a.textsBusy ? 3 : 4;
  const pct = a.reading ? Math.round(a.p * 90) : a.textsBusy ? 95 : 100;
  return { pct, stages: READ_STEPS.map(([id, text], i) => ({ id, text, st: (i < at ? "ok" : i === at ? "now" : "wt") as "ok" | "now" | "wt", p: a.reading ? pct / 100 : null, detail: id === "texts" ? "Shubix AI looks at 10 small pictures of it" : undefined, credits: false })) };
}

/** what was read of the Reel, and the song chosen over it */
export interface RefFacts { texts: { t0: number; t1: number; text: string }[] | null; textsBusy: boolean; textsLater?: boolean; stickers: number; words: boolean; sound: boolean; bpm: number; onBeat: number | null; /** another song is used */ own: boolean; ownSong: string }
type Say = (t: string, v?: Record<string, string | number>) => string;
/** its texts in a line (null: it says nothing of texts) */
export const refTexts = (c: RefFacts, say: Say): string | null => !(c.texts || c.textsBusy || c.textsLater) ? null
  : c.textsLater ? say("Read when Shubix AI makes your Reel") : c.textsBusy ? say("Reading…") : `${c.texts?.length ?? 0} ${say("found")}${c.stickers ? ` · ${plural(c.stickers, "sticker")}` : ""}`;
/** its song in a line, and the button that changes it */
export const refSong = (c: RefFacts, say: Say) => ({
  line: c.ownSong ? `${say("Your song")} · ${c.ownSong}` : !c.sound ? say("No song to take") : c.own ? say("Your own song")
    : [c.bpm ? `${c.bpm} BPM` : "", c.onBeat ? `${Math.round(c.onBeat * 100)}% ${say("cuts on the beat")}` : ""].filter(Boolean).join(" · ") || say("Its own song"),
  button: say(c.ownSong ? "Change" : c.sound ? "Different song" : "Add your song"),
});

/** Making (board MR-7): the studio's task ids as in Beat Sync, with the copy's words */
export const MATCH_MAKING_STEPS = (shots: number) => [
  ["song", "Reading its song and beats"],
  ["beats", shots ? `Placing its ${shots} cuts on your clips` : "Placing its cuts on your clips"],
  ["clips", "Preparing and analysing your clips"],
  ["ai", "Shubix AI copying its moves, colour and texts"],
] as const;
export const MATCH_TIPS = [
  ["Its texts are yours to change.", "In the editor, tap a text and write your own words."],
  ["Your song, its style.", "Pick a different song: the cuts move to its beats."],
  ["Keep the style for later.", "Save it in the editor and use it on your next Reels."],
] as const;

export const MATCH_NOTE = "Never a watermark or an @name: only its style is copied.";
export const NOTHING_UPLOADED = "Nothing is uploaded: the Reel is read on this device.";

/** the bar over Your clips: "Reel · 0:24 · 18 shots · Style read ✓" */
export const refBarLine = (dur: number, shots: number) => [clock(dur), plural(shots, "shot")].join(" · ");
/** the AI strip on Your clips: how many shots the copy wants */
export const shotsNeeded = (shots: number, clips: number) =>
  clips === 0 ? `Its Reel has ${plural(shots, "shot")}. Add 5 or more clips: Shubix finds a moment for each shot.`
  : clips * 3 >= shots ? `${plural(clips, "clip")} for ${plural(shots, "shot")}: enough. Shubix picks a moment for each.`
  : `${plural(clips, "clip")} for ${plural(shots, "shot")}: add a few more, or Shubix makes a shorter Reel.`;

/** the match, as the Ready screen says it */
export const matchLine = (total: number) => `Matches the original ${total}%`;
export const MATCH_PARTS = [["rhythm", "Rhythm"], ["transitions", "Transitions"], ["moves", "Camera moves"], ["look", "Look"]] as const;
/** under 75%: why, in plain words (board MR-Phone-2 "Matched less well") */
export const LOW_MATCH = 75;
export function lowMatchWhy(m: { rhythm: number; transitions: number; moves: number; look: number | null }): string {
  const worst = MATCH_PARTS.map(([k, n]) => [n, k === "look" ? m.look ?? 100 : m[k]] as const).sort((a, b) => a[1] - b[1])[0];
  return worst[0] === "Rhythm" ? "Your clips are fewer or shorter than its shots: add more clips for the same cuts."
    : worst[0] === "Look" ? "Your clips' light is far from its look: Shubix got as close as it could."
    : worst[0] === "Camera moves" ? "Its camera moves need moving shots: clips with motion match better."
    : "Some of its transitions need clips that fit them: try other clips or another order.";
}

/** the popups (board MR-Phone-2): what is wrong, what can be done */
export const MATCH_POPUPS = {
  unreadable: { title: "Couldn't read this Reel", body: "Try another video: a saved Reel or a screen recording works best.", ok: "Pick another Reel", cancel: "Cancel" },
  oneShot: { title: "This Reel is one long shot", body: "It has no cuts to copy. Shubix can copy its colour and texts, or make a Beat Reel of your clips.", ok: "Copy its colour and texts", other: "Make a Beat Reel", cancel: "Pick another Reel" },
  // a Reel under 10 s: too short to cut a Reel on (its song is read as a Beat Reel's, which needs 10 s)
  short: { title: "This Reel is too short", body: "It is {n} s long. Pick a Reel of at least 10 s to match.", ok: "Pick another Reel", cancel: "Cancel" },
  noSong: "Its Reel has no song we can read. Add your song: its cuts move to your song's beats.",
  shortClips: (have: number, need: number) => ({ title: "Not enough video", body: `Your clips are ${clock(have)}; its Reel is ${clock(need)}. Add more clips, or make a shorter Reel.`, ok: "Add more clips", other: `Make a shorter Reel · ${clock(have)}` }),
  differentSong: "Different song: its cuts move to your song's beats.",
} as const;
