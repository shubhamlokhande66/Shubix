import { describe, expect, it } from "vitest";
import { CLIP_SETS, ORDERS, broken, makeReel, type Mode, type Order } from "./helpers/scenarios";

/* What each style is for, on a song as songs are (realSong: intro 0-8 s, build 8-14 s, drop 14-24 s, break 24-28 s, the drop
 * again from 28 s), the whole song shown so its parts are where they are in it (as long as my clips off, the whole song):
 * - Smooth: long, calm shots; slow motion only on the song's breaks, never sped up (core.ts: no speed tricks)
 * - Fast: more cuts than Auto, speed moves on the long shots
 * - every style cuts on the drops, and keeps every rule of tests/helpers/scenarios.ts broken() */
const real = CLIP_SETS.filter((s) => s.real && s.n >= 6);
const DROPS = [14, 28];
// where the song's analysis finds a drop: the build's start (the kick gets loud, hats come in) and the two drops
const SONG_DROPS = [8, 14, 28];
const avg = (r: Awaited<ReturnType<typeof makeReel>>) => (r.edit[r.edit.length - 1].end - r.edit[0].start) / r.edit.length;
const sped = (r: Awaited<ReturnType<typeof makeReel>>) => r.edit.filter((s) => s.sp === "fast" || s.sp === "velocity" || s.sp === "ramp").length;

describe("the styles do what they are for", () => {
  for (const set of real) for (const order of ORDERS) {
    const name = `${set.name} · ${order === "order" ? "In my order" : "Mix"}`;
    it(name, async () => {
      const by = {} as Record<Mode, Awaited<ReturnType<typeof makeReel>>>;
      for (const m of ["auto", "smooth", "fast"] as Mode[]) {
        by[m] = await makeReel(m, order as Order, "off-song", set);
        expect(broken(by[m], m, order as Order, "off-song", set), m).toEqual([]);
        const t0 = by[m].edit[0].start;
        // a cut on each drop (the song's hardest moment): a shot starts there (its beat a frame early: the cut lead). In my
        // order with footage to spare; with none (43 s of clips for a 40 s song, every second of each clip used), no cut
        // can move to the drop without leaving footage out, so the drop falls inside a shot
        if (order === "mix" || by[m].have >= set.songSecs! * 1.25)
          for (const d of DROPS) expect(by[m].edit.some((s) => Math.abs(s.start - t0 - d) < 0.12), `${m}: a cut on the drop at ${d} s`).toBe(true);
        // a shot is a drop (its flash, its punch) only where the song has one: never a beat before it, in the quiet
        by[m].edit.forEach((s, i) => { if (s.type === "drop") expect(SONG_DROPS.some((d) => Math.abs(s.start - t0 - d) < 0.15), `${m}: shot ${i} is a drop at ${(s.start - t0).toFixed(2)} s, the song's drops are at ${SONG_DROPS.join(", ")} s`).toBe(true); });
      }
      const S = by.smooth.edit;
      expect(sped(by.smooth), "Smooth never speeds a shot up").toBe(0);
      S.forEach((s, i) => { if (s.sp === "slow") expect(s.type, `Smooth shot ${i} in slow motion outside a break`).toBe("break"); });
      expect(avg(by.smooth), "Smooth shots are long and calm").toBeGreaterThan(1.5);
      expect(avg(by.smooth)).toBeGreaterThan(avg(by.auto));
      // Mix cuts on the song's beats as the style says; In my order keeps a clip's footage together, so its cuts follow the clips
      if (order === "mix") {
        expect(by.fast.edit.length, "Fast has at least Auto's cuts").toBeGreaterThanOrEqual(by.auto.edit.length);
        expect(sped(by.fast), "Fast has speed moves").toBeGreaterThan(sped(by.auto) > 0 ? sped(by.auto) - 1 : 0);
        expect(sped(by.fast)).toBeGreaterThan(0);
      }
    }, 300000);
  }
});
