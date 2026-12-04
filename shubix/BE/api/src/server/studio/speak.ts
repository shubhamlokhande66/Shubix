import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { ValidationFailed } from "../core/errors";
import { costOf, chargeOnce, refund } from "../credits";
import { buildSsml, speech, voiceProvider, type VoiceInfo } from "../voice";

/** Fast Studio's text to speech: natural AI voices (Sarvam: Indian languages; OpenAI, Gemini: any language, safe for a paid product), spoken on
 * the server and mixed on the phone like a voiceover (the song steps back while it speaks). Only the AI voices: the
 * server's own (Windows) voices are not offered to the studio. One credit per piece of speech; the same text in the
 * same voice and style is never charged twice (reopening a saved Reel makes its speech again). */

export const COST_ACTION = "studio_voice";
export const STYLES = ["neutral", "friendly", "energetic", "calm", "serious"] as const;
export const SpeakIn = z.object({
  text: z.string().trim().min(1, "Type what the voice should say.").max(1200),
  voice: z.string().min(3).max(60),
  style: z.enum(STYLES).default("neutral"),
});
export type SpeakInput = z.infer<typeof SpeakIn>;

const aiVoices = async (): Promise<VoiceInfo[]> => (await voiceProvider().listVoices()).filter((v) => ["sarvam", "openai", "gemini"].includes(v.provider));
/** The voices the studio can offer, best known first: Sarvam's Indian voices (Hindi, Marathi), then OpenAI's (steadier for
 * Indian names than Gemini's), then Gemini's. */
export async function speakOptions(planAi: boolean) {
  const rank = (p: string) => ["sarvam", "openai", "gemini"].indexOf(p), voices = (await aiVoices()).sort((a, b) => rank(a.provider) - rank(b.provider));
  let credits = 0;
  try { credits = await costOf(COST_ACTION); } catch { /* prices unreadable: the charge decides */ }
  return { available: voices.length > 0, planAi, credits, styles: STYLES, voices: voices.map((v) => ({ key: v.id, label: v.name.replace(/ \((OpenAI|AI), any language\)$| \(Indian, Hindi\/Marathi\)$/, ""), gender: v.gender, provider: v.provider })) };
}

export const speechKey = (p: SpeakInput) => crypto.createHash("sha1").update(`${p.voice}|${p.style}|${p.text}`).digest("hex").slice(0, 24);

/** Story Maker's narration: every sentence of one story spoken in one go and charged once for the whole story
 * (story_render), not per sentence (a 10-line story was 10 pieces of speech). The same story in the same voice again
 * is free (reopening, Make another with the same words). */
export const STORY_COST = "story_render";
export const StoryVoiceIn = z.object({
  sentences: z.array(z.string().trim().min(1).max(600)).min(1).max(80).refine((s) => s.join(" ").length <= 4000, "This story is too long: keep it under 4000 letters."),
  voice: z.string().min(3).max(60),
  style: z.enum(STYLES).default("neutral"),
});
export async function speakStory(p: z.infer<typeof StoryVoiceIn>, synth?: (ssml: string, voice: string, out: string) => Promise<void>): Promise<{ parts: Buffer[]; charged: number }> {
  if (!synth) {
    if (!(await aiVoices()).some((v) => v.id === p.voice)) throw new ValidationFailed("This voice is not available. Choose another voice.", { code: "VOICE_NOT_FOUND" });
    synth = (s, v, o) => voiceProvider().synthesize(s, v, o);
  }
  const key = crypto.createHash("sha1").update(`${p.voice}|${p.style}|${p.sentences.join("\n")}`).digest("hex").slice(0, 24);
  const c = await chargeOnce(STORY_COST, `voice:${key}`, "Story Maker: the story's narration");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "story_tts_")), parts: Buffer[] = [];
  try {
    for (let i = 0; i < p.sentences.length; i++) {
      const out = path.join(dir, `s${i}.wav`);
      await synth(buildSsml(p.sentences[i], speech({ emotion: p.style }), "en-US"), p.voice, out);
      parts.push(fs.readFileSync(out));
    }
    return { parts, charged: c.taken };
  } catch (e) {
    if (c.taken) await refund(c.ref);
    throw e;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

/** The speech as a WAV. `synth` is the voice engine (tests give their own). */
export async function speak(p: SpeakInput, synth?: (ssml: string, voice: string, out: string) => Promise<void>): Promise<{ wav: Buffer; charged: number }> {
  if (!synth) {
    if (!(await aiVoices()).some((v) => v.id === p.voice)) throw new ValidationFailed("This voice is not available. Choose another voice.", { code: "VOICE_NOT_FOUND" });
    synth = (s, v, o) => voiceProvider().synthesize(s, v, o);
  }
  const c = await chargeOnce(COST_ACTION, speechKey(p), "Text to speech in Fast Studio");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio_tts_")), out = path.join(dir, "speech.wav");
  try {
    await synth(buildSsml(p.text, speech({ emotion: p.style }), "en-US"), p.voice, out);
    return { wav: fs.readFileSync(out), charged: c.taken };
  } catch (e) {
    if (c.taken) await refund(c.ref);
    throw e;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
