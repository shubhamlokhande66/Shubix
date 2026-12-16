// /video (.claude/skills/video): one Shubix marketing video made from the owner's script, on the laptop or in a
// claude.ai cloud session. Runs only when VIDEO_OUT is set (skipped in `npm test`):
//   VIDEO_OUT=<folder> VIDEO_SCRIPT=<script.txt> VIDEO_KIND=story VIDEO_LANG=hindi npx vitest run test/marketing/video-make.test.ts
// VIDEO_DESIGN=<design.json>: the scenes Claude designed itself (the StoryScript shape), so no OpenAI is used; without it
// the script's scenes are designed by OpenAI (OPENAI_API_KEY). The voice: Sarvam (SARVAM_API_KEY). The pictures: qa's
// /api/autopost/picture (AUTOPOST_KEY of qa), which serves the owner's make while Autopost is Off. Nothing is posted.
// Keys: the environment first (cloud), else the repo's .env and BE/api/servers/qa/.env (laptop). No database.
import fs from "node:fs";
import path from "node:path";
import { it, vi } from "vitest";

vi.mock("../../src/server/core/db", () => {
  const cur = { sort: () => cur, limit: () => cur, project: () => cur, skip: () => cur, toArray: async () => [] };
  const col = { findOneAndUpdate: async () => null, findOne: async () => null, updateOne: async () => ({}), insertOne: async () => ({}), find: () => cur, countDocuments: async () => 0, aggregate: () => cur };
  return { mainDb: async () => ({ collection: () => col }), db: async () => ({ collection: () => col }), OWNER: "ownerId", UNSCOPED: new Set() };
});

