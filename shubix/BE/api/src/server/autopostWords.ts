import { z } from "zod";
import { env, settings } from "./core/config";
import { aiBudgetCheck, aiSpent } from "./autopostBudget";
import { mainDb } from "./core/db";
import { AppError } from "./core/errors";
import { closedSchema, jsonSchema } from "./ai/types";
import { Look, lookRules } from "./autopostLook";
import { getAiSettings, voicesForAi, voiceOrDefault } from "./autopostAiSettings";
import { getAutopostState } from "./autopostJobs";
import { istDay, type TrendReportT } from "./autopostTrends";

/**
 * One video's own words, written by the AI for that video (the maker asks before it puts the hook on the video): the
 * YouTube title, the hook on screen and spoken, the caption and its hashtags. It is told what the video really is (its
 * kind, length, what the clips show, the song), today's trend report, and the brand's last titles and captions, so no
 * two videos say the same thing. Hinglish is Hindi in Roman letters everywhere it is read; only the spoken line is in
 * Devanagari (for the voice). When the AI cannot answer, the maker uses brand.json's words as before.
 */
const DEVANAGARI = /[ऀ-ॿ]/;
const T = (max: number) => z.string().transform((s) => s.trim().slice(0, max));
const Roman = (max: number) => T(max).refine((s) => s.length >= 2 && !DEVANAGARI.test(s), "Roman letters only");
export const VideoWords = z.object({
  title: Roman(95),
  hook: z.object({ screen: Roman(60), say: T(200) }),
  caption: T(900),
  points: z.array(Roman(44)).transform((a) => a.filter((s) => s.length >= 2).slice(0, 4)),
  hashtags: z.array(T(40)).transform((a) => a.map((h) => (h.startsWith("#") ? h : `#${h}`).replace(/\s+/g, "")).filter((h) => h.length > 2).slice(0, 12)),
  /** an app demo's 6 steps, in the studio's order (Marketing/autopost words.mjs DEMO_KEYS): the label on screen and the line said */
  steps: z.array(z.object({ label: Roman(26), say: T(220) })).transform((a) => a.slice(0, 6)),
  /** how it looks and sounds: the AI decides for each video (autopostLook.ts) */
  look: Look,
});
export type VideoWordsT = z.output<typeof VideoWords>;

export const WordsIn = z.object({
  brand: z.string().optional(),
  plan: z.object({ kind: z.string().max(40), lang: z.string().max(20), hook: z.string().max(40).optional(), topic: z.string().max(60).optional(), length: z.string().max(20).optional(),
    /** the month plan's idea and hook, and the owner's comment when the video is made again */
    idea: z.string().max(400).optional(), planHook: z.string().max(120).optional(), note: z.string().max(1000).optional() }),
  seconds: z.number().min(0).max(600).optional(),
  clips: z.number().int().min(0).max(100).optional(),
  song: z.string().max(200).optional(),
});

