import { describe, expect, it } from "vitest";
import { closedSchema, jsonSchema } from "../src/server/ai/types";
import { istDay, prompt, TrendReport } from "../src/server/autopostTrends";

const lang = { hooks: [1, 2, 3].map((i) => ({ screen: `POV: Reel ${i} tap mein`, say: "रील एक टैप में" })), captions: ["Shubix pe ek tap, Reel ready.", "Clips daalo, song chuno."], tips: [["Beat pe cut", "Best clip pehle", "Chhota rakho"]] };
const report = { summary: "s", whyTop: [], formats: [], hookPatterns: [], textStyle: "", audio: [], length: "", bestTimesIST: [], topics: [], hashtags: [], avoid: [], ourLessons: [], words: { hinglish: lang, marathi: lang, english: lang } };

describe("trend report", () => {
  it("a good answer passes", () => expect(TrendReport.safeParse(report).success).toBe(true));
  it("Devanagari on screen is refused (FFmpeg cannot shape it)", () => {
    const bad = structuredClone(report); bad.words.marathi.hooks[0].screen = "रील एक टैप में";
    expect(TrendReport.safeParse(bad).success).toBe(false);
  });
  it("its schema can be sent to the AI", () => expect(JSON.stringify(closedSchema(jsonSchema(TrendReport), true))).toContain("hookPatterns"));
  it("the day is India's", () => expect(istDay(Date.UTC(2026, 10, 30, 19, 0))).toBe("2026-12-01"));
  it("the prompt holds the day and only the facts", () => { const p = prompt("2026-11-30", []); expect(p).toContain("2026-11-30"); expect(p).toContain("Never claim anything else"); });
});

describe("a long answer", () => {
  it("is cut, not refused", () => {
    const long = structuredClone(report) as Record<string, unknown>; long.textStyle = "x".repeat(2000); long.whyTop = ["y".repeat(900)];
    const r = TrendReport.parse(long);
    expect([r.textStyle.length, r.whyTop[0].length]).toEqual([1000, 400]);
  });
});
