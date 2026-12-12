// @vitest-environment node
import { describe, expect, it } from "vitest";
import { beatReducer as r, startState, canMake, type BeatState, type BeatAction } from "@shubix/core/lib/beat-flow";
import { BEAT_POPUPS } from "@shubix/core/lib/beat-sync";

/** Beat Sync's flow brain (Shared/core/src/lib/beat-flow.ts): the same rules on the website and Android. */
const run = (s: BeatState, ...as: BeatAction[]) => as.reduce(r, s);
const six = { total: 6, ready: 6, reading: 0, bad: 0, seconds: 30 };

describe("Beat Sync flow brain", () => {
  it("walks song → clips → making → editor with Shubix AI", () => {
    let s = run(startState({ credits: 40 }), { type: "next" });
    expect(s.step).toBe("song");   // no song yet: Next does nothing
    s = run(s, { type: "song-ready" }, { type: "next" }, { type: "clips", clips: six });
    expect(s.step).toBe("clips");
    expect(canMake(s)).toBe(true);
    s = run(s, { type: "make" });
    expect(s.popup).toBe("shubix-ai-about-to-run");
    s = run(s, { type: "popup", button: 0 }, { type: "ai-started" }, { type: "made" });
    expect(s).toMatchObject({ step: "edit", making: "done", how: "ai", popup: null });
  });
  it("too few credits offers the Free edit", () => {
    const s = run(startState({ credits: 4 }), { type: "song-ready" }, { type: "clips", clips: six }, { type: "make" });
    expect(s.popup).toBe("too-few-credits");
    expect(run(s, { type: "popup", button: 1 })).toMatchObject({ how: "free", step: "making" });
  });
  it("the Free edit chosen on the screen makes straight away, no popup", () => {
    const s = run(startState(), { type: "song-ready" }, { type: "clips", clips: six }, { type: "how", how: "free" }, { type: "make" });
    expect(s).toMatchObject({ step: "making", popup: null });
  });
  it("a broken clip asks first, then goes on without it", () => {
    let s = run(startState({ credits: 40 }), { type: "song-ready" }, { type: "clips", clips: { ...six, bad: 1 } }, { type: "make" });
    expect(s.popup).toBe("a-clip-is-broken");
    s = run(s, { type: "popup", button: 0 });
    expect(s.popup).toBe("shubix-ai-about-to-run");
  });
  it("Back while Shubix AI works warns that credits are lost; Stop goes back to the clips", () => {
    let s = run(startState({ credits: 40 }), { type: "song-ready" }, { type: "clips", clips: six }, { type: "make" }, { type: "popup", button: 0 }, { type: "ai-started" }, { type: "back" });
    expect(s.popup).toBe("cancel-back-or-while-shubix-ai-works");
    s = run(s, { type: "popup", button: 1 });
    expect(s).toMatchObject({ step: "clips", making: "idle" });
  });
  it("losing the internet while Shubix AI works offers the Free edit", () => {
    const s = run(startState({ credits: 40 }), { type: "song-ready" }, { type: "clips", clips: six }, { type: "make" }, { type: "popup", button: 0 }, { type: "ai-started" }, { type: "online", online: false });
    expect(s.popup).toBe("no-internet-while-shubix-ai-works");
    expect(run(s, { type: "popup", button: 1 }).how).toBe("free");
  });
  it("a song with no clear beat can still be used; an unreadable one cannot", () => {
    expect(run(startState(), { type: "song-issue", issue: "no-beat" })).toMatchObject({ song: "ready", popup: "no-clear-beat" });
    expect(run(startState(), { type: "song-issue", issue: "unreadable" })).toMatchObject({ song: "none", popup: "a-song-that-can-t-be-read" });
  });
  it("Back with work in it asks before discarding; Discard empties it but keeps the credits", () => {
    let s = run(startState({ credits: 40 }), { type: "song-ready" }, { type: "back" });
    expect(s.popup).toBe("back-or-with-a-song-or-clips-in");
    s = run(s, { type: "popup", button: 0 });
    expect(s).toMatchObject({ song: "none", credits: 40, popup: null });
  });
  it("every popup the brain opens exists in the shared words", () => {
    const opened = ["a-clip-is-broken", "too-little-good-video", "no-internet-while-shubix-ai-works", "free-plan-the-first-reel", "choose-how-no-shubix-ai-in-the-plan", "too-few-credits", "shubix-ai-about-to-run",
      "cancel-back-or-while-shubix-ai-works", "cancel-back-or-before-shubix-ai-starts", "back-or-with-a-song-or-clips-in", "making-failed", "chat-with-no-credits-left", "a-song-that-can-t-be-read", "the-song-is-too-short", "no-clear-beat", "the-video-has-no-sound"];
    for (const k of opened) expect(BEAT_POPUPS, k).toHaveProperty(k);
  });
});
