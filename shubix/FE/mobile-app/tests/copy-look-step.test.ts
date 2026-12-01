import { describe, expect, it } from "vitest";
import { lookStep } from "../shared/video-engine/src/refReader";

/** Copy a Reel's colour: a grade that moves every moment the same way is copied; content that differs from moment to
 * moment (another part of the clip, the subject elsewhere) is not read as colour (2026-11-30: contrast 2.0, warmth 1.6
 * and vignettes the original never had; the colour score was 54%). */
const NEUTRAL = { con: 1, sat: 1, bri: 1, warm: 0, teal: 0, mono: 0, lift: 0, vig: 0, grain: 0 };
const look = (mean: number, std: number, sat: number, warm = 0, vig = 0) => ({ mean, std, sat, warm, vig, p5: 0.05, grain: 0, split: 0 });
const base = [look(0.4, 0.15, 0.5), look(0.5, 0.2, 0.4), look(0.3, 0.12, 0.6), look(0.45, 0.18, 0.45), look(0.35, 0.16, 0.55), look(0.55, 0.22, 0.35)];

describe("the copied grade", () => {
  it("a real grade (every moment brighter, punchier and warmer by the same amount) is copied", () => {
    const ref = base.map((l) => ({ ...l, mean: l.mean * 1.15, std: l.std * 1.2, sat: l.sat * 1.14, warm: l.warm + 0.05 }));
    const G = lookStep(ref, base, NEUTRAL);
    expect(G.bri).toBeCloseTo(1.15, 2); expect(G.con).toBeCloseTo(1.2, 2); expect(G.sat).toBeCloseTo(1.14, 2);
    expect(G.warm).toBeCloseTo(0.05 / 0.11, 2);
  });
  it("other content at each moment (up here, down there) leaves the clips as they are", () => {
    const ref = base.map((l, i) => ({ ...l, std: l.std * (i % 2 ? 1.6 : 0.6), mean: l.mean * (i % 2 ? 0.75 : 1.3), warm: i % 2 ? 0.2 : -0.2, vig: i % 3 ? 0 : 0.4 }));
    const G = lookStep(ref, base, NEUTRAL);
    expect(G.con).toBeGreaterThan(0.9); expect(G.con).toBeLessThan(1.1);
    expect(G.bri).toBeGreaterThan(0.9); expect(G.bri).toBeLessThan(1.1);
    expect(Math.abs(G.warm)).toBeLessThan(0.2);
    expect(G.vig).toBeLessThan(0.05);
  });
  it("one pair (an older reading: the averages) moves the whole way, as before", () => {
    const G = lookStep([look(0.48, 0.2, 0.6)], [look(0.4, 0.16, 0.5)], NEUTRAL);
    expect(G.bri).toBeCloseTo(1.2, 2); expect(G.con).toBeCloseTo(1.25, 2); expect(G.sat).toBeCloseTo(1.2, 2);
  });
  it("a black-and-white reference keeps its saturation and warmth alone", () => {
    const G = lookStep([look(0.4, 0.2, 0.01, 0.3)], [look(0.4, 0.2, 0.5)], { ...NEUTRAL, mono: 1 });
    expect(G.sat).toBe(1); expect(G.warm).toBe(0); expect(G.teal).toBe(0);
  });
});
