import { describe, expect, it } from "vitest";
import { reviewAutonomousEdit } from "@mobile/video-engine";
import { windowStats } from "../engine/brain/pure";

// The app's own engine with no page, as in native-engine.test.ts, on clips made up with known faults: each has a
// stretch that is too dark to see or soft, and they differ in length and movement. The edit must review itself and
// repair what has one right answer: every clip the creator gave is in the Reel, and no shot is dark when unused
// footage that can be seen was there.
import { world, type State } from "./helpers/world";

async function reelOf(nClips: number, seed: number) {
  const w = world(nClips, seed);
  await w.e.call("song", { path: "/s.mp3", name: "s.mp3" }); await w.e.call("clips", { paths: w.paths }); await w.e.call("ready");
  const ES = (w.e.host() as unknown as { ES: State }).ES, t0 = ES.edit[0].start;
  let black = 0;   // seconds of black the Reel shows (parts of clips that are black)
  const shots = ES.edit.map((e) => { const s = ES.sources[e.src], need = e.sp.pos(e.end - e.start) * (e.scaleR || 1), st = windowStats(s, e.in, e.in + Math.max(need, 0.05));
    black += (st.dark || 0) * need;
    return { start: e.start - t0, end: e.end - t0, sourceIndex: e.src, sourceStart: e.in, sourceEnd: e.in + need, sharpness: st.sh / (s.shMed || 1), brightness: st.b, darkSeconds: (st.dark || 0) * Math.max(need, 0.05) }; });
  const review = reviewAutonomousEdit({ shots, beats: ES.beats.map((b) => b - t0), duration: ES.edit[ES.edit.length - 1].end - t0, sourceCount: ES.sources.length, sourceDurations: ES.sources.map((s) => s.dur), cutLead: 1 / 30 });
  return { ES, review, black, sig: ES.edit.map((e) => `${e.src}@${e.in.toFixed(3)}`).join(",") };
}
const count = (r: Awaited<ReturnType<typeof reelOf>>, code: string) => r.review.issues.filter((i) => i.code === code).length;

describe("the edit repairs what its review finds", () => {
  it("every clip the creator gave is in the Reel, when there are shots enough", async () => {
    for (const [n, seed] of [[12, 19], [12, 33], [20, 27], [20, 41]] as const) {
      const r = await reelOf(n, seed);
      expect(r.ES.edit.length).toBeGreaterThan(n);
      expect(new Set(r.ES.edit.map((e) => e.src)).size).toBe(n);
      expect(r.ES.editTakes.addedClips).toBeGreaterThan(0);   // these Reels left clips out before the repair
      expect(count(r, "clips-unused")).toBe(0);
    }
  });
  it("bringing a clip in never shows footage twice, puts two parts of a clip in a row, or brings a dark or soft moment", async () => {
    for (const [n, seed] of [[12, 19], [20, 27]] as const) {
      const r = await reelOf(n, seed);
      for (const code of ["footage-repeated", "same-clip-jump", "dark-shot", "soft-shot", "footage-overrun"]) expect(count(r, code)).toBe(0);
      expect(r.review.status).not.toBe("fail");
    }
  });
  it("shows no black: a clip's black part is kept out though the moment around it is bright", async () => {
    // every clip here has a stretch that is black or soft; before this, a Reel of these showed about a second of black
    for (const [n, seed] of [[12, 19], [12, 33], [20, 27], [20, 41]] as const) {
      const r = await reelOf(n, seed);
      expect(r.black).toBe(0);
      expect(count(r, "dark-shot")).toBe(0);
    }
  });
  it("keeps the cuts on the beat: a repair changes what a shot shows, never when it cuts", async () => {
    const r = await reelOf(12, 19);
    expect(r.review.metrics.beatSync!.ratio).toBe(1);
  });
  it("gives its review to the app: the same review as measured here, with the takes and repairs", async () => {
    const w = world(12, 19);
    await w.e.call("song", { path: "/s.mp3", name: "s.mp3" }); await w.e.call("clips", { paths: w.paths }); await w.e.call("ready");
    const got = (await w.e.call("review")) as { review: { version: number; score: number; status: string; metrics: { shots: number; clipCoverage: { used: number } } } | null; takes: { addedClips: number } | null };
    const r = await reelOf(12, 19);
    expect(got.review!.version).toBe(1);
    expect(got.review!.metrics.shots).toBe(r.ES.edit.length);
    expect(got.review!.metrics.clipCoverage.used).toBe(12);
    expect(got.review!.status).not.toBe("fail");
    expect(got.takes!.addedClips).toBe(r.ES.editTakes.addedClips);
  });
  it("has no review before there is an edit", async () => {
    const w = world(3, 5);
    expect(((await w.e.call("review")) as { review: unknown }).review).toBeNull();
  });
  it("makes the same Reel again from the same clips and song", async () => {
    const a = await reelOf(12, 33), b = await reelOf(12, 33);
    expect(a.sig).toBe(b.sig);
  });
  it("keeps a black part out when footage is little too, where room for it is", async () => {
    // 6 clips for 50 shots: this Reel showed a black part before the scorer counted black inside a moment
    const r = await reelOf(6, 48);
    expect(count(r, "dark-shot")).toBe(0);
    expect(r.black).toBe(0);
  });
});

describe("In my order: a clip that opens on black", () => {
  // clip 2 is black for its first two fifths (a fade in, the lens covered); the others are as before
  async function inOrder(nClips: number, seed: number) {
    const w = world(nClips, seed), c = w.clips["/c2.mp4"], blackUntil = c.dur * 0.4;
    c.samples.forEach((x) => { x.b = x.t < blackUntil ? 0.02 : 0.5; x.sh = 100; });
    await w.e.call("song", { path: "/s.mp3", name: "s.mp3" }); await w.e.call("clips", { paths: w.paths });
    const h = w.e.host() as unknown as { ES: State & { seqOn: boolean }; brain: { makeEditNow: () => void } };
    h.ES.seqOn = true; h.brain.makeEditNow();
    return { edit: h.ES.edit, blackUntil, nClips };
  }
  // (2026-11-20: a clip with footage for them keeps the song's cuts inside it, so a clip may be several shots, one after
  // another and forward in time; the clips stay in the creator's order and are never gone back to)
  it("shows every clip, in the creator's order, each clip's shots going forward in it", async () => {
    for (const [n, seed] of [[8, 5], [12, 19], [5, 3]] as const) {
      const r = await inOrder(n, seed), src = r.edit.map((e) => e.src);
      expect(src.filter((s, i) => !i || s !== src[i - 1])).toEqual(Array.from({ length: n }, (_, i) => i));
      r.edit.forEach((e, i) => { if (i && e.src === r.edit[i - 1].src) expect(e.in).toBeGreaterThan(r.edit[i - 1].in + 0.3); });
    }
  });
  it("starts that clip at its first picture, and plays it slower rather than show the black", async () => {
    for (const [n, seed] of [[8, 5], [8, 9], [12, 19], [5, 3], [20, 27]] as const) {
      const r = await inOrder(n, seed), shot = r.edit.find((e) => e.src === 2)!;
      expect(shot.in).toBeGreaterThanOrEqual(r.blackUntil - 0.11);   // (readings are 0.1 s apart)
      expect(shot.scaleR).toBeGreaterThanOrEqual(0.25);              // never slower than the engine's own floor
      expect(shot.scaleR).toBeLessThanOrEqual(1);
    }
  });
});
