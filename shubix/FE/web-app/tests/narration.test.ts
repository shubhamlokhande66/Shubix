// @vitest-environment node
import { describe, expect, it } from "vitest";
import { stitchNarration } from "@shubix/video-engine";

/** Story narration joined from its sentences (Shared/video-engine narration.ts): one copy for the website and the app. */
describe("story narration", () => {
  const sr = 1000, speech = (n: number) => { const x = new Float32Array(n + 200); x.fill(0.5, 100, 100 + n); return x; };   // 100 silent samples each end
  it("cuts each sentence's silent ends and spaces them: a breath before, a pause between, a longer one after", () => {
    const r = stitchNarration([speech(500), speech(300)], sr, ["one two", "three"]);
    expect(r.scenes).toHaveLength(2);
    expect(r.scenes[0].a).toBeCloseTo(0.35 - 0.03 + 0.03, 2);   // the breath (0.35 s), the speech kept 30 ms before its start
    expect(r.scenes[1].a - r.scenes[0].b).toBeCloseTo(0.32, 2);
    expect(r.dur).toBeCloseTo(r.scenes[1].b + 0.8, 2);
  });
  it("times each word by its share of the sentence's letters, in order", () => {
    const r = stitchNarration([speech(600)], sr, ["aa bbbb"]);
    expect(r.words.map((w) => w.text)).toEqual(["aa", "bbbb"]);
    expect(r.words[0].start).toBeCloseTo(r.scenes[0].a, 5);
    expect(r.words[1].end).toBeCloseTo(r.scenes[0].b, 5);
    expect(r.words[1].end - r.words[1].start).toBeGreaterThan(r.words[0].end - r.words[0].start);
  });
});