const KINDS: Record<string, string> = {
  "before-after": "a before/after: the raw clips first, then the finished Reel Shubix made from them in one tap",
  "app-demo": "a step-by-step tutorial: a phone screen recording of Shubix making a Reel (open, song, clips, Generate, the Reel, Export), a voice saying each step and what happens, then the finished Reel",
  "copy-style": "Copy a Reel: an earlier Reel's style (cuts, moves, look) put on other clips",
  tip: "Reel editing tips shown on screen over a Reel Shubix made",
  "why-shubix": "why Shubix instead of editing by hand in a usual editing app: its reasons shown on screen one after another over a Reel Shubix made",
  reel: "a finished Reel Shubix made in one tap from raw clips and a song",
};
const POINTS: Record<string, string> = {
  tip: "3 short Reel editing tips that are true and useful (the video shows them one after another)",
  "why-shubix": "3 short reasons to use Shubix instead of editing by hand (beats found by itself, Copy a Reel, free, no watermark, Indian voices...): only true facts below; never name another app or brand",
};
const LANGS: Record<string, string> = {
  hinglish: "Hinglish: Hindi words written in ROMAN letters (like 'Ye Reel 1 tap mein bani'), natural, the way young Indians text. The title, screen line and caption are Roman letters only, never Devanagari. The spoken line (say) is the same idea in Devanagari Hindi.",
  marathi: "Marathi. The title and screen line in Roman letters (like 'Hi Reel ek tap madhe banli'); the caption in Marathi (Devanagari); the spoken line in Devanagari Marathi.",
  english: "English (Indian audience, simple words). The spoken line in English too.",
};
const FACTS = `Shubix (shubix.in) is a free Indian app and website that makes Reels / Shorts:
- add your clips and a song, one tap: it picks the best moments and cuts them on the song's beat, by itself
- Copy a Reel: give it a Reel you like, it puts that Reel's cuts, moves and look on your own clips
- Vlog and Talking videos, and Story videos; Hindi, Marathi and other Indian-language voices
- works in the browser and in the Android app; export without a watermark
Never claim anything else (no user numbers, no awards, no "No.1", no prices beyond "free").`;

export function wordsPrompt(v: z.infer<typeof WordsIn>, recent: { title?: string; caption?: string }[], trends: TrendReportT | null, lessons = "", voices = "") {
  const p = v.plan, kind = KINDS[p.kind] ?? p.kind, lang = LANGS[p.lang] ?? LANGS.english;
  const t = trends ? { hookPatterns: trends.hookPatterns.slice(0, 8), whyTop: trends.whyTop.slice(0, 4), textStyle: trends.textStyle.slice(0, 400), hashtags: trends.hashtags.slice(0, 20), avoid: trends.avoid.slice(0, 5) } : null;
  return `You write the words for ONE short vertical video (Instagram Reel, Facebook Reel, YouTube Short) for Shubix.

The video: ${kind}. ${v.seconds ? `${Math.round(v.seconds)} seconds long. ` : ""}${v.clips ? `Made from ${v.clips} clips. ` : ""}${p.topic ? `The clips show: ${p.topic}. ` : "The clips are everyday Indian moments (food, a function, people); do not name a topic they may not show. "}${v.song ? `Song: ${v.song}. ` : ""}Hook style wanted: ${p.hook || "any"}.

Language: ${lang}

Write:
- title: the YouTube Shorts title, 40-90 characters, ends with #shorts, Roman letters only. Specific, not generic: a number, a result or a real pain ("2 ghante ka Reel edit ab 1 tap mein: proof dekho #shorts"), never a vague line like "Editing ka time nahi? Shubix ne Reel bana di".
- hook.screen: the line shown in the first 2 seconds, at most 7 words, Roman letters only. It must stop the scroll: name the viewer's pain or make a bold, true claim, and open a question the video answers (curiosity gap). Never give the answer away in the hook, never say only that Shubix made it.
  Good: "Reel edit karne mein 2 ghante?", "Ye Reel maine 0 editing se banayi", "Beat pe cut khud? Proof dekho", "Wedding clips pade hain? 30 sec do". Bad: "Editing ka time nahi? Shubix ne Reel bana di" (no pain, no question, the answer given away).
- hook.say: the same idea spoken by the voice (one short sentence, said like a friend, with energy).
- caption: 2-4 short lines: a relatable first line, why Shubix helps, a soft call to try it (free). No hashtags and no links in it (they are added after).
- hashtags: 6-10, relevant to this video and India (mix broad and niche), each starting with #.
- ${lookRules(voices)}
- points: ${POINTS[p.kind] ?? "an empty list (this video shows none)"}. Roman letters only, at most 6 words each.
- steps: ${p.kind === "app-demo" ? `exactly 6, a tutorial the viewer can follow on their phone, in this order (the screen recording shows each):
  1. Shubix opened (shubix.in in the browser or the app): no separate editing app to learn, no timeline
  2. the song added: Shubix finds every beat by itself
  3. the clips added: it watches every clip and keeps the best moments
  4. Generate Reel tapped: every shot cut on the beat, by itself, in seconds
  5. the Reel playing: change anything, or keep it
  6. Export: HD, no watermark, free
  label: what is tapped, 2-3 words, Roman letters ("Song daalo", "Generate dabao"). say: one short spoken sentence in the language above (what to tap AND what happens then), 6-12 words, like a friend showing it.` : "an empty list (this video has none)"}

Every video must feel new, with its own angle (a pain, a POV, a surprise, a use: a wedding, a trip, a birthday, a creator's day, a small business...): never reuse or lightly reword these earlier titles or captions of ours:
${JSON.stringify(recent).slice(0, 4000)}

${t ? `What works today (researched this morning): ${JSON.stringify(t).slice(0, 3500)}\n\n` : ""}${p.idea ? `The plan for this video: ${p.idea}${p.planHook ? ` (hook idea: ${p.planHook})` : ""}
` : ""}${p.note ? `IMPORTANT, the owner saw the earlier version and asks: ${p.note}. Make it exactly so.
` : ""}${lessons}
Only these facts about Shubix may be said:
${FACTS}

Answer only with the JSON asked for. Write your own words; never copy anyone's lines or lyrics.`;
}

