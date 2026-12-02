import { z } from "zod";
import { env } from "./core/config";
import { mainDb } from "./core/db";
import { SARVAM_V4_MODEL, SARVAM_V4_VOICES } from "./voice/sarvamVoices";

/**
 * Admin → Autopost → AI, voices and daily limits: everything Autopost's AI spends and sounds like, changed from the
 * admin page, never in code (owner, 2026-12-02). A value saved there wins; else the server's environment variable of
 * the same meaning (AUTOPOST_WORDS_MODEL, AUTOPOST_MAX_AI_RUPEES, ...); else the starting value below, which is only
 * what a new server begins with. Read through a cache of a few seconds, so a change is used by the next video.
 */
const Effort = z.enum(["minimal", "low", "medium", "high"]);
const Voice = z.object({ name: z.string().trim().regex(/^[a-z]+(_[a-z]+)+$/, "A Sarvam voice name, like sunny_hi_reels.").max(60),
  about: z.string().trim().max(160), gender: z.enum(["male", "female"]), on: z.boolean() });
const Price = z.object({ model: z.string().trim().min(1).max(60), input: z.number().min(0).max(1000), output: z.number().min(0).max(1000) });

export const AiSettings = z.object({
  /** the AI that writes the scripts and words, checks the scripts, and researches trends */
  wordsModel: z.string().trim().min(1).max(60),
  reviewModel: z.string().trim().min(1).max(60),
  trendsModel: z.string().trim().min(1).max(60),
  /** how much the AI thinks (thinking is billed as output, its dearest part) */
  effort: Effort,
  /** scripts written at most, and the score (of 10) a script needs to be kept without writing it again */
  scriptTries: z.number().int().min(1).max(3),
  passScore: z.number().min(0).max(10),
  /** what Autopost may spend in one India day; over it, the video waits for the next day */
  maxAiRupees: z.number().min(0).max(5000),
  maxVoiceLetters: z.number().int().min(0).max(500_000),
  maxPictures: z.number().int().min(0).max(5000),
  /** to count the AI's spending in rupees: US$ per million tokens of each model (the first whose name starts the
   * model's), and the rupees in a dollar; a model not in the list is priced as the dearest one */
  prices: z.array(Price).max(20),
  rupeesPerDollar: z.number().min(1).max(500),
  /** the voices: Sarvam's model for them, the ones the AI may choose (on), and the ones used when none was chosen */
  voiceModel: z.string().trim().min(1).max(40),
  voices: z.array(Voice).min(1).max(150),
  maleVoice: z.string().trim().max(60),
  femaleVoice: z.string().trim().max(60),
});
export type AiSettingsT = z.output<typeof AiSettings>;

const num = (k: string, d: number) => { const v = Number(env(k, "")); return env(k, "") !== "" && Number.isFinite(v) ? v : d; };
/** what a server begins with (its environment first) */
export function startingAiSettings(): AiSettingsT {
  return {
    wordsModel: env("AUTOPOST_WORDS_MODEL", "") || "gpt-5-mini",
    reviewModel: env("AUTOPOST_REVIEW_MODEL", "") || "gpt-5-mini",
    trendsModel: env("AUTOPOST_TRENDS_MODEL", "") || "gpt-5-mini",
    effort: Effort.catch("low").parse(env("AUTOPOST_AI_EFFORT", "low")),
    scriptTries: 2, passScore: 7,
    maxAiRupees: num("AUTOPOST_MAX_AI_RUPEES", 30),
    maxVoiceLetters: num("AUTOPOST_MAX_VOICE_CHARS", 6000),
    maxPictures: num("AUTOPOST_MAX_PICTURES", 150),
    prices: [{ model: "gpt-5-nano", input: 0.05, output: 0.4 }, { model: "gpt-5-mini", input: 0.25, output: 2 }, { model: "gpt-5", input: 1.25, output: 10 }],
    rupeesPerDollar: 88,
    voiceModel: SARVAM_V4_MODEL,
    voices: SARVAM_V4_VOICES.map(([name, about, gender]) => ({ name, about, gender, on: true })),
    maleVoice: "sunny_hi_reels", femaleVoice: "ritu_hi_reels",
  };
}

const ID = "ai";
const col = async () => (await mainDb()).collection<Partial<AiSettingsT> & { _id: string; updatedAt?: Date }>("autopost_settings");
let cache: { at: number; value: AiSettingsT } | null = null;

export async function getAiSettings(): Promise<AiSettingsT> {
  if (cache && Date.now() - cache.at < 5000) return cache.value;
  const start = startingAiSettings();
  const saved = await (await col()).findOne({ _id: ID }).catch(() => null);
  const value = { ...start } as Record<string, unknown>;
  // each saved field only when it is still valid (a field added later keeps its starting value)
  for (const [k, f] of Object.entries(AiSettings.shape)) if (saved && k in saved) { const ok = (f as z.ZodTypeAny).safeParse((saved as Record<string, unknown>)[k]); if (ok.success) value[k] = ok.data; }
  cache = { at: Date.now(), value: value as AiSettingsT };
  return cache.value;
}

export const AiSettingsIn = AiSettings.partial();
export async function setAiSettings(v: z.infer<typeof AiSettingsIn>) {
  await (await col()).updateOne({ _id: ID }, { $set: { ...v, updatedAt: new Date() } }, { upsert: true });
  cache = null;
  return getAiSettings();
}

/** the voices the AI may choose from, for its prompt */
export const voicesForAi = (s: AiSettingsT) => s.voices.filter((v) => v.on).map((v) => `${v.name} (${v.gender}: ${v.about})`).join("; ");
/** a voice the AI chose, when it is one that is on; else the default of that gender */
export function voiceOrDefault(s: AiSettingsT, name: string | undefined, gender: string) {
  const on = s.voices.filter((v) => v.on);
  return on.find((v) => v.name === name)?.name ?? (gender === "female" ? s.femaleVoice : s.maleVoice);
}
/** a voice of this gender not used yet (the narrator and each character always sound different) */
export function otherVoice(s: AiSettingsT, gender: string, used: string[], marathi = false) {
  const fits = s.voices.filter((v) => v.on && v.gender === gender && !used.includes(v.name));
  return (fits.find((v) => v.name.includes(marathi ? "_mr_" : "_hi_")) ?? fits[0])?.name ?? (gender === "female" ? s.femaleVoice : s.maleVoice);
}
