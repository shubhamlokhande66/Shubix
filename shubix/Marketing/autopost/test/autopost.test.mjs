import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { problems, redact } from "../src/guard.mjs";
import { makeHttp } from "../src/http.mjs";
import { nextPlan, report, scoreOf } from "../src/learn.mjs";
import { facebook, instagram, youtube } from "../src/platforms.mjs";
import { approve, collect, nextSlot, plan, publish, ready } from "../src/run.mjs";

const CHOICES = { kind: ["a", "b", "c"], hour: ["13", "19"] };
const config = (o = {}) => ({ mode: "approve", dryRun: true, platforms: ["instagram"], utcOffsetMinutes: 330, hours: [19], maxPostsPerDay: 1, choices: CHOICES, hashtags: ["#x"], link: "https://shubix.in", ...o });
const state = (o) => ({ jobs: [], posts: [], config: config(o) });
const seq = (...xs) => { let i = 0; return () => xs[i++ % xs.length]; };
/** a stand-in platform API: answers by URL, remembers every request */
function fakeFetch(routes) {
  const calls = [];
  const f = async (url, init = {}) => { calls.push({ url: String(url), init }); for (const [re, ans] of routes) if (re.test(url)) { const a = typeof ans === "function" ? ans(url, init) : ans;
    return new Response(typeof a.body === "string" ? a.body : JSON.stringify(a.body ?? a), { status: a.status || 200, headers: a.headers || {} }); }
    return new Response("{}", { status: 404 }); };
  f.calls = calls; return f;
}

describe("safety", () => {
  const post = { jobId: "j", title: "T", caption: "hi #a", videoUrl: "https://cdn/x.mp4", seconds: 15 };
  it("a good post passes; a long caption, too many hashtags, no public video or a second post do not", () => {
    assert.deepEqual(problems(post, "instagram", state()), []);
    assert.match(problems({ ...post, caption: "x".repeat(2201) }, "instagram", state()).join(), /caption/);
    assert.match(problems({ ...post, caption: Array.from({ length: 31 }, (_, i) => `#t${i}`).join(" ") }, "instagram", state()).join(), /hashtags/);
    assert.match(problems({ ...post, videoUrl: "file:///x.mp4" }, "instagram", state()).join(), /public/);
    const s = state(); s.posts.push({ jobId: "j", platform: "instagram", remoteId: "1", at: Date.now() });
    assert.match(problems(post, "instagram", s).join(), /already posted/);
    assert.match(problems({ ...post, jobId: "k" }, "instagram", s).join(), /daily cap/);   // one a day for this brand
    assert.match(problems({ ...post, seconds: 120 }, "facebook", state()).join(), /length/);   // Facebook Reels: 3-90 s
  });
  it("tokens never reach a log", () => {
    assert.equal(redact("url?access_token=EAAB123secret&x=1 and EAAB123secret", ["EAAB123secret"]), "url?access_token=***&x=1 and ***");
  });
});

describe("learning", () => {
  it("a video twice the usual scores above zero, half the usual below", () => {
    assert.ok(scoreOf({ views: 2000 }, 1000) > 0.6); assert.ok(scoreOf({ views: 500 }, 1000) < -0.6);
    assert.ok(scoreOf({ views: 1000, shares: 50 }, 1000) > scoreOf({ views: 1000 }, 1000));   // shares count
  });
  it("picks what worked, and still tries the least tried now and then", () => {
    const posts = [...Array(4)].map(() => ({ plan: { kind: "b", hour: "19" }, score: 1 })).concat([...Array(4)].map(() => ({ plan: { kind: "a", hour: "13" }, score: -1 })));
    assert.deepEqual(nextPlan(posts, CHOICES, { rand: () => 0.9 }).plan, { kind: "b", hour: "19" });
    assert.equal(nextPlan(posts, CHOICES, { rand: seq(0.1, 0.5, 0.9) }).plan.kind, "c");   // explore: c was never tried
    assert.match(report(posts, CHOICES).join("\n"), /kind: "b" works best/);
  });
});

