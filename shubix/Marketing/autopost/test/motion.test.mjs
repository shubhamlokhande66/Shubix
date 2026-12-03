import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { cardEvents, cardPops, countSteps, decorEvents, fit, ICONS, LAYOUTS, roundRect, THEMES } from "../src/motion.mjs";
import { assOf, linesOf } from "../src/story.mjs";

/** motion-graphics videos: animated text cards instead of pictures (the owner, 2026-12-03: "jaise Canva") */
describe("motion graphics", () => {
  it("draws every layout as cards in the line's time", () => {
    const card = { top: "It has", main: "23", bottom: "Indian languages", items: ["Emotion", "Pause", "Indian Tone"] };
    for (const layout of LAYOUTS) {
      const ev = cardEvents({ ...card, layout }, 2, 4.5);
      assert.ok(ev.length >= 2, layout); assert.ok(ev.every((e) => e.startsWith("Dialogue:")), layout);
      // every part inside the line's time (a counting number shows its steps one after another), the last ones to its end
      const t = (x) => { const [h, m, sec] = x.split(":"); return +h * 3600 + +m * 60 + +sec; };
      assert.ok(ev.every((e) => { const [, a, b] = e.split(","); return t(a) >= 2 - 1e-6 && t(b) <= 4.5 + 1e-6; }), layout);
      assert.ok(ev.some((e) => e.includes(",0:00:04.50,")), layout);
    }
    assert.equal(cardEvents({ layout: "pills", items: ["A", "B", "C"] }, 0, 2).filter((e) => e.includes("MShape")).length, 3);
  });
  it("counts a number up in its own form, pops on each label, draws every icon, has Shubix's colours", () => {
    const st = countSteps("₹1,499"); assert.equal(st[0], "₹0"); assert.equal(st.at(-1), "₹1,499"); assert.ok(st.every((v, k) => k === 0 || Number(v.replace(/\D/g, "")) >= Number(st[k - 1].replace(/\D/g, ""))));
    assert.equal(countSteps("23")?.at(-1), "23"); assert.equal(countSteps("No number"), null); assert.equal(countSteps("1"), null);
    assert.deepEqual(cardPops({ layout: "pills", items: ["a", "b", "c"] }), [0.2, 0.48, 0.76]); assert.deepEqual(cardPops({ layout: "question", main: "Why?" }), []);
    for (const icon of ICONS) assert.ok(cardEvents({ layout: "big", main: "Hi", icon }, 0, 2).length >= 3, icon);
    assert.ok(THEMES.shubix.accent === "D8BD7B");
    const n = cardEvents({ layout: "number", main: "23" }, 0, 3).filter((e) => e.includes("MText"));
    assert.ok(n.length >= 15); assert.ok(n.at(-1).includes("0:00:03.00") && n.at(-1).endsWith("23"));
  });
  it("fits long text smaller and keeps shapes closed", () => {
    assert.ok(fit("INSAAN", 1000, 270) > fit("A much longer line of words", 1000, 270));
    assert.match(roundRect(100, 40, 20), /^m 20 0 .* 20 0$/);
  });
  it("puts the progress bar, lights and a waveform over the whole video, no captions over the cards", () => {
    const script = { hook: { say: "h", screen: "Hook here" }, ending: { say: "e", screen: "Follow" }, scenes: [
      { say: "x", speaker: "narrator", mood: "happy", caption: "CAPTION TEXT", card: { layout: "number", top: "a", main: "23", bottom: "b" } },
      { say: "y", speaker: "narrator", mood: "happy", card: { layout: "big", main: "INSAAN" } }] };
    let t = 0; const tl = linesOf(script, "hindi").map((l) => { const o = { ...l, start: t, dur: 2 }; t += 2; return o; });
    const a = assOf(tl, { handle: "@shubix.studio", motion: { theme: "ocean" } });
    assert.match(a, /Style: MText/); assert.match(a, /INSAAN/); assert.match(a, /Hook here/); assert.ok(!a.includes("CAPTION TEXT"));
    assert.ok(!a.includes(",HookBig,")); assert.match(a, /Made on Shubix/);
    assert.ok(decorEvents(tl, t, {}).length > 20);
  });
});
