import { z } from "zod";
import { env } from "./core/config";
import { mainDb } from "./core/db";
import { AppError } from "./core/errors";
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
/** live: Admin → Autopost → Live posting. Off (the default): the videos are made, nothing is posted (a dry run)
 * paused: Admin → Autopost → Autopost Off. Nothing is made and nothing is posted: the schedulers start no run, the maker
 * stops at its start, and the AI steps a running make asks for are refused, so a video being made stops at its next step */
interface Doc { _id: string; runner?: Runner; times?: string[]; live?: boolean; paused?: boolean; updatedAt: Date }
const col = async () => (await mainDb()).collection<Doc>("autopost_settings");

export async function getAutopostSettings(): Promise<{ runner: Runner; times: string[]; live: boolean; on: boolean; updatedAt: number | null }> {
  const d = await (await col()).findOne({ _id: "settings" });
  const times = (d?.times ?? []).filter((t) => TIME.test(t));
  return { runner: d?.runner && RUNNERS.includes(d.runner) ? d.runner : "github", times: times.length ? times : DEFAULT_TIMES, live: d?.live === true, on: d?.paused !== true, updatedAt: d?.updatedAt ? d.updatedAt.getTime() : null };
}

export const SettingsIn = z.object({
  runner: z.enum(RUNNERS).optional(),
  times: z.array(z.string().regex(TIME, "A time on the hour or the half hour, like 13:00 or 19:30.")).min(1).max(4).optional(),
  live: z.boolean().optional(),
  on: z.boolean().optional(),
});
export async function setAutopostSettings(v: z.infer<typeof SettingsIn>) {
  const set: Partial<Doc> = { updatedAt: new Date() };
  if (v.runner) set.runner = v.runner;
  if (v.times) set.times = [...new Set(v.times)].sort();
  if (typeof v.live === "boolean") set.live = v.live;
  if (typeof v.on === "boolean") set.paused = !v.on;
  await (await col()).updateOne({ _id: "settings" }, { $set: set }, { upsert: true });
  return getAutopostSettings();
}

/** Autopost Off (Admin): the maker's AI steps (script, words, voice, pictures, trends, plan) are refused, so nothing
 * is made and a video being made stops at its next step */
export async function requireAutopostOn() {
  if (!(await getAutopostSettings()).on) throw new AppError("Autopost is off (Admin → Autopost): nothing is made or posted.", { code: "AUTOPOST_OFF", status: 423 });
}

/** Is there work for a publish run now: an approved video whose time has come (not a day late), or a post a day or a
 * week old whose numbers are not collected yet. The schedulers start a publish run only then. */
/** a posted or failed video with a platform to try again: Admin → Post again (retryNow), or a platform that failed
 * fewer than 3 times within the day of its time (the box's publish run, run.mjs, does the same check) */
export function retryDue(j: { jobId: string; status: string; postAt: number; retryNow?: unknown }, posts: { jobId: string; platform: string; remoteId?: string; error?: string }[], now = Date.now()) {
  if (!["posted", "failed"].includes(j.status)) return false;
  const mine = posts.filter((p) => p.jobId === j.jobId), names = [...new Set(mine.filter((p) => p.error).map((p) => p.platform))];
  const open = names.filter((n) => !mine.some((p) => p.platform === n && p.remoteId));
  if (!open.length) return false;
  if (j.retryNow) return true;
  return j.postAt <= now && j.postAt > now - DAY && open.some((n) => mine.filter((p) => p.platform === n && p.error).length < 3);
}

export async function autopostDue(now = Date.now()): Promise<boolean> {
  const { state } = await getAutopostState(null);
  if (state.jobs.some((j) => j.status === "approved" && j.postAt <= now && j.postAt > now - DAY)) return true;
  if (state.jobs.some((j) => retryDue(j, state.posts, now))) return true;
  return state.posts.some((p) => p.remoteId && ((!p.day && now - p.at >= DAY) || (!p.week && now - p.at >= 7 * DAY)));
}

