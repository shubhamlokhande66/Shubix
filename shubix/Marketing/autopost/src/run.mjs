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
//   node src/run.mjs make      the next planned video made by the brand's maker and kept (needs the brand's server)
// With AUTOPOST_API and AUTOPOST_KEY the state is the brand's server's (remote.mjs: the admin page approves there);
// without, it is a file (brand.json stateFile).
import fs from "node:fs";
import path from "node:path";
import { problems, redact } from "./guard.mjs";
import { makeHttp } from "./http.mjs";
import { median, nextPlan, report, scoreOf } from "./learn.mjs";
import { facebook, igLoginToken, instagram, refreshInstagramToken, youtube } from "./platforms.mjs";
import { makeVideo, runMakerCommand } from "./make.mjs";
import { remote, withRemoteState } from "./remote.mjs";

const DAY = 86400000;
export const SECRETS = ["AUTOPOST_KEY", "PIXABAY_API_KEY", "PEXELS_API_KEY", "IG_USER_ID", "IG_TOKEN", "FB_PAGE_ID", "FB_PAGE_TOKEN", "YT_CLIENT_ID", "YT_CLIENT_SECRET", "YT_REFRESH_TOKEN"];

export function loadState(file, config) {
  const s = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { jobs: [], posts: [] };
  return { ...s, config };
}
export function saveState(file, s) { const { config, ...keep } = s; fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(keep, null, 1) + "\n"); }

/** a posting time as hours: 19, "19", "19:30" -> 19.5 */
export const toHour = (t) => { const m = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(t).trim()); return m ? +m[1] + (+(m[2] || 0)) / 60 : NaN; };
/** hours as the plan's "hour" choice: 19 -> "19" (what older videos learned from), 19.5 -> "19:30" */
export const hourLabel = (h) => (h % 1 ? `${Math.floor(h)}:${String(Math.round((h % 1) * 60)).padStart(2, "0")}` : String(h));

/** the next free posting time (the brand's hours, "19" or "19:30", its time zone), from now */
export function nextSlot(config, jobs, now = Date.now()) {
  const tz = (config.utcOffsetMinutes ?? 330)*60000, taken = new Set(jobs.filter((j) => j.status !== "failed").map((j) => j.postAt));
  for (let d = 0; d < 30; d++) for (const h of (config.hours || [19]).map(toHour).filter((x) => x >= 0 && x < 24).sort((a, b) => a - b)) {
    const local = new Date(now + tz); local.setUTCHours(Math.floor(h), Math.round((h % 1) * 60), 0, 0); const at = local.getTime() - tz + d*DAY;
    if (at > now + 2*3600000 && !taken.has(at)) return at;
  }
  return now + DAY;
}

export function platformsOf(config, env, http, wait) {
  const on = new Set(config.platforms || []), out = [];
  if (on.has("instagram") && env.IG_USER_ID && env.IG_TOKEN) out.push(instagram({ http, userId: env.IG_USER_ID, token: env.IG_TOKEN, wait }));
  // no FB_PAGE_TOKEN: the system user's token (IG_TOKEN, EAA…) gets the Page's token itself
  const fbUser = !env.FB_PAGE_TOKEN && env.IG_TOKEN && !igLoginToken(env.IG_TOKEN) ? env.IG_TOKEN : "";
  if (on.has("facebook") && env.FB_PAGE_ID && (env.FB_PAGE_TOKEN || fbUser)) out.push(facebook({ http, pageId: env.FB_PAGE_ID, token: env.FB_PAGE_TOKEN, userToken: fbUser }));
  if (on.has("youtube") && env.YT_CLIENT_ID && env.YT_REFRESH_TOKEN) out.push(youtube({ http, clientId: env.YT_CLIENT_ID, clientSecret: env.YT_CLIENT_SECRET, refreshToken: env.YT_REFRESH_TOKEN,
    fetchVideo: async (u) => Buffer.from(await (await fetch(u)).arrayBuffer()) }));
  return out;
}

/** the Instagram token to use: the renewed one kept in the state, or IG_TOKEN; renewed when fewer than 20 days are
 * left (an Instagram long-lived token lasts 60 days; a renewal needs one at least a day old) */