async function askOpenAIJson(text: string) {
  const r = await askAiJson(text, VideoWords, "video_words");
  r.data.look.narrator = voiceOrDefault(await getAiSettings(), r.data.look.narrator, "male");   // only a voice that is on
  return { words: r.data, model: r.model };
}

/** one JSON answer from the server's text AI, checked against the schema (strict JSON first, plain asked when refused) */
// what an answer costs: GPT-5's thinking is billed as output, its dearest part, so it thinks "low" unless a caller needs
// more (a story script with GPT-5 at its default cost about Rs 8-10, up to Rs 20 with rewrites; owner, 2026-12-02)
export type AiCost = { model?: string; effort?: "minimal" | "low" | "medium" | "high"; /** pictures it looks at (JPEG data URLs: frames of a trend video) */ images?: string[] };
/** the question as text, or with pictures (the Responses API reads them in the same message) */
const withImages = (text: string, images?: string[]) => (images?.length
  ? [{ role: "user", content: [{ type: "input_text", text }, ...images.map((url) => ({ type: "input_image", image_url: url, detail: "high" }))] }] : text);
// a long dash (— or –) tells people at once that an AI wrote it (owner, 2026-12-02): never in anything the AI writes
const HUMAN = "\n\nWrite like a person typing on a phone: never a long dash (— or –), use a comma or a full stop.";
const dash = (s: string) => s.replace(/\s*[—–]\s*/g, ", ").replace(/ -- /g, ", ").replace(/,\s*,/g, ",").replace(/^\s*,\s*/, "").replace(/,\s*([.!?।])/g, "$1");
export function dashless(v: unknown): unknown {
  if (typeof v === "string") return dash(v);
  if (Array.isArray(v)) return v.map(dashless);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dashless(x)]));
  return v;
}
export async function askAiJson<S extends z.ZodTypeAny>(text: string, schema: S, name: string, timeoutMs = 120_000, cost: AiCost = {}): Promise<{ data: z.output<S>; model: string }> {
  const VideoWords = schema;
  const key = settings.openaiApiKey || env("OPENAI_API_KEY", "");
  if (!key) throw new AppError("Video words need OPENAI_API_KEY on the server.", { code: "WORDS_NO_AI", status: 503 });
  // the small model by default (the owner: never the big one for Autopost; about 5x cheaper); the app's own text model is not used here
  const ai = await getAiSettings();
  const model = cost.model || ai.wordsModel;
  const effort = cost.effort || ai.effort, thinks = /^(gpt-5|o\d)/.test(model);
  const base = (settings.openaiBaseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  const ask = (strict: boolean) => fetch(`${base}/responses`, {
    method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({ model, store: false, ...(thinks ? { reasoning: { effort } } : {}),
      input: withImages(strict ? `${text}${HUMAN}` : `${text}${HUMAN}\n\nReply with one JSON object only, with exactly these fields: ${JSON.stringify(jsonSchema(VideoWords))}`, cost.images),
      ...(strict ? { text: { format: { type: "json_schema", name, schema: closedSchema(jsonSchema(VideoWords), true), strict: true } } } : {}) }),
  }).catch((e) => { throw new AppError(`The words AI could not be reached (${(e as Error).name}).`, { code: "WORDS_AI_DOWN", status: 502 }); });
  const once = async (): Promise<{ parsed?: unknown; said: string; issues?: string }> => {
    await aiBudgetCheck();
    let r = await ask(true);
    if (r.status === 400) r = await ask(false);
    if (!r.ok) throw new AppError(`The words AI refused (${r.status}).`, { code: "WORDS_AI_REFUSED", status: 502 });
    const resp = await r.json() as { output?: { content?: { type: string; text?: string }[] }[]; usage?: { input_tokens?: number; output_tokens?: number } };
    await aiSpent(model, resp.usage).catch(() => {});
    const said = (resp.output ?? []).flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text").map((c) => c.text ?? "").join("");
    let parsed: unknown;
    try { parsed = JSON.parse(said.slice(said.indexOf("{"), said.lastIndexOf("}") + 1)); } catch { return { said, issues: "the answer was not one JSON object" }; }
    parsed = dashless(parsed);
    const ok = VideoWords.safeParse(parsed);
    if (ok.success) return { parsed: ok.data, said };
    return { said, issues: ok.error.issues.slice(0, 5).map((i: z.ZodIssue) => `${i.path.join(".")}: ${i.message}`).join("; ") };
  };
  let got = await once();
  if (got.issues) {
    // one more try, told exactly what failed (a Hindi or Marathi story wrote its title or screen lines in Devanagari)
    // (ask() reads `text`, so the second ask carries the correction)
    text = `${text}\n\nYour last answer failed these checks: ${got.issues}. "Roman letters only" means the Latin alphabet (like "Ganga ne apne saat bete kyon diye?"), never Devanagari, even when the spoken lines are in Hindi or Marathi. Write the whole answer again with these fixed.\nYour last answer: ${got.said.slice(0, 8000)}`;
    got = await once();
    if (got.issues) throw new AppError(`The words AI's answer failed its checks: ${got.issues}`, { code: "WORDS_BAD_ANSWER", status: 502 });
  }
  return { data: got.parsed as z.output<S>, model };
}

const norm = (s?: string) => String(s ?? "").toLowerCase().replace(/#\w+/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** the words for one video; asked again once when the title came back the same as an earlier one */
export async function videoWords(v: z.infer<typeof WordsIn>) {
  const brand = (v.brand || "shubix").toLowerCase();
  const { state } = await getAutopostState(brand);
  const recent = state.jobs.filter((j) => j.title || j.caption).slice(-15).map((j) => ({ title: j.title, caption: String(j.caption ?? "").split("\n\n")[0].slice(0, 200) }));
  let trends: TrendReportT | null = null;
  try { trends = (await (await mainDb()).collection<{ _id: string; report: TrendReportT }>("autopost_trends").findOne({ _id: `${brand}:${istDay()}` }))?.report ?? null; } catch { /* without today's trends */ }
  const { lessonsText } = await import("./autopostPlan");
  const ai = await getAiSettings();
  const text = wordsPrompt(v, recent, trends, await lessonsText(brand).catch(() => ""), voicesForAi(ai)), seen = new Set(recent.map((r) => norm(r.title)));
  let out = await askOpenAIJson(text);
  if (seen.has(norm(out.words.title))) out = await askOpenAIJson(`${text}\n\nYour title "${out.words.title}" was already used: write a different one.`);
  return out;
}
