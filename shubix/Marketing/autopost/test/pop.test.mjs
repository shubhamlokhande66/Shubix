import test from "node:test";
import assert from "node:assert/strict";
import { popEvents, lookCaptions } from "../src/overlay.mjs";

test("pop captions: one or two words at a time, a key word boxed, bouncing in", () => {
  const ev = popEvents("ये कॉपी नहीं Art hai 10 marks", 0, 3, { keywords: ["Art"] });
  assert.ok(ev.length >= 3);
  assert.ok(ev.every((e) => e.split("}").pop().trim().split(" ").length <= 2));
  assert.ok(ev.some((e) => e.includes(",PopBox,") && e.includes("Art")));
  assert.ok(ev.every((e) => e.includes("\\t(0,90,")));
  assert.ok(lookCaptions("hello there friend", 0, 2, { captions: "pop", key: "FFD60A" })[0].includes(",Pop"));
});
