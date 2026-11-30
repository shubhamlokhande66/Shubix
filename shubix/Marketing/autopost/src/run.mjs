#!/usr/bin/env node
// Autopost: a brand's daily video, planned from what worked, posted at its hour on Instagram, Facebook and YouTube,
// measured after a day and a week, and learned from. Nothing here knows the brand: brand.json says who it is, a maker
// (the brand's own) makes the video, the secrets come from the environment.
//
//   node src/run.mjs plan      the next video's plan (what kind, hook, length, hour), from what worked
//   node src/run.mjs ready <job> <video-https-url> <seconds> <title> [caption file]   the maker's video for a plan
//   node src/run.mjs approve <job>   (mode "approve": nothing is posted before this)
//   node src/run.mjs publish   every approved video whose hour has come; dry run unless brand.json says dryRun false
//   node src/run.mjs collect   the numbers of posts a day and a week old, and their scores
//   node src/run.mjs report    what has been learned, in words
import fs from "node:fs";
import path from "node:path";
import { problems, redact } from "./guard.mjs";
import { makeHttp } from "./http.mjs";
import { median, nextPlan, report, scoreOf } from "./learn.mjs";
import { facebook, instagram, youtube } from "./platforms.mjs";

const DAY = 86400000;
export const SECRETS = ["IG_USER_ID", "IG_TOKEN", "FB_PAGE_ID", "FB_PAGE_TOKEN", "YT_CLIENT_ID", "YT_CLIENT_SECRET", "YT_REFRESH_TOKEN"];

export function loadState(file, config) {
  const s = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { jobs: [], posts: [] };
  return { ...s, config };
}
export function saveState(file, s) { const { config, ...keep } = s; fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(keep, null, 1) + "\n"); }

/** the next free posting hour (the brand's hours, its time zone), from now */
export function nextSlot(config, jobs, now = Date.now()) {
  const tz = (config.utcOffsetMinutes ?? 330)*60000, taken = new Set(jobs.filter((j) => j.status !== "failed").map((j) => j.postAt));
  for (let d = 0; d < 30; d++) for (const h of [...(config.hours || [19])].sort((a, b) => a - b)) {
    const local = new Date(now + tz); local.setUTCHours(h, 0, 0, 0); const at = local.getTime() - tz + d*DAY;
    if (at > now + 2*3600000 && !taken.has(at)) return at;
  }
  return now + DAY;
}

export function platformsOf(config, env, http, wait) {
  const on = new Set(config.platforms || []), out = [];
  if (on.has("instagram") && env.IG_USER_ID && env.IG_TOKEN) out.push(instagram({ http, userId: env.IG_USER_ID, token: env.IG_TOKEN, wait }));
  if (on.has("facebook") && env.FB_PAGE_ID && env.FB_PAGE_TOKEN) out.push(facebook({ http, pageId: env.FB_PAGE_ID, token: env.FB_PAGE_TOKEN }));
  if (on.has("youtube") && env.YT_CLIENT_ID && env.YT_REFRESH_TOKEN) out.push(youtube({ http, clientId: env.YT_CLIENT_ID, clientSecret: env.YT_CLIENT_SECRET, refreshToken: env.YT_REFRESH_TOKEN,
    fetchVideo: async (u) => Buffer.from(await (await fetch(u)).arrayBuffer()) }));
  return out;
}

export function plan(state, now = Date.now(), rand = Math.random) {
  const C = state.config, { plan: p, why } = nextPlan(state.posts, C.choices, { explore: C.explore ?? 0.2, rand });
  const job = { jobId: `${new Date(now).toISOString().slice(0, 10)}-${Math.floor(rand()*1e6).toString(36)}`, plan: p, why, status: "planned", createdAt: now, postAt: nextSlot(p.hour ? { ...C, hours: [+p.hour] } : C, state.jobs, now) };   // the hour learned is the hour posted
  state.jobs.push(job); return job;
}

