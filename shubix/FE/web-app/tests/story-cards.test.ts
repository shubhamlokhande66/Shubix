import { describe, expect, it } from "vitest";
import { cardParts, normPart, unlap } from "@/components/studio/cards";

/** Story Maker's Text & shapes cards (components/studio/cards.ts): whatever the AI wrote, every part stays on the screen,
 * readable, apart from the others, and lands while its scene is still being spoken */
describe("story cards", () => {
  it("keeps parts on the screen and big enough to read", () => {
    const p = normPart({ kind: "label?", text: "  Hi   there ", x: 140, y: -5, size: 10 });
    expect(p.kind).toBe("text");
    expect(p.text).toBe("Hi there");
    expect(p.x).toBe(95);
    expect(p.y).toBe(10);
    expect(p.size).toBeGreaterThanOrEqual(56);
  });
  it("moves apart two parts the AI put on each other", () => {
    const [a, b] = unlap([{ kind: "text", text: "Riya", x: 50, y: 40, size: 120 }, { kind: "pill", text: "Shaadi", x: 50, y: 40, size: 60 }]);
    expect(Math.abs(a.y - b.y)).toBeGreaterThan(5);
  });
  it("fits the parts' times to the scene: the last one lands by two thirds of it", () => {
    const ps = cardParts({ parts: [{ kind: "text", text: "One", at: 0 }, { kind: "text", text: "Two", y: 70, at: 6000 }] as never }, 3000);
    expect(Math.max(...ps.map((p) => p.at))).toBeLessThanOrEqual(2000);
    expect(ps[0].at).toBe(0);
  });
});
