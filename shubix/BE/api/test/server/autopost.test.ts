// @vitest-environment node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { MongoMemoryServer } from "mongodb-memory-server";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** Autopost (Shubix's own marketing videos): the maker's key, the jobs' state written only over the version read, the
 * admin's approve / skip / edit, the finished video kept and served to anyone (with ranges: Instagram and players ask),
 * and the free songs: only CC0 and CC BY, a CC BY one with its credit line. */

let mongo: MongoMemoryServer;
let S: typeof import("../../src/server/autopostSongs");
let J: typeof import("../../src/server/autopostJobs");
let mainDb: typeof import("../../src/server/core/db").mainDb;
const KEY = "k".repeat(32), store = fs.mkdtempSync(path.join(os.tmpdir(), "autopost-test-"));

beforeAll(async () => {
  mongo = await MongoMemoryServer.create({ instance: { launchTimeout: 60_000 } });
  process.env.MONGODB_URI = mongo.getUri();
  process.env.MONGODB_DB = "autopost_test";
  process.env.STORAGE_PATH = store;
  process.env.AUTOPOST_KEY = KEY;
  S = await import("../../src/server/autopostSongs");
  J = await import("../../src/server/autopostJobs");
  ({ mainDb } = await import("../../src/server/core/db"));
}, 120_000);

afterAll(async () => {
  const { client } = await import("../../src/server/core/db");
  await (await client()).close();
  await mongo?.stop();
  fs.rmSync(store, { recursive: true, force: true });
});

beforeEach(async () => { const d = await mainDb(); for (const c of ["autopost_state", "autopost_songs"]) await d.collection(c).deleteMany({}); vi.unstubAllGlobals(); });

const req = (key?: string) => new Request("http://x/api/autopost/songs", { headers: key ? { "x-autopost-key": key } : {} });

describe("the maker's key", () => {
  it("only the exact key opens; none, a wrong one or a short server key never do", () => {
    expect(S.hasAutopostKey(req(KEY))).toBe(true);
    expect(S.hasAutopostKey(req())).toBe(false);
    expect(S.hasAutopostKey(req("k".repeat(31) + "x"))).toBe(false);
    expect(() => S.requireAutopostKey(req("nope"))).toThrow(/Not allowed/);
    process.env.AUTOPOST_KEY = "short";
    try { expect(S.hasAutopostKey(req("short"))).toBe(false); } finally { process.env.AUTOPOST_KEY = KEY; }
  });
});

