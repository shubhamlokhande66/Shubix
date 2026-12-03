import { z } from "zod";
import { mainDb } from "./core/db";
import { AppError } from "./core/errors";
import { env } from "./core/config";
import { getAutopostState } from "./autopostJobs";
import { askAiJson } from "./autopostWords";
import { Look, lookRules } from "./autopostLook";
import { getAiSettings, otherVoice, voiceOrDefault, voicesForAi } from "./autopostAiSettings";

/**
 * Autopost's stories (Marketing/autopost: kinds "story", "series", "comedy"): a 45-60 s vertical video told by a voice
 * over pictures (a story, a part of a series like the Mahabharata) or a short 2D cartoon skit with two voices. The AI
 * writes the script, then judges it as a strict editor (hook, conflict, emotion, twist, ending; 0-10 each) and writes
 * it again when it is weak, so only a script with real pull is made. A series follows ONE outline written once and kept
 * (autopost_series): part N is always the same moment of the story, in the story's own order, so the parts never
 * contradict each other; the next part is the one after the last part that was posted (a skipped part is made again).
 * Every video ends by bringing people to Shubix (made with Shubix, follow for the next part).
 */

const DEVANAGARI = /[ऀ-ॿ]/;
const T = (max: number) => z.string().transform((s) => s.trim().slice(0, max));
const Roman = (max: number) => T(max).refine((s) => s.length >= 2 && !DEVANAGARI.test(s), "Roman letters only");

export const STORY_KINDS = ["story", "series", "comedy", "podcast", "motion"] as const;
export const SERIES: Record<string, { name: string; about: string; parts: number; style: string }> = {
  mahabharat: { name: "Mahabharat", parts: 60, style: "painting",
    about: "the Mahabharata as told in Vyasa's epic (its 18 parvas, in their order): from Shantanu and Bhishma's vow to the Pandavas' last journey; faithful to the epic, the well-known version Indians grew up with; no invented events" },
  ramayan: { name: "Ramayan", parts: 40, style: "painting",
    about: "the Ramayana as told in Valmiki's epic (its 7 kandas, in their order): from Rama's birth to his return to Ayodhya; faithful to the epic; no invented events" },
  chanakya: { name: "Chanakya", parts: 20, style: "painting",
    about: "the life of Chanakya (Kautilya) and how he made Chandragupta Maurya king, as history and the well-known traditions tell it; say 'it is said' where only tradition tells it" },
  shivaji: { name: "Chhatrapati Shivaji Maharaj", parts: 30, style: "painting",
    about: "the life of Chhatrapati Shivaji Maharaj, as history tells it (dates and places as historians give them), told with respect" },
};

/** one part of a motion card, placed and timed by the AI (Marketing/autopost motion.mjs partsEvents draws it; it keeps
 * every part on the screen and in limits): nothing about a card's look is fixed in code, the AI designs each card the way
 * the trend videos it studied do (the owner, 2026-12-03: "AI decide karega kaha pe check box, konse shape, fix code mat
 * rakhana") */
