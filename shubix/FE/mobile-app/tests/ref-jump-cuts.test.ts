import { describe, expect, it } from "vitest";
import { frameCuts } from "../shared/video-engine/src/refReader";

/** Copy a Reel reads a jump inside one clip (the same shot later on, only its subject moved: a tripod, a talking head)
 * as the cut it is, and never reads motion or a flash as one (2026-11-30: the copy missed 15 of 27 such cuts). */
const W = 64, H = 114, FPS = 30;
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
/** a still coloured background, a white box of 12 x 19 at x (sub-pixel, soft edges), noise on every frame */
function frame(x: number, flash = false) {
  const d = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++) for (let i = 0; i < W; i++) {
    const cover = Math.max(0, Math.min(1, Math.min(i + 1 - x, x + 12 - i))) * (y >= 40 && y < 59 ? 1 : 0), n = (rnd() - 0.5) * 20;
    const o = (y * W + i) * 4, bg = [40, 120, 200];
    for (let c = 0; c < 3; c++) d[o + c] = flash ? 250 : bg[c] * (1 - cover) + 235 * cover + n;
    d[o + 3] = 255;
  }
  return { width: W, height: H, data: d };
}
const read = (xAt: (t: number) => number, flashAt = -1) => frameCuts(async (ts) => ts.map((t) => frame(xAt(t), Math.abs(t - flashAt) < 0.5 / FPS)), 4);

describe("Copy a Reel: jump cuts inside one clip", () => {
  it("a subject jumping on a still background is a cut, at its frame", async () => {
    const { cuts } = await read((t) => 5 + t * 0.6 * FPS * 0.2 + (t >= 2 ? 18 : 0));
    expect(cuts.length).toBe(1);
    expect(Math.abs(cuts[0] - 2)).toBeLessThan(2 / FPS);
  });
  it("steady motion, slow or fast, is no cut", async () => {
    expect((await read((t) => 5 + t * 0.7 * FPS)).cuts).toEqual([]);     // 0.7 px a frame (the test clips' fastest)
    expect((await read((t) => 26 + 24 * Math.sin(t * 3.1))).cuts).toEqual([]);  // up to 2.5 px a frame, back and forth
  });
  it("one white frame (a camera flash) is no jump cut", async () => {
    const { cuts } = await read((t) => 5 + t * 6, 2);
    expect(cuts.every((c) => Math.abs(c - 2) > 0.2)).toBe(true);
  });
});
