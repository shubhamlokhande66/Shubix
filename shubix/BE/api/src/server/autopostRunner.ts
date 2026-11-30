import { z } from "zod";
import { mainDb } from "./core/db";

/**
 * Where Autopost runs: GitHub Actions (.github/workflows/autopost.yml) or Cloudflare (infra/cloudflare/src/autopost.ts).
 * Both are scheduled at the same hours; each asks this first and only the chosen one makes or posts, so a video is never
 * made twice. Admin → Autopost switches it (the other is the fallback when one breaks). Not set: GitHub.
 */
export const RUNNERS = ["github", "cloudflare"] as const;
export type Runner = (typeof RUNNERS)[number];
interface Doc { _id: string; runner: Runner; updatedAt: Date; by?: string }
const col = async () => (await mainDb()).collection<Doc>("autopost_settings");

export async function getAutopostRunner(): Promise<{ runner: Runner; updatedAt: number | null }> {
  const d = await (await col()).findOne({ _id: "runner" });
  return { runner: d?.runner && RUNNERS.includes(d.runner) ? d.runner : "github", updatedAt: d?.updatedAt ? d.updatedAt.getTime() : null };
}

export const RunnerIn = z.object({ runner: z.enum(RUNNERS) });
export async function setAutopostRunner(runner: Runner, by?: string) {
  await (await col()).updateOne({ _id: "runner" }, { $set: { runner, updatedAt: new Date(), by } }, { upsert: true });
  return getAutopostRunner();
}
