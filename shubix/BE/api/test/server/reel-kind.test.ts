// @vitest-environment node
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { ManagedProvider } from "../../src/server/ai";
import { CATEGORIES } from "../../src/server/studio/styles";
import { KindIn, kindFromHints, parseKind, prompt, reelKind } from "../../src/server/studio/reelKind";

/** Teaching from a mixed bunch: each Reel's kind is decided from a few frames, always one of the studio's kinds. */
const jpeg = "/9j/" + "A".repeat(40);
const input = (hints = {}) => KindIn.parse({ name: "my trip", dur: 20, frames: [{ t: 1, image: jpeg }, { t: 9, image: jpeg }], hints });
const provider = (answer: unknown, fail = false) => ({ model: "m", visionModel: "v",
  visionStructured: async (_s: string, _p: string, _i: Buffer[], schema: z.ZodType) => { if (fail) throw new Error("down"); return schema.parse(answer); } }) as unknown as ManagedProvider;

describe("deciding a Reel's kind", () => {
  it("asks about every kind the styles have, with what the phone measured", () => {
    const p = prompt(input({ voice: 0.8, medianSec: 1.2, bpm: 120 }), [{ t: 1 }, { t: 9 }]);
    for (const k of CATEGORIES) expect(p).toContain(`- ${k}:`);
    expect(p).toContain("a voice speaks in 80%"); expect(p).toContain("120 BPM");
  });
  it("keeps the model's answer inside the studio's kinds", () => {
    expect(parseKind({ kind: "Travel", sure: 0.9, second: "vlog", subjects: ["beach"], place: "outdoor", summary: "a beach trip" })).toMatchObject({ kind: "travel", sure: 0.9, second: "vlog", subjects: ["beach"] });
    expect(parseKind({ kind: "cooking show", sure: 90, second: "food", subjects: [], place: "", summary: "" })).toMatchObject({ kind: "other", sure: 0.9, second: "food" });
    expect(parseKind({ kind: "food", sure: 0.7, second: "food", subjects: [], place: "", summary: "" }).second).toBeNull();
  });
  it("without the model: a voice most of the time is talking, else other", async () => {
    expect(kindFromHints({ voice: 0.7 })).toBe("talking"); expect(kindFromHints({})).toBe("other");
    expect(await reelKind(input({ voice: 0.9 }), provider(null, true))).toMatchObject({ kind: "talking", by: "numbers" });
    expect(await reelKind(input(), provider({ kind: "food", sure: 0.8 }))).toMatchObject({ kind: "food", by: "ai", model: "v" });
  });
  it("refuses frames that are not small JPEGs", () => {
    expect(KindIn.safeParse({ dur: 5, frames: [{ t: 0, image: "iVBOR" }, { t: 1, image: jpeg }] }).success).toBe(false);
    expect(KindIn.safeParse({ dur: 5, frames: Array(7).fill({ t: 0, image: jpeg }) }).success).toBe(false);
  });
});
