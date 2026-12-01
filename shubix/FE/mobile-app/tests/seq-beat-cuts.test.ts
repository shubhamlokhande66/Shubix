import { describe, expect, it } from "vitest";
import { seqBeatCuts } from "../engine/brain/pure";

// your Reel of 2026-12-01: 115.4 BPM (a beat every 0.584 s), In my order, clips 0.5-8.7 s long
const beats = Array.from({ length: 140 }, (_, k) => 0.328 + k * 0.5835);
const lead = 1 / 30, off = (c: number) => Math.min(...beats.map((b) => Math.abs(b - lead - c)));

describe("In my order: cuts on the beat", () => {
  it("every cut is one frame before a beat when its clip reaches one, and never past what its clip holds", () => {
    const foot = [6.2, 1.3, 1.9, 4.8, 8.7, 2.0, 1.25, 3.0, 1.2, 2.1];
    const L = foot.map((f) => f * 0.97), cap = (i: number) => foot[i] / 0.95;
    const cuts = seqBeatCuts(0, L, cap, beats);
    let t = 0;
    cuts.forEach((c, i) => { expect(off(c)).toBeLessThan(0.002); expect(c - t).toBeLessThanOrEqual(cap(i) + 1e-6); t = c; });
  });
  it("a clip that runs out before the next beat is cut on the beat before it, not between two beats", () => {
    // 2.05 s of footage starting on a beat: the next beats are 1.75 s and 2.33 s on; 2.33 is past its end
    const L = [1, 2.1, 3], cap = (i: number) => [1.2, 2.05 / 0.95, 4][i];
    const cuts = seqBeatCuts(beats[3] - lead - 1, L, cap, beats);
    expect(off(cuts[1])).toBeLessThan(0.002);
    expect(cuts[1] - cuts[0]).toBeLessThanOrEqual(cap(1) + 1e-6);
  });
  it("moved cuts do not push the later ones: the last cut stays near where the lengths put it", () => {
    const L = Array(20).fill(1.1), cap = () => 1.2;
    const cuts = seqBeatCuts(0, L, cap, beats);
    expect(Math.abs(cuts[cuts.length - 1] - 1.1 * 19)).toBeLessThan(0.6);
  });
  it("a clip shorter than one beat ends with its footage (it is not slowed down to reach a beat)", () => {
    const cuts = seqBeatCuts(beats[10] - lead, [0.47, 3], (i: number) => [0.47 / 0.95, 4][i], beats);
    expect(cuts[0] - (beats[10] - lead)).toBeLessThanOrEqual(0.47 / 0.95 + 1e-6);
  });
});
