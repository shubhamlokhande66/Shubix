import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { assOf, captionPieces, linesOf } from "../src/story.mjs";

const script = {
  title: "Mahabharat Part 1: Bhishma ki pratigya #shorts", hook: { screen: "Ek vachan jo itihaas badal gaya", say: "एक वचन, जिसने पूरा इतिहास बदल दिया।" },
  characters: [], ending: { screen: "Made with Shubix · Follow for Part 2", say: "भाग 2 कल। Shubix को फॉलो करें।" },
  scenes: [
    { say: "राजा शांतनु गंगा किनारे एक सुंदर स्त्री से मिले।", speaker: "narrator", visual: "x", search: "Shantanu Ganga painting", mood: "calm" },
    { say: "देवव्रत ने आजीवन ब्रह्मचर्य की प्रतिज्ञा ली।", speaker: "narrator", visual: "y", search: "", mood: "epic" },
  ],
};

describe("story videos", () => {
  it("speaks the hook first over the first picture, then each scene, then the ending over the last", () => {
    const l = linesOf(script);
    assert.equal(l.length, 4);
    assert.ok(l[0].hook); assert.equal(l[0].pic, 0); assert.equal(l[0].screen, script.hook.screen);
    assert.equal(l[2].pic, 1); assert.ok(l[3].end); assert.equal(l[3].pic, 1);
  });
  it("cuts a line into caption pieces that fill its time in order", () => {
    const p = captionPieces("एक दो तीन चार पांच छह सात", 2, 3);
    assert.equal(p.length, 2); assert.equal(p[0].from, 2); assert.ok(Math.abs(p[1].to - 5) < 1e-9); assert.ok(p[0].to <= p[1].from + 1e-9);
  });
  it("writes captions, the hook card and the Shubix end card", () => {
    let t = 0; const tl = linesOf(script).map((l) => { const o = { ...l, start: t, dur: 2.5 }; t += 2.5; return o; });
    const a = assOf(tl, { brandLine: "Free on shubix.in" });
    assert.match(a, /Style: Cap,Noto Sans Devanagari/);
    assert.match(a, /,Hook,.*Ek vachan jo itihaas badal gaya/);
    assert.match(a, /,End,.*Made with Shubix · Follow for Part 2/);
    assert.match(a, /,Brand,.*Free on shubix\.in/);
    assert.match(a, /,Sub,.*शांतनु/);   // the story's subtitles, the sentence as said
    assert.doesNotMatch(a, /,Sub,.*Shubix को फॉलो/);   // the ending is a card, not a caption
    const b = assOf(tl, { brandLine: "Free on shubix.in", handle: "@shubix_studio", cta: ["Like", "Share", "Follow"] });
    for (const x of ["FOLLOW", "@shubix_studio", ",Label,"]) assert.ok(b.includes(x), x);   // the FOLLOW pop-up and Like · Share · Follow
  });
});
