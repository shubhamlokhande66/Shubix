import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pickClips, chooseSong } from "../src/make.mjs";
import { merge, withRemoteState } from "../src/remote.mjs";
import { stockClips } from "../src/stock.mjs";
import { lengthOf, wordsFor } from "../src/words.mjs";
import { wrap } from "../src/finish.mjs";
import { publish } from "../src/run.mjs";

const still = () => 0;

describe("the day's song and clips", () => {
  const songs = [
    { id: "a", moods: ["calm"], royaltyFree: true, uses: 0 },
    { id: "b", moods: ["energetic"], royaltyFree: false, uses: 0 },
    { id: "c", moods: ["energetic"], royaltyFree: true, uses: 4 },
    { id: "d", moods: ["energetic"], royaltyFree: true, uses: 0, on: false },
  ];
  it("its mood first, royalty-free first when YouTube is posted to, the least used, never one turned off", () => {
    assert.equal(chooseSong(songs, { mood: "energetic", youtube: false, rand: still }).id, "b");
    assert.equal(chooseSong(songs, { mood: "energetic", youtube: true, rand: still }).id, "c");   // a used royalty-free song beats a fresh one YouTube cannot take
  });
  it("no songs: none", () => assert.equal(chooseSong([], { mood: "x", youtube: true }), null));
  const ids = (p) => p.own.map((c) => c.id);
  it("clips: 3 tagged with the topic -> only those, least used first", () => {
    const clips = [{ id: "1", topic: "gym", uses: 2 }, { id: "2", topic: "", uses: 0 }, { id: "3", topic: "Gym", uses: 0 }, { id: "4", topic: "gym", uses: 1 }, { id: "5", topic: "gym", on: false }];
    const p = pickClips(clips, { topic: "gym", count: 8 });
    assert.deepEqual([ids(p), p.topic, p.stock], [["3", "4", "1"], "gym", false]);
  });
  it("clips: too few tagged and stock can find it -> the tagged and stock, the topic kept", () => {
    const p = pickClips([{ id: "1", topic: "gym" }, { id: "2", topic: "" }], { topic: "gym", count: 8, stock: true });
    assert.deepEqual([ids(p), p.topic, p.stock], [["1"], "gym", true]);
  });
  it("clips: untagged ones never take a topic they do not show (travel planned over food clips: none)", () => {
    const p = pickClips([{ id: "1", topic: "" }, { id: "2", topic: "" }, { id: "3", topic: "food" }], { topic: "travel", count: 8 });
    assert.deepEqual([ids(p).length, p.topic, p.stock], [3, "", false]);
    assert.equal(pickClips([{ id: "1", topic: "food" }, { id: "2", topic: "food" }], { topic: "travel", count: 8 }).topic, "food");
  });
  it("no topic known: no hook, caption or tip names one", () => {
    const config = { words: { english: { hooks: { q: ["Your {topic} Reel?", "Still editing by hand?"] }, captions: { reel: ["A {topic} Reel", "A Reel"] }, tips: [["{topic} tip"], ["Cut on the beat"]] } } };
    for (let i = 0; i < 20; i++) {
      const w = wordsFor(config, { kind: "reel", hook: "q", topic: "", lang: "english" }, { rand: () => (i % 10) / 10 });
      assert.deepEqual([w.hook, w.caption, w.tips], ["Still editing by hand?", "A Reel", ["Cut on the beat"]]);
    }
  });
});

describe("words", () => {
  const config = { hooks: { number: ["{clips} clips → 1 Reel"] }, captions: { reel: ["A {topic} Reel."] } };
  it("the brand's lines filled in, the song's credit under the caption", () => {
    const w = wordsFor(config, { hook: "number", kind: "reel", topic: "gym" }, { clips: 7, credit: "Music: X by Y (CC BY 3.0)", rand: still });
    assert.equal(w.hook, "7 clips → 1 Reel"); assert.equal(w.title, w.hook);
    assert.equal(w.caption, "A gym Reel.\nMusic: X by Y (CC BY 3.0)");
  });
  it("a length inside the range; a line wrapped for the screen", () => {
    assert.equal(lengthOf("13-20s", () => 0), 13); assert.equal(lengthOf("13-20s", () => 0.999), 20); assert.equal(lengthOf("?"), 15);
    assert.ok(wrap("Raw clips in. Reel out. One tap and done.").split("\n").every((l) => l.length <= 22));
  });
});

