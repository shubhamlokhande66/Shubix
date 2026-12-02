import { describe, expect, it } from "vitest";
import { ART_STYLES, promptFor } from "../../src/server/studio/story";

describe("story picture prompt", () => {
  const style = ART_STYLES.find((s) => s.id === "3d")!;
  const chars = [{ name: "Devavrata (Bhishma)", look: "gold armour, golden crown" }, { name: "Shantanu", look: "grey beard" }];
  it("sends the look of a character named by any of its names, first", () => {
    const p = promptFor({ text: "", visual: "Devavrata raises his hand at dusk", keywords: [] }, style, chars);
    expect(p.startsWith("Devavrata (Bhishma) looks exactly like this: gold armour")).toBe(true);
    expect(p).not.toContain("grey beard");
    expect(p.indexOf("Devavrata raises")).toBeLessThan(p.indexOf("Style:"));
  });
  it("Bhishma alone matches too", () => {
    expect(promptFor({ text: "", visual: "Old Bhishma on a bed of arrows", keywords: [] }, style, chars)).toContain("gold armour");
  });
});
