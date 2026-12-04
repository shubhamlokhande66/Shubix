// @vitest-environment node
import { describe, expect, it } from "vitest";
import { simpleCards } from "../../src/server/studio/storyCards";
import { planStory } from "../../src/server/studio/story";

/** Story Maker's Text & shapes: without Shubix AI every scene still gets a card of its own words, never two alike in a row */
describe("story cards", () => {
  it("a plain card per scene, with the scene's words, designs in turn", () => {
    const texts = ["Riya was not dancing at the wedding.", "Her phone was full of clips.", "She made a Reel in one tap.", "Now everyone shares it."];
    const { cards, palette } = simpleCards(texts);
    expect(cards).toHaveLength(4);
    expect(palette.bg.length).toBeGreaterThanOrEqual(2);
    cards.forEach((c) => expect(c.parts.length).toBeGreaterThan(0));
    expect(JSON.stringify(cards[0].parts.map((p) => p.kind))).not.toBe(JSON.stringify(cards[1].parts.map((p) => p.kind)));
    expect(cards[0].parts.some((p) => p.text.includes("Riya"))).toBe(true);
  });
  it("a number counts up", () => {
    expect(simpleCards(["In 30 seconds the Reel was ready."]).cards[0].parts.some((p) => p.kind === "number" && p.text === "30" && p.enter === "count")).toBe(true);
  });
  it("planStory with the text look returns cards, no picture briefs (no AI on this plan)", async () => {
    const r = await planStory(["One.", "Two two.", "Three three three."], "classical", false, "text");
    expect(r.by).toBe("simple");
    expect("cards" in r && r.cards).toHaveLength(3);
    expect(r.scenes.map((s) => s.visual)).toEqual(["", "", ""]);
  });
});
