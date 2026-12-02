import { z } from "zod";
import { V4_FOR_AI, V4_NAMES } from "./voice/sarvamVoices";

/** How a video looks and sounds, decided by the AI for each video (never fixed in code): the maker only draws what it
 * chose, inside safe limits. The words it writes and the look are made together, so the look follows the content. */
const hex = (fallback: string) => z.string().transform((s) => { const h = s.trim().replace(/^#/, "").toUpperCase(); return /^[0-9A-F]{6}$/.test(h) ? h : fallback; });
const clamp = (lo: number, hi: number, d: number) => z.number().transform((n) => (Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d));

export const Look = z.object({
  /** sentence: the whole sentence as subtitles (stories, devotional); kinetic: small words on top and one key word very
   * big (podcast, talking, tips); karaoke: a few words, the word being said coloured (fast, playful) */
  captions: z.enum(["sentence", "kinetic", "karaoke", "pop"]),
  place: z.enum(["upper", "middle", "lower"]),
  size: z.enum(["small", "medium", "big"]),
  /** the colours (hex): the words, the key words, a second accent */
  text: hex("FFFFFF"), key: hex("FFFFFF"), accent: hex("FFD60A"),
  /** the words of the script shown big or coloured (as they are written in the spoken lines) */
  keywords: z.array(z.string().transform((s) => s.trim().slice(0, 40))).transform((a) => a.filter(Boolean).slice(0, 24)),
  /** the voice: its speed (1 = normal) and its tone */
  pace: clamp(0.6, 1.5, 1),
  /** the pictures' look, for a story (an app video ignores it) */
  pictures: z.enum(["3d", "cinematic", "classical", "anime", "watercolor", "comic", "photo"]),
  tone: z.enum(["calm", "warm", "serious", "friendly", "excited"]),
  /** who speaks (the narrator's voice): one of the human-sounding voices the owner chose */
  narrator: z.enum(V4_NAMES),
});
export type LookT = z.output<typeof Look>;

/** what the AI is told: it is the editor too, and it decides from what the top Reels of this kind do */
export const LOOK_RULES = `look: you are also this video's editor. Decide how it looks and sounds the way the most-watched Indian Reels of THIS kind and mood do (never one style for every video):
- captions: "pop" (one or two words at a time, big and bouncing, the key words in a coloured box: what trending comedy, talking, tips and youth Reels use now), "sentence" (the whole sentence as clean subtitles, in the spoken language's own script: what devotional, mythology and moral story Reels use), "kinetic" (a few small words on top and one key word very big: podcast, talking, tips, motivation), or "karaoke" (a few words, the word being said coloured: fast, fun, comedy).
- place: where the captions sit (upper, middle or lower), clear of faces and the important part of the picture. size: small, medium or big.
- text, key, accent: hex colours that suit THIS video's mood and pictures and read well on them (white text is often right; key and accent: the colour of the feeling, e.g. warm gold or saffron for devotion and epics, red for danger, soft pink for love, cyan or lime for tech and tips). Not yellow by habit.
- keywords: up to 24 words, exactly as written in the spoken lines, that carry the meaning (names, numbers, the twist, the emotion): they are shown big or coloured.
- pictures: the look of the pictures for a story: 3d (3D animated film, cute expressive characters: family, moral and kids stories), cinematic (a realistic film still: drama, history, thrillers), classical (an Indian oil painting: mythology, devotion), anime, watercolor (a soft storybook), comic, photo (real photos). Pick what the most-watched Reels of this story's kind use.
- narrator: the voice that tells it, the one that fits THIS video best (a youth skit or tips: a young casual Reels voice; an epic or history: the dramatic storyteller; a Marathi video: a Marathi voice): ${V4_FOR_AI}.
- pace: how fast the voice speaks (1 is natural; stories and emotion a little slower, comedy and tips natural). tone: calm, warm, serious, friendly or excited. Natural and human, never rushed or shouted.`;
