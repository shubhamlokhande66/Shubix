import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { captionEvents, endEvents, followAt, followEvents, groups, overlayAss, wordTimes } from "../src/overlay.mjs";
import { demoSteps, DEMO_KEYS } from "../src/words.mjs";

describe("talking captions, FOLLOW and the end", () => {
  it("words are timed by their letters and fill the line", () => {
    const w = wordTimes("ek do teen", 1, 3);
    assert.equal(w.length, 3); assert.equal(w[0].from, 1); assert.ok(Math.abs(w[2].to - 4) < 1e-9);
  });
  it("up to 3 words a group, a new one after a full stop", () => {
    const g = groups(wordTimes("Song daalo. Shubix khud har beat dhoondta hai", 0, 4));
    assert.deepEqual(g.map((x) => x.map((y) => y.w).join(" ")), ["Song daalo.", "Shubix khud har", "beat dhoondta hai"]);
  });
  it("one event per word, the word said in yellow; Devanagari in its own font", () => {
    const ev = captionEvents("गाना चुनो अभी", 0, 3);
    assert.equal(ev.length, 3); assert.match(ev[1], /\\c&H000AD6FF&\\fscx112\\fscy112}चुनो/); assert.match(ev[0], /Noto Sans Devanagari/);
  });
  it("FOLLOW just before the best moment, else 40% in; none on a short video", () => {
    assert.equal(followAt(30, 20), 17.4); assert.equal(followAt(20), 8); assert.equal(followAt(8), null);
    assert.equal(followEvents(5, "@shubix_studio").length, 3);
  });
  it("the end says Like, Share, Follow, the handle and the free line, in the last 3 s", () => {
    const ev = endEvents(20, { handle: "@shubix_studio", cta: ["Like karo", "Share karo", "Follow karo"] }).join("\n");
    for (const s of ["Like karo", "Share karo", "Follow karo", "@shubix_studio", "Free on shubix.in", "0:00:17.00"]) assert.ok(ev.includes(s), s);
  });
  it("the whole file holds every part", () => {
    const a = overlayAss({ len: 20, lines: [{ text: "Ye dekho", start: 0.25, dur: 1.5 }], follow: 8, handle: "@h", steps: [{ start: 3, dur: 2, label: "Song daalo", tap: { x: 500, y: 900 } }] });
    for (const s of ["Style: Talk", "FOLLOW", "STEP 1", "Song daalo", "@h"]) assert.ok(a.includes(s), s);
  });
});

describe("app demo steps", () => {
  it("six, in the studio's order; the AI's words over the defaults", () => {
    const s = demoSteps("hinglish", [{ label: "Kholo", say: "खोलो" }]);
    assert.deepEqual(s.map((x) => x.key), DEMO_KEYS);
    assert.equal(s[0].label, "Kholo"); assert.equal(s[1].label, "Song daalo");
  });
});