export async function instagramToken(state, env, http, { now = Date.now(), log = console.log, secrets = [] } = {}) {
  const kept = state.igToken && state.igToken.until > now ? state.igToken : null, t = kept || (env.IG_TOKEN ? { token: env.IG_TOKEN, until: 0 } : null);
  if (!t) return null;
  if (!igLoginToken(t.token)) return t.token;   // a system user's token (Unified login): it never ends, nothing to renew
  if (t.until && t.until - now > 20 * DAY) return t.token;
  try { state.igToken = await refreshInstagramToken(http, t.token); secrets.push(state.igToken.token); log(`instagram: token renewed until ${new Date(state.igToken.until).toISOString().slice(0, 10)}`); return state.igToken.token; }
  catch (e) { log(`instagram: token not renewed (${e.message})`); return t.token; }
}

export function plan(state, now = Date.now(), rand = Math.random) {
  const C = state.config, { plan: p, why } = nextPlan(state.posts, C.choices, { explore: C.explore ?? 0.2, rand });
  // a mix: what noRepeat names (the kind, the topic) is never the same as the last video's; the least used other one
  const last = state.jobs.filter((j) => j.plan && j.status !== "failed").slice(-1)[0];
  for (const dim of C.noRepeat || []) {
    const opts = C.choices[dim] || [];
    if (last && opts.length > 1 && p[dim] === last.plan[dim]) {
      const count = (o) => state.jobs.filter((j) => j.plan?.[dim] === o).length;
      p[dim] = opts.filter((o) => o !== last.plan[dim]).sort((a, b) => count(a) - count(b) || rand() - 0.5)[0]; why[dim] = "not the same as the last video";
    }
  }
  const job = { jobId: `${new Date(now).toISOString().slice(0, 10)}-${Math.floor(rand()*1e6).toString(36)}`, plan: p, why, status: "planned", createdAt: now, postAt: 0 };
  // the hour learned is the hour posted; when its next slot is a day later than another free hour (two videos a day), that one
  const learned = nextSlot(p.hour ? { ...C, hours: [p.hour] } : C, state.jobs, now), any = nextSlot(C, state.jobs, now);
  job.postAt = learned - any > 12 * 3600000 ? any : learned;
  if (job.postAt === any && p.hour) { const l = new Date(any + (C.utcOffsetMinutes ?? 330) * 60000); p.hour = hourLabel(l.getUTCHours() + l.getUTCMinutes() / 60); why.hour = "the other free hour"; }
  state.jobs.push(job); return job;
}

/** a song's or picture's credit as the last, small line ('Music: "T" by A (CC BY 3.0)' -> "🎵 T · A · CC BY 3.0"):
 * CC BY wants the title, the artist and the licence, not a line at the top of the caption */
export const shortCredit = (credit) => String(credit || "").split("\n").map((l) => l.trim()).filter(Boolean)
  .map((l) => l.replace(/^Music: "(.+?)" by (.+?) \((CC[^)]*)\)$/, "🎵 $1 · $2 · $3").replace(/^Pictures: (.+) \((Wikimedia Commons)\)$/, "🖼 $1 · $2")).join("\n");

