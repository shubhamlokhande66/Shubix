import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { assOf, captionPieces, cutawayTimes, linesOf } from "../src/story.mjs";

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
  it("ends every Autopost video saying it was made on Shubix, in the video's language", () => {
    const l = linesOf(script, "marathi");
    assert.equal(l.length, 5); assert.ok(!l[3].end); assert.ok(l[4].end);
    assert.match(l[4].say, /शुबिक्स/); assert.match(l[4].say, /आजच बनवा/); assert.match(l[4].screen, /shubix\.in/);
    assert.match(linesOf(script, "hinglish")[4].say, /आज ही बनाइए/);
  });
  it("shows a cutaway when its word is said: a clock on ghante, a lion on sher", () => {
    const c = cutawayTimes("वो रोज़ आठ घंटे पढ़ता था, जैसे जंगल में शेर शिकार करता है", [{ word: "घंटे", visual: "clock" }, { word: "शेर", visual: "lion" }], 6);
    assert.equal(c.length, 2); assert.ok(c[0].at >= 0.8 && c[0].at < 1.5); assert.ok(c[1].at > 3 && c[1].at <= 5.1);
    assert.equal(cutawayTimes("छोटी लाइन", [{ word: "लाइन", visual: "x" }], 1.2).length, 0);   // too short for one
  });
  it("cuts a line into caption pieces that fill its time in order", () => {
    const p = captionPieces("एक दो तीन चार पांच छह सात", 2, 3);
    assert.equal(p.length, 2); assert.equal(p[0].from, 2); assert.ok(Math.abs(p[1].to - 5) < 1e-9); assert.ok(p[0].to <= p[1].from + 1e-9);
  });
  it("writes captions, the hook card and the Shubix end card", () => {
    let t = 0; const tl = linesOf(script).map((l) => { const o = { ...l, start: t, dur: 2.5 }; t += 2.5; return o; });
    const a = assOf(tl, { brandLine: "Free on shubix.in" });
    assert.match(a, /Style: Cap,Noto Sans Devanagari/);
    assert.match(a, /,HookBig,.*Ek vachan jo itihaas badal gaya/);
    assert.match(a, /,End,.*Made with Shubix\\NFollow for Part 2/);   // two lines, never a "·" starting the second
    assert.match(a, /,Brand,.*Free on shubix\.in/);
    assert.match(a, /,Sub,.*शांतनु/);   // the story's subtitles, the sentence as said
    assert.doesNotMatch(a, /,Sub,.*Shubix को फॉलो/);   // the ending is a card, not a caption
    const b = assOf(tl, { brandLine: "Free on shubix.in", handle: "@shubix_studio", cta: ["Like", "Share", "Follow"] });
    for (const x of ["FOLLOW", "@shubix_studio", ",Label,"]) assert.ok(b.includes(x), x);   // the FOLLOW pop-up and Like · Share · Follow
  });
});

import { moveOf, fxGraph, GRADES } from "../src/story.mjs";
describe("a still picture brought to life (free)", () => {
  it("each camera move pans, tilts, zooms or shakes; an unknown one pushes in", () => {
    assert.match(moveOf("pan-right", 91).x, /iw-iw\/zoom/); assert.match(moveOf("tilt-up", 91).y, /ih-ih\/zoom/);
    assert.match(moveOf("shake", 91).x, /sin/); assert.equal(moveOf("whatever", 91).z, "1+0.18*on/90");
  });
  it("an effect is a layer blended over the picture; none leaves it as it is", () => {
    for (const fx of ["snow", "embers", "dust", "rain", "mist", "glow"]) assert.match(fxGraph(fx, 3), /blend=all_mode=screen.*\[v\]$/, fx);
    assert.equal(fxGraph("none", 3), "[b]null[v]"); assert.ok(GRADES["warm-gold"]);
  });
});
