// The brand's server (for Shubix: its API, BE/api server/autopost*.ts): where the jobs and posts are kept (so the admin
// page can approve them), the brand's own songs and clips, and the finished videos at a public address. Every call
// carries AUTOPOST_KEY. A brand without a server keeps its state in a file (run.mjs) and gives its videos' addresses itself.
import fs from "node:fs";

export function remote({ base, key, brand, fetchImpl = globalThis.fetch }) {
  const root = String(base).replace(/\/$/, ""), q = `brand=${encodeURIComponent(brand)}`;
  const call = async (path, init = {}, { json = true, timeoutMs = 60000 } = {}) => {
    const r = await fetchImpl(`${root}${path}`, { ...init, headers: { "x-autopost-key": key, ...(init.headers || {}) }, signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) { const t = await r.text().catch(() => ""); const e = new Error(`server: ${path.split("?")[0]} refused (${r.status}) ${t.slice(0, 200)}`); e.status = r.status; throw e; }
    return json ? r.json() : r;
  };
  return {
    base: root,
    /** { version, state: { jobs, posts } } */
    getState: () => call(`/api/autopost/state?${q}`),
    /** a write over the version read; 409 when it changed meanwhile (an approval) */
    putState: (version, state) => call(`/api/autopost/state?${q}`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ version, state }) }),
    /** Admin → Autopost's settings: { runner, times: ["13:00", ...], due, next } */
    settings: () => call("/api/autopost/runner"),
    songs: async () => (await call("/api/autopost/songs")).songs,
    /** the approved month plan's videos of a day (India, "2026-12-02"): [{ id, day, time, postAt, kind, lang, idea, hook, topic, seconds }] */
    planDay: async (day) => (await call(`/api/autopost/plan?${q}&day=${encodeURIComponent(day)}`)).items || [],
    /** next month's plan drafted when it is 15 days away or less (the owner approves it in Admin) */
    ensurePlan: () => call(`/api/autopost/plan/ensure?${q}`, { method: "POST" }, { timeoutMs: 660000 }),
    clips: async () => (await call("/api/autopost/clips")).clips,
    usedSong: (id) => call(`/api/autopost/songs/${encodeURIComponent(id)}/used`, { method: "POST" }),
    usedClip: (id) => call(`/api/autopost/clips/${encodeURIComponent(id)}/used`, { method: "POST" }),
    /** a song's or clip's file saved to `to` */
    download: async (path, to) => { const r = await call(path, {}, { json: false, timeoutMs: 300000 }); fs.writeFileSync(to, Buffer.from(await r.arrayBuffer())); return to; },
    /** the hook spoken by the server's AI voice (an Indian one first), saved to `to` (a WAV) */
    voice: async (text, lang, to, { gender, mood, pace, tone, voice } = {}) => { const r = await call("/api/autopost/voice", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, lang, gender, mood, pace, tone, voice }) }, { json: false, timeoutMs: 120000 });
      fs.writeFileSync(to, Buffer.from(await r.arrayBuffer())); return to; },
    /** today's trend report (researched by the server's AI once a day, kept day by day): { day, report: { words, ... } } */
    trends: () => call("/api/autopost/trends", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brand }) }, { timeoutMs: 330000 }),
    /** one video's own words by the server's AI (it reads our earlier titles itself): { words: { title, hook, caption, hashtags, points } } */
    words: (info) => call("/api/autopost/words", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brand, ...info }) }, { timeoutMs: 260000 }),
    /** one story, series part or comedy skit written and judged by the server's AI: { script, score, part, series } */
    story: (info) => call("/api/autopost/story", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brand, ...info }) }, { timeoutMs: 900000 }),
    /** one scene's picture saved to `to` (JPEG 1080x1920; a cut-out: PNG on green); { credit, source } */
    picture: async (info, to) => { const r = await call("/api/autopost/picture", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(info) }, { json: false, timeoutMs: 200000 });
      fs.writeFileSync(to, Buffer.from(await r.arrayBuffer())); return { file: to, source: r.headers.get("x-source") || "", credit: decodeURIComponent(r.headers.get("x-credit") || "") }; },
    /** the finished video kept on the server: its public https address */
    uploadVideo: async (jobId, file) => {
      const form = new FormData(); form.append("file", new Blob([fs.readFileSync(file)], { type: "video/mp4" }), `${jobId}.mp4`);
      const r = await call(`/api/autopost/jobs/${encodeURIComponent(jobId)}/video?${q}`, { method: "POST", body: form }, { timeoutMs: 600000 });
      return `${root}${r.path}`;
    },
  };
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** what this run changed (mine against base) laid over what changed meanwhile (fresh: an approval, a skip). A job both
 * changed keeps this run's version: it holds what was really done (posted). Posts are only written by runs: new ones
 * are added, changed ones (their numbers) kept. Nothing done is ever lost, so nothing is ever done twice. */
export function merge(fresh, base, mine) {
  const baseJobs = new Map((base.jobs || []).map((j) => [j.jobId, j])), mineJobs = new Map((mine.jobs || []).map((j) => [j.jobId, j]));
  const jobs = (fresh.jobs || []).map((j) => { const m = mineJobs.get(j.jobId); return m && !same(m, baseJobs.get(j.jobId)) ? m : j; });
  for (const m of mine.jobs || []) if (!baseJobs.has(m.jobId) && !jobs.some((j) => j.jobId === m.jobId)) jobs.push(m);
  const bp = base.posts || [], posts = (fresh.posts || []).slice();
  (mine.posts || []).forEach((p, i) => { if (i >= bp.length) posts.push(p); else if (!same(p, bp[i])) { const k = posts.findIndex((q) => same(q, bp[i])); if (k >= 0) posts[k] = p; } });
  const out = { ...fresh, ...mine, jobs, posts };
  if (fresh.stockUsed || mine.stockUsed) out.stockUsed = [...new Set([...(fresh.stockUsed || []), ...(mine.stockUsed || [])])].slice(-3000);
  return out;
}

/** run fn once on the newest state and write it back; when it changed meanwhile, this run's changes are merged onto
 * the new one (fn is never run again: it may have posted) */
export async function withRemoteState(api, config, fn) {
  let { version, state } = await api.getState();
  const base = JSON.parse(JSON.stringify({ jobs: [], posts: [], ...state })), s = { ...base, jobs: structuredClone(base.jobs), posts: structuredClone(base.posts), config };
  const result = await fn(s);
  const { config: _c, ...mine } = s;
  let next = mine, from = base;
  for (let i = 0; i < 6; i++) {
    try { await api.putState(version, next); return result; }
    catch (e) {
      if (e.status !== 409) throw e;
      const fresh = await api.getState(); version = fresh.version;
      const f = { jobs: [], posts: [], ...fresh.state };
      next = merge(f, from, next); from = f;
    }
  }
  throw new Error("server: the state kept changing; this run's changes could not be saved");
}
