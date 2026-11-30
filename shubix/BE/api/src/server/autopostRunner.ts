import { z } from "zod";
import { mainDb } from "./core/db";
import { getAutopostState } from "./autopostJobs";

/**
 * Autopost's settings from Admin → Autopost:
 *  - runner: where it runs, GitHub Actions (.github/workflows/autopost.yml) or Cloudflare (infra/cloudflare/src/autopost.ts).
 *    Both are scheduled; each asks this first and only the chosen one makes or posts, so a video is never made twice.
 *  - times: when the videos are posted, India time ("13:00", "19:30"; on the hour or the half hour). Videos made from
 *    then on are planned at these times. Cloudflare asks every 6 hours for the coming times (autopostNext) and sets an
 *    alarm for each, so a video is posted at its minute; GitHub only looks every 6 hours.
 */
export const RUNNERS = ["github", "cloudflare"] as const;
export type Runner = (typeof RUNNERS)[number];
const TIME = /^([01]\d|2[0-3]):(00|30)$/, DEFAULT_TIMES = ["13:00", "19:00"], DAY = 86_400_000;
interface Doc { _id: string; runner?: Runner; times?: string[]; updatedAt: Date }
const col = async () => (await mainDb()).collection<Doc>("autopost_settings");

export async function getAutopostSettings(): Promise<{ runner: Runner; times: string[]; updatedAt: number | null }> {
  const d = await (await col()).findOne({ _id: "settings" });
  const times = (d?.times ?? []).filter((t) => TIME.test(t));
  return { runner: d?.runner && RUNNERS.includes(d.runner) ? d.runner : "github", times: times.length ? times : DEFAULT_TIMES, updatedAt: d?.updatedAt ? d.updatedAt.getTime() : null };
}

export const SettingsIn = z.object({
  runner: z.enum(RUNNERS).optional(),
  times: z.array(z.string().regex(TIME, "A time on the hour or the half hour, like 13:00 or 19:30.")).min(1).max(4).optional(),
});
export async function setAutopostSettings(v: z.infer<typeof SettingsIn>) {
  const set: Partial<Doc> = { updatedAt: new Date() };
  if (v.runner) set.runner = v.runner;
  if (v.times) set.times = [...new Set(v.times)].sort();
  await (await col()).updateOne({ _id: "settings" }, { $set: set }, { upsert: true });
  return getAutopostSettings();
}

/** Is there work for a publish run now: an approved video whose time has come (not a day late), or a post a day or a
 * week old whose numbers are not collected yet. The schedulers start a publish run only then. */
export async function autopostDue(now = Date.now()): Promise<boolean> {
  const { state } = await getAutopostState(null);
  if (state.jobs.some((j) => j.status === "approved" && j.postAt <= now && j.postAt > now - DAY)) return true;
  return state.posts.some((p) => p.remoteId && ((!p.day && now - p.at >= DAY) || (!p.week && now - p.at >= 7 * DAY)));
}

/** The coming moments a publish run has work: each video's posting time not passed yet (planned, waiting or approved:
 * an approval may come before it), and each post's day and week numbers not collected yet. Cloudflare sets its alarm
 * for the first one. */
export async function autopostNext(now = Date.now()): Promise<number[]> {
  const { state } = await getAutopostState(null), at = new Set<number>();
  for (const j of state.jobs) if (["planned", "waiting", "approved"].includes(j.status) && j.postAt > now) at.add(j.postAt);
  for (const p of state.posts) if (p.remoteId) { if (!p.day) at.add(p.at + DAY); if (!p.week) at.add(p.at + 7 * DAY); }
  return [...at].filter((t) => t > now).sort((a, b) => a - b).slice(0, 20);
}
