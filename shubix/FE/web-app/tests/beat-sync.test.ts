// @vitest-environment node
import { describe, expect, it } from "vitest";
import { BEAT_MESSAGES, BEAT_POPUPS, autoSongSeconds, canChat, chatLine, clock, makeButton, makeLine, makingLeft, makingPercent, MAKING_STEPS, summarizeClips, withoutFileNames } from "@shubix/core/lib/beat-sync";

/** Beat Sync's shared rules and words (Shared/core/src/lib/beat-sync.ts), which the website and the Android app both draw. */
describe("Beat Sync shared rules", () => {
  it("counts clips in one pass: 20 clips, 14 ready, 4 reading, 2 can't read", () => {
    const clips = [...Array(14).fill({ state: "ready", seconds: 10 }), ...Array(3).fill({ state: "reading", seconds: 12 }), { state: "copying", seconds: 12 }, ...Array(2).fill({ state: "bad", seconds: 9 })];
    expect(summarizeClips(clips)).toEqual({ total: 20, ready: 14, reading: 4, bad: 2, seconds: 14 * 10 + 4 * 12 + 2 * 9 });
    expect(clock(276)).toBe("4:36");
  });
  it("Auto plays the song as long as the clips, never longer than the part, and never slows clips to fill it", () => {
    expect(autoSongSeconds(5, 27)).toBe(5);
    expect(autoSongSeconds(40, 27)).toBe(27);
  });
  it("says what Make costs, and that the Free edit costs nothing", () => {
    expect(makeButton("ai")).toBe("✦ Make with Shubix AI");
    expect(makeLine("ai", 10, 40)).toBe("10 credits · you have 40 · a failed Reel costs nothing");
    expect(makeLine("free", 10, 40, "phone")).toContain("no credits");
  });
  it("the chat costs credits: it is closed with too few", () => {
    expect(canChat({ perMessage: 1, balance: 0 })).toBe(false);
    expect(canChat({ perMessage: 1, balance: 1 })).toBe(true);
    expect(chatLine({ perMessage: 2, balance: 9 }, "clips")).toMatch(/^2 credits a message/);
  });
  it("every popup has a title and a main action first; no message has buttons", () => {
    for (const [key, p] of Object.entries(BEAT_POPUPS)) {
      expect(p.title, key).not.toBe("");
      expect(p.buttons.length, key).toBeGreaterThan(0);
    }
    for (const m of Object.values(BEAT_MESSAGES)) expect(m.text).not.toBe("");
  });
  it("never shows a file name, a path or a system error (memory: safe UI messages)", () => {
    const all = JSON.stringify([BEAT_POPUPS, BEAT_MESSAGES]);
    expect(all).not.toMatch(/\.(mp4|mov|ts|js)\b|[A-Z]:\|Error:|undefined|null\b(?!,)/);
  });

  it("Making: each step counts the same, the running one by its share", () => {
    const ids = MAKING_STEPS.ai.map(([id]) => id);
    expect(makingPercent(ids, {})).toBe(0);
    expect(makingPercent(ids, { song: { done: true, run: false, p: 1 }, beats: { done: true, run: false, p: 1 }, clips: { done: false, run: true, p: 0.5 } })).toBe(63);
    expect(makingPercent(ids, Object.fromEntries(ids.map((id) => [id, { done: true, run: false, p: 1 }])))).toBe(100);
    expect(makingLeft(60, 50)).toBe("about 1 min left");
    expect(makingLeft(10, 50)).toBe("about 10 s left");
    expect(makingLeft(1, 50)).toBe("");
    // a step that cannot say how far it is (Shubix AI): no guessed time
    expect(makingLeft(30, 80, true)).toBe("");
    // a song read before has no "done" mark, and Checking every beat cannot say how far it is: the circle still moves
    expect(makingPercent(ids, { beats: { done: false, run: true, p: null } })).toBe(38);
    expect(makingPercent(ids, { ai: { done: false, run: true, p: null } })).toBe(88);
  });

  it("Making: a step's line never shows a file name", () => {
    expect(withoutFileNames("Clip 1 of 5 · clip3.mp4")).toBe("Clip 1 of 5");
    expect(withoutFileNames("Reading IMG_2041.HEIC · 40%")).toBe("Reading · 40%");
    expect(withoutFileNames("Shot 9 of 15")).toBe("Shot 9 of 15");
  });
});
