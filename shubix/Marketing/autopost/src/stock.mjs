// Free stock clips when the brand's own run out: Pixabay's and Pexels' official video APIs (free keys, PIXABAY_API_KEY
// and PEXELS_API_KEY; both allow commercial use without credit). Upright clips first; never the same clip twice
// (the ones used are remembered in the state).
import fs from "node:fs";

const pick = (files, want = 1080) => files.filter((f) => f.url && f.width && f.height).sort((a, b) => Math.abs(Math.min(a.width, a.height) - want) - Math.abs(Math.min(b.width, b.height) - want))[0];

export async function pixabay({ key, query, fetchImpl = globalThis.fetch }) {
  const r = await fetchImpl(`https://pixabay.com/api/videos/?${new URLSearchParams({ key, q: query, per_page: "50", safesearch: "true", video_type: "film" })}`, { signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`pixabay: refused (${r.status})`);
  const j = await r.json();
  return (j.hits || []).map((h) => { const f = pick(Object.values(h.videos || {})); return f && { id: `pixabay:${h.id}`, url: f.url, width: f.width, height: f.height, dur: h.duration, from: "Pixabay" }; }).filter(Boolean);
}

export async function pexels({ key, query, orientation = "portrait", fetchImpl = globalThis.fetch }) {
  const r = await fetchImpl(`https://api.pexels.com/videos/search?${new URLSearchParams({ query, orientation, per_page: "40" })}`, { headers: { Authorization: key }, signal: AbortSignal.timeout(30000) });
  if (!r.ok) throw new Error(`pexels: refused (${r.status})`);
  const j = await r.json();
  return (j.videos || []).map((v) => { const f = pick((v.video_files || []).filter((x) => x.file_type === "video/mp4").map((x) => ({ ...x, url: x.link }))); return f && { id: `pexels:${v.id}`, url: f.url, width: f.width, height: f.height, dur: v.duration, from: "Pexels" }; }).filter(Boolean);
}

/** `count` clips for this topic from both (each asked, a refused one skipped), upright first, none used before */
export async function stockClips({ query, count, used = new Set(), minSec = 4, maxSec = 30, env = process.env, fetchImpl, rand = Math.random, log = () => {} }) {
  const found = [];
  if (env.PIXABAY_API_KEY) try { found.push(...await pixabay({ key: env.PIXABAY_API_KEY, query, fetchImpl })); } catch (e) { log(e.message); }
  if (env.PEXELS_API_KEY) try { found.push(...await pexels({ key: env.PEXELS_API_KEY, query, fetchImpl })); } catch (e) { log(e.message); }
  const fresh = found.filter((c) => !used.has(c.id) && c.dur >= minSec && c.dur <= maxSec);
  const upright = fresh.filter((c) => c.height > c.width), rest = fresh.filter((c) => c.height <= c.width);
  const shuffle = (a) => a.map((x) => [rand(), x]).sort((p, q) => p[0] - q[0]).map((x) => x[1]);
  return [...shuffle(upright), ...shuffle(rest)].slice(0, count);
}

export async function downloadTo(url, to, fetchImpl = globalThis.fetch) {
  const r = await fetchImpl(url, { signal: AbortSignal.timeout(300000) });
  if (!r.ok) throw new Error(`download refused (${r.status})`);
  fs.writeFileSync(to, Buffer.from(await r.arrayBuffer()));
  return to;
}