describe("the jobs' state", () => {
  const job = (o: Record<string, unknown> = {}) => ({ jobId: "2026-11-30-abc", status: "waiting", postAt: Date.now() + 3600_000, videoUrl: "https://x/v.mp4", caption: "c", title: "t", ...o });
  it("written only over the version read; a stale write is refused", async () => {
    expect(await J.getAutopostState()).toEqual({ version: 0, state: { jobs: [], posts: [] } });
    expect(await J.putAutopostState(null, { version: 0, state: { jobs: [job()], posts: [] } })).toEqual({ version: 1 });
    await expect(J.putAutopostState(null, { version: 0, state: { jobs: [], posts: [] } })).rejects.toMatchObject({ status: 409 });
    await expect(J.putAutopostState(null, { version: 5, state: { jobs: [], posts: [] } })).rejects.toMatchObject({ status: 409 });
    expect((await J.getAutopostState()).state.jobs).toHaveLength(1);
  });
  it("approve (only a made video), skip (a new one is made), new words; a posted one is never changed", async () => {
    await J.putAutopostState(null, { version: 0, state: { jobs: [job(), job({ jobId: "2026-11-30-new", status: "planned", videoUrl: undefined }), job({ jobId: "2026-11-29-old", status: "posted" })], posts: [] } });
    expect((await J.changeAutopostJob(null, "2026-11-30-abc", { action: "edit", caption: "new words", title: "New" })).caption).toBe("new words");
    expect((await J.changeAutopostJob(null, "2026-11-30-abc", { action: "approve" })).status).toBe("approved");
    await expect(J.changeAutopostJob(null, "2026-11-30-new", { action: "approve" })).rejects.toThrow(/not made/);
    await expect(J.changeAutopostJob(null, "2026-11-29-old", { action: "skip" })).rejects.toThrow(/already posted/);
    expect((await J.changeAutopostJob(null, "2026-11-30-abc", { action: "skip" })).status).toBe("remake");
    const { version, state } = await J.getAutopostState();
    expect(version).toBe(4);
    expect(state.jobs[0]).toMatchObject({ status: "remake", title: "New", caption: "new words", remakeNote: expect.stringMatching(/skipped/) });
    expect((await J.listAutopostJobs())[0].jobId).toBe("2026-11-29-old");   // newest first
  });
  it("post now, and a remake from a comment (kept as a lesson)", async () => {
    const { version } = await J.getAutopostState();
    await J.putAutopostState(null, { version, state: { jobs: [job({ jobId: "2026-12-02-now" }), job({ jobId: "2026-12-02-cmt" })], posts: [] } });
    const now = await J.changeAutopostJob(null, "2026-12-02-now", { action: "postnow" });
    expect(now.status).toBe("approved"); expect(now.postAt).toBeLessThanOrEqual(Date.now());
    await expect(J.changeAutopostJob(null, "2026-12-02-cmt", { action: "remake" })).rejects.toThrow(/what should change/);
    const re = await J.changeAutopostJob(null, "2026-12-02-cmt", { action: "remake", comment: "Start with the twist" });
    expect(re).toMatchObject({ status: "remake", remakeNote: "Start with the twist" });
    const { lessons } = await import("../../src/server/autopostPlan");
    expect((await lessons("shubix")).map((l) => l.text)).toContain("Start with the twist");
  });
  it("Post again: only a posted or failed video, marked to be tried again now", async () => {
    const { version } = await J.getAutopostState();
    await J.putAutopostState(null, { version, state: { jobs: [job({ jobId: "2026-12-01-fbo", status: "posted" }), job({ jobId: "2026-12-01-wai" })], posts: [] } });
    expect((await J.changeAutopostJob(null, "2026-12-01-fbo", { action: "retry" })).retryNow).toBeGreaterThan(0);
    await expect(J.changeAutopostJob(null, "2026-12-01-wai", { action: "retry" })).rejects.toThrow(/not posted yet/);
  });
  it("delete: a video not posted goes; a posted one stays", async () => {
    const { version } = await J.getAutopostState();
    await J.putAutopostState(null, { version, state: { jobs: [job({ jobId: "2026-11-30-del" }), job({ jobId: "2026-11-29-pst", status: "posted" })], posts: [] } });
    expect(await J.deleteAutopostJob(null, "2026-11-30-del")).toEqual({ ok: true });
    await expect(J.deleteAutopostJob(null, "2026-11-29-pst")).rejects.toThrow(/already posted/);
    await expect(J.deleteAutopostJob(null, "2026-11-30-del")).rejects.toThrow(/not found/);
    expect((await J.getAutopostState()).state.jobs.map((j) => j.jobId)).toEqual(["2026-11-29-pst"]);
  });
  it("an unknown brand or job is refused", async () => {
    await expect(J.getAutopostState("../etc")).rejects.toThrow(/brand/);
    await expect(J.changeAutopostJob(null, "nope", { action: "skip" })).rejects.toThrow(/not found/);
  });
});

