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

describe("voices", () => {
  it("the narrator and the characters never share one", async () => {
    const { otherVoice, voiceOrDefault, startingAiSettings } = await import("../../src/server/autopostAiSettings");
    const s = startingAiSettings();
    expect(otherVoice(s, "male", ["sunny_hi_reels"])).not.toBe("sunny_hi_reels");
    expect(otherVoice(s, "female", [], true)).toContain("_mr_");
    // a voice the admin turned off is never used: its gender's default instead
    const off = { ...s, voices: s.voices.map((v) => (v.name === "rehan_hi_social" ? { ...v, on: false } : v)) };
    expect(voiceOrDefault(off, "rehan_hi_social", "male")).toBe(s.maleVoice);
    expect(voiceOrDefault(s, "made_up_voice", "female")).toBe(s.femaleVoice);
  });
});

describe("no long dash in what the AI writes", () => {
  it("becomes a comma, everywhere in the answer", async () => {
    const { dashless } = await import("../../src/server/autopostWords");
    expect(dashless({ a: ["मैं खिसकता हूँ—बॉस, जल्दी", "Art hai — 10 marks!"], b: 3 })).toEqual({ a: ["मैं खिसकता हूँ, बॉस, जल्दी", "Art hai, 10 marks!"], b: 3 });
  });
});
