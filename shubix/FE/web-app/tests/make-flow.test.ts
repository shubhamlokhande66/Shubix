// @vitest-environment node
import { describe, expect, it } from "vitest";
import { fill } from "@shubix/core/lib/texts";
import { MAKING_STEPS } from "@shubix/core/lib/beat-sync";
import { creditNote, captionsFit, lowCredits, lowCreditsNext, madeBy, makingHow, makingNote, makingSteps, reelFileName, stopAsk, type Said } from "@shubix/core/lib/make-flow";

const say = (s: Said | null) => (s ? fill(s.t, s.v) : "");

/** Making a Reel's flow (Shared/core/src/lib/make-flow.ts), one copy for the website and the Android app. Each case is a
 * bug the two copies had (QA 2026-12-18 on Android): a Free edit said "Shubix AI" and its credits. */
describe("Making a Reel: the shared flow", () => {
  it("speaks of the Free edit when it is chosen or when Shubix AI is off", () => {
    expect(makingHow("free", true)).toBe("free");
    expect(makingHow("ai", false)).toBe("free");
    expect(makingHow("ai", true)).toBe("ai");
  });

  it("lists the Free edit's own steps, never Shubix AI editing your Reel", () => {
    expect(makingSteps("free")).toBe(MAKING_STEPS.free);
    expect(makingSteps("free").map(([, t]) => t)).not.toContain("Shubix AI editing your Reel");
    expect(makingSteps("ai").map(([id]) => id)).toEqual(makingSteps("free").map(([id]) => id));   // the same task ids: the same progress
  });

  it("says no credits for a Free edit, with Shubix AI off, or with too few credits", () => {
    expect(creditNote({ how: "free", on: true, cost: 10, balance: 90 })).toBeNull();
    expect(creditNote({ how: "ai", on: false, cost: 10, balance: 90 })).toBeNull();
    expect(creditNote({ how: "ai", on: true, cost: 10, balance: 4, low: true })).toBeNull();
    expect(say(creditNote({ how: "ai", on: true, cost: 10, balance: 90 }))).toBe("Shubix AI: 10 credits · 80 left after");
    expect(say(creditNote({ how: "ai", on: true, cost: 10, balance: null }))).toBe("Shubix AI: 10 credits");
    expect(say(creditNote({ how: "ai", on: true, cost: 0, balance: 5 }))).toBe("Shubix AI: included in your plan");
    expect(say(creditNote({ how: "ai", on: true, cost: 10, balance: 3 }))).toBe("Shubix AI: 10 credits · 0 left after");   // never below 0
  });

  it("notes the Free edit as free and Shubix AI's credits only once it has started", () => {
    expect(say(makingNote({ how: "free", spent: false }))).toBe("Free edit · no credits used · made on this device, no internet needed.");
    expect(say(makingNote({ how: "free", spent: false, desk: true }))).toContain("made on this computer");
    expect(say(makingNote({ how: "ai", spent: false }))).toBe("Keep Shubix open and the screen on. If it fails, no credits are used.");
    expect(say(makingNote({ how: "ai", spent: true, credit: "Shubix AI: 10 credits · 80 left after" }))).toBe("Shubix AI: 10 credits · 80 left after. If Shubix fails, the credits come back; if you stop, they do not.");
  });

  it("asks before stopping: nothing lost before Shubix AI starts, its credits after", () => {
    const free = stopAsk({ lost: 0, how: "free" });
    expect(say(free.title)).toBe("Stop making your Reel?");
    expect(say(free.body)).toBe("Your song and clips stay as they are.");   // a Free edit never speaks of credits
    expect(free.danger).toBe(false);
    expect(say(stopAsk({ lost: 0, how: "ai" }).body)).toBe("Your song and clips stay as they are. No credits have been used yet.");
    expect(say(stopAsk({ lost: 0, how: "ai", talk: true }).body)).toBe("Your video stays as it is. No credits have been used yet.");
    const lost = stopAsk({ lost: 10, how: "ai" });
    expect(lost.danger).toBe(true);
    expect(say(lost.ok)).toBe("Stop and lose 10 credits");
    expect(say(lost.body)).toContain("10 credits are already used");
    expect(say(stopAsk({ lost: 1, how: "ai" }).ok)).toBe("Stop and lose 1 credit");
  });

  it("asks once about too few credits, the same on the website and the app", () => {
    expect(lowCredits({ cost: 10, balance: 80, paid: false })).toBeNull();        // enough
    expect(lowCredits({ cost: 10, balance: null, paid: false })).toBeNull();      // balance not known: not asked
    expect(lowCredits({ cost: 0, balance: 0, paid: false })).toBeNull();          // in the plan
    const plan = lowCredits({ cost: 10, balance: 4, paid: true })!;
    expect(plan.kind).toBe("topup");
    expect(say(plan.body)).toBe("Shubix AI needs 10 credits for this Reel and you have 4 credits. Your plan stays on.");
    expect(plan.no).toBeUndefined();                                               // the Reel waits: no Free edit on a plan
    const free = lowCredits({ cost: 10, balance: 1, paid: false })!;
    expect(free.kind).toBe("free-or-credits");
    expect(say(free.body)).toContain("you have 1 credit.");
    expect(say(free.no!)).toBe("Free edit");
    expect(say(lowCredits({ cost: 10, balance: 0, paid: false })!.title)).toBe("Your Shubix AI credits are used up");
    expect(lowCredits({ cost: 10, balance: 4, paid: false, inApp: true })!.kind).toBe("free-told");
  });

  it("does what the answer says: credits page, the Free edit now, or nothing", () => {
    expect(lowCreditsNext("free-or-credits", "no")).toEqual({ credits: false, free: true });
    expect(lowCreditsNext("free-or-credits", "ok")).toEqual({ credits: true, free: false });
    expect(lowCreditsNext("free-or-credits", "closed")).toEqual({ credits: false, free: false });
    expect(lowCreditsNext("topup", "ok")).toEqual({ credits: true, free: false });
    expect(lowCreditsNext("topup", "closed")).toEqual({ credits: false, free: false });
    expect(lowCreditsNext("free-told", "closed")).toEqual({ credits: false, free: true });
  });

  it("names the exported file after the Reel, never its song", () => {
    expect(reelFileName("Shubix 1")).toBe("Shubix 1.mp4");
    expect(reelFileName("Diwali: home / family?")).toBe("Diwali home family.mp4");
    expect(reelFileName(undefined)).toBe("Reel.mp4");
    expect(reelFileName("  ::  ")).toBe("Reel.mp4");
    expect(reelFileName("x".repeat(80)).length).toBe(64);
  });

  it("names who made the Reel: Shubix for a Free edit, Shubix AI otherwise", () => {
    const free = madeBy({ free: true, mine: false, two: false });
    expect(free).toMatchObject({ by: "Shubix", badge: "✦ Shubix", line: "a free edit by Shubix", tag: "✦ Free edit by Shubix", title: "Your Reel is ready" });
    expect(madeBy({ free: false, mine: false, two: false })).toMatchObject({ badge: "✦ Shubix AI", line: "made by Shubix AI" });
    expect(madeBy({ free: true, mine: true, two: true })).toMatchObject({ badge: "✎ My edit", title: "My edit", line: "Shubix's Reel is kept too" });
    expect(madeBy({ free: false, mine: false, two: true })).toMatchObject({ title: "Shubix AI", line: "as Shubix AI made it", versions: ["✦ Shubix AI", "✎ My edit"] });
  });
});

describe("captionsFit: a Talking Reel's captions never take its own credits", () => {
  const at = (balance: number | null, settled = false) => captionsFit({ reel: 10, captions: 5, balance, settled });
  it("only when the credits cover the Reel and its captions, or the Reel's question is answered", () => {
    expect([at(5), at(10), at(14), at(15), at(null), at(5, true)]).toEqual([false, false, false, true, true, true]);
  });
});