describe("stock clips", () => {
  it("both sites asked, upright first, none used before, a refused site skipped", async () => {
    const fetchImpl = async (url) => {
      if (String(url).includes("pixabay")) return new Response(JSON.stringify({ hits: [
        { id: 1, duration: 10, videos: { large: { url: "https://p/1.mp4", width: 1920, height: 1080 } } },
        { id: 2, duration: 10, videos: { large: { url: "https://p/2.mp4", width: 1080, height: 1920 } } },
        { id: 3, duration: 99, videos: { large: { url: "https://p/3.mp4", width: 1080, height: 1920 } } }] }));
      return new Response("no", { status: 403 });
    };
    const got = await stockClips({ query: "gym", count: 5, used: new Set(["pixabay:9"]), env: { PIXABAY_API_KEY: "k", PEXELS_API_KEY: "k" }, fetchImpl, rand: still });
    assert.deepEqual(got.map((c) => c.id), ["pixabay:2", "pixabay:1"]);   // 3 is too long
  });
});

describe("the server's state", () => {
  it("this run's changes laid over an approval made meanwhile; a job both changed keeps what was done", () => {
    const base = { jobs: [{ jobId: "A", status: "approved" }, { jobId: "B", status: "waiting" }], posts: [] };
    const fresh = { jobs: [{ jobId: "A", status: "skipped" }, { jobId: "B", status: "approved" }], posts: [] };
    const mine = { jobs: [{ jobId: "A", status: "posted" }, { jobId: "B", status: "waiting" }, { jobId: "C", status: "planned" }], posts: [{ jobId: "A", platform: "instagram", remoteId: "1" }] };
    const m = merge(fresh, base, mine);
    assert.deepEqual(m.jobs.map((j) => j.status), ["posted", "approved", "planned"]);
    assert.equal(m.posts.length, 1);
  });
  it("a write refused (changed meanwhile) is merged, never run again", async () => {
    let version = 1, stored = { jobs: [{ jobId: "A", status: "waiting" }], posts: [] }, runs = 0, first = true;
    const api = { getState: async () => ({ version, state: structuredClone(stored) }),
      putState: async (v, s) => { if (first) { first = false; stored.jobs.push({ jobId: "Z", status: "waiting" }); version++; const e = new Error("changed"); e.status = 409; throw e; }
        assert.equal(v, version); stored = s; version++; return { version }; } };
    await withRemoteState(api, {}, (s) => { runs++; s.posts.push({ jobId: "A", platform: "x", remoteId: "1" }); });
    assert.equal(runs, 1);
    assert.deepEqual(stored.jobs.map((j) => j.jobId), ["A", "Z"]);
    assert.equal(stored.posts.length, 1);
  });
});

describe("publishing rules", () => {
  const cfg = { dryRun: false, platforms: ["youtube", "instagram"], maxPostsPerDay: 1, choices: {} };
  it("a song that is not royalty-free never goes to YouTube; a video a day late is missed, not posted", async () => {
    const now = Date.now(), posted = [];
    const P = (name) => ({ name, publish: async () => { posted.push(name); return { remoteId: name + "1" }; } });
    const s = { config: cfg, posts: [], jobs: [
      { jobId: "2026-11-30-a", status: "approved", postAt: now - 1000, videoUrl: "https://x/v.mp4", seconds: 15, title: "T", caption: "c", noYoutube: true },
      { jobId: "2026-11-28-b", status: "waiting", postAt: now - 2 * 86400000 }] };
    const lines = []; await publish(s, [P("youtube"), P("instagram")], { now, log: (l) => lines.push(l) });
    assert.deepEqual(posted, ["instagram"]);
    assert.equal(s.jobs[1].status, "missed");
    assert.ok(lines.some((l) => /not royalty-free/.test(l)));
  });
});

