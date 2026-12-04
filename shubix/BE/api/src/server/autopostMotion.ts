import crypto from "node:crypto";
import { z } from "zod";
import { mainDb } from "./core/db";
import { ValidationFailed } from "./core/errors";
import { askAiJson } from "./autopostWords";
import { MOTION_DECOR, MotionPalette, MotionPart } from "./autopostStory";

/**
 * Motion styles learnt from trend videos (the owner, 2026-12-03: "mai trend mai video upload karunga aur usase learn
 * karege, restriction mat rakhana"). Admin → Autopost → Motion styles: the owner picks trending motion-graphics Reels;
 * the page takes frames from each (in the browser, a frame about every second) and the AI studies them like a motion
 * designer: the colours and background, what each card is made of (checkboxes, pills, boxes, arrows, shapes, numbers),
 * where it sits, how big, how it comes in and how fast the cards change, and writes real cards of the video in the same
 * parts the maker draws (motion.mjs partsEvents). Every motion video's script is then designed in the manner of these
 * styles (autopostStory.ts motionRules): nothing about the look is fixed in code.
 */

const T = (max: number) => z.string().transform((s) => s.trim().slice(0, max));
export const MotionStyle = z.object({
  name: T(60),
  /** in a few lines: what makes this video look the way it does */
  summary: T(700),
  palette: MotionPalette,
  decor: z.array(z.enum(MOTION_DECOR)).max(5),
  /** what its cards are made of and where they sit (checkboxes on the left, a big number in the middle...) */
  parts: T(900),
  /** how things come in and go, and how fast: a new card every how many seconds, parts one after another... */
  motion: T(700),
  /** the words: weight, case, sizes, highlights, how many on a card */
  text: T(500),
  /** what to always do to look like it */
  rules: z.array(T(200)).max(10),
  /** 2-4 of its real cards, rebuilt in the maker's parts (what the card said, and its parts) */
  examples: z.array(z.object({ about: T(160), parts: z.array(MotionPart).max(14) })).max(4),
});
export type MotionStyleT = z.output<typeof MotionStyle>;
interface Doc { _id: string; brand: string; name: string; style: MotionStyleT; thumb: string; seconds: number; frames: number; on: boolean; at: Date }
const col = async () => (await mainDb()).collection<Doc>("autopost_motion_styles");

const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;
export const LearnIn = z.object({
  brand: z.string().max(40).optional(),
  name: z.string().trim().max(80).default(""),
  /** the video's frames, in order (JPEG data URLs, at most 20, each under ~400 KB) */
  frames: z.array(z.string().max(560_000).regex(JPEG, "a JPEG picture")).min(3).max(20),
  /** when each frame is in the video (seconds) and how long it is */
  times: z.array(z.number().min(0).max(3600)).max(20).default([]),
  seconds: z.number().min(0).max(3600).default(0),
});

const learnPrompt = (v: z.infer<typeof LearnIn>) => `You are a top motion designer. These ${v.frames.length} pictures are frames of ONE trending motion-graphics Reel${v.seconds ? ` (${v.seconds.toFixed(0)} s long)` : ""}${v.times.length ? `, taken at ${v.times.map((t) => `${t.toFixed(1)} s`).join(", ")}` : ""}, in order. Study it so another video can be designed exactly in its manner (never copy its words or brand):
- palette: its background colours (bg, 2-3 hex), accent, soft (a second, lighter colour), text (hex), background (radial, linear or solid) and pattern (none, grid or dots).
- decor: what is over the whole video: progress (a bar at the top), handle (the account name), corners (corner frames), floats (floating shapes), waveform (bars moving with the voice); only what it has.
- parts: what its cards are made of (text, pills, checkboxes, ticks, boxes or panels, lines, arrows, numbers, icons, shapes, progress bars), where they sit on the screen, how big, how many on a card, what is in the accent colour.
- motion: how parts come in (pop, zoom, slide from which side, typed word by word, drawn, counting up, spinning) and go, one after another or together, how fast the cards change (frames that differ show what changed), what the pace feels like.
- text: weight, upper or lower case, sizes, highlights or boxes behind words, how many words on a card.
- rules: the 4-10 things another video must do to look like this one.
- examples: 2-4 of its cards rebuilt as parts on a 1080x1920 screen (x and y in % of it, 50,50 the centre; size in px; at in ms from the card's start; colour: accent, soft, text, white, dark or a hex), as close to what you see as the parts allow; about: what that card was saying.
- name: a short name for this style (like "Neon checklist", "Clean white tips").
Answer only with the JSON asked for.`;

/** one trend video studied and kept as a style */
export async function learnMotionStyle(v: z.infer<typeof LearnIn>) {
  const brand = (v.brand || "shubix").toLowerCase();
  const { data } = await askAiJson(learnPrompt(v), MotionStyle, "motion_style", 240_000, { images: v.frames, effort: "medium" });
  if (!data.examples.length && !data.parts) throw new ValidationFailed("Nothing could be learnt from these frames: is it a motion-graphics video?");
  const doc: Doc = { _id: crypto.randomUUID(), brand, name: v.name || data.name || "Motion style", style: data, thumb: v.frames[Math.floor(v.frames.length / 2)], seconds: v.seconds, frames: v.frames.length, on: true, at: new Date() };
  await (await col()).insertOne(doc);
  return view(doc);
}

const view = (d: Doc) => ({ id: d._id, name: d.name, on: d.on, at: d.at.getTime(), seconds: d.seconds, frames: d.frames, thumb: d.thumb, style: d.style });
export type MotionStyleView = ReturnType<typeof view>;
export async function listMotionStyles(brand = "shubix", n = 60) { return (await (await col()).find({ brand }).sort({ at: -1 }).limit(n).toArray()).map(view); }
export async function changeMotionStyle(brand: string, id: string, c: { on?: boolean; name?: string }) {
  const set: Partial<Doc> = {};
  if (typeof c.on === "boolean") set.on = c.on;
  if (c.name?.trim()) set.name = c.name.trim().slice(0, 80);
  await (await col()).updateOne({ _id: id, brand }, { $set: set });
  return { ok: true };
}
export async function deleteMotionStyle(brand: string, id: string) { await (await col()).deleteOne({ _id: id, brand }); return { ok: true }; }

/** the styles in use, for the motion script's writer ("" when none): it follows the one that fits the video best */
export async function motionStylesText(brand = "shubix") {
  const on = (await (await col()).find({ brand, on: true }).sort({ at: -1 }).limit(6).toArray());
  if (!on.length) return "";
  return `Trend videos the owner chose were studied (below). Pick the ONE style that fits THIS video best (another style for the next video is good) and design every card, the palette and the decor in its manner: its parts, where they sit, their sizes, how they come in, its pace. Its examples are real cards of that video in parts; design your own cards for your own words in the same way (never copy its words).
${on.map((d, i) => `Style ${i + 1}, "${d.name}": ${JSON.stringify({ summary: d.style.summary, palette: d.style.palette, decor: d.style.decor, parts: d.style.parts, motion: d.style.motion, text: d.style.text, rules: d.style.rules, examples: d.style.examples.slice(0, 3) }).slice(0, 5000)}`).join("\n")}
`;
}
