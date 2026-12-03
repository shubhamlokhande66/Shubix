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

/** the AI's own card designs (the owner, 2026-12-03: "AI decide karega kaha pe check box, konse shape, fix code mat rakhana") */
import { partsEvents, partPops, normPart, PART_KINDS, themeOf, unlap, contrast } from "../src/motion.mjs";
import { screenParts, motionTheme } from "../src/story.mjs";
describe("designed motion cards", () => {
  const t = (x) => { const [h, m, sec] = x.split(":"); return +h * 3600 + +m * 60 + +sec; };
  it("draws every kind of part inside the card's time and the screen", () => {
    for (const kind of PART_KINDS) {
      const ev = partsEvents([{ kind, text: kind === "number" ? "250" : "Save it", x: 50, y: 50, w: 60, h: 10, size: 120, enter: kind === "number" ? "count" : "pop", at: 200 }], 1, 3.5);
      assert.ok(ev.length >= 1, kind);
      assert.ok(ev.every((e) => { const [, a, b] = e.split(","); return t(a) >= 1 - 1e-6 && t(b) <= 3.5 + 1e-6; }), kind);
    }
    const p = normPart({ kind: "nope", x: -40, y: 140, size: 9999 });
    assert.equal(p.kind, "text"); assert.equal(p.x, 4); assert.equal(p.y, 88); assert.equal(p.size, 320);
  });
  it("ticks a checkbox when asked, pops on it, and a part can leave early", () => {
    const ev = partsEvents([{ kind: "checkbox", text: "Drink water", x: 20, y: 40, align: "left", at: 100, tick: 900 }], 0, 3);
    assert.ok(ev.some((e) => e.includes("\\t(900,")));
    assert.deepEqual(partPops([{ kind: "checkbox", at: 100, tick: 900 }, { kind: "pill", text: "A", at: 300 }]), [0.9, 0.3]);
    const gone = partsEvents([{ kind: "text", text: "Wait", x: 50, y: 50, at: 0, until: 1200 }], 2, 5);
    assert.ok(gone.every((e) => e.split(",")[2] === "0:00:03.20"));
  });
  it("uses the AI's own palette, else a named theme", () => {
    const own = themeOf({ name: "violet", bg: ["101010", "202020"], accent: "ff3366", soft: "zzzzzz", background: "solid", pattern: "grid" });
    assert.deepEqual(own.c, ["0x101010", "0x202020", "0x101010"]); assert.equal(own.accent, "FF3366"); assert.equal(own.soft, THEMES.violet.soft); assert.equal(own.pattern, "grid");
    assert.equal(themeOf("ocean").accent, THEMES.ocean.accent);
    assert.equal(motionTheme({ theme: "gold" }), "gold"); assert.equal(motionTheme({ theme: "gold", palette: { bg: ["111111"] } }).name, "gold");
    assert.ok(decorEvents([], 10, { theme: own, decor: ["progress"] }).length === 19);   // the grid and the progress bar only
    assert.equal(decorEvents([{ start: 0, dur: 2 }], 10, { decor: [] }).length, 0);
  });
  it("a before/after card shows its main line and its follow-up; an end line never starts with a dot", () => {
    const ev = cardEvents({ layout: "split", top: "Cosmic fact", main: "No immediate danger", bottom: "to Earth", items: ["Slowly", "Not now"] }, 0, 3);
    assert.ok(ev.some((e) => e.endsWith("No immediate danger"))); assert.ok(ev.some((e) => e.endsWith("to Earth")));
    assert.deepEqual(screenParts("Made with Shubix · Follow for more"), ["Made with Shubix", "Follow for more"]);
  });
});

describe("designed cards stay readable", () => {
  it("moves parts with words apart and keeps faint words readable", () => {
    const ps = unlap([{ kind: "checkbox", text: "Tip one", x: 30, y: 60, align: "left" }, { kind: "checkbox", text: "Tip two", x: 30, y: 60, align: "left" }, { kind: "shape", x: 30, y: 60 }]);
    assert.ok(ps[1].y > ps[0].y + 3); assert.equal(ps[2].y, 60);
    assert.ok(contrast("FFFFFF", "2A1060") > 10 && contrast("C4B5FD", "C4B5FD") === 1);
    const ev = partsEvents([{ kind: "text", text: "Faint", colour: "2B1055", x: 50, y: 50 }], 0, 2, { theme: { bg: ["2B1055", "120A33"] } });
    assert.ok(ev[0].includes("\c&H00FFFFFF&"));
  });
});
