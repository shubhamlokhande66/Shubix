// NOT COMMITTED: makes one Autopost video on the laptop (real AI script and Sarvam voice from the local .env, pictures
// through the qa page in Chrome), no server run. LAPTOP_MAKE=<out dir> npx vitest run test/server/zz-laptop-make.test.ts
import fs from "node:fs";
import path from "node:path";
import { it, vi } from "vitest";
vi.mock("../../src/server/core/db", () => {
  const cur = { sort: () => cur, limit: () => cur, project: () => cur, skip: () => cur, toArray: async () => [] };
  const col = { findOneAndUpdate: async () => null, findOne: async () => null, updateOne: async () => ({}), insertOne: async () => ({}), find: () => cur, countDocuments: async () => 0, aggregate: () => cur };
  return { mainDb: async () => ({ collection: () => col }), db: async () => ({ collection: () => col }), OWNER: "ownerId", UNSCOPED: new Set() };
});
const OUT = process.env.LAPTOP_MAKE || "";
it.skipIf(!OUT)("makes one video on the laptop", async () => {
  const slow = AbortSignal.timeout.bind(AbortSignal); AbortSignal.timeout = (ms: number) => slow(Math.max(ms, 600_000));   // the laptop network is slower
  const envText = fs.readFileSync(path.resolve(__dirname, "../../../../../.env"), "utf8");
  const qaText = fs.readFileSync(path.resolve(__dirname, "../../servers/qa/.env"), "utf8");
  for (const k of ["SARVAM_API_KEY"]) { const m = qaText.match(new RegExp(`^${k}=(.*)$`, "m")); if (m) process.env[k] = m[1].trim().replace(/^["']|["']$/g, ""); }
  for (const k of ["OPENAI_API_KEY"]) { const m = envText.match(new RegExp(`^${k}=(.*)$`, "m")); if (m) process.env[k] = m[1].trim().replace(/^["']|["']$/g, ""); }
  const raw = globalThis.fetch;
  // the laptop's network drops now and then (ECONNRESET): asked again up to 4 times
  const real = (async (u: string, i?: RequestInit) => { for (let k = 0; ; k++) { try { return await raw(u, i); } catch (e) { if (k >= 3) throw e; console.log("network again", String(u).slice(0, 60)); await new Promise((r) => setTimeout(r, 4000 * (k + 1))); } } }) as typeof fetch; let tin = 0, tout = 0, chars = 0;
  globalThis.fetch = (async (u: string, i?: RequestInit) => { const r = await real(u, i); if (String(u).includes("/responses")) { const j = await r.clone().json().catch(() => ({})); tin += j.usage?.input_tokens || 0; tout += j.usage?.output_tokens || 0; console.log("AI", j.model, j.usage?.input_tokens, j.usage?.output_tokens); } return r; }) as typeof fetch;
  const { storyScript } = await import("../../src/server/autopostStory");
  const { autopostVoice } = await import("../../src/server/autopostSongs");
  const story = await import("../../../../Marketing/autopost/src/story.mjs" as string);
  const { renderCartoon } = await import("../../../../Marketing/autopost/src/cartoon.mjs" as string);
  const tmp = path.join(OUT, "tmp"); fs.mkdirSync(tmp, { recursive: true });
  const kind = process.env.LAPTOP_KIND || "comedy", lang = process.env.LAPTOP_LANG || "hindi";
  const api = {
    story: async (v: Record<string, unknown>) => { const r = await storyScript({ ...v, brand: "shubix" } as never); fs.writeFileSync(path.join(OUT, "script.json"), JSON.stringify(r.script, null, 1)); fs.writeFileSync(path.join(OUT, "review.json"), JSON.stringify((r as { review?: unknown }).review ?? null, null, 1)); return r; },
    voice: async (text: string, lang: string, to: string, o: Record<string, unknown> = {}) => { chars += text.length; const r = await autopostVoice({ text, lang, ...o } as never); fs.writeFileSync(to, Buffer.from(await r.arrayBuffer())); return to; },
    // pictures from the qa API itself (its Cloudflare pictures), with qa's AUTOPOST_KEY
    // pictures from the qa API itself (its Cloudflare pictures), with qa's AUTOPOST_KEY (needs qa Autopost On)
    picture: async (info: Record<string, unknown>, to: string) => {
      const key = (qaText.match(/^AUTOPOST_KEY=(.*)$/m) || [])[1]?.trim().replace(/^["']|["']$/g, "");
      const r = await real("https://api-qa.shubix.in/api/autopost/picture", { method: "POST", headers: { "x-autopost-key": key || "", "content-type": "application/json" }, body: JSON.stringify(info), signal: AbortSignal.timeout(300_000) });
      if (!r.ok) throw new Error(`picture: ${r.status} ${(await r.text()).slice(0, 200)}`);
      fs.writeFileSync(to, Buffer.from(await r.arrayBuffer())); return { file: to, source: r.headers.get("x-source") || "", credit: decodeURIComponent(r.headers.get("x-credit") || "") };
    },
    songs: async () => [], download: async () => { throw new Error("no song on the laptop"); }, usedSong: async () => {},
    uploadVideo: async (_id: string, file: string) => { const f = path.join(OUT, `${kind}-${lang}.mp4`); fs.copyFileSync(file, f); return f; },
  };
  const job = { jobId: "laptop", plan: { kind, lang, seconds: Number(process.env.LAPTOP_SECONDS || 30), ...(process.env.LAPTOP_IDEA ? { idea: process.env.LAPTOP_IDEA } : {}), ...(process.env.LAPTOP_SCRIPT ? { script: fs.readFileSync(process.env.LAPTOP_SCRIPT, "utf8") } : {}) } };
  const r = await story.makeStory({ job, config: { handle: "@shubix.studio", stories: {} }, api, tmp, log: (m: string) => console.log(m), renderCartoon: kind === "comedy" ? renderCartoon : null });
  console.log("DONE", r.videoUrl, r.seconds, `AI tokens in ${tin} out ${tout} = Rs ${((tin * 0.25 + tout * 2) / 1e6 * 87).toFixed(2)} (gpt-5-mini); voice ${chars} letters`);
}, 3_600_000);
