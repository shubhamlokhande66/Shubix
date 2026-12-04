// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CaptionPlanIn, LIMITS, parsePlan, planCaptions, prompt } from "../../src/server/studio/captionPlan";

/** A Talking Reel's captions designed by Shubix AI: bounded requests, every value the AI sends checked, never a line on
 * the face, the script's spelling kept only when it matches what was said, and the AI called once. */
const lines = [
  { i: 0, text: "Aaj main aapko 3 tips bataunga", face: "upper" },
  { i: 1, text: "pehla tip hai subah jaldi utho", face: "lower" },
  { i: 2, text: "aur paani zyada piyo", face: "none" },
];
const req = (extra: Record<string, unknown> = {}) => CaptionPlanIn.parse({ lines, lang: "hi", ...extra });
const fake = (answer: unknown) => { const calls: string[] = []; return { calls, p: () => ({ model: "fake", structured: async (_s: string, user: string, schema: { parse: (v: unknown) => unknown }) => { calls.push(user); return schema.parse(answer); } }) as never }; };

describe("requests", () => {
  it("are bounded", () => {
    expect(CaptionPlanIn.safeParse({ lines: [] }).success).toBe(false);
    expect(CaptionPlanIn.safeParse({ lines: [{ i: 0, text: "x".repeat(LIMITS.chars + 1) }] }).success).toBe(false);
    expect(CaptionPlanIn.safeParse({ lines: [{ i: 0, text: "hi" }], script: "x".repeat(LIMITS.script + 1) }).success).toBe(false);
    expect(req().lines[2].face).toBe("none");
  });
  it("send the lines with the face, and the script only when there is one", () => {
    expect(prompt(req())).toContain('[0,"upper","Aaj main aapko 3 tips bataunga"]');
    expect(prompt(req())).not.toContain("creator's script:");
    expect(prompt(req({ script: "Aaj main aapko 3 tips bataunga." }))).toContain("creator's script:");
  });
});

describe("answers", () => {
  it("keep only known values, never a line on the face, keys that are in the line", () => {
    const r = parsePlan(req(), { look: { accent: "#00e0ff", box: "nope" }, lines: [
      { i: 0, text: "", place: "upper", style: "kinetic", keys: ["3", "tips", "nahi"], shape: "circle", size: "l", emoji: "💡" },
      { i: 1, text: "", place: "sideways", style: "wobble", keys: ["Jaldi"], shape: "star", size: "xl", emoji: "ok" },
      { i: 1, text: "again", place: "upper", style: "pop", keys: [], shape: "none", size: "m", emoji: "" },
      { i: 7, text: "not asked", place: "upper", style: "pop", keys: [], shape: "none", size: "m", emoji: "" },
    ] });
    expect(r.look).toEqual({ accent: "#00E0FF", box: "#111111" });
    expect(r.lines).toHaveLength(2);
    expect(r.lines[0]).toMatchObject({ i: 0, place: "lower", style: "kinetic", keys: ["3", "tips"], shape: "circle", size: "l", emoji: "💡" });   // the face is upper
    expect(r.lines[1]).toMatchObject({ i: 1, place: "upper", style: "pop", keys: ["Jaldi"], shape: "none", size: "m", emoji: "" });              // unknown values: defaults; the face is lower
  });
  it("take the script's spelling only when it is about what was said", () => {
    const r = parsePlan(req({ script: "x" }), { look: { accent: "FFD400", box: "111111" }, lines: [
      { i: 0, text: "Aaj main aapko 3 tips bataunga!", place: "lower", style: "pop", keys: [], shape: "none", size: "m", emoji: "" },
      { i: 1, text: "a whole new sentence that was never said by the speaker at all", place: "lower", style: "pop", keys: [], shape: "none", size: "m", emoji: "" },
    ] });
    expect(r.lines[0].text).toBe("Aaj main aapko 3 tips bataunga!");
    expect(r.lines[1].text).toBe("pehla tip hai subah jaldi utho");
    expect(() => parsePlan(req(), { look: { accent: "", box: "" }, lines: [{ i: 9, text: "", place: "", style: "", keys: [], shape: "", size: "", emoji: "" }] })).toThrow();
  });
  it("go through the AI once", async () => {
    const { calls, p } = fake({ look: { accent: "FF3B6B", box: "1A1033" }, lines: lines.map((l) => ({ i: l.i, place: "lower", style: "karaoke" })) });
    const r = await planCaptions(req(), p);
    expect(calls).toHaveLength(1);
    expect(r.lines.map((l) => l.style)).toEqual(["karaoke", "karaoke", "karaoke"]);
    expect(r.lines[1].place).toBe("upper");
    expect(r.look.accent).toBe("#FF3B6B");
  });
});
