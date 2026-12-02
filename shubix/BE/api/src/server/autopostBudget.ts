import { env } from "./core/config";
import { mainDb } from "./core/db";
import { AppError } from "./core/errors";

/**
 * Autopost's text AI spending (scripts, their checks, video words, the month plan, trends), counted per India day from
 * each answer's own token count and stopped at a cap: AUTOPOST_MAX_AI_RUPEES, Rs 30 a day by default. The owner lost
 * about Rs 40-50 in a few hours to the big model, its thinking and repeated runs (2026-12-02): this can never happen
 * again. Over the cap a call is refused before it is sent, and the video waits for the next day.
 */
// US$ per million tokens: input, output (output includes the model's thinking); unknown models priced as the big one
const PRICES: [string, number, number][] = [["gpt-5-nano", 0.05, 0.4], ["gpt-5-mini", 0.25, 2], ["gpt-5", 1.25, 10]];
const RUPEES_PER_DOLLAR = 88;

export function aiPaise(model: string, input: number, output: number) {
  const p = PRICES.find(([m]) => model.startsWith(m)) ?? ["", 2.5, 15];
  return Math.ceil(((input * p[1] + output * p[2]) / 1e6) * RUPEES_PER_DOLLAR * 100);
}

const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
const col = async () => (await mainDb()).collection<{ _id: string; aiPaise?: number }>("autopost_spend");
const cap = () => Math.round(Number(env("AUTOPOST_MAX_AI_RUPEES", "30")) * 100);

/** refused when today's AI spending has reached the cap */
export async function aiBudgetCheck() {
  const spent = (await (await col()).findOne({ _id: today() }))?.aiPaise ?? 0;
  if (spent >= cap()) {
    throw new AppError(`Autopost's daily AI budget (Rs ${cap() / 100}) is used up: it goes on tomorrow.`, { code: "AUTOPOST_AI_BUDGET", status: 429 });
  }
}

/** an answer's cost added to today's spending */
export async function aiSpent(model: string, usage?: { input_tokens?: number; output_tokens?: number }) {
  const paise = aiPaise(model, usage?.input_tokens ?? 0, usage?.output_tokens ?? 0);
  if (paise > 0) await (await col()).updateOne({ _id: today() }, { $inc: { aiPaise: paise } }, { upsert: true });
  return paise;
}