export function ready(state, jobId, videoUrl, seconds, title, caption, more = [], credit = "") {
  const j = state.jobs.find((x) => x.jobId === jobId); if (!j) throw new Error(`no plan ${jobId}`);
  // this video's own hashtags (the AI's) first, then the brand's; each once, at most 12. The link is not kept in the
  // caption: each platform's own is put in when it is posted (captionFor), so the owner never reads "?src={src}"
  const C = state.config, seen = new Set(), tags = [...more, ...(C.hashtags || [])].filter((t) => { const k = String(t).toLowerCase(); return /^#\S+$/.test(t) && !seen.has(k) && seen.add(k); }).slice(0, 12).join(" ");
  const c = shortCredit(credit);
  Object.assign(j, { videoUrl, seconds: +seconds, title: String(title).slice(0, 100), caption: `${caption || title}\n\n${tags}${c ? `\n\n${c}` : ""}`.trim(), status: C.mode === "auto" ? "approved" : "waiting" });
  return j;
}

/** a job for one video of the approved month plan (once: its id is the day and the plan's id) */
export function addPlanned(state, it) {
  const jobId = `${it.day}-${String(it.id).toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8)}`;
  // made or being made already (a preview from Admin → Make it now to see is that day's video); a failed one is tried again
  if (state.jobs.some((j) => j.jobId === jobId && j.status !== "failed")) return null;
  state.jobs = state.jobs.filter((j) => j.jobId !== jobId);
  const job = { jobId, status: "planned", createdAt: Date.now(), postAt: it.postAt, why: { plan: it.why || "the month plan" },
    plan: { kind: it.kind, lang: it.lang, topic: it.topic || "", idea: it.idea, planHook: it.hook, seconds: it.seconds, hour: it.time, fromPlan: true, hook: "result-first", ...(it.script ? { script: it.script } : {}) } };
  state.jobs.push(job); return job;
}

export function approve(state, jobId) { const j = state.jobs.find((x) => x.jobId === jobId); if (!j || !j.videoUrl) throw new Error(`no ready video ${jobId}`); j.status = "approved"; return j; }

const SHORT = { instagram: "ig", facebook: "fb", youtube: "yt" };
/** posted on every platform it goes to (YouTube left out when its song may not go there): the server deletes its file */
export function allPosted(j, posts) {
  if (j.status !== "posted") return false;
  const done = new Set(posts.filter((p) => p.jobId === j.jobId && p.remoteId).map((p) => p.platform));
  return ["instagram", "facebook", ...(j.noYoutube ? [] : ["youtube"])].every((p) => done.has(p));
}
/** the caption as this platform gets it: its own link line (brand.json linkFor: Instagram captions cannot hold a link),
 * and {src} -> ap-<platform>-<job>, so a visit says which post it came from */
export function captionFor(caption, C, platform, jobId) {
  let c = String(caption || "");
  const own = C.linkFor?.[platform], link = own || C.link || "";
  if (C.link && c.includes(C.link)) { if (own) c = c.split(C.link).join(own); }
  else if (link && !c.includes(link)) {
    // a caption kept without its link (ready): the link line after the words, before the hashtags
    const parts = c.split("\n\n"), at = parts.findIndex((p, i) => i > 0 && p.trim().startsWith("#"));
    parts[at > 0 ? at - 1 : 0] += `\n${link}`;
    c = parts.join("\n\n");
  }
  return c.split("{src}").join(`ap-${SHORT[platform] || platform}-${jobId}`);
}

export async function publish(state, platforms, { now = Date.now(), log = console.log } = {}) {
  const C = state.config, dry = C.dryRun !== false;
  // a video not posted within a day of its hour is not posted late (its moment is gone; tomorrow's comes)
  for (const j of state.jobs.filter((x) => ["planned", "waiting", "approved"].includes(x.status) && x.postAt < now - DAY)) { const was = j.status; j.status = "missed"; log(`${j.jobId}: missed (${was === "planned" ? "not made" : was === "waiting" ? "not approved" : "not posted"} in time)`); }
  // a platform that failed (a broken token, a bug) is tried again by the next runs within the day, up to 3 times; the
  // ones that posted are never posted again (guard.mjs: "already posted")
  const tries = (j, name) => (state.posts || []).filter((p) => p.jobId === j.jobId && p.platform === name && p.error).length;
  const done = (j, name) => (state.posts || []).some((p) => p.jobId === j.jobId && p.platform === name && p.remoteId);
  // Admin → Post again (retryNow): the failed platforms are tried now, past the day and the 3 tries
  const retry = (j) => ["posted", "failed"].includes(j.status) && ((j.postAt > now - DAY && j.postAt <= now) || !!j.retryNow);
  for (const j of state.jobs.filter((x) => (x.status === "approved" && x.postAt <= now) || retry(x))) {
    const again = j.status !== "approved";
    let any = again && j.status === "posted";
    for (const P of platforms) {
      if (again && (done(j, P.name) || !tries(j, P.name) || (tries(j, P.name) >= 3 && !j.retryNow))) continue;
      if (P.name === "youtube" && j.noYoutube) { log(`${j.jobId} youtube: not posted (its song is not royalty-free)`); continue; }
      const post = { ...j, caption: captionFor(j.caption, C, P.name, j.jobId), synthetic: !!C.synthetic }, bad = problems(post, P.name, state, now);
      if (bad.length) { log(`${j.jobId} ${P.name}: not posted (${bad.join(", ")})`); continue; }
      if (dry) { log(`${j.jobId} ${P.name}: DRY RUN, would post "${j.title}"`); continue; }
      try { const r = await P.publish(post); state.posts.push({ jobId: j.jobId, platform: P.name, remoteId: r.remoteId, at: now, plan: j.plan }); any = true; log(`${j.jobId} ${P.name}: posted ${r.remoteId}`); }
      catch (e) { state.posts.push({ jobId: j.jobId, platform: P.name, at: now, plan: j.plan, error: String(e.message).slice(0, 300) }); log(`${j.jobId} ${P.name}: FAILED ${e.message}`); }
    }
    if (!dry) { j.status = any ? "posted" : "failed"; delete j.retryNow; }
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
  const [cmd, ...args] = process.argv.slice(2), dir = process.env.AUTOPOST_DIR || process.cwd(), env = process.env;
  const config = JSON.parse(fs.readFileSync(path.join(dir, "brand.json"), "utf8")), file = path.join(dir, config.stateFile || "state/state.json");
  const secrets = SECRETS.map((k) => env[k]).filter(Boolean);
  const log = (s) => console.log(redact(s, secrets)), http = makeHttp({ secrets });
  // the platforms, with the Instagram token renewed when it is due (kept in the state)
  const platformsFor = async (st) => platformsOf(config, { ...env, IG_TOKEN: (await instagramToken(st, env, http, { log, secrets })) || "" }, http);
  const api = env.AUTOPOST_API && env.AUTOPOST_KEY ? remote({ base: env.AUTOPOST_API, key: env.AUTOPOST_KEY, brand: config.id || "shubix" }) : null;
  // the state: the server's (written back once, merged when an approval came meanwhile) or the file's
  // the posting times set in Admin → Autopost ("13:00", "19:30"), over brand.json's hours: plans go to them, and the
  // hour learned is chosen among them
  // Admin → Autopost → Live posting decides whether anything is posted (off: a dry run); not read: brand.json's (dry)
  if (api?.settings) try { const S = await api.settings();
    // Admin → Autopost Off: nothing is made or posted (the run ends here)
    if (S.on === false && ["make", "publish", "collect"].includes(cmd)) { log("Autopost is off (Admin → Autopost): nothing made or posted"); return; }
    if (typeof S.live === "boolean") { config.dryRun = !S.live; log(`live posting: ${S.live ? "on" : "off (dry run)"}`); }
    const t = S.times; if (Array.isArray(t) && t.length) { const hs = t.map(toHour).filter((h) => h >= 0 && h < 24);
    if (hs.length) { config.hours = hs; config.choices = { ...config.choices, hour: hs.map(hourLabel) }; } } }
  catch (e) { log(`posting times not read (${e.message}): brand.json's`); }
  const withState = async (fn) => { if (api) return withRemoteState(api, config, fn); const st = loadState(file, config), r = await fn(st); saveState(file, st); return r; };

  if (cmd === "plan") await withState((st) => { const j = plan(st); log(`planned ${j.jobId} for ${new Date(j.postAt).toISOString()}: ${JSON.stringify(j.plan)}`); });
  else if (cmd === "ready") await withState((st) => log(`ready ${ready(st, args[0], args[1], args[2], args[3], args[4] ? fs.readFileSync(args[4], "utf8") : "").jobId}`));
  else if (cmd === "approve") await withState((st) => log(`approved ${approve(st, args[0]).jobId}`));
  else if (cmd === "publish") await withState(async (st) => publish(st, await platformsFor(st), { log }));
  else if (cmd === "collect") await withState(async (st) => collect(st, await platformsFor(st), { log }));
  else if (cmd === "report") await withState((st) => { const r = report(st.posts, config.choices); log(r.length ? r.join("\n") : "not enough videos measured yet"); });
  else if (cmd === "make") {
    if (!api) throw new Error("make needs the brand's server: AUTOPOST_API and AUTOPOST_KEY");
    if (!config.maker) throw new Error("brand.json has no maker");
    let failed = 0;
    // the day's trends first (what is working today, the day's hooks in each language): without them the brand's own words
    if (api.trends) try { const t = await api.trends(); config.trendWords = t.report?.words || null; log(`trends ${t.day}: ${String(t.report?.summary || "").slice(0, 300)}`); }
    catch (e) { log(`no trends today: ${e.message}`); }
    // next month's plan, drafted 15 days before it starts (the owner approves it in Admin → Autopost → Month plan)
    if (api.ensurePlan) try { const r = await api.ensurePlan(); if (r.made) log(`month plan ${r.month}: drafted, waiting for approval`); } catch (e) { log(`month plan not drafted: ${e.message}`); }
    // only the approved plan's videos of TODAY (still to come): made at 6 in the morning on their own day, never a day
    // ahead (the owner, 2026-12-02)
    const off = (config.utcOffsetMinutes ?? 330) * 60000, day = (t) => new Date(t + off).toISOString().slice(0, 10);
    const dayEnd = Date.parse(`${day(Date.now())}T00:00:00Z`) - off + DAY;
    let planned = [];
    if (api.planDay) try { planned.push(...await api.planDay(day(Date.now()))); } catch (e) { log(`month plan not read: ${e.message}`); planned = []; }
    planned = planned.filter((it) => it.postAt > Date.now() + 15 * 60000);
    if (planned.length) await withState((st) => { for (const it of planned) addPlanned(st, it); });
    // remakes first (a skipped video or one with the owner's comment: also one whose time has passed, within a day),
    // then the planned ones not made yet
    const work = (st) => st.jobs.filter((j) => (j.status === "remake" && j.postAt > Date.now() - DAY) || (j.status === "planned" && !j.videoUrl && j.postAt > Date.now() + 10 * 60000 && j.postAt < dayEnd))
      .sort((a, b) => (a.status === "remake" ? 0 : 1) - (b.status === "remake" ? 0 : 1) || a.postAt - b.postAt);
    const asked = (await api.getState()).state.jobs?.some((j) => j.status === "remake");
    const rounds = planned.length ? 6 : Math.max(1, Math.min(4, config.videosPerRun || 1));
    // a remake asked for while this run works (the owner rejected a video or wrote what to change) is made in this
    // run too: remakes do not count against the rounds (at most 10 videos a run)
    for (let n = 0, fresh = 0; n < 10; n++) {
      // 1. the job: a remake asked for, a planned one not made yet, or (no month plan) a new plan (saved at once, short)
      const job = await withState((st) => { const w = work(st).filter((j) => j.status === "remake" || fresh < rounds)[0];
        return w || (planned.length || asked || fresh >= rounds ? null : plan(st)); });
      if (!job) break;
      if (job.status !== "remake") fresh++;
      const now0 = await api.getState(), stockUsed = new Set(now0.state.stockUsed || []);
      // copy-style copies the brand's newest video already made (never someone else's Reel)
      // (a posted one is taken off the list with its files: BE/api autopostJobs.ts retirePosted)
      const refUrl = (now0.state.jobs || []).filter((j) => j.videoUrl && j.jobId !== job.jobId && j.plan?.kind !== "copy-style" && !allPosted(j, now0.state.posts || [])).map((j) => j.videoUrl).pop() || null;
      log(`making ${job.jobId}: ${JSON.stringify(job.plan)}, posted at ${new Date(job.postAt).toISOString()}`);
      // 2. the video (long: no state held meanwhile)
      let made;
      try { made = await makeVideo({ job, config, api, env, tmp: path.join(env.RUNNER_TEMP || dir, "autopost-make", job.jobId), runMaker: runMakerCommand(config.maker, dir, env), log, stockUsed, refUrl, recentSongs: (now0.state.jobs || []).filter((j) => j.song?.id).slice(-3).map((j) => j.song.id) }); }
      catch (e) { failed++; log(`${job.jobId}: FAILED ${e.message}`); await withState((st) => { const j = st.jobs.find((x) => x.jobId === job.jobId); if (j) { j.status = "failed"; j.error = String(e.message).slice(0, 300); } }); continue; }
      // 3. told to the state: approved, so it is posted at its time unless the owner rejects it (Skip: a new one is made
      // in its place) or writes what to change (Remake) (the owner, 2026-12-02); a preview (Admin → Make it now to see) waits
      await withState((st) => { const j = ready(st, job.jobId, made.videoUrl, made.seconds, made.title, made.caption, made.hashtags, made.credit);
        if (!job.plan?.preview) j.status = "approved";
        if (j.postAt <= Date.now()) j.status = "waiting";   // its time has passed (a late remake): the owner posts it (Post now)
        delete j.remakeNote;
        Object.assign(j, { plan: made.plan, hook: made.hook, say: made.say, noMusicUrl: made.noMusicUrl || undefined, song: made.song, noYoutube: made.noYoutube, clips: made.clips, madeAt: Date.now() });
        st.stockUsed = [...new Set([...(st.stockUsed || []), ...made.clips.stock])].slice(-3000); log(`${j.jobId}: ${j.status}`); });
    }
    if (failed) process.exitCode = 1;
  }
  else { console.log("usage: plan | make | ready <job> <url> <seconds> <title> [caption file] | approve <job> | publish | collect | report"); process.exitCode = 2; }
}
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"))) main().catch((e) => { console.error(e.message); process.exitCode = 1; });
