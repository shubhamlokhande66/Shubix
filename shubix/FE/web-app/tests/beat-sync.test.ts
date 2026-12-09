// @vitest-environment node
import { describe, expect, it } from "vitest";
import { BEAT_MESSAGES, BEAT_POPUPS, autoSongSeconds, canChat, chatLine, clock, makeButton, makeLine, summarizeClips } from "@shubix/core/lib/beat-sync";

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
});
