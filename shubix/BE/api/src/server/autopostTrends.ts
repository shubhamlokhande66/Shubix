import { z } from "zod";
import { env, settings } from "./core/config";
import { mainDb } from "./core/db";
import { AppError, ValidationFailed } from "./core/errors";
import { closedSchema, jsonSchema } from "./ai/types";
import { getAutopostState } from "./autopostJobs";

/**
 * The day's trends: once each morning (the maker asks before it makes the day's videos, or Admin → Autopost → Trends →
 * Research now) an AI searches the web for what short videos in India are doing today (formats, hooks, on-screen text,
 * sounds, lengths, hours, hashtags, why some reach the top), reads how Shubix's own posts did, and writes the day's
 * hooks, captions and tips for Shubix in each language. Kept one per brand per day (IST), so the history can be read
 * back day by day. Only facts about Shubix below may be claimed; the sources are the pages the search really opened.
 */
const DAY_MS = 86400_000, IST = 330 * 60000;
export const istDay = (t = Date.now()) => new Date(t + IST).toISOString().slice(0, 10);

const DEVANAGARI = /[ऀ-ॿ]/;
// an answer a little long is cut, not refused (the AI often writes more than asked); only its shape and script are checked
const T = (max: number) => z.string().transform((s) => s.trim().slice(0, max));
const L = <S extends z.ZodTypeAny>(item: S, max: number) => z.array(item).transform((a) => a.slice(0, max));
const Roman = (max: number) => T(max).refine((s) => s.length >= 2 && !DEVANAGARI.test(s), "Roman letters only (shown on screen)");
const Line = z.object({ screen: Roman(60), say: T(180) });
const LangWords = z.object({
  hooks: z.array(Line).min(3).transform((a) => a.slice(0, 10)),
  captions: z.array(T(500)).min(2).transform((a) => a.slice(0, 8)),
  tips: z.array(z.array(Roman(40)).min(3).transform((a) => a.slice(0, 3))).min(1).transform((a) => a.slice(0, 4)),
});
export const TrendReport = z.object({
  summary: T(1500),
  whyTop: L(T(400), 10),
  formats: L(z.object({ name: T(80), why: T(400), example: T(400) }), 10),
  hookPatterns: L(z.object({ pattern: T(160), example: T(200) }), 12),
  textStyle: T(1000),
  audio: L(T(200), 10),
  length: T(200),
  bestTimesIST: L(T(60), 6),
  topics: L(T(40), 12),
  hashtags: L(T(40), 25),
  avoid: L(T(300), 10),
  ourLessons: L(T(400), 8),
  words: z.object({ hinglish: LangWords, marathi: LangWords, english: LangWords }),
});
export type TrendReportT = z.output<typeof TrendReport>;
interface Doc { _id: string; brand: string; day: string; report: TrendReportT; sources: { title: string; url: string }[]; model: string; createdAt: Date }
const col = async () => (await mainDb()).collection<Doc>("autopost_trends");

const FACTS = `Shubix (shubix.in) is a free Indian app and website that makes Reels / Shorts:
- add your clips and a song, one tap: it picks the best moments and cuts them on the song's beat, by itself
- Copy a Reel: give it a Reel you like, it puts that Reel's cuts, moves and look on your own clips
- Vlog and Talking videos, and Story videos
- Hindi, Marathi and other Indian-language voices
- works in the browser and in the Android app; export without a watermark
Never claim anything else (no numbers of users, no awards, no "No.1", no prices beyond "free").`;

/** how Shubix's own recent posts did: what the AI learns from first */
async function ourResults(brand: string) {
  const { state } = await getAutopostState(brand);
  const byJob = new Map(state.jobs.map((j) => [j.jobId, j]));
  return state.posts.filter((p) => p.score != null || p.day).slice(-30).map((p) => {
    const j = byJob.get(p.jobId);
    return { platform: p.platform, kind: j?.plan?.kind, hook: j?.title, lang: j?.plan?.lang, length: j?.seconds, hourIST: j?.plan?.hour, numbers: p.day ?? null, score: p.score ?? null };
  });
}

export function prompt(day: string, results: unknown[]) {
  return `Today is ${day} (India). You are the social media strategist for Shubix. Search the web now for what is trending TODAY and this week in short vertical videos in India (Instagram Reels, YouTube Shorts, also Moj/Josh/Facebook Reels), especially Hindi, Hinglish and Marathi creators, and in these niches: Reel editing tips and apps, before/after edits, travel, food, wedding, festival, friends, gym.

Find out and report:
- whyTop: why some Reels/Shorts reach the top and get views right now (what the platforms reward: watch time, rewatches, shares, saves, the first 1-2 seconds, etc.)
- formats: the video formats doing well right now, each with why and a real example
- hookPatterns: the opening lines getting views (pattern + an example line)
- textStyle: how trending videos show text on screen (font look, size, place, colours, how long)
- audio: the sounds/song types trending (names only, no lyrics)
- length, bestTimesIST, topics, hashtags (each starting with #), avoid (what hurts reach now)
- ourLessons: what Shubix's own posts below say (empty when there are none)

Then write Shubix's words for today in three languages: hinglish (Hindi in Roman letters), marathi, english. For each:
- hooks: 6 opening lines in today's trending patterns, relatable first (POV, a pain, a question, a surprise), about making Reels with Shubix. "screen" is shown on the video: Roman letters only (no Devanagari), at most 8 words. "say" is what the voice says: for hinglish in Devanagari Hindi, for marathi in Devanagari Marathi, for english in English.
- captions: 4 post captions, natural, a little emotion, a clear reason to try Shubix, no hashtags, no links. For hinglish the captions are in Roman letters (Hindi words, like people text), never Devanagari.
- tips: 2 sets of 3 short editing tips (Roman letters, at most 6 words each) that are true and useful.

Only these facts about Shubix may be said:
${FACTS}

Shubix's own recent posts (numbers per post): ${JSON.stringify(results).slice(0, 6000)}

Answer only with the JSON asked for. Never copy anyone's words or lyrics; write your own.`;
}

