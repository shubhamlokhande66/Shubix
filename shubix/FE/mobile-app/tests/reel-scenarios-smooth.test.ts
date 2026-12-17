import { describe, expect, it } from "vitest";
import { CLIP_SETS, FITS, ORDERS, broken, line, makeReel } from "./helpers/scenarios";

/* Every Beat Reel the phone can make in the "smooth" style: each clip set (tests/helpers/scenarios.ts) × In my order / Mix ×
 * "Make the Reel as long as my clips" on / off with the whole song / off with 20 s by hand, each checked for every rule
 * a Reel keeps (broken()). A failure names the case and lists all it broke. */
describe("Beat Reel, smooth style: every case", () => {
  for (const set of CLIP_SETS) for (const order of ORDERS) for (const fit of FITS) {
    it(`${set.name} · ${order === "order" ? "In my order" : "Mix"} · as long as my clips ${fit}`, async () => {
      const r = await makeReel("smooth", order, fit, set);
      console.log(line(r, order, fit, set));
      expect(broken(r, "smooth", order, fit, set)).toEqual([]);
    }, 120000);
  }
  it("makes the same Reel again from the same clips, song and choices", async () => {
    const a = await makeReel("smooth", "mix", "on", CLIP_SETS[4]), b = await makeReel("smooth", "mix", "on", CLIP_SETS[4]);
    expect(JSON.stringify(b.edit.map((s) => [s.src, s.in, s.start, s.end, s.sp]))).toBe(JSON.stringify(a.edit.map((s) => [s.src, s.in, s.start, s.end, s.sp])));
  }, 120000);
});
