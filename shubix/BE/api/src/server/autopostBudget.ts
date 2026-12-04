import { getAiSettings, type AiSettingsT } from "./autopostAiSettings";
import { mainDb } from "./core/db";
import { AppError } from "./core/errors";

/**
 * Autopost's text AI spending (scripts, their checks, video words, the month plan, trends), counted per India day from
 * each answer's own token count and stopped at the admin's daily cap (Admin → Autopost → AI, voices and daily limits). The owner lost
 * about Rs 40-50 in a few hours to the big model, its thinking and repeated runs (2026-12-02): this can never happen
 * again. Over the cap a call is refused before it is sent, and the video waits for the next day.
 */
/** an answer's cost in paise, from the admin's prices (US$ per million tokens; output includes the model's thinking):
 * the longest model name that starts the model's; a model not listed is priced as the dearest listed one */
export function aiPaise(model: string, input: number, output: number, s: Pick<AiSettingsT, "prices" | "rupeesPerDollar">) {
  const listed = [...s.prices].sort((a, b) => b.model.length - a.model.length);
  const p = listed.find((x) => model.startsWith(x.model)) ?? listed.reduce((a, b) => (b.output > a.output ? b : a), { model: "", input: 2.5, output: 15 });
  return Math.ceil(((input * p.input + output * p.output) / 1e6) * s.rupeesPerDollar * 100);
}

const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const col = async () => (await mainDb()).collection<{ _id: string; aiPaise?: number }>("autopost_spend");
const cap = async () => Math.round((await getAiSettings()).maxAiRupees * 100);

/** refused when today's AI spending has reached the cap */
export async function aiBudgetCheck() {
  const spent = (await (await col()).findOne({ _id: today() }))?.aiPaise ?? 0;
  const max = await cap();
  if (spent >= max) {
    throw new AppError(`Autopost's daily AI budget (Rs ${max / 100}) is used up: it goes on tomorrow.`, { code: "AUTOPOST_AI_BUDGET", status: 429 });
  }
}

/** an answer's cost added to today's spending */
export async function aiSpent(model: string, usage?: { input_tokens?: number; output_tokens?: number }) {
  const paise = aiPaise(model, usage?.input_tokens ?? 0, usage?.output_tokens ?? 0, await getAiSettings());
  if (paise > 0) await (await col()).updateOne({ _id: today() }, { $inc: { aiPaise: paise } }, { upsert: true });
  return paise;
}
