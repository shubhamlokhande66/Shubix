/**
 * A Talking Reel's B-roll on the phone, as the website's "Pictures for what you say" (components/studio/engine.ts
 * brollAuto): the words said, in sentences; the AI picks the moments a picture helps (/api/studio/broll/plan); each is a
 * free stock photo first (Pexels, Pixabay, Unsplash: /api/studio/broll/stock), an AI picture only when none fits, laid
 * over the speaker from the moment its word is said (the owner, 2026-12-03: "ghante" -> a clock, "sher" -> a lion).
 * The pure parts, tested in tests/broll-auto.test.ts.
 */
import { brollCount, brollUntil, brollWordAt, dubSegments } from "@mobile/video-engine";
export type Word = { text: string; start: number; end: number };
export type Sentence = { i: number; start: number; end: number; text: string };

/** the words in sentences: a full stop (। too), a pause over 0.6 s, 12 s or 150 letters end one: the website's own
 * rule (video-engine dub.ts dubSegments), one copy; this file kept its own before */
export const sentences = (words: Word[]): Sentence[] => dubSegments(words);

// when its word is said, how long it stays, how many: the website's own rules, one copy (video-engine dub.ts)
export const wordAt = (word: string, s: Sentence, words: Word[]) => brollWordAt(word, s, words);
export const shownUntil = brollUntil;
export const picturesFor = brollCount;