const OUT = process.env.VIDEO_OUT || "";
const read = (f: string) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
const fromFile = (text: string, k: string) => (text.match(new RegExp(`^${k}=(.*)$`, "m")) || [])[1]?.trim().replace(/^["']|["']$/g, "");

it.skipIf(!OUT)("makes one Shubix video", async () => {
  const slow = AbortSignal.timeout.bind(AbortSignal); AbortSignal.timeout = (ms: number) => slow(Math.max(ms, 600_000));
  const envText = read(path.resolve(__dirname, "../../../../../.env")), qaText = read(path.resolve(__dirname, "../../servers/qa/.env"));
  for (const [k, text] of [["OPENAI_API_KEY", envText], ["SARVAM_API_KEY", qaText], ["AUTOPOST_KEY", qaText]] as const) {
    if (!process.env[k]) { const v = fromFile(text, k) || fromFile(k === "OPENAI_API_KEY" ? qaText : envText, k); if (v) process.env[k] = v; }
  }
  const design = process.env.VIDEO_DESIGN ? fs.readFileSync(process.env.VIDEO_DESIGN, "utf8") : "";
  const kind0 = process.env.VIDEO_KIND || "story", reelKind = ["before-after", "reel", "tip"].includes(kind0);
  for (const k of [...(design || reelKind ? [] : ["OPENAI_API_KEY"]), "SARVAM_API_KEY", "AUTOPOST_KEY"]) if (!process.env[k]) throw new Error(`${k} is missing: set it in the environment (claude.ai cloud: the environment's variables)`);
  const API = (process.env.VIDEO_API || "https://api-qa.shubix.in").replace(/\/$/, "");
  const raw = globalThis.fetch;
  // a dropped connection (ECONNRESET, a laptop's Wi-Fi) is asked again up to 4 times
  const real = (async (u: string, i?: RequestInit) => { for (let k = 0; ; k++) { try { return await raw(u, i); } catch (e) { if (k >= 3) throw e; console.log("network again", String(u).slice(0, 60)); await new Promise((r) => setTimeout(r, 4000 * (k + 1))); } } }) as typeof fetch;
  let tin = 0, tout = 0, chars = 0;
  globalThis.fetch = (async (u: string, i?: RequestInit) => { const r = await real(u, i); if (String(u).includes("/responses")) { const j = await r.clone().json().catch(() => ({})); tin += j.usage?.input_tokens || 0; tout += j.usage?.output_tokens || 0; } return r; }) as typeof fetch;

  const { storyScript, StoryScript } = await import("../../src/server/autopostStory");
  const { autopostVoice } = await import("../../src/server/autopostSongs");
  const story = await import("../../../../Marketing/autopost/src/story.mjs" as string);
  const { renderCartoon } = await import("../../../../Marketing/autopost/src/cartoon.mjs" as string);
  const tmp = path.join(OUT, "tmp"); fs.mkdirSync(tmp, { recursive: true });
  const kind = process.env.VIDEO_KIND || "story", lang = process.env.VIDEO_LANG || "hindi";
  const script = process.env.VIDEO_SCRIPT ? fs.readFileSync(process.env.VIDEO_SCRIPT, "utf8") : "";
  const api = {
    story: async (v: Record<string, unknown>) => {
      if (design) {   // Claude's own design: checked against the shape, used as it is
        const sc = StoryScript.parse(JSON.parse(design));
        fs.writeFileSync(path.join(OUT, "script.json"), JSON.stringify(sc, null, 1));
        return { script: sc, score: null, review: null, part: undefined, series: v.series, model: "claude" };
      }
      const r = await storyScript({ ...v, brand: "shubix" } as never);
      fs.writeFileSync(path.join(OUT, "script.json"), JSON.stringify(r.script, null, 1));
      fs.writeFileSync(path.join(OUT, "review.json"), JSON.stringify({ score: r.score, ...r.review }, null, 1));
      console.log(`SCORE ${r.score}/10`);
      return r;
    },
    voice: async (text: string, l: string, to: string, o: Record<string, unknown> = {}) => { chars += text.length; const r = await autopostVoice({ text, lang: l, ...o } as never); fs.writeFileSync(to, Buffer.from(await r.arrayBuffer())); return to; },
    picture: async (info: Record<string, unknown>, to: string) => {
      const r = await real(`${API}/api/autopost/picture`, { method: "POST", headers: { "x-autopost-key": process.env.AUTOPOST_KEY || "", "x-autopost-by": "owner", "content-type": "application/json" }, body: JSON.stringify(info), signal: AbortSignal.timeout(300_000) });
      if (!r.ok) throw new Error(`picture: ${r.status} ${(await r.text()).slice(0, 200)}`);
      fs.writeFileSync(to, Buffer.from(await r.arrayBuffer())); return { file: to, source: r.headers.get("x-source") || "", credit: decodeURIComponent(r.headers.get("x-credit") || "") };
    },
    songs: async () => [], download: async () => { throw new Error("no song"); }, usedSong: async () => {},
    uploadVideo: async (_id: string, file: string) => { const f = path.join(OUT, `${kind}-${lang}.mp4`); fs.copyFileSync(file, f); return f; },
  };
  // a Reel kind (before-after, reel, tip): the clips (qa's own, then free stock when a key is set) made into a real
  // Shubix Reel by the studio in Chrome (Marketing/autopost brands/shubix/maker/studio.cjs on VIDEO_STUDIO, qa's site),
  // the hook and points written by Claude (VIDEO_WORDS), the hook said by Sarvam
  if (["before-after", "reel", "tip"].includes(kind)) {
    const brandDir = path.resolve(__dirname, "../../../../Marketing/autopost/brands/shubix");
    const config = JSON.parse(fs.readFileSync(path.join(brandDir, "brand.json"), "utf8"));
    const { makeVideo, runMakerCommand } = await import("../../../../Marketing/autopost/src/make.mjs" as string);
    const key = { "x-autopost-key": process.env.AUTOPOST_KEY || "" };
    const get = async (p: string) => { const r = await real(p.startsWith("http") ? p : `${API}${p}`, { headers: key, signal: AbortSignal.timeout(300_000) }); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r; };
    const w = process.env.VIDEO_WORDS ? JSON.parse(fs.readFileSync(process.env.VIDEO_WORDS, "utf8")) : null;
    const reelApi = {
      clips: async () => ((await (await get("/api/autopost/clips")).json()) as { clips: unknown[] }).clips,
      songs: async () => ((await (await get("/api/autopost/songs")).json()) as { songs: unknown[] }).songs,
      download: async (p: string, to: string) => { fs.writeFileSync(to, Buffer.from(await (await get(p)).arrayBuffer())); return to; },
      usedSong: async () => {}, usedClip: async () => {},
      voice: api.voice,
      ...(w ? { words: async () => ({ words: w }) } : {}),
      uploadVideo: async (id: string, file: string) => { const f = path.join(OUT, `${kind}-${lang}${id.endsWith("nomusic") ? "-nomusic" : ""}.mp4`); fs.copyFileSync(file, f); return f; },
    };
    const env = { ...process.env, BASE: process.env.VIDEO_STUDIO || "https://qa.shubix.in", CHANNEL: process.env.CHANNEL || "chrome" };
    const plan = { kind, lang: lang === "hindi" ? "hinglish" : lang, topic: process.env.VIDEO_TOPIC || "", hook: "result-first", length: process.env.VIDEO_LENGTH || "13-20s" };
    const made = await makeVideo({ job: { jobId: "video", plan }, config, api: reelApi, env, tmp, runMaker: runMakerCommand(config.maker, brandDir, env), log: (m: string) => console.log(m) });
    const cost = `voice ${chars} letters (Sarvam about Rs ${(chars * 30 / 10000).toFixed(2)})`;
    fs.writeFileSync(path.join(OUT, "done.txt"), `${made.videoUrl}
${made.seconds} s
song: ${made.song.name}${made.song.credit ? ` (${made.song.credit})` : ""}${made.noYoutube ? " - NOT for YouTube" : ""}
${cost}
`);
    console.log("DONE", made.videoUrl, made.seconds, cost);
    return;
  }
  const job = { jobId: "video", plan: { kind, lang, seconds: Number(process.env.VIDEO_SECONDS || 30), ...(process.env.VIDEO_IDEA ? { idea: process.env.VIDEO_IDEA } : {}), ...(script ? { script } : {}) } };
  const r = await story.makeStory({ job, config: { handle: "@shubix.studio", stories: {} }, api, tmp, log: (m: string) => console.log(m), renderCartoon: kind === "comedy" ? renderCartoon : null });
  const cost = `AI script Rs ${((tin * 0.25 + tout * 2) / 1e6 * 87).toFixed(2)} (gpt-5-mini) + voice ${chars} letters (Sarvam about Rs ${(chars * 30 / 10000).toFixed(2)})`;
  fs.writeFileSync(path.join(OUT, "done.txt"), `${r.videoUrl}\n${r.seconds} s\n${cost}\n`);
  console.log("DONE", r.videoUrl, r.seconds, cost);
}, 3_600_000);
