// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { askAiJson } from "../../src/server/autopostWords";
import { StoryScript } from "../../src/server/autopostStory";
import { aiPaise } from "../../src/server/autopostBudget";
import { startingAiSettings } from "../../src/server/autopostAiSettings";

vi.mock("../../src/server/autopostAiSettings", async (orig) => { const m = await orig<typeof import("../../src/server/autopostAiSettings")>(); return { ...m, getAiSettings: async () => m.startingAiSettings() }; });
vi.mock("../../src/server/autopostBudget", async (orig) => ({ ...(await orig<object>()), aiBudgetCheck: async () => {}, aiSpent: async () => 0 }));

describe("the AI's cost", () => {
  it("is counted in paise by model", () => {
    const s = startingAiSettings();
    expect(aiPaise("gpt-5-mini-2025-08-07", 3000, 4000, s)).toBe(77);   // about Rs 0.77
    expect(aiPaise("gpt-5", 3000, 4000, s)).toBe(385);
    expect(aiPaise("gpt-5-mini", 3000, 4000, { ...s, rupeesPerDollar: 44 })).toBe(39);   // the admin's rate
    expect(aiPaise("some-new-model", 1000, 1000, s)).toBeGreaterThanOrEqual(aiPaise("gpt-5", 1000, 1000, s));
  });
});

/** A Hindi or Marathi story whose title or screen lines came back in Devanagari failed the whole video (WORDS_BAD_ANSWER
 * on qa, 3 Dec): the AI is now asked once more, told which checks failed. */
const scene = { say: "गंगा ने...", speaker: "narrator", visual: "Ganga by the river", search: "", mood: "sad", move: "push-in", fx: "mist", grade: "cool-blue", action: "talk", place: "a river bank" };
const script = (title: string, screen: string) => ({
  title, hook: { screen, say: "गंगा ने अपने बेटे क्यों बहा दिए?" }, characters: [], scenes: [scene, scene, scene, scene],
  ending: { screen: "Made with Shubix · Follow for Part 3", say: "अगला भाग कल" }, caption: "c", hashtags: ["#mahabharat"],
  look: { captions: "sentence", place: "middle", size: "medium", text: "#ffffff", key: "F4B400", accent: "nope", keywords: ["गंगा"], pace: 3, pictures: "classical", tone: "serious", narrator: "shubh_hi_stories_dramatic" },
});
const answer = (o: unknown) => new Response(JSON.stringify({ output: [{ content: [{ type: "output_text", text: JSON.stringify(o) }] }] }), { status: 200 });

describe("askAiJson: a failed check is asked again once", () => {
  afterEach(() => { vi.unstubAllGlobals(); delete process.env.OPENAI_API_KEY; });
  it("Devanagari on screen, then Roman: passes, and the second ask names the failed check", async () => {
    process.env.OPENAI_API_KEY = "test";
    const bodies: string[] = [];
    const fetch = vi.fn()
      .mockImplementationOnce(async (_u, i) => { bodies.push(i.body); return answer(script("महाभारत भाग 2 #shorts", "गंगा का रहस्य")); })
      .mockImplementationOnce(async (_u, i) => { bodies.push(i.body); return answer(script("Mahabharat Part 2: Ganga ka raaz #shorts", "Ganga ka raaz")); });
    vi.stubGlobal("fetch", fetch);
    const r = await askAiJson("write", StoryScript, "story_script");
    expect(r.data.title).toBe("Mahabharat Part 2: Ganga ka raaz #shorts");
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(bodies[1]).toContain("hook.screen: Roman letters only");
  });
  it("still wrong the second time: refused", async () => {
    process.env.OPENAI_API_KEY = "test";
    vi.stubGlobal("fetch", vi.fn(async () => answer(script("महाभारत भाग 2 #shorts", "Ganga ka raaz"))));
    await expect(askAiJson("write", StoryScript, "story_script")).rejects.toThrow(/title: Roman letters only/);
  });
});

import { Look } from "../../src/server/autopostLook";
describe("the AI's look", () => {
  it("is kept as the AI gave it, only made safe (a bad colour falls back, the pace is held in range)", () => {
    const l = Look.parse({ captions: "kinetic", place: "lower", size: "big", text: "#ffffff", key: "F4B400", accent: "nope", keywords: [" Ganga ", ""], pace: 3, pictures: "3d", tone: "warm", narrator: "sunny_hi_reels" });
    expect(l).toMatchObject({ text: "FFFFFF", key: "F4B400", accent: "FFD60A", keywords: ["Ganga"], pace: 1.5, pictures: "3d" });
  });
});