describe("the day's flow", () => {
  it("plans at the brand's next hour (India time), waits for approval, then posts once", async () => {
    const now = Date.UTC(2026, 10, 30, 6, 0);   // 11:30 in India
    assert.equal(new Date(nextSlot(config(), [], now)).toISOString(), "2026-11-30T13:30:00.000Z");   // 19:00 in India
    const s = state({ dryRun: false }), j = plan(s, now, () => 0.9);
    ready(s, j.jobId, "https://cdn/v.mp4", 14, "Raw clips to a Reel in 10 s");
    assert.equal(j.status, "waiting"); assert.equal(j.caption, "Raw clips to a Reel in 10 s\n\n#x");   // the link is put in when posted (captionFor)
    const P = { name: "instagram", publish: async () => ({ remoteId: "IG1" }) };
    await publish(s, [P], { now: j.postAt + 1, log: () => {} });
    assert.equal(s.posts.length, 0);   // not approved: nothing posted
    approve(s, j.jobId); await publish(s, [P], { now: j.postAt + 1, log: () => {} }); await publish(s, [P], { now: j.postAt + 2, log: () => {} });
    assert.equal(s.posts.length, 1); assert.equal(j.status, "posted");
  });
  it("a platform that failed is tried again (up to 3 times in the day), one that posted never again", async () => {
    const s = state({ dryRun: false }), j = plan(s, 0, () => 0.9); ready(s, j.jobId, "https://cdn/v.mp4", 14, "T"); approve(s, j.jobId);
    let fb = 0, ig = 0; const FB = { name: "facebook", publish: async () => { fb++; return { remoteId: "F" }; } };
    const IG = { name: "instagram", publish: async () => { ig++; if (ig < 2) throw new Error("wait is not a function"); return { remoteId: "I" }; } };
    await publish(s, [IG, FB], { now: j.postAt + 1, log: () => {} });
    assert.equal(j.status, "posted"); assert.equal(fb, 1); assert.equal(ig, 1);
    await publish(s, [IG, FB], { now: j.postAt + 2, log: () => {} });
    assert.equal(fb, 1); assert.equal(ig, 2); assert.equal(s.posts.filter((p) => p.remoteId).length, 2);
    await publish(s, [IG, FB], { now: j.postAt + 3, log: () => {} });
    assert.equal(fb, 1); assert.equal(ig, 2);
    const BAD = { name: "instagram", publish: async () => { throw new Error("x"); } }, s2 = state({ dryRun: false }), k = plan(s2, 0, () => 0.9);
    ready(s2, k.jobId, "https://cdn/v.mp4", 14, "T"); approve(s2, k.jobId);
    for (let i = 1; i <= 5; i++) await publish(s2, [BAD], { now: k.postAt + i, log: () => {} });
    assert.equal(s2.posts.length, 3); assert.equal(k.status, "failed");
    await publish(s2, [{ name: "instagram", publish: async () => ({ remoteId: "x" }) }], { now: k.postAt + 86400001, log: () => {} });
    assert.equal(s2.posts.length, 3);   // a day late: never
    k.retryNow = 1; let fb2 = 0;        // Admin → Post again: past the day and the 3 tries, only the failed platform
    await publish(s2, [{ name: "instagram", publish: async () => ({ remoteId: "I9" }) }, { name: "facebook", publish: async () => { fb2++; return { remoteId: "F9" }; } }], { now: k.postAt + 86400002, log: () => {} });
    assert.equal(s2.posts.at(-1).remoteId, "I9"); assert.equal(fb2, 0); assert.equal(k.status, "posted"); assert.equal(k.retryNow, undefined);
  });
  it("a dry run posts nothing", async () => {
    const s = state({ mode: "auto" }), j = plan(s, 0, () => 0.9); ready(s, j.jobId, "https://cdn/v.mp4", 14, "T");
    let called = 0; await publish(s, [{ name: "instagram", publish: async () => { called++; return { remoteId: "x" }; } }], { now: j.postAt + 1, log: () => {} });
    assert.equal(called, 0); assert.equal(s.posts.length, 0);
  });
  it("numbers after a day give each post its score", async () => {
    const s = state(); s.posts.push({ jobId: "a", platform: "instagram", remoteId: "1", at: 0, plan: {} }, { jobId: "b", platform: "instagram", remoteId: "2", at: 0, plan: {} });
    const views = { 1: 100, 2: 400 };
    await collect(s, [{ name: "instagram", stats: async (id) => ({ views: views[id] }) }], { now: 86400001, log: () => {} });
    assert.ok(s.posts[0].score < 0 && s.posts[1].score > 0);
  });
});

