import { z } from "zod";
import { getProvider } from "../ai";

/** Story Maker's "Text & shapes" look: no pictures, every scene an animated card (bold words, pills, checkboxes,
 * numbers, shapes) on a moving gradient, the way trending motion-graphics Reels look. Shubix AI designs each card the way
 * Autopost's motion videos are designed (autopostStory.ts motionRules, Marketing/autopost motion.mjs): nothing about a
 * card's look is fixed in code. Without Shubix AI (the Free plan, or an odd answer) the plain cards below are used. The
 * phone draws and animates the cards (FE/web-app components/studio/cards.ts) and keeps every part on the screen. */

export const PART_KINDS = ["text", "pill", "checkbox", "check", "box", "line", "arrow", "number", "icon", "shape", "progress"] as const;
export const ENTERS = ["pop", "zoom", "fade", "slide-up", "slide-down", "slide-left", "slide-right", "type", "draw", "count", "spin", "none"] as const;
export const SHAPES = ["circle", "ring", "dot", "plus", "triangle", "sparkle", "star", "heart", "square", "cross"] as const;
export const ICONS = ["money", "time", "voice", "star", "heart", "growth", "idea", "fire", "phone", "check"] as const;

const Part = z.object({
  kind: z.enum(PART_KINDS), text: z.string().default(""),
  x: z.number(), y: z.number(), w: z.number().default(0), h: z.number().default(0), size: z.number().default(80),
  colour: z.string().default("text"), fill: z.boolean().default(true),
  style: z.enum(["bold", "regular", "outline", "highlight", "underline"]).default("bold"),
  align: z.enum(["left", "center", "right"]).default("center"),
  at: z.number().default(0), tick: z.number().default(0),
  enter: z.enum(ENTERS).default("pop"), shape: z.enum(SHAPES).default("circle"), icon: z.enum(ICONS).default("star"),
  rotate: z.number().default(0), value: z.number().default(100),
});
export type CardPart = z.infer<typeof Part>;
const Palette = z.object({
  bg: z.array(z.string()).max(3), accent: z.string(), soft: z.string(), text: z.string(),
  background: z.enum(["radial", "linear", "solid"]).default("radial"), pattern: z.enum(["none", "grid", "dots"]).default("none"),
});
export type CardPalette = z.infer<typeof Palette>;
const OneCard = z.object({ parts: z.array(Part).max(10) });
const PaletteOut = z.object({ palette: Palette });
/** a design to try on each card in turn, so cards next to each other differ (the AI still decides) */
const FAMILIES = ["one key word, huge with a highlight", "checkboxes ticking one by one", "comparison: two pills or boxes with an arrow between", "number counting up with a ring round it", "big question with sparkles", "sentence typed in word by word with an underline", "pills appearing one by one", "icon with a bold label"];
const PALETTE_SYSTEM = "You choose the colours of a motion-graphics video (bold text cards on a moving gradient) for a short story: the colours of its mood, easy to read. bg: 2-3 dark hex for the background, accent, soft, text (hex like FF3366); background radial, linear or solid; pattern none, grid or dots.";

const SYSTEM = `You are a top motion designer. A short story or talk becomes a vertical motion-graphics video (1080x1920): NO pictures, only bold animated text cards on a moving gradient, in time with a narrator, the way the trending Canva / After Effects Reels look. You design ONE scene's card as parts (x and y in % of the screen: 50,50 is the centre; keep everything between y 12 and 84 and x 6 and 94):
text (style: bold, regular, outline, highlight = the words on a coloured box, underline; enter "type" reveals it word by word), pill (a rounded label, filled or outlined), checkbox (an empty box whose tick lands at "tick" ms, its words beside it), check (a ticked circle with words), box (a soft panel behind other parts; w and h in %), line, arrow (rotate in degrees: 0 points right, 90 down, -90 up), number (digits; enter "count" counts up to it), icon (money, time, voice, star, heart, growth, idea, fire, phone, check), shape (circle, ring, dot, plus, triangle, sparkle, star, heart, square, cross: for meaning or decoration), progress (a bar filled to value %).
Each part: at (ms from the scene's start when it appears; the narrator says about 2.5 words a second, so the key part lands on its word, parts one after another), enter (pop, zoom, fade, slide-up, slide-down, slide-left, slide-right, type, draw, count, spin, none), colour (accent, soft, text, white, dark or a hex like FF3366), size (px: main words 90-200, labels 50-70, shapes 30-160).
Decide for each card what fits its words: steps or things to know: checkboxes ticking one by one; a comparison: two pills or boxes with an arrow between; a number: counting up with a ring round it; a warning: a cross; a question: big, with sparkles; one key word: huge with a highlight; a feeling: a heart or a soft shape. 2-8 parts on a card; never the same words twice on a card; a shape round a number sits at the number's x and y; at most about 8 words on a card, big and easy to read, in the SAME language and script as the scene; the card shows exactly what ITS scene says, its key words, never a new thought.`;

