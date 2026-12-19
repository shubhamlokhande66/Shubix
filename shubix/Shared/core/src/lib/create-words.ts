/**
 * What the Create flow's screens say (Your song, Add your clips), one copy for the website (components/beat/BeatSync.tsx)
 * and the Android app (components/organisms/CreateFlow.tsx). The look is Shared/ui create. Words come back as the English
 * template and its numbers (make-flow.ts Said), so each app shows them in the person's language.
 */
import { clock } from "./beat-sync";
import type { Said } from "./make-flow";

export type MediaTab = "videos" | "photos" | "mix";
export const MEDIA_TABS: readonly (readonly [MediaTab, string])[] = [["videos", "Videos"], ["photos", "Photos"], ["mix", "Mix"]];

/** the add box for clips: its name, its line and what Shubix AI does with them */
export const addWords = (tab: MediaTab) => ({
  title: tab === "photos" ? "Add your photos" : tab === "mix" ? "Add your videos and photos" : "Add your videos",
  line: "Pick them in the order they should play.",
  tag: tab === "photos" ? "Shubix AI moves each photo on the beat" : "Shubix AI finds the best moment in each",
  more: "+ Add more",
});

/** the add box for the song: waiting, being read, or its sound being taken from a video */
export function songAddWords(busy: boolean, fromVideo: boolean) {
  return {
    title: !busy ? "Add your song" : fromVideo ? "✦ Taking the song from your video…" : "Reading the song…",
    line: busy && fromVideo ? "Only the sound is used. The video is not added to your clips. When it is done, Shubix finds its beats and the best part, like any song." : "An MP3, M4A or WAV song file.",
    tag: "Shubix AI finds its beats and the best part",
  };
}
export const FROM_VIDEO = { title: "Use the song from a video", line: "A Reel you saved, a WhatsApp video: only its sound is used" } as const;

/** Shubix AI's strip over the clips: before any, while it reads them, after */
export function clipsSay(a: { total: number; ready: number; reading: boolean }): { title: string; line: Said } {
  if (!a.total) return { title: "Shubix AI reads every clip", line: { t: "It finds the best moments as soon as you add them. 5 or more clips works well." } };
  if (a.reading) return { title: "Shubix AI is reading your clips", line: { t: "Best moments found in {r} of {n}", v: { r: a.ready, n: a.total } } };
  const all = a.ready === a.total;
  return { title: "Shubix AI read your clips", line: { t: `Best moments found in ${all ? "all {n}" : "{r} of {n}"} ${a.total === 1 ? "clip" : "clips"}`, v: { r: a.ready, n: a.total } } };
}

/** Shubix AI's strip on the song: the part it picked, or the song fitted to the clips (Auto) */
export function songSays(a: { fitted: boolean; seconds: number; bpm: number; beats: number; from: number; drop: number | null }): { title: string; line: Said } {
  const n = Math.round(a.seconds), dropIn = a.drop !== null && a.drop >= a.from && a.drop <= a.from + a.seconds;
  if (a.fitted) return { title: "Shubix AI fitted the song to your clips", line: { t: `Your clips are {n} s, so the song plays {n} s${dropIn ? ", with the drop inside" : ""}. Add clips and it follows.`, v: { n } } };
  const facts = [a.bpm ? "{bpm} BPM" : "", a.beats ? "{beats} beats" : "", dropIn ? "the drop at {at} goes on your best moment" : "from {at}"].filter(Boolean).join(" · ");
  return { title: "Shubix AI picked the best part", line: { t: facts, v: { bpm: Math.round(a.bpm), beats: a.beats, at: clock(dropIn ? a.drop! : a.from) } } };
}

/** the line under the length buttons */
export const lengthHint = (auto: boolean, hasClips: boolean) => auto
  ? (hasClips ? "Add or remove clips and the song follows. Drag End to set it yourself (Auto turns off)." : "Switch Auto off to pick 15 s, 30 s, 1 min or your own length.")
  : "Drag on the waveform to choose the part yourself.";
/** Reel length: its buttons (0: Custom) */
export const LENGTH_PICKS: readonly (readonly [number, string])[] = [[15, "15 s"], [30, "30 s"], [60, "1 min"], [0, "Custom"]];

/** How to make it: Shubix AI or the Free edit */
export const HOW_WORDS = {
  ai: { name: "Shubix AI", line: "Best moments, beat transitions, captions, colour" },
  free: { name: "Free edit", line: "A quick cut on the beat, now" },
} as const;
export const howTag = (how: "ai" | "free", cost: number): Said => how === "free" ? { t: "Free" } : cost ? { t: cost === 1 ? "{n} credit" : "{n} credits", v: { n: cost } } : { t: "In your plan" };

/** Beat Reel's start */
export const BEAT_START = { title: "Beat Reel", h1: ["Your clips,", "cut on the beat"], checks: ["Add your own song", "Add your videos or photos", "Shubix edits on the beat", "Preview, make changes and export"], button: "Let's start" } as const;