/** a video the owner rejected (Skip) or asked to change (Remake) still waiting to be made again: Cloudflare's checks
 * (every 6 hours and at each posting time) start a make run for it when the one started at once could not run (busy) */
export async function autopostRemakeWaiting(now = Date.now()): Promise<boolean> {
  const { state } = await getAutopostState(null);
  return state.jobs.some((j) => j.status === "remake" && j.postAt > now - DAY);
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

const REPO = "shubhamlokhande66/Shubix", ACTIONS = `https://github.com/${REPO}/actions/workflows/autopost.yml`;
export const RunNowIn = z.object({ what: z.enum(["make", "publish"]) });
/**
 * Admin → Autopost → Make a video now / Post now: the same run the schedule starts, at once, where Autopost runs.
 *  - Cloudflare: the Worker is asked (AUTOPOST_WORKER_URL, with AUTOPOST_KEY).
 *  - GitHub: the Autopost workflow is started (GITHUB_DISPATCH_TOKEN: a token allowed to run Actions on the
 *    repository). Without the token, the Actions page is given back to start it there ("Run workflow").
 */
export async function runAutopostNow(what: "make" | "publish"): Promise<{ started: boolean; on: Runner; open?: string; message: string }> {
  const { runner, on } = await getAutopostSettings();
  if (!on) throw new AppError("Autopost is off: turn it on to make or post a video.", { code: "AUTOPOST_OFF", status: 423 });
  const word = what === "make" ? "A video is being made" : "Due videos are being posted";
  if (runner === "cloudflare") {
    const url = env("AUTOPOST_WORKER_URL", "").replace(/\/$/, ""), key = env("AUTOPOST_KEY", "");
    if (!url || !key) throw new AppError("Cloudflare Autopost is not set up on this server (AUTOPOST_WORKER_URL).", { code: "AUTOPOST_NO_WORKER", status: 503 });
    const r = await fetch(`${url}/run/${what}`, { method: "POST", headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(90_000) }).catch(() => null);
    if (r?.status === 409) return { started: false, on: runner, message: "Autopost is already running a job: try again when it ends." };
    if (!r?.ok) throw new AppError("Cloudflare Autopost did not answer: try again in a minute.", { code: "AUTOPOST_WORKER", status: 502 });
    return { started: true, on: runner, message: `${word} on Cloudflare (a video takes 10-25 minutes).` };
  }
  const token = env("GITHUB_DISPATCH_TOKEN", "");
  if (!token) return { started: false, on: runner, open: ACTIONS, message: "Open Actions → Autopost → Run workflow (a GitHub token on the server would start it from here)." };
  const ref = env("AUTOPOST_DISPATCH_REF", "main");
  const r = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/autopost.yml/dispatches`, {
    method: "POST", signal: AbortSignal.timeout(30_000),
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "content-type": "application/json", "user-agent": "shubix-admin" },
    body: JSON.stringify({ ref, inputs: { what } }),
  }).catch(() => null);
  if (!r || r.status !== 204) return { started: false, on: runner, open: ACTIONS, message: "GitHub did not start it: open Actions → Autopost → Run workflow." };
  return { started: true, on: runner, open: ACTIONS, message: `${word} on GitHub (it starts in a minute; a video takes 20-30 minutes).` };
}

/**
 * Admin → Autopost → Stop now: the video being made (or the posting run) is stopped at once.
 *  - Cloudflare: the Worker shuts the box down (POST /stop).
 *  - GitHub: the Autopost workflow's runs still going are cancelled (GITHUB_DISPATCH_TOKEN).
 * With Autopost Off as well, nothing starts again until it is turned on.
 */
export async function stopAutopostNow(): Promise<{ stopped: boolean; message: string }> {
  const { runner } = await getAutopostSettings();
  if (runner === "cloudflare") {
    const url = env("AUTOPOST_WORKER_URL", "").replace(/\/$/, ""), key = env("AUTOPOST_KEY", "");
    if (!url || !key) throw new AppError("Cloudflare Autopost is not set up on this server (AUTOPOST_WORKER_URL).", { code: "AUTOPOST_NO_WORKER", status: 503 });
    const r = await fetch(`${url}/stop`, { method: "POST", headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (!r?.ok) return { stopped: false, message: "Cloudflare did not stop it now. With Autopost Off, it stops at its next step by itself." };
    return { stopped: true, message: "Stopped: the video being made is cancelled." };
  }
  const token = env("GITHUB_DISPATCH_TOKEN", "");
  if (!token) return { stopped: false, message: "Open Actions → Autopost and cancel the run there. With Autopost Off, it stops at its next step by itself." };
  const h = { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "shubix-admin" };
  const list = await fetch(`https://api.github.com/repos/${REPO}/actions/workflows/autopost.yml/runs?per_page=10`, { headers: h, signal: AbortSignal.timeout(30_000) }).then((r) => r.ok ? r.json() : null).catch(() => null) as { workflow_runs?: { id: number; status: string }[] } | null;
  const going = (list?.workflow_runs ?? []).filter((x) => x.status !== "completed");
  for (const x of going) await fetch(`https://api.github.com/repos/${REPO}/actions/runs/${x.id}/cancel`, { method: "POST", headers: h, signal: AbortSignal.timeout(30_000) }).catch(() => null);
  return { stopped: going.length > 0, message: going.length ? "Stopped: the running Autopost job is cancelled." : "Nothing was running." };
}

/** where a running job has got to, in words, from the box's own log (its last line that says a stage). No file names,
 * no errors: only the stage. Later stages are looked for first. */
const STAGES: [RegExp, string][] = [
  [/: (waiting|approved)$/, "Done: the video waits for you in Videos"],
  [/ (instagram|facebook|youtube): (posted|DRY RUN|not posted|FAILED)/, "Posting"],
  [/^made /, "Saving the video"],
  [/^words( by AI)?:/, "Adding the hook, voice and end card"],
  [/^clips:/, "The studio is cutting the Reel (the longest part)"],
  [/^song:/, "Getting the clips"],
  [/^making /, "Choosing the song"],
  [/^(trends |no trends today)/, "Planning the video"],
  [/^== (make|publish|report)$/, "Starting"],
];
const stageOf = (log: string[]) => {
  const plain = log.map((l) => l.replace(/^\d\d:\d\d:\d\d /, ""));
  for (const [re, words] of STAGES) if (plain.some((l) => re.test(l))) return words;
  return "Starting";
};
export interface RunStatus { known: boolean; busy: boolean; what?: string; startedAt?: number; stage?: string; expectMin?: number; last?: { what: string; startedAt: number; endedAt: number; ok: boolean } }
/** Admin → Autopost → Run now: is a job running on Cloudflare, since when, at which stage, about how long it takes,
 * and how the last one ended. GitHub runs are seen on the Actions page (known: false). */
export async function autopostRunStatus(): Promise<RunStatus> {
  const { runner } = await getAutopostSettings();
  const url = env("AUTOPOST_WORKER_URL", "").replace(/\/$/, ""), key = env("AUTOPOST_KEY", "");
  if (runner !== "cloudflare" || !url || !key) return { known: false, busy: false };
  const r = await fetch(`${url}/status`, { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!r?.ok) return { known: false, busy: false };
  const s = await r.json().catch(() => null) as { busy?: boolean; job?: { what: string; startedAt: number } | null; last?: RunStatus["last"] | null; log?: string[] } | null;
  if (!s) return { known: false, busy: false };
  const last = s.last ?? undefined;
  const what = s.job?.what, took = last && last.ok && last.what === what ? Math.round((last.endedAt - last.startedAt) / 60000) : 0;
  return { known: true, busy: !!s.busy, what, startedAt: s.job?.startedAt, stage: s.busy ? stageOf(s.log ?? []) : undefined,
    expectMin: what ? took || (what === "make" ? 30 : 5) : undefined, last };
}
