import { describe, expect, it } from "vitest";
import { FINISH, MAKING_READ, MAKING_WORDS, aiStepOf, makingView, stepsOf, type StepWork } from "@shubix/core/lib/making";

/** The Making screen's one brain (Shared/core making.ts), as the website and the Android app use it */
const run = (p: number | null = null): StepWork => ({ done: false, run: true, p }), done: StepWork = { done: true, run: false, p: 1 };
const view = (kind: "beat" | "copy" | "talk" | "story", work: Record<string, StepWork>, o: { engine?: boolean; how?: "ai" | "free"; peak?: number; s?: number } = {}) => {
  const how = o.how ?? "ai", steps = stepsOf({ kind, how, has: (id) => !!work[id], engine: o.engine, shots: 12 });
  return makingView({ steps, work, how, aiStep: aiStepOf(kind, o.engine), now: 100_000, began: 100_000 - (o.s ?? 0) * 1000, peak: o.peak, inOrder: o.engine && (kind === "talk" || kind === "story") });
};
const marks = (v: ReturnType<typeof view>) => v.stages.map((x) => `${x.id}:${x.st}`).join(" ");

describe("Making", () => {
  it("always has one step spinning until the Reel is ready, also between two steps", () => {
    expect(marks(view("beat", {}))).toBe("song:now beats:wt clips:wt ai:wt");
    expect(marks(view("beat", { song: done, beats: done }))).toBe("song:ok beats:ok clips:now ai:wt");
    expect(marks(view("beat", { clips: run(0.5) }))).toBe("song:ok beats:ok clips:now ai:wt");
  });
  it("a Talking Reel's last step waits for the others, then spins: never 100% with a still circle", () => {
    const early = view("talk", { talk: done, caps: run(), [FINISH]: run() }, { engine: true });
    expect(marks(early)).toBe("talk:ok caps:now finish:wt");
    const late = view("talk", { talk: done, caps: done, [FINISH]: run() }, { engine: true });
    expect(marks(late)).toBe("talk:ok caps:ok finish:now");
    expect(late.pct).toBeLessThan(100);
    expect(marks(view("talk", { clips: done, ai: done }))).toBe("clips:ok ai:ok finish:now");
    expect(view("talk", { talk: done, [FINISH]: done }, { engine: true }).pct).toBe(100);
  });
  it("a step is ticked only when its work is over (the website hears the words and cuts together)", () => {
    expect(marks(view("talk", { clips: run(0.4), ai: run() }))).toBe("clips:now ai:now finish:wt");
  });
  it("the circle counts every step that is ticked", () => {
    const v = view("beat", { beats: done, clips: done });
    expect(marks(v)).toBe("song:ok beats:ok clips:ok ai:now");
    expect(v.pct).toBe(75);
  });
  it("the circle never goes back", () => {
    expect(view("beat", { song: run(0.1) }, { peak: 50 }).pct).toBe(50);
  });
  it("no time is said while the step running cannot say how far it is", () => {
    expect(view("beat", { song: done, beats: done, clips: run(0) }, { s: 10 }).left).toBe("about 10 s left");
    expect(view("beat", { song: done, beats: done, clips: done, ai: run() }, { s: 10 }).left).toBe("");
  });
  it("the credits are spent from Shubix AI's step, never with the Free edit", () => {
    expect(view("beat", { clips: run() }).spent).toBe(false);
    expect(view("beat", { ai: run() }).spent).toBe(true);
    expect(view("beat", { ai: run() }, { how: "free" }).spent).toBe(false);
    expect(view("talk", { talk: run() }, { engine: true }).spent).toBe(true);
    expect(view("beat", { ai: run() }, { how: "free" }).stages.some((x) => x.credits)).toBe(false);
  });
  it("says the same words on the website and in the app", () => {
    const words = (engine: boolean) => new Set(stepsOf({ kind: "talk", how: "ai", has: () => true, engine }).map(([, t]) => t));
    expect(words(true)).toEqual(words(false));
    expect(stepsOf({ kind: "copy", how: "ai", has: () => true, shots: 12 })[1][1]).toContain("12 cuts");
    expect(stepsOf({ kind: "story", how: "ai", has: () => true, engine: true }).map(([id]) => id)).toEqual(["pics", "voice", "build"]);
    for (const k of ["beat", "copy", "talk", "story"] as const) { expect(MAKING_READ[k].length).toBeGreaterThan(1); expect(MAKING_WORDS[k].line).toBeTruthy(); }
  });
});
