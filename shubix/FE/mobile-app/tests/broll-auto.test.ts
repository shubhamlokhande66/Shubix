import { describe, expect, it } from "vitest";
import { picturesFor, sentences, shownUntil, wordAt } from "../lib/brollAuto";

/** a Talking Reel's B-roll on the phone: the picture comes in when its word is said ("ghante": a clock) */
describe("pictures for what is said", () => {
  const words = [
    { text: "Main", start: 0, end: 0.3 }, { text: "roz", start: 0.35, end: 0.6 }, { text: "aath", start: 0.65, end: 0.9 }, { text: "ghante", start: 0.95, end: 1.4 }, { text: "padhta", start: 1.45, end: 1.9 }, { text: "hoon.", start: 1.95, end: 2.3 },
    { text: "Jungle", start: 3.2, end: 3.6 }, { text: "mein", start: 3.65, end: 3.9 }, { text: "sher", start: 3.95, end: 4.3 }, { text: "hota", start: 4.35, end: 4.6 }, { text: "hai.", start: 4.65, end: 5 },
  ];
  it("puts the words in sentences", () => {
    const s = sentences(words);
    expect(s.map((x) => x.text)).toEqual(["Main roz aath ghante padhta hoon.", "Jungle mein sher hota hai."]);
  });
  it("finds the moment the word is said, a changed ending too, else the sentence's start", () => {
    const [a, b] = sentences(words);
    expect(wordAt("ghante", a, words)).toBeCloseTo(0.85);
    expect(wordAt("ghanton", a, words)).toBeCloseTo(0.85);
    expect(wordAt("sher", b, words)).toBeCloseTo(3.85);
    expect(wordAt("haathi", b, words)).toBe(3.2);
    expect(wordAt("", a, words)).toBe(0);
  });
  it("shows a picture 1.5 to 2.6 s, never past the Reel, about one per 15 s", () => {
    const [a] = sentences(words);
    expect(shownUntil(0.85, a, 30)).toBeCloseTo(2.35); expect(shownUntil(0.85, a, 1.5)).toBe(1.5);
    expect(picturesFor(10)).toBe(1); expect(picturesFor(45)).toBe(3); expect(picturesFor(200)).toBe(4);
  });
});