const HEX = /^[0-9A-F]{6}$/;
const hex = (s: string | undefined, d: string) => { const h = (s ?? "").trim().replace(/^#/, "").toUpperCase(); return HEX.test(h) ? h : d; };
export const DEFAULT_PALETTE: CardPalette = { bg: ["2A1060", "0B0620", "120A33"], accent: "8B5CF6", soft: "C4B5FD", text: "FFFFFF", background: "radial", pattern: "none" };
const cleanPalette = (p: CardPalette): CardPalette => {
  const bg = p.bg.map((h) => hex(h, "")).filter(Boolean);
  return { bg: bg.length >= 2 ? bg.slice(0, 3) : DEFAULT_PALETTE.bg, accent: hex(p.accent, DEFAULT_PALETTE.accent), soft: hex(p.soft, DEFAULT_PALETTE.soft), text: hex(p.text, "FFFFFF"), background: p.background, pattern: p.pattern };
};
const cleanPart = (p: CardPart): CardPart => ({ ...p, text: p.text.replace(/\s+/g, " ").trim().slice(0, 80), colour: p.colour.trim().replace(/^#/, "").slice(0, 12) || "text" });

const part = (kind: CardPart["kind"], o: Partial<CardPart>): CardPart => Part.parse({ kind, x: 50, y: 50, ...o });
// words never the key word: English and the Hinglish ones every sentence has
const STOP = new Set(("the and that with from this then there their they were have been into upon when what which while after before about would could should your yours very more most only also just like over under " +
  "mein main nahi nahin raha rahe rahi tha thi the hai hain aur kya kyun koi kuch sab sabhi ek par pe liye karne karna kiya kar banane banaya bana wala wali usne uske uski unke unki apne apni yeh woh jab tab abhi phir bhi bahut").split(" "));
/** Without the AI: the scene's own words on a card, in turns of four plain designs (a sentence typed in, a key word
 * highlighted, a number counting, a label over the words), so no two cards in a row look alike. */
export function simpleCards(texts: string[]): { palette: CardPalette; cards: { parts: CardPart[] }[] } {
  const cards = texts.map((text, i) => {
    const words = text.replace(/\s+/g, " ").trim().split(" "), short = words.length <= 9 ? words.join(" ") : words.slice(0, 8).join(" ") + "…";
    // the key word: a name inside the sentence (Riya, Shubix), else its longest word that says something
    const plain = words.map((w) => w.replace(/[^\p{L}\p{N}]/gu, "")).filter((w) => w.length > 2 && !STOP.has(w.toLowerCase()));
    const key = plain.find((w) => /^\p{Lu}/u.test(w) && words.findIndex((x) => x.includes(w)) > 0) ||[...plain].sort((a, b) => b.length - a.length)[0] || words[0];
    const num = /\d+/.exec(text)?.[0];
    if (num && !/\d/.test(texts[i - 1] ?? "")) return { parts: [part("shape", { shape: "ring", size: 300, y: 40, colour: "accent", fill: false, enter: "zoom" }), part("number", { text: num, size: 170, y: 40, enter: "count", colour: "text" }), part("text", { text: short, size: 70, y: 64, enter: "type", at: 500, style: "regular" })] };
    switch (i % 4) {
      case 0: return { parts: [part("text", { text: short, size: 96, y: 46, enter: "type" }), part("shape", { shape: "sparkle", size: 70, x: 82, y: 30, colour: "accent", enter: "spin", at: 300 })] };
      case 1: return { parts: [part("text", { text: key, size: 150, y: 42, style: "highlight", colour: "accent", enter: "zoom" }), part("text", { text: short, size: 64, y: 58, style: "regular", enter: "fade", at: 400 })] };
      case 2: return { parts: [part("pill", { text: key, size: 64, y: 34, colour: "accent", enter: "slide-down" }), part("text", { text: short, size: 90, y: 50, enter: "slide-up", at: 300 }), part("line", { w: 30, size: 60, y: 62, colour: "soft", enter: "draw", at: 600 })] };
      default: return { parts: [part("box", { w: 84, h: 26, y: 48, colour: "soft", enter: "fade" }), part("text", { text: short, size: 88, y: 48, enter: "pop", at: 200 }), part("shape", { shape: "dot", size: 40, x: 14, y: 30, colour: "accent", at: 500 })] };
    }
  });
  return { palette: DEFAULT_PALETTE, cards };
}

/** The cards of the scenes (one each, in order): designed by Shubix AI when the plan has it, else the plain ones.
 * One AI call per card, all at once (one call for a whole story took 80 s for 3 scenes: past the AI's 60 s limit, so
 * every story fell back to plain cards, qa 2026-12-04), plus a small one for the colours. A card the AI could not
 * design is a plain one; the rest stay the AI's. */
export async function planCards(texts: string[], ai: boolean): Promise<{ palette: CardPalette; cards: { parts: CardPart[] }[]; by: "ai" | "simple" }> {
  const plain = simpleCards(texts);
  if (!ai) return { ...plain, by: "simple" };
  const story = texts.map((t, i) => `${i + 1}. ${t}`).join("\n"), p = getProvider("general");
  const one = async (i: number) => {
    const out = await p.structured(SYSTEM, `The story's scenes:
${story}

Design the card of scene ${i + 1} only: "${texts[i]}". Make it look unlike the cards of the scenes next to it: here a ${FAMILIES[i % FAMILIES.length]} fits if the words allow it.`, OneCard, { temperature: 0.7, maxOutputTokens: 4000, quick: true });
    if (!out.parts.length) throw new Error("empty card");
    return { parts: out.parts.map(cleanPart) };
  };
  const [pal, ...cards] = await Promise.allSettled([p.structured(PALETTE_SYSTEM, `The story:
${story}`, PaletteOut, { temperature: 0.6, maxOutputTokens: 1500, quick: true }), ...texts.map((_, i) => one(i))]);
  const fails = cards.filter((c) => c.status === "rejected") as PromiseRejectedResult[];
  if (fails.length) console.warn(`story cards: ${fails.length} of ${texts.length} cards could not be designed (plain cards there):`, String(fails[0].reason?.message ?? fails[0].reason).slice(0, 300));
  if (fails.length === texts.length) return { ...plain, by: "simple" };
  return { palette: pal.status === "fulfilled" ? cleanPalette(pal.value.palette) : plain.palette, cards: cards.map((c, i) => (c.status === "fulfilled" ? c.value : plain.cards[i])), by: "ai" };
}