describe("the finished video", () => {
  it("kept from the maker's upload and served to anyone, whole or by range", async () => {
    const bytes = Buffer.alloc(40_000, 7); bytes.write("ftyp", 4);
    const form = new FormData(); form.append("file", new Blob([bytes], { type: "video/mp4" }), "v.mp4");
    const r = await J.addAutopostVideo(new Request("http://x/up", { method: "POST", body: form }), "shubix", "2026-11-30-abc");
    expect(r).toEqual({ path: "/api/autopost/videos/shubix/2026-11-30-abc.mp4", bytes: 40_000 });
    const whole = await J.autopostVideoFile(new Request("http://x/v"), "shubix", "2026-11-30-abc.mp4");
    expect(whole.status).toBe(200); expect(whole.headers.get("content-type")).toBe("video/mp4"); expect((await whole.arrayBuffer()).byteLength).toBe(40_000);
    const part = await J.autopostVideoFile(new Request("http://x/v", { headers: { range: "bytes=100-199" } }), "shubix", "2026-11-30-abc.mp4");
    expect(part.status).toBe(206); expect(part.headers.get("content-range")).toBe("bytes 100-199/40000"); expect((await part.arrayBuffer()).byteLength).toBe(100);
    const tail = await J.autopostVideoFile(new Request("http://x/v", { headers: { range: "bytes=-10" } }), "shubix", "2026-11-30-abc.mp4");
    expect(tail.headers.get("content-range")).toBe("bytes 39990-39999/40000");
    expect((await J.autopostVideoFile(new Request("http://x/v", { headers: { range: "bytes=50000-" } }), "shubix", "2026-11-30-abc.mp4")).status).toBe(416);
    await expect(J.autopostVideoFile(new Request("http://x/v"), "shubix", "../../secret.mp4")).rejects.toThrow(/not found/);
    await expect(J.addAutopostVideo(new Request("http://x/up", { method: "POST", body: form }), "shubix", "../x")).rejects.toThrow(/Unknown/);
  });
});

describe("free songs (Openverse)", () => {
  it("only CC0 and CC BY of 20 s to 5 min; a CC BY one carries its credit line; the ones added are said", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ results: [
      { id: "11111111-1111-1111-1111-111111111111", title: "Run", creator: "Ann", license: "by", license_version: "4.0", url: "https://a/1.mp3", duration: 120_000 },
      { id: "22222222-2222-2222-2222-222222222222", title: "Calm", creator: "Bo", license: "cc0", url: "https://a/2.mp3", duration: 90_000 },
      { id: "33333333-3333-3333-3333-333333333333", title: "NC", creator: "Cy", license: "by-nc", url: "https://a/3.mp3", duration: 90_000 },
      { id: "44444444-4444-4444-4444-444444444444", title: "Short", creator: "Di", license: "cc0", url: "https://a/4.mp3", duration: 5_000 },
    ] }))));
    const found = await S.searchFreeSongs("", "energetic");
    expect(found.map((s) => s.title)).toEqual(["Run", "Calm"]);
    expect(found[0]).toMatchObject({ licence: "CC BY 4.0", credit: 'Music: "Run" by Ann (CC BY 4.0)', added: false });
    expect(found[1]).toMatchObject({ licence: "CC0", credit: "" });
    expect(String((fetch as unknown as { mock: { calls: string[][] } }).mock.calls[0][0])).toMatch(/license=cc0%2Cby/);
  });
  it("a licence that is not free is never added, even when asked by id", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ id: "33333333-3333-3333-3333-333333333333", title: "NC", license: "by-nc", url: "https://a/3.mp3" }))));
    expect(await S.importFreeSongs(["33333333-3333-3333-3333-333333333333", "not-an-id"], "happy")).toEqual({ added: [], failed: 2 });
  });
});

describe("a song's details", () => {
  it("royalty-free only when said; moods only from the list", () => {
    expect(S.Fields.parse({ royaltyFree: "yes", moods: "Happy, party" })).toMatchObject({ royaltyFree: true, moods: ["happy"] });
    expect(S.Fields.parse({}).royaltyFree).toBe(false);
    expect(S.Change.safeParse({ moods: ["party"] }).success).toBe(false);
  });
});