describe("a mix of videos", async () => {
  const { plan } = await import("../src/run.mjs");
  it("never the same kind (or topic) as the last video", () => {
    const s = { posts: [], jobs: [], config: { choices: { kind: ["a", "b", "c"], topic: ["x", "y"] }, noRepeat: ["kind", "topic"], explore: 0, hours: [19], utcOffsetMinutes: 330 } };
    const kinds = [];
    for (let i = 0; i < 6; i++) { const j = plan(s, Date.now() + i * 86400000, () => 0.5); kinds.push(j.plan.kind + j.plan.topic); }
    for (let i = 1; i < kinds.length; i++) { assert.notEqual(kinds[i][0], kinds[i - 1][0]); assert.notEqual(kinds[i][1], kinds[i - 1][1]); }
    assert.equal(new Set(kinds.map((k) => k[0])).size, 3);   // every kind is tried
  });
});

describe("the Instagram token", async () => {
  const { instagramToken } = await import("../src/run.mjs");
  const http = (answer) => { const calls = []; const f = async (_p, url) => { calls.push(url); if (answer instanceof Error) throw answer; return answer; }; f.calls = calls; return f; };
  const DAY = 86400000, now = Date.now();
  it("renewed when due and kept in the state (hidden from logs); a fresh one is used as it is", async () => {
    const st = {}, h = http({ access_token: "IGNEWTOKEN123", expires_in: 5184000 }), secrets = [];
    assert.equal(await instagramToken(st, { IG_TOKEN: "IGOLDTOKEN123" }, h, { now, log: () => {}, secrets }), "IGNEWTOKEN123");
    assert.match(h.calls[0], /^https:\/\/graph\.instagram\.com\/refresh_access_token\?grant_type=ig_refresh_token/);
    assert.ok(st.igToken.until > now + 59 * DAY); assert.deepEqual(secrets, ["IGNEWTOKEN123"]);
    const h2 = http({ access_token: "X" });
    assert.equal(await instagramToken(st, { IG_TOKEN: "IGOLDTOKEN123" }, h2, { now, log: () => {} }), "IGNEWTOKEN123");
    assert.equal(h2.calls.length, 0);
  });
  it("a renewal refused: the token there is still used; none at all: none", async () => {
    assert.equal(await instagramToken({}, { IG_TOKEN: "IGOLDTOKEN123" }, http(new Error("refused")), { now, log: () => {} }), "IGOLDTOKEN123");
    assert.equal(await instagramToken({}, {}, http({}), { now }), null);
  });
  it("a system user's token (Unified login, EAA…): never renewed, and Instagram is asked on graph.facebook.com", async () => {
    const h = http({ access_token: "X" });
    assert.equal(await instagramToken({}, { IG_TOKEN: "EAASYSTEMUSER" }, h, { now, log: () => {} }), "EAASYSTEMUSER");
    assert.equal(h.calls.length, 0);
    const { instagram } = await import("../src/platforms.mjs");
    const urls = [], call = async (_p, url) => { urls.push(url); return url.includes("status_code") ? { status_code: "FINISHED" } : { id: "1" }; };
    await instagram({ http: call, userId: "17841", token: "EAASYSTEMUSER", wait: async () => {} }).publish({ videoUrl: "https://x/v.mp4", caption: "c" });
    assert.ok(urls.length === 3 && urls.every((u) => u.startsWith("https://graph.facebook.com/")), urls.join(" "));
    urls.length = 0;
    await instagram({ http: call, userId: "17841", token: "IGAATOKEN", wait: async () => {} }).publish({ videoUrl: "https://x/v.mp4", caption: "c" });
    assert.ok(urls.every((u) => u.startsWith("https://graph.instagram.com/")), urls.join(" "));
  });
});