export function ready(state, jobId, videoUrl, seconds, title, caption) {
  const j = state.jobs.find((x) => x.jobId === jobId); if (!j) throw new Error(`no plan ${jobId}`);
  const C = state.config, tags = (C.hashtags || []).join(" "), link = C.link ? `\n${C.link}` : "";
  Object.assign(j, { videoUrl, seconds: +seconds, title: String(title).slice(0, 100), caption: `${caption || title}${link}\n\n${tags}`.trim(), status: C.mode === "auto" ? "approved" : "waiting" });
  return j;
}

export function approve(state, jobId) { const j = state.jobs.find((x) => x.jobId === jobId); if (!j || !j.videoUrl) throw new Error(`no ready video ${jobId}`); j.status = "approved"; return j; }

export async function publish(state, platforms, { now = Date.now(), log = console.log } = {}) {
  const C = state.config, dry = C.dryRun !== false;
  for (const j of state.jobs.filter((x) => x.status === "approved" && x.postAt <= now)) {
    let any = false;
    for (const P of platforms) {
      const post = { ...j, synthetic: !!C.synthetic }, bad = problems(post, P.name, state, now);
      if (bad.length) { log(`${j.jobId} ${P.name}: not posted (${bad.join(", ")})`); continue; }
      if (dry) { log(`${j.jobId} ${P.name}: DRY RUN, would post "${j.title}"`); continue; }
      try { const r = await P.publish(post); state.posts.push({ jobId: j.jobId, platform: P.name, remoteId: r.remoteId, at: now, plan: j.plan }); any = true; log(`${j.jobId} ${P.name}: posted ${r.remoteId}`); }
      catch (e) { state.posts.push({ jobId: j.jobId, platform: P.name, at: now, plan: j.plan, error: String(e.message).slice(0, 300) }); log(`${j.jobId} ${P.name}: FAILED ${e.message}`); }
    }
    if (!dry) j.status = any ? "posted" : "failed";
  }
}

export async function collect(state, platforms, { now = Date.now(), log = console.log } = {}) {
  const byName = Object.fromEntries(platforms.map((P) => [P.name, P]));
  for (const p of state.posts.filter((x) => x.remoteId)) {
    const P = byName[p.platform]; if (!P) continue;
    for (const [key, age] of [["day", DAY], ["week", 7*DAY]]) {
      if (p[key] || now - p.at < age) continue;
      try { p[key] = await P.stats(p.remoteId); log(`${p.jobId} ${p.platform} ${key}: ${JSON.stringify(p[key])}`); } catch (e) { log(`${p.jobId} ${p.platform} ${key}: no numbers (${e.message})`); }
    }
  }
  // scores from the day's numbers (every video measured at the same age), against the platform's own median
  for (const name of Object.keys(byName)) {
    const mine = state.posts.filter((p) => p.platform === name && p.day), med = median(mine.map((p) => p.day.views || 0));
    for (const p of mine) p.score = scoreOf(p.day, med);
  }
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2), dir = process.env.AUTOPOST_DIR || process.cwd();
  const config = JSON.parse(fs.readFileSync(path.join(dir, "brand.json"), "utf8")), file = path.join(dir, config.stateFile || "state/state.json");
  const state = loadState(file, config), secrets = SECRETS.map((k) => process.env[k]).filter(Boolean);
  const log = (s) => console.log(redact(s, secrets)), http = makeHttp({ secrets }), platforms = platformsOf(config, process.env, http);
  if (cmd === "plan") { const j = plan(state); log(`planned ${j.jobId} for ${new Date(j.postAt).toISOString()}: ${JSON.stringify(j.plan)}`); }
  else if (cmd === "ready") log(`ready ${ready(state, args[0], args[1], args[2], args[3], args[4] ? fs.readFileSync(args[4], "utf8") : "").jobId}`);
  else if (cmd === "approve") log(`approved ${approve(state, args[0]).jobId}`);
  else if (cmd === "publish") await publish(state, platforms, { log });
  else if (cmd === "collect") await collect(state, platforms, { log });
  else if (cmd === "report") { const r = report(state.posts, config.choices); log(r.length ? r.join("\n") : "not enough videos measured yet"); return; }
  else { console.log("usage: plan | ready <job> <url> <seconds> <title> [caption file] | approve <job> | publish | collect | report"); process.exitCode = 2; return; }
  saveState(file, state);
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