export const MotionPart = z.object({
  kind: z.enum(["text", "pill", "checkbox", "check", "box", "line", "arrow", "number", "icon", "shape", "progress"]),
  text: T(80).default(""),
  /** the centre (left edge when align is left), in % of the screen's width and height */
  x: z.number(), y: z.number(),
  /** a box, line or progress bar's width and a box's height, in % of the screen (0: its own) */
  w: z.number().default(0), h: z.number().default(0),
  /** px on a 1080x1920 screen: a text's letters, a shape's or an icon's size */
  size: z.number().default(80),
  /** accent, soft, text, white, dark, black or a hex like FF3366 */
  colour: T(12).default("text"),
  fill: z.boolean().default(true),
  style: z.enum(["bold", "regular", "outline", "highlight", "underline"]).default("bold"),
  align: z.enum(["left", "center", "right"]).default("center"),
  /** when it appears, ms from the line's start; until: when it goes (0: at the card's end); tick: a checkbox's tick */
  at: z.number().default(0), until: z.number().default(0), tick: z.number().default(0),
  enter: z.enum(["pop", "zoom", "fade", "slide-up", "slide-down", "slide-left", "slide-right", "type", "draw", "count", "spin", "none"]).default("pop"),
  shape: z.enum(["circle", "ring", "dot", "plus", "triangle", "sparkle", "star", "heart", "square", "cross"]).default("circle"),
  icon: z.enum(["money", "time", "voice", "star", "heart", "growth", "idea", "fire", "phone", "check"]).default("star"),
  rotate: z.number().default(0),
  /** a progress bar's fill, 0-100 */
  value: z.number().default(100),
});
export type MotionPartT = z.output<typeof MotionPart>;
const Card = z.object({
  /** the card as the AI designed it, part by part (drawn when there is any) */
  parts: z.array(MotionPart).max(14).default([]),
  /** a ready layout, only when parts is empty */
  layout: z.enum(["big", "number", "pills", "list", "question", "statement", "split"]),
  icon: z.enum(["none", "money", "time", "voice", "star", "heart", "growth", "idea", "fire", "phone", "check"]).default("none"),
  top: T(70).default(""), main: T(90).default(""), bottom: T(90).default(""), items: z.array(T(32)).max(4).default([]),
});
const Hex = z.string().transform((x) => { const h = x.trim().replace(/^#/, "").toUpperCase(); return /^[0-9A-F]{6}$/.test(h) ? h : ""; });
/** a motion video's colours and background, chosen by the AI (from the trend videos it studied) */
export const MotionPalette = z.object({
  bg: z.array(Hex).max(3).transform((a) => a.filter(Boolean)), accent: Hex, soft: Hex, text: Hex,
  background: z.enum(["radial", "linear", "solid"]).default("radial"),
  pattern: z.enum(["none", "grid", "dots"]).default("none"),
});
export const MOTION_DECOR = ["progress", "handle", "corners", "floats", "waveform"] as const;

const Scene = z.object({
  say: T(400),
  speaker: z.enum(["narrator", "a", "b"]),
  visual: T(500),
  search: T(80),
  mood: z.enum(["calm", "tense", "sad", "happy", "funny", "epic"]),
  /** how the still picture comes alive (free, drawn by FFmpeg in the maker: Marketing/autopost story.mjs moving) */
  move: z.enum(["push-in", "pull-out", "pan-left", "pan-right", "tilt-up", "tilt-down", "shake", "still"]),
  fx: z.enum(["none", "embers", "snow", "rain", "dust", "mist", "glow"]),
  grade: z.enum(["natural", "warm-gold", "cool-blue", "dark-red", "night", "sepia"]),
  /** where it happens, without any person: a cartoon's background is drawn from it (the characters are put on it) */
  place: T(300),
  /** a cartoon skit: what the speaker does while saying it (Marketing/autopost cartoon.mjs draws it) */
  action: z.enum(["talk", "walk-in", "walk-out", "walk-to", "jump", "turn-away", "nod"]),
  /** the on-screen caption: the line in simple Indian English (captions are English for now, the voice Hindi or
   * Marathi: the owner, 2026-12-03), where it sits and how it shows, varied from scene to scene */
  caption: T(300).default(""),
  capPlace: z.enum(["upper", "middle", "lower"]).optional(),
  capStyle: z.enum(["pop", "sentence", "kinetic", "karaoke"]).optional(),
  /** pictures of what the line names, shown the moment the word is said ("ghante" -> a clock, "sher" -> a lion: the
   * owner, 2026-12-03, the picture follows the words, never one picture for everything) */
  cutaways: z.array(z.object({ word: T(60), visual: T(400) })).max(2).default([]),
  /** a motion-graphics video: the animated card of this line (Marketing/autopost motion.mjs draws it) */
  card: Card.optional(),
});
export const StoryScript = z.object({
  title: Roman(95),
  hook: z.object({ screen: Roman(60), say: T(240), visual: T(500).default(""), caption: T(240).default(""), card: Card.optional() }),
  characters: z.array(z.object({ id: z.enum(["a", "b"]), name: T(40), look: T(300), voice: z.enum(["male", "female"]), speaker: T(60) })).max(2),
  /** where and when it happens and who the people are, for every picture ("rural Bihar, India, 1960s: Indian villagers") */
  world: T(240).default(""),
  /** a motion-graphics video: its colours */
  theme: z.enum(["violet", "sunset", "ocean", "forest", "gold", "mono", "shubix"]).optional(),
  /** a motion-graphics video: its own colours and background, and what is over the whole video */
  palette: MotionPalette.optional(),
  decor: z.array(z.enum(MOTION_DECOR)).max(5).optional(),
  scenes: z.array(Scene).min(4).max(45),
  ending: z.object({ screen: Roman(70), say: T(240), caption: T(240).default(""), card: Card.optional() }),
  caption: T(900),
  hashtags: z.array(T(40)).transform((a) => a.map((h) => (h.startsWith("#") ? h : `#${h}`).replace(/\s+/g, "")).filter((h) => h.length > 2).slice(0, 12)),
  /** how it looks and sounds: the AI decides for each video (autopostLook.ts) */
  look: Look,
});
export type StoryScriptT = z.output<typeof StoryScript>;

const Review = z.object({
  hook: z.number().min(0).max(10), conflict: z.number().min(0).max(10), emotion: z.number().min(0).max(10),
  twist: z.number().min(0).max(10), ending: z.number().min(0).max(10), accurate: z.boolean(),
  /** a story: Shubix is the story's turn, and only what Shubix really does is said (STORY_PROMO) */
  promo: z.boolean().default(true), fixes: z.array(T(300)).max(8),
});
const Outline = z.object({ episodes: z.array(z.object({ title: T(80), events: T(600) })).min(5).max(80) });

export const StoryIn = z.object({
  brand: z.string().max(40).optional(),
  kind: z.enum(STORY_KINDS),
  lang: z.enum(["hinglish", "hindi", "marathi", "english"]).default("hindi"),
  series: z.string().max(40).optional(),
  topic: z.string().max(120).optional(),
  /** the month plan's idea for this video, its length, and the owner's comment when it is made again */
  idea: z.string().max(400).optional(),
  seconds: z.number().int().min(20).max(300).optional(),
  note: z.string().max(1000).optional(),
  /** the earlier version's title (a remake: not the same video again) */
  before: z.string().max(200).optional(),
  /** the owner's (or a user's) own script: its words are kept, the AI splits it into scenes and designs the video */
  script: z.string().max(6000).optional(),
});

const ROMAN_READ = " Everything READ on screen (title, hook.screen, ending.screen, every caption) is in simple, natural Indian ENGLISH (for now all captions are English, whatever language is spoken: the owner, 2026-12-03)";
const LANG: Record<string, string> = {
  hindi: `Hindi. Everything spoken (say) in Devanagari Hindi, simple and gripping, the way a great storyteller speaks.${ROMAN_READ} (like "Why did Ganga give away her seven sons?").`,
  hinglish: `Hinglish: spoken lines (say) in Devanagari Hindi with the everyday English words young Indians use.${ROMAN_READ} (like "Nobody saw this twist coming").`,
  marathi: `Marathi. Everything spoken (say) in Devanagari Marathi, simple and gripping.${ROMAN_READ} (like "The husband started making the Reel, and then...").`,
  english: "English (Indian audience, simple words).",
};
const SHUBIX = "Shubix (shubix.in, a website and an Android app) is an Indian app that makes Reels by itself: pick clips and a song and it cuts them into a Reel on the beat in one tap (Beat Reel); photos made into a Reel (Photo Reel); a talking video's pauses cut, word-by-word captions added and the talk dubbed into Hindi, Marathi and other Indian languages in natural Indian AI voices (Vlog / Talking video); any Reel's style put on your own clips (Match a Reel's style). Free to start. Never claim anything else about it: no number of users, no prices, no promise of views, followers or money.";
/** a "story" is an ad for Shubix told as a story (the owner, 2026-12-03: "story acchi honi chahiye na ki kuch bhi
 * story, app ka promo hona chahiye"); series, comedy, podcast and motion stay as they are */
export const STORY_PROMO = "a short story that is an ad for Shubix, told the way the best Indian brand story-ads are (an emotional or funny little film, never a list of features): ONE relatable Indian person with a real, specific problem Shubix solves, the stakes felt, a low moment, then Shubix is the turn and the payoff";

/** a motion video: the AI is its motion designer, every card its own design (motion.mjs draws the parts), in the manner
 * of the trend videos it studied (autopostMotion.ts) */
export const motionRules = (learned: string) => `- card (THIS video is motion graphics: every scene has one, and hook.card and ending.card too): YOU are this video's motion designer. Design each card yourself as parts on a 1080x1920 screen (x and y in % of it: 50,50 is the centre; keep everything between y 10 and 86 and x 5 and 95, clear of the app's buttons):
  text (style: bold, regular, outline, highlight = the words on a coloured box, underline; enter "type" reveals it word by word), pill (a rounded label, filled or outlined), checkbox (an empty box whose tick lands at "tick" ms, the moment the voice says it, its words beside it), check (a ticked circle with words), box (a panel behind other parts; w and h in %), line, arrow (rotate in degrees: 0 points right, 90 down, -90 up), number (digits as said; enter "count" counts up to it), icon, shape (circle, ring, dot, plus, triangle, sparkle, star, heart, square, cross: for meaning or decoration), progress (a bar filled to value %).
  Each part: at (when it appears, ms from the line's start: parts come in one after another IN TIME WITH THE WORDS, the key part landing on its word), enter (how it comes in), colour (accent, soft, text, white, dark or a hex), size (px: main words 90-220, labels 44-70, shapes 30-160), until (ms, when it goes; 0 = stays to the card's end).
  Decide for each card what fits what the voice says, like a top motion designer would: things to do or know: checkboxes ticking one by one; a comparison: two boxes or pills with an arrow between; a number: counting up, a ring round it; a warning: a cross; a question: big, with sparkles; one key word: huge with a highlight. Never the same design twice in a row; 3-9 parts on a card; at most about 8 words on a card, big and easy to read; the card shows exactly what ITS line says (the same meaning, never another thought).
  layout and top/main/bottom/items: the closest ready card (big, number, pills, list, question, statement, split), drawn only if parts is empty.
- hook.card: the scroll-stopper, the biggest and boldest card. ending.card: ending.screen designed (made with Shubix, follow). The last scene is the last fact or the line to save, never "Made with Shubix" or "follow" (the ending says that). visual, place and search: "" for this video; cutaways: none; caption: the card's main idea.
- theme: the nearest named colours (shubix: Shubix's own gold, for every video about Shubix or its features; violet: tech and AI; sunset: emotion and life; ocean: facts and science; forest: money and growth; gold: success and premium; mono: serious). palette: YOUR colours for this video (bg: 2-3 hex for the background, accent, soft, text; background radial, linear or solid; pattern none, grid or dots)${learned ? ", as the trend video you follow uses them" : ", the colours of its mood, easy to read"}; for a video about Shubix keep Shubix's gold (accent D8BD7B). decor: what is over the whole video, only what fits its style: progress (a bar at the top), handle, corners (corner frames), floats (slow floating shapes), waveform (bars moving with the voice).
${learned}`;

/** a video's seconds: as asked, else as long as the owner's script takes to say (about 2.3 words a second), else the kind's */
export const secondsOf = (v: { seconds?: number; script?: string; kind: string }) => v.seconds
  ?? (v.script?.trim() ? Math.max(20, Math.min(300, Math.round(v.script.trim().split(/\s+/).length / 2.3))) : v.kind === "comedy" ? 45 : 50);

function writePrompt(v: z.infer<typeof StoryIn>, extra: { motionStyles?: string; voices?: string; episode?: { part: number; total: number; title: string; events: string; before?: string; after?: string }; recent: string[]; lessons: string }) {
  const ep = extra.episode, s = v.series ? SERIES[v.series] : null;
  const what = v.kind === "series" && ep && s
    ? `Part ${ep.part} of ${ep.total} of a series on ${s.about}.
This part tells ONLY these events (the outline, kept for every part): "${ep.title}": ${ep.events}
${ep.before ? `The part before ended with: ${ep.before}.` : "This is the first part: in one line, say what the series is."} ${ep.after ? `The next part is: ${ep.after} (tease it in the ending, do not tell it).` : "This is the last part: close the series."}
Be faithful to the source: names, relations and events exactly as it tells them; no invented events.`
    : v.kind === "motion"
      ? `A motion-graphics video, the way the trending Canva / After Effects Reels look: NO pictures, only bold animated text cards on a moving gradient, in time with a lively voice that talks to the viewer about ONE thing${v.topic ? `: ${v.topic}` : " (a surprising true fact, a money or career tip, a tech or AI trick, a list of things to know, or Shubix itself)"}: a hook that stops the scroll, then fast facts, one per card, then a line to save and share. Only true facts and numbers.`
    : v.kind === "podcast"
      ? `A podcast clip, the way today's trending Indian podcast Reels look: ONE host (character a) at a big studio microphone speaks straight to the viewer, in the first person, about ONE strong idea${v.topic ? ` on ${v.topic}` : " (money, career, discipline, habits, relationships, a surprising true fact, a life lesson)"}: a bold claim in the first line, then why, one real example, and a line people save and share. Every line is said by a (speaker a), never the narrator. Only true facts and numbers; no medical or money advice to buy anything. Shoot it like a podcast video: the same host in every picture, at the mic in a dark, warm studio with soft bokeh lights; vary the camera (a close-up of the face, a side angle, a wide shot with the mic, hands while talking, a reaction), one single picture each.`
      : v.kind === "comedy"
      ? `A short funny 3D animated cartoon skit (the Pixar-like look of today's most-liked Indian AI comedy Reels) between two characters (a and b) in an everyday Indian situation${v.topic ? ` about ${v.topic}` : " (family, office, college, a shop, relatives, a wedding, cricket, exams, traffic, a WhatsApp group...)"}: relatable, clean (no insults to any group, no politics, no religion jokes), a quick build-up and a punchline that lands, ideally a second twist at the very end. Whoever the joke is about and whoever does its main action is a or b, on screen (never a grandmother, boss or anyone off-screen doing the funny part); a and b look their real ages. Each scene is one moment of the skit; speakers a and b talk (narrator only for one short line if needed).`
      : `A complete short STORY that is a PROMO of the Shubix app: ${STORY_PROMO}${v.topic ? `, about ${v.topic}` : ""}.
- The person and the problem: ONE fictional Indian person a viewer sees themselves in, with a SPECIFIC problem (like a sweet-shop owner whose Diwali posts get no views, a bride's sister who must make the wedding Reel before the guests leave, a village girl whose dance nobody sees, a teacher who wants her lesson heard in Marathi, a young creator with no time or skill to edit, a son making a birthday video of his old parents' photos). Make the viewer FEEL it: the stake, the embarrassment or the dream, the low moment.
- The turn: Shubix, as it really is (what Shubix does is below: only that): in one or two scenes show what they do in it (which feature, said simply: "clips chune, gaana chuna, ek tap") and how fast it is; the phone shown as a picture with a glowing screen, never readable writing on it.
- The payoff: what changes for them (the Reel ready in a minute, the family in tears of joy, the first customers at the shop, the mother hearing the lesson in her own language), and a twist or a warm, funny surprise at the very end.
- It is a story, not a real customer's word: no real names, no "real user", no numbers of views, followers, orders or money.${v.idea ? " If the plan's idea below is not about Shubix, keep only its setting or feeling and make it this kind of Shubix story." : ""}`;
  // a story or series part: a new picture every ~3 s (the way viral story Shorts cut), at most a minute; a skit: its moments
  const told = v.kind !== "comedy";
  const secs = secondsOf(v), words = Math.round(secs * 2.5), scenes = Math.max(5, Math.min(40, Math.round(secs / (told ? 3.2 : 4))));
  return `You are India's best short-video storyteller. Write the script of ONE ${secs} second vertical video (Instagram Reel, YouTube Short).

${what}
${v.idea ? `The plan for this video: ${v.idea}
` : ""}${v.script ? `The owner's own script for this video. Keep its words, facts and order (say them in the language below, in short spoken lines); split it into scenes and design every scene; add nothing that changes its meaning:
"""${v.script}"""
` : ""}${v.note ? `IMPORTANT, the owner saw the earlier version${v.before ? ` ("${v.before}")` : ""} and asks: ${v.note}. Make it exactly so.
` : ""}
Language: ${LANG[v.lang]}
Spoken words in all: about ${words}, never more (the video is ${secs} seconds: a longer one loses people), in about ${scenes} scenes; ${told ? "a new picture with every scene, each scene's say at most 8 words (about 3 seconds: a longer sentence is split into two scenes), so the picture changes every 2-4 seconds the way the most-watched story Reels do; hook.say at most 8 words too" : "each scene 1-2 short sentences"}.${secs > 90 ? " A longer video must still hold every second: a new turn or reveal at least every 20 seconds." : ""}

What makes people watch to the end (follow it):
- hook.visual: in English, the picture of the first 2 seconds: the most shocking, dramatic or emotional moment of the WHOLE video shown first (the climax, a face in shock, the danger, the moment of the twist), so the viewer has to stay to know how it came to that; the characters by name, one single picture, no text.
- hook.say: the first sentence, said in the first 2 seconds: a shock, a question or a stake (never "once upon a time", never a greeting). hook.screen: the same idea in at most 7 words, Roman letters.
- conflict and stakes early; every scene raises the tension or the curiosity; no slow parts, no explaining.
- emotion: one moment that hits (fear, anger, love, sacrifice, laughter).
- a twist or a reveal near the end; ${v.kind === "series" ? "end on a cliffhanger" : "an ending that makes them want to share"}.
- ending.say: one short line: ${v.kind === "series" ? `"Part ${(ep?.part ?? 1) + 1} kal" style: follow Shubix so you do not miss it` : v.kind === "story" ? "the story's last warm line that ties it to Shubix (like \"aapki kahani ka Reel bhi, bas ek tap mein\"); the video adds \"made on Shubix, visit shubix.in\" itself after it, so do not say that" : "follow Shubix for more such stories"}; ending.screen: Roman letters, like ${v.kind === "series" ? `"Made with Shubix · Follow for Part ${(ep?.part ?? 1) + 1}"` : '"Made with Shubix · Follow for more" (never "Part 2": this is not a series)'}.

For each scene:
- say: the spoken words (speaker: ${v.kind === "podcast" ? "a, the host, for every line" : `narrator${v.kind === "comedy" ? ", a or b" : ""}`}).
- visual: what the picture shows, in English, for a picture maker: who (by NAME whenever one of the characters is in it, so their look is kept, plus what they look like), what they do, where, the light and the feeling; one clear moment, one single picture (never a collage), vertical 9:16, no text in it: never a sign, board, plaque, poster, book page or screen with writing (the picture maker writes gibberish).${told && v.kind !== "podcast" ? " Shoot it like an epic film: vary the shots (a close-up of a face, a wide shot, a detail like hands or water), dramatic light, the main person's look exactly as in characters." : ""}
- move, fx, grade: how this still picture comes alive, like a film editor would cut it: move = the camera (push-in on a face or a reveal, pull-out to show the place, pan or tilt across a wide shot, shake on shock, fights and the boom, still for a quiet moment; vary it from scene to scene); fx = what moves over it, only when it belongs in the moment (embers for war, fire and anger, rain for sorrow and storms, snow for cold, dust for desert and old times, mist for mystery and morning, glow for the divine and wonder, none most of the time); grade = the colour of the feeling (warm-gold, cool-blue, dark-red, night, sepia for the past, natural).
- action: ${v.kind === "comedy" ? "what the speaker's body does while saying it (the cartoon is animated from it): talk (stand and talk), walk-in (walks into the scene; for one who was not there or walked out), walk-out (walks away: leaving, giving up, a huff), walk-to (walks up close to the other: confronting, a secret), jump (shock, joy, fear), turn-away (sulking, ignoring, shy), nod (agreeing); vary it like a real cartoon: a lot of movement, never only talk" : "talk"}.
- place: in English, only the place of this scene with no person in it (like "a college exam hall, rows of desks, a wall clock, afternoon light"): ${"the setting"}.
- caption: the same line in simple, natural Indian English for the on-screen subtitles (the meaning, not word by word); hook.caption and ending.caption the same for their lines.
- capPlace and capStyle: where this scene's caption sits (upper, middle or lower, clear of faces) and how it shows (pop: one or two words bouncing in; sentence: the line in one or two rows; kinetic: small words and one big key word; karaoke: the word being said coloured): VARY both from scene to scene the way trending Reels do (never the same place and style all through).
- say: spoken the way a lively young Indian creator talks TO the viewer on Reels ("क्या आपको पता है...", "और सबसे बड़ी बात..."): short sentences, a comma or full stop where a person would pause, real feeling, never like reading a book.
- Never say the same line or fact twice: the first scene goes ON from the hook (it never repeats hook.say), and each scene adds something new.
- Pictures fit the real place: Indian people (doctors, police, crowds) in an Indian story, no foreign flags, logos, brand names or writing on clothes.
- cutaways: up to 2 per scene (about every other scene has one): a thing, animal, place or number the line NAMES that the viewer should SEE the moment it is said (ghante: a big clock; sher: a lion; paise: money; train: a train; dus saal: a calendar). word: that word exactly as written in say; visual: in English, one clear realistic close-up of it, no people unless the word is a person, no text.
${v.kind === "motion" ? motionRules(extra.motionStyles ?? "") : ""}- say: numbers and years written as WORDS the way they are said (in Hindi "उन्नीस सौ अस्सी", "बाईस साल", "पचपन किलोमीटर"; never digits: the voice reads digits one by one).
- say: ONLY the words said aloud: no stage directions, no names before them, nothing in brackets (never "Teacher (laughing): ..."); in Hindi or Marathi each speaker uses the verbs of their own gender (a girl: "मैं जाती हूँ", "मी जाते"; a boy: "मैं जाता हूँ", "मी जातो").
- search: 2-4 English words to find a classic painting of this moment (like "Bhishma vow painting"), or "" when none would exist.
- mood.
${v.kind === "comedy" ? "- visual (this skit): one full 3D animated film frame with a and b IN it by name (their looks kept), acting the line: faces, gestures, the funny moment; a new frame every 3-5 seconds, like the most-liked 3D AI comedy Reels.\n" : ""}characters: ${v.kind === "podcast" ? "only a: the host (name, look kept the same in every picture: an Indian man or woman, age, face, hair, beard, clothes like a black t-shirt or a shirt, as real podcast hosts look; voice: their gender; speaker: the voice that fits them, from the narrator list in look)" : v.kind === "comedy" ? "a and b: name, look (cartoon look kept the same in every picture: age, face, hair, clothes, colours), voice (their gender) and speaker (the voice that fits them, never the narrator's or the other one's; from the narrator list in look)" : "the 1-2 main people of this video as a and b (only for the pictures: everything is still said by the narrator): name, look kept the same in every picture (age, face, hair, clothes, jewellery, colours; as the well-known version shows them) and voice"}.
world: in English, for the picture maker: where and when this happens and who the people are, their skin, clothes and the look of the place (like "rural Bihar, India, 1960s: Indian villagers with brown skin, dhotis and cotton saris, mud houses, rocky hills"); every picture is drawn in it.
title: YouTube title, 40-90 characters, curiosity, Roman letters, ends with #shorts${v.kind === "series" && ep ? `, starts with "${s?.name} Part ${ep.part}:"` : ""}.
caption: 2-4 short lines: what the video is about (no spoilers), a question to make them comment, and that it was made with ${SHUBIX.split(" (")[0]} (free on shubix.in). No hashtags and no links in it.
hashtags: 6-10, relevant, India.
${lookRules(extra.voices ?? "")}${v.kind === "podcast" ? `
- for this podcast: captions "pop" or "kinetic" (two or three words at a time), key #FFD400 (the yellow key word of trending podcast Reels), text white, place lower, pictures "photo" or "cinematic"; narrator: the same voice as the host's speaker.` : ""}

${SHUBIX}
Never reuse or lightly reword these earlier titles of ours: ${JSON.stringify(extra.recent).slice(0, 2500)}
${extra.lessons}Answer only with the JSON asked for. Your own words; never copy anyone's lines, lyrics or scripts.`;
}

function reviewPrompt(v: z.infer<typeof StoryIn>, script: StoryScriptT) {
  return `You are a strict editor of viral Indian short videos.${v.kind === "story" ? ` This story is an ad for Shubix (${STORY_PROMO}). promo: false if Shubix is not the clear turn of the story, if it only appears at the end, if the story could be told without it, or if it says anything about Shubix that is not in this: ${SHUBIX} Score emotion and ending as an ad film: does the viewer feel it and want to try the app?` : " promo: true."} Score this ${v.kind} script 0-10 on each: hook (the first 2 seconds stop the scroll), conflict (stakes, tension that rises), emotion (a moment that hits), twist (a surprise or reveal; for a series part, the cliffhanger), ending (makes people follow, share or comment). 7 is average; 9-10 only for the best videos on YouTube Shorts. accurate: false if any name, relation, date, number, distance, event or fact is wrong, invented or doubtful (check every real person's name and their family's names against what is well known: the wife, parents and children of a real person by their real names only)${" or if any scene's on-screen words (caption or card) say something different from its spoken line (say): the screen must show what the voice says, line by line"}${v.kind === "comedy" ? " or if any joke insults a group, or if any line is said by the wrong character (one who speaks to or about themselves by their own name, or says what only the other knows)" : ""}. fixes: the concrete changes that would make it a 9 (say exactly what to change).

The script: ${JSON.stringify(script).slice(0, 9000)}

Answer only with the JSON asked for.`;
}

const db = async () => (await mainDb()).collection<{ _id: string; episodes: { title: string; events: string }[]; at: Date }>("autopost_series");

/** the series' outline, written once (the AI asked for the source's own order) and kept: every part is told from it */
export async function seriesOutline(id: string) {
  const s = SERIES[id];
  if (!s) throw new AppError("No such series.", { code: "SERIES_UNKNOWN", status: 400 });
  const col = await db(), have = await col.findOne({ _id: id });
  if (have?.episodes.length) return have.episodes;
  const { data } = await askAiJson(`Split ${s.about} into exactly ${s.parts} parts, in the source's own order, each part one gripping episode for a 50-second video (title, and its events in 2-4 sentences with the real names). Together the parts tell the whole story with no gaps and no repeats; nothing invented. Titles in English. Answer only with the JSON asked for.`, Outline, "series_outline", 300_000);
  await col.updateOne({ _id: id }, { $set: { episodes: data.episodes, at: new Date() } }, { upsert: true });
  return data.episodes;
}

/** the part to make next: the one after the last part of this series that was posted (a made but skipped part comes again) */
export async function nextPart(brand: string, series: string): Promise<number> {
  const { state } = await getAutopostState(brand);
  const posted = state.jobs.filter((j) => j.status === "posted" && (j.plan as { series?: string } | undefined)?.series === series).map((j) => Number((j.plan as { part?: number }).part) || 0);
  return (posted.length ? Math.max(...posted) : 0) + 1;
}

/** the words said aloud in a script: its hook, scenes and ending */
export const spokenWords = (s: Pick<StoryScriptT, "hook" | "scenes" | "ending">) => [s.hook.say, ...s.scenes.map((x) => x.say), s.ending.say].join(" ").split(/\s+/).filter(Boolean).length;
const total = (r: z.output<typeof Review>) => (r.hook + r.conflict + r.emotion + r.twist + r.ending) / 5;

/** how many of a motion script's cards are plain (under 3 parts, or only text), when more than a third are; else 0 */
export function plainCards(s: StoryScriptT) {
  const cards = [s.hook.card, ...s.scenes.map((x) => x.card), s.ending.card];
  const n = cards.filter((c) => !c || c.parts.length < 3 || c.parts.every((p) => p.kind === "text")).length;
  return n > cards.length / 3 ? n : 0;
}

/** one story's script: written, judged, written again when weak (at most twice), the best kept */
export async function storyScript(v: z.infer<typeof StoryIn>) {
  const brand = (v.brand || "shubix").toLowerCase();
  const { state } = await getAutopostState(brand);
  const recent = state.jobs.filter((j) => j.title).slice(-25).map((j) => String(j.title));
  let episode: Parameters<typeof writePrompt>[1]["episode"], part: number | undefined;
  if (v.kind === "series") {
    // the series on now: the one asked for, else the first one not finished yet (one at a time: people follow it part by part)
    if (!v.series) for (const id of Object.keys(SERIES)) if (await nextPart(brand, id) <= SERIES[id].parts) { v = { ...v, series: id }; break; }
    if (!v.series || !SERIES[v.series]) throw new AppError("A series video needs a known series.", { code: "SERIES_UNKNOWN", status: 400 });
    const eps = await seriesOutline(v.series);
    part = Math.min(await nextPart(brand, v.series), eps.length);
    const e = eps[part - 1];
    episode = { part, total: eps.length, title: e.title, events: e.events, before: eps[part - 2]?.title, after: eps[part]?.title };
  }
  const { lessonsText } = await import("./autopostPlan");
  const ai = await getAiSettings();
  const motionStyles = v.kind === "motion" ? await (await import("./autopostMotion")).motionStylesText(brand).catch(() => "") : "";
  const prompt = writePrompt(v, { episode, recent, lessons: await lessonsText(brand), voices: voicesForAi(ai), motionStyles });
  let best: { script: StoryScriptT; score: number; review: z.output<typeof Review> } | null = null, text = prompt, model = "";
  // at most two scripts, the second only when the first is weak or wrong; the editor is the small model (scoring needs
  // no big one): about Rs 2-3 a script instead of Rs 8-20 (owner, 2026-12-02)
  for (let round = 0; round < ai.scriptTries; round++) {
    const w = await askAiJson(text, StoryScript, "story_script", 300_000); model = w.model;
    const { data: review } = await askAiJson(reviewPrompt(v, w.data), Review, "story_review", 120_000, { model: ai.reviewModel });
    // too long for its seconds (a 40 s video came out 69 s, qa 2026-12-02): weak, written again shorter
    // Hindi and Marathi said in Devanagari (Roman Hindi sounds wrong to the Indian voice, 2026-12-02)
    const roman = ["hindi", "hinglish", "marathi"].includes(v.lang) && w.data.scenes.filter((x) => !DEVANAGARI.test(x.say)).length > w.data.scenes.length / 4;
    const said = spokenWords(w.data), most = Math.round(secondsOf(v) * 2.5 * 1.15), long = said > most;
    // a motion video's cards must be designed, not two lines of text (the first ones came as plain text, laptop 2026-12-03)
    const plain = v.kind === "motion" ? plainCards(w.data) : 0;
    const noPromo = v.kind === "story" && !review.promo;
    const score = (review.accurate ? total(review) : total(review) - 3) - (long ? 2 : 0) - (roman ? 3 : 0) - (plain ? 2 : 0) - (noPromo ? 3 : 0);
    if (!best || score > best.score) best = { script: w.data, score, review };
    if (review.accurate && !long && !roman && !plain && !noPromo && score >= ai.passScore) break;
    text = `${prompt}\n\nYour last script scored ${score.toFixed(1)}/10${review.accurate ? "" : " and had a WRONG fact"}${noPromo ? " and was NOT a Shubix promo (Shubix must be the turn of the story, as it really is)" : ""}${long ? ` and was TOO LONG (${said} spoken words; at most ${most})` : ""}${roman ? " and its spoken lines (say) were in Roman letters: write every say in Devanagari" : ""}${plain ? ` and ${plain} of its cards were plain (fewer than 3 parts, or only text): design every card with real parts (checkboxes, pills, boxes, arrows, numbers, icons, shapes), big and in time with the words` : ""}. Write it again, much stronger. The editor said: ${review.fixes.join(" | ")}\nThe last script: ${JSON.stringify(w.data).slice(0, 6000)}`;
  }
  // still in Roman letters after the rewrites: the spoken lines put into Devanagari, word for word (the voice reads
  // Devanagari naturally; Roman Hindi sounded wrong, 2026-12-03)
  const sc = best!.script;
  // a scene that only says the ending again (the ending came twice, laptop 2026-12-03)
  const same = (x: string) => x.replace(/[\s.,!?।]+/g, "");
  sc.scenes = sc.scenes.filter((x, i) => i < 3 || (same(x.say) !== same(sc.ending.say) && same(x.say) !== same(sc.hook.say)));
  if (["hindi", "hinglish", "marathi"].includes(v.lang) && sc.scenes.some((x) => !DEVANAGARI.test(x.say))) {
    try {
      const all = [sc.hook.say, ...sc.scenes.map((x) => x.say), sc.ending.say];
      const { data } = await askAiJson(`Write each of these ${all.length} spoken lines in Devanagari ${v.lang === "marathi" ? "Marathi" : "Hindi"}, the same words and meaning, numbers as words; the same order and count. Lines: ${JSON.stringify(all)}\nAnswer only with the JSON asked for.`, z.object({ lines: z.array(z.string().max(400)) }), "story_devanagari", 120_000);
      if (data.lines.length === all.length) { sc.hook.say = data.lines[0]; sc.scenes.forEach((x, i) => { x.say = data.lines[i + 1]; }); sc.ending.say = data.lines[all.length - 1]; }
    } catch { /* kept as written */ }
  }
  // the narrator and each character always sound different (the AI may pick one voice twice)
  // only voices the admin has on. The narrator of a story, series or podcast is a lively young social-media voice
  // talking to the viewer (the owner's reference Reel, 2026-12-03: bright, expressive, short pauses; the deep
  // storyteller voice sounded flat): chirag / ritu in Hindi, the natural-talk voices in Marathi
  const look = best!.script.look, mr = v.lang === "marathi";
  look.narrator = voiceOrDefault(ai, look.narrator, "male");
  if (["story", "series", "podcast", "motion"].includes(v.kind)) {
    const g = ai.voices.find((x) => x.name === look.narrator)?.gender ?? "male";
    const like = mr ? (g === "female" ? ["ishita_mr_conversational", "rupali_mr_stories"] : ["nilesh_mr_conversation", "mukul_mr_stories"])
      : g === "female" ? ["ritu_hi_reels", "ritu_hi_social_lively", "suhani_hi_social"] : ["chirag_hi_social", "rehan_hi_social", "sunny_hi_reels", "mohit_hi_conversational"];
    const fit = like.find((n) => ai.voices.some((x) => x.on && x.name === n));
    if (fit) look.narrator = fit;
  }
  const used = [look.narrator];
  for (const c of best!.script.characters) { c.speaker = voiceOrDefault(ai, c.speaker, c.voice); if (used.includes(c.speaker)) c.speaker = otherVoice(ai, c.voice, used, mr); used.push(c.speaker); }
  return { script: best!.script, score: +best!.score.toFixed(1), review: best!.review, part, series: v.series, model };
}

export const PictureIn = z.object({
  visual: z.string().trim().min(3).max(600),
  search: z.string().trim().max(80).default(""),
  style: z.enum(["classical", "cinematic", "comic", "anime", "watercolor", "3d", "photo"]),
  characters: z.array(z.object({ name: z.string().max(40), look: z.string().max(300) })).max(2).default([]),
  /** the story's world (StoryScript.world): drawn in every picture */
  world: z.string().trim().max(240).default(""),
  /** a cartoon character alone on a flat green background (the maker cuts it out and animates it) */
  cutout: z.boolean().default(false),
  /** a cartoon's background: the place alone, drawn without the style's characters (people appeared behind the
   * cartoon's own two, qa 2026-12-02) */
  empty: z.boolean().default(false),
  skip: z.array(z.string().max(300)).max(40).default([]),
});

/** one scene's picture, 1080x1920 JPEG (a cut-out: 1024x1024 PNG on green): a classic painting from Wikimedia Commons
 * when the style is a painting and one fits (free, public domain), else drawn by Cloudflare's AI (flux, a few paise),
 * counted in the daily budget */
export async function storyPicture(v: z.infer<typeof PictureIn>) {
  const { commons, flux, freeAi, promptFor, styleOf } = await import("./studio/story");
  const sharp = (await import("sharp")).default;
  const style = styleOf(v.style), scene = { text: "", visual: v.visual, keywords: v.search.split(/\s+/).filter(Boolean) };
  let pic: { data: Buffer; credit: string; ref: string; source: string } | null = null;
  // the AI draws exactly the scene (its characters kept the same); a Wikimedia painting only when the AI is not
  // connected or fails (found by a few words, it was often wrong: pyramids, a European Venus, a scanned book page; qa 2026-12-02)
  if (!freeAi() && !v.cutout && style.commons && scene.keywords.length) { try { pic = await commons(scene, style.commons as "painting" | "photo", new Set(v.skip)); } catch { /* drawn below */ } }
  if (!pic) {
    if (!freeAi()) throw new AppError("AI pictures need CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN on the server.", { code: "STORY_NO_AI", status: 503 });
    const { spend } = await import("./autopostSongs");
    await spend("pictures", 1);
    const p = v.cutout
      ? `${style.prompt}. ${v.visual}. ONE character only, full body, standing, facing the viewer, centred, whole body inside the frame with space around it, on a plain flat pure green (#00ff00) background, no shadow, no ground, no other objects. No text.`
      : v.empty ? `${v.visual}. Style: ${style.name} animated film background art, an EMPTY set ready for characters to be put on it: no people, no characters, no animals, no faces, no hands, no text. Vertical 9:16, one single picture.`
      : promptFor(scene, style, v.characters, v.world);
    // the reason shown in Admin (a plain error would be "An unexpected error occurred."); a classic painting tried
    // when the AI cannot draw it
    // flux's safety check sometimes refuses a harmless prompt ("NSFW": a cartoon "full body" on qa 2026-12-02): asked once
    // more in plainly safe words
    const safe = (s: string) => `${s.replace(/\b(full[- ]body|whole body|body|bare|skin)\b/gi, "figure")} Fully clothed, modest, family-friendly, wholesome.`;
    try { pic = await flux(p).catch((e) => (/nsfw/i.test((e as Error).message) ? flux(safe(p)) : Promise.reject(e))); }
    catch (e) {
      if (!v.cutout && scene.keywords.length) { try { pic = await commons(scene, "painting", new Set(v.skip)); } catch { /* the error below */ } }
      if (!pic) throw new AppError((e as Error).message.slice(0, 260), { code: "STORY_PICTURE_AI", status: 502 });
    }
  }
  if (!pic) throw new AppError("No picture could be made.", { code: "STORY_PICTURE_AI", status: 502 });
  const img = sharp(pic.data, { limitInputPixels: 40_000_000 }).rotate();
  const out = v.cutout ? await img.resize(1024, 1024, { fit: "contain", background: "#00ff00" }).png().toBuffer()
    : await img.resize(1080, 1920, { fit: "cover", position: sharp.strategy.attention }).jpeg({ quality: 86 }).toBuffer();
  return new Response(new Uint8Array(out), { headers: { "content-type": v.cutout ? "image/png" : "image/jpeg", "x-source": pic.source, "x-credit": encodeURIComponent(pic.credit || ""), "x-ref": encodeURIComponent(pic.ref || "") } });
}