describe("links, languages and two videos a day", async () => {
  const { captionFor, plan } = await import("../src/run.mjs");
  const C = { link: "Free: https://shubix.in/?src={src}", linkFor: { instagram: "Free: link in bio" } };
  it("each platform's own link; Instagram's says the bio", () => {
    const cap = "A Reel.\nFree: https://shubix.in/?src={src}\n\n#x";
    assert.equal(captionFor(cap, C, "youtube", "2026-11-30-ab"), "A Reel.\nFree: https://shubix.in/?src=ap-yt-2026-11-30-ab\n\n#x");
    assert.equal(captionFor(cap, C, "instagram", "2026-11-30-ab"), "A Reel.\nFree: link in bio\n\n#x");
  });
  it("two videos planned together go to the two hours, not the same one a day apart", () => {
    const s = { posts: [], jobs: [], config: { choices: { kind: ["a"], hour: ["13", "19"] }, explore: 0, hours: [13, 19], utcOffsetMinutes: 330 } };
    const now = Date.UTC(2026, 10, 30, 0, 30);   // 06:00 IST
    const a = plan(s, now, () => 0.9), b = plan(s, now, () => 0.9);
    assert.notEqual(a.postAt, b.postAt);
    assert.ok(Math.abs(a.postAt - b.postAt) <= 6 * 3600000);
    assert.notEqual(a.plan.hour, b.plan.hour);
  });
  it("the words in the plan's language: shown in Roman letters, said in its own script", () => {
    const config = { words: { english: { hooks: { q: ["Hi"] }, voice: "en" }, hinglish: { hooks: { q: [{ screen: "Ye Reel 1 tap mein", say: "ये रील एक टैप में" }] }, captions: { reel: ["रील"] }, end: "Free: shubix.in", voice: "hi" } } };
    const w = wordsFor(config, { lang: "hinglish", hook: "q", kind: "reel" }, { rand: still });
    assert.deepEqual([w.hook, w.say, w.voice, w.end, w.caption], ["Ye Reel 1 tap mein", "ये रील एक टैप में", "hi", "Free: shubix.in", "रील"]);
    assert.equal(wordsFor(config, { lang: "tamil", hook: "q", kind: "reel" }, { rand: still }).hook, "Hi");   // no words for it: english
  });
});

describe("the day's trends", () => {
  const config = { words: { hinglish: { hooks: { question: ["Khud edit?"] }, kindHooks: { "app-demo": ["Dekho"] }, captions: { reel: ["Own caption"] }, tips: [["a", "b", "c"]], end: "Free: shubix.in", voice: "hi" } },
    trendWords: { hinglish: { hooks: [{ screen: "POV: 200 clips, 0 Reels", say: "दो सौ क्लिप्स" }], captions: ["Trend caption"], tips: [["x", "y", "z"]] } } };
  it("the trend hook says the day's words, the brand's end card and voice kept", () => {
    const w = wordsFor(config, { kind: "app-demo", hook: "trend", lang: "hinglish" }, { rand: () => 0 });
    assert.deepEqual([w.hook, w.say, w.caption, w.tips, w.end, w.voice], ["POV: 200 clips, 0 Reels", "दो सौ क्लिप्स", "Trend caption", ["x", "y", "z"], "Free: shubix.in", "hi"]);
  });
  it("other hooks keep the brand's own words", () => assert.equal(wordsFor(config, { kind: "reel", hook: "question", lang: "hinglish" }, { rand: () => 0 }).hook, "Khud edit?"));
});

import { hourLabel, nextSlot as slot2, toHour } from "../src/run.mjs";
describe("posting times from Admin", () => {
  it("reads 19, \"19\" and \"19:30\", and writes them back as the plan's hour", () => {
    assert.equal(toHour(19), 19); assert.equal(toHour("19:30"), 19.5); assert.equal(hourLabel(19), "19"); assert.equal(hourLabel(19.5), "19:30");
  });
  it("plans at a half hour, India time", () => {
    const now = Date.UTC(2026, 10, 30, 0, 0);   // 05:30 IST
    const at = slot2({ hours: ["18:30"], utcOffsetMinutes: 330 }, [], now);
    assert.equal(new Date(at).toISOString(), "2026-11-30T13:00:00.000Z");   // 18:30 IST
  });
});