describe("the platforms' own APIs", () => {
  const nowait = async () => {};
  it("Instagram: a REELS container, waits for FINISHED, publishes it once", async () => {
    let n = 0; const f = fakeFetch([[/\/media_publish/, { id: "MEDIA9" }], [/\/media$/, { id: "C1" }], [/\/C1\?fields=status_code/, () => ({ status_code: n++ ? "FINISHED" : "IN_PROGRESS" })]]);
    const ig = instagram({ http: makeHttp({ fetchImpl: f, wait: nowait }), userId: "U", token: "TOK123456", wait: nowait });
    assert.deepEqual(await ig.publish({ videoUrl: "https://cdn/v.mp4", caption: "c" }), { remoteId: "MEDIA9" });
    const body = new URLSearchParams(f.calls[0].init.body);
    assert.equal(body.get("media_type"), "REELS"); assert.equal(body.get("video_url"), "https://cdn/v.mp4");
    assert.equal(f.calls.filter((c) => /media_publish/.test(c.url)).length, 1);
  });
  it("Instagram: a refused publish is not tried again (it could post twice)", async () => {
    const f = fakeFetch([[/\/media_publish/, { status: 500, body: { error: { message: "busy" } } }], [/\/media$/, { id: "C1" }], [/status_code/, { status_code: "FINISHED" }]]);
    const ig = instagram({ http: makeHttp({ fetchImpl: f, wait: nowait }), userId: "U", token: "TOK123456", wait: nowait });
    await assert.rejects(ig.publish({ videoUrl: "https://cdn/v.mp4", caption: "c" }));
    assert.equal(f.calls.filter((c) => /media_publish/.test(c.url)).length, 1);
  });
  it("Facebook: start, upload from its address, finish as PUBLISHED", async () => {
    const f = fakeFetch([[/rupload/, { success: true }], [/video_reels/, (u, i) => new URLSearchParams(i.body).get("upload_phase") === "start" ? { video_id: "V7", upload_url: "x" } : { success: true }]]);
    const fb = facebook({ http: makeHttp({ fetchImpl: f, wait: nowait }), pageId: "P", token: "PAGETOKEN1" });
    assert.deepEqual(await fb.publish({ videoUrl: "https://cdn/v.mp4", caption: "c", title: "t" }), { remoteId: "V7" });
    assert.equal(f.calls[1].init.headers.file_url, "https://cdn/v.mp4");
    assert.equal(new URLSearchParams(f.calls[2].init.body).get("video_state"), "PUBLISHED");
  });
  it("Facebook with only a system user's token: asks the Page for its token once, then posts with that", async () => {
    const f = fakeFetch([[/fields=access_token/, { access_token: "PAGETOKEN2", id: "P" }], [/rupload/, { success: true }], [/video_reels/, (u, i) => new URLSearchParams(i.body).get("upload_phase") === "start" ? { video_id: "V8" } : { success: true }], [/video_insights/, { data: [] }]]);
    const fb = facebook({ http: makeHttp({ fetchImpl: f, wait: nowait }), pageId: "P", userToken: "EAASYSTEMUSER" });
    assert.deepEqual(await fb.publish({ videoUrl: "https://cdn/v.mp4", caption: "c", title: "t" }), { remoteId: "V8" });
    await fb.stats("V8");
    assert.equal(f.calls.filter((c) => /fields=access_token/.test(c.url)).length, 1);
    assert.match(f.calls[0].url, /access_token=EAASYSTEMUSER/);
    assert.equal(new URLSearchParams(f.calls[1].init.body).get("access_token"), "PAGETOKEN2");
    assert.equal(f.calls[2].init.headers.Authorization, "OAuth PAGETOKEN2");
    assert.match(f.calls[4].url, /access_token=PAGETOKEN2/);
  });
  it("YouTube: a fresh token, a resumable upload, the bytes to the address it gives", async () => {
    const f = fakeFetch([[/oauth2/, { access_token: "AT", expires_in: 3600 }], [/uploadType=resumable/, { headers: { location: "https://upload.example/session1" }, body: "" }], [/session1/, { id: "YT5" }]]);
    const yt = youtube({ http: makeHttp({ fetchImpl: f, wait: nowait }), clientId: "C", clientSecret: "S", refreshToken: "R", fetchVideo: async () => Buffer.from("video") });
    assert.deepEqual(await yt.publish({ videoUrl: "https://cdn/v.mp4", caption: "c", title: "t" }), { remoteId: "YT5" });
    const meta = JSON.parse(f.calls[1].init.body);
    assert.equal(meta.status.privacyStatus, "public"); assert.equal(meta.status.selfDeclaredMadeForKids, false);
    assert.equal(f.calls[2].init.method, "PUT");
  });
});