export async function askOpenAI(text: string) {
  const key = settings.openaiApiKey || env("OPENAI_API_KEY", "");
  if (!key) throw new AppError("Trends need OPENAI_API_KEY on the server.", { code: "TRENDS_NO_AI", status: 503 });
  const ai = await (await import("./autopostAiSettings")).getAiSettings();
  const model = ai.trendsModel;   // Admin → Autopost → AI, voices and daily limits
  const base = (settings.openaiBaseUrl || "https://api.openai.com/v1").replace(/\/+$/, "");
  // the answer's shape enforced; when the model refuses that schema, plain JSON (checked below all the same)
  const ask = (strict: boolean) => fetch(`${base}/responses`, {
    method: "POST", headers: { authorization: `Bearer ${key}`, "content-type": "application/json" }, signal: AbortSignal.timeout(280_000),
    body: JSON.stringify({ model, store: false, ...(/^(gpt-5|o\d)/.test(model) ? { reasoning: { effort: ai.effort } } : {}), tools: [{ type: "web_search", user_location: { type: "approximate", country: "IN" } }],
      input: strict ? text : `${text}\n\nReply with one JSON object only, with exactly these fields: ${JSON.stringify(jsonSchema(TrendReport)).slice(0, 6000)}`,
      ...(strict ? { text: { format: { type: "json_schema", name: "trends", schema: closedSchema(jsonSchema(TrendReport), true), strict: true } } } : {}) }),
  }).catch((e) => { throw new AppError(`The trends AI could not be reached (${(e as Error).name}).`, { code: "TRENDS_AI_DOWN", status: 502 }); });
  const { aiBudgetCheck, aiSpent } = await import("./autopostBudget");
  await aiBudgetCheck();
  let r = await ask(true);
  if (r.status === 400) r = await ask(false);
  if (!r.ok) throw new AppError(`The trends AI refused (${r.status}).`, { code: "TRENDS_AI_REFUSED", status: 502 });
  const resp = await r.json() as { usage?: { input_tokens?: number; output_tokens?: number }; output?: { type: string; content?: { type: string; text?: string; annotations?: { type: string; url?: string; title?: string }[] }[] }[] };
  await aiSpent(model, resp.usage).catch(() => {});
  const parts = (resp.output ?? []).flatMap((o) => o.content ?? []).filter((c) => c.type === "output_text");
  const sources = new Map<string, string>();
  for (const p of parts) for (const a of p.annotations ?? []) if (a.type === "url_citation" && a.url && /^https?:\/\//.test(a.url)) sources.set(a.url.split("?utm_")[0], (a.title || a.url).slice(0, 160));
  let parsed: unknown;
  const said = parts.map((p) => p.text ?? "").join(""), json = said.slice(said.indexOf("{"), said.lastIndexOf("}") + 1);
  try { parsed = JSON.parse(json); } catch { throw new AppError("The trends AI answered in a wrong shape.", { code: "TRENDS_BAD_ANSWER", status: 502 }); }
  const ok = TrendReport.safeParse(parsed);
  if (!ok.success) throw new AppError(`The trends AI's answer failed its checks: ${ok.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`, { code: "TRENDS_BAD_ANSWER", status: 502 });
  return { report: ok.data, sources: [...sources].map(([url, title]) => ({ url, title })).slice(0, 30), model };
}

const out = (d: Doc) => ({ day: d.day, report: d.report, sources: d.sources, model: d.model, createdAt: d.createdAt.toISOString() });
export type TrendDay = ReturnType<typeof out>;
const brandOf = (b?: string | null) => { const x = (b || "shubix").toLowerCase(); if (!/^[a-z0-9-]{1,30}$/.test(x)) throw new ValidationFailed("Unknown brand.", { code: "BRAND" }); return x; };

/** today's report: the one kept, or researched now (force: researched again) */
export async function todaysTrends(brand?: string | null, { force = false } = {}) {
  const b = brandOf(brand), day = istDay(), c = await col(), _id = `${b}:${day}`;
  if (!force) { const kept = await c.findOne({ _id }); if (kept) return out(kept); }
  const { report, sources, model } = await askOpenAI(prompt(day, await ourResults(b)));
  const doc: Doc = { _id, brand: b, day, report, sources, model, createdAt: new Date() };
  await c.replaceOne({ _id }, doc, { upsert: true });
  return out(doc);
}

/** the history, newest day first */
export async function listTrends(brand?: string | null, days = 60) {
  const b = brandOf(brand), since = istDay(Date.now() - Math.min(365, Math.max(1, days)) * DAY_MS);
  return (await (await col()).find({ brand: b, day: { $gte: since } }).sort({ day: -1 }).limit(366).toArray()).map(out);
}

export const TrendsIn = z.object({ brand: z.string().optional(), force: z.boolean().optional() });
