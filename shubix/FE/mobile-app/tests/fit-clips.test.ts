import { describe, expect, it } from "vitest";
import { world } from "./helpers/world";

type Shot = { start: number; end: number; scaleR?: number };
type Host = { ES: { edit: Shot[] } };

/* "Make the Reel as long as my clips" (on by default), In my order, a song part longer than the clips: no clip is slowed to
 * fill it, the Reel ends with the footage, as the website's engine (`|| fitOn()`). The Android engine had lost this and
 * slowed 3 clips to 0.34x over a 44 s song (owner's phone, 2026-12-16). With the box off and a length set by hand, the old
 * fill (slower, down to 0.25x) is what the person asked for. */
async function reel(seed: number, fit: boolean) {
  const w = world(4, seed), e = w.e;
  await e.call("song", { path: "/s.mp3", name: "s.mp3" });
  await e.call("choose", { order: "order", fit, text: "none", aspect: "1:1", mode: "auto" });
  await e.call("clips", { paths: w.paths });
  await e.call("choose", { length: 28 });   // a length longer than the clips' footage
  await e.call("ready");
  const ES = (e.host() as unknown as Host).ES;
  return { slowed: ES.edit.filter((x) => (x.scaleR || 1) < 0.94).length, reel: ES.edit[ES.edit.length - 1].end - ES.edit[0].start };
}

describe("Make the Reel as long as my clips", () => {
  it("on: no clip is slowed to fill the song, the Reel ends with the footage", async () => {
    for (const seed of [2, 9, 13, 21]) {
      const r = await reel(seed, true);
      expect(r.slowed, `seed ${seed}`).toBe(0);
      expect(r.reel, `seed ${seed}`).toBeLessThan(27);
    }
  }, 300000);
  it("off, with a length set by hand: the clips are stretched to it (the person's choice)", async () => {
    let slowed = 0;
    for (const seed of [2, 9, 13, 21]) slowed += (await reel(seed, false)).slowed;
    expect(slowed).toBeGreaterThan(0);
  }, 300000);
});
