import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** Two engines make the Reel: the website's (components/studio/engine.ts) and the Android app's brain
 * (FE/mobile-app/engine/brain/*.ts), which is the same logic with `ES.` / `EH.` before its names. The parts named here
 * decide which moment of which clip each shot shows, so they must be the same code: a change made in one and not the
 * other gives the website and the app different Reels from the same clips and song ("In my order" had drifted this
 * way before this test). Comments and spacing may differ; the code may not. */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
// (Windows checkouts have CRLF line ends: without this, no function was found and both sides were "" - always alike)
const read = (f: string) => fs.readFileSync(f, "utf8").replace(/\r\n/g, "\n");
const web = read(path.join(root, "FE/web-app/components/studio/engine.ts"));
const brain = (f: string) => read(path.join(root, "FE/mobile-app/engine/brain", f));
const norm = (t: string) => t.replace(/\/\/.*$/gm, "").replace(/\bexport /g, "").replace(/\bE[SH]\./g, "").replace(/\s+/g, " ").trim();
/** a function's text: from its first line to the first line that is only "}" */
const fn = (text: string, head: string) => { const i = text.indexOf(head); if (i < 0) return "(not found: " + head + ")"; const j = text.indexOf("\n}\n", i); return text.slice(i, j + 2); };
const part = (text: string, from: string, to: string) => { const i = text.indexOf(from), j = text.indexOf(to, i); return i < 0 || j < 0 ? "(not found: " + from + ")" : text.slice(i, j); };

describe("the website's engine and the Android app's brain pick the same moments", () => {
  const alike: [string, string, string][] = [
    ["In my order: which clip each shot shows", "function seqSlots(n){", "edit.ts"],
    ["In my order: the moment of the clip", "function seqPick(seq, res, gmax){", "edit.ts"],
    ["In my order: the teaser that opens the Reel", "function teaserOpen(seq, res, gmax){", "edit.ts"],
    ["each shot's part in the story", "function storyRole(i){", "edit.ts"],
    ["shot flow: a moment's look", "function flowLook(src, a, b, st, m){", "edit.ts"],
    ["shot flow: the looks of the shots beside it", "function flowNear(i, res, gmax){", "edit.ts"],
    ["cuts too close together", "function noFlashCuts(", "edit.ts"],
    ["the pace of creators' beat Reels", "function paceWell(p){", "edit.ts"],
    // a Talking Reel: where its pauses are cut and its long takes split (2026-11-27: the app made none before)
    ["Talking Reel: the speech parts of a clip", "function speechParts(v, dur, pace){", "talk.ts"],
  ];
  for (const [what, head, file] of alike) {
    it(what, () => { expect(norm(fn(brain(file), head.replace("function ", "function "))) === norm(fn(web, head))).toBe(true); });
  }
  // Making the Reel (makeEditNow: In my order fitted to the clips, the drops, the last clip; Mix all clips: the picker, the
  // takes and the repairs; the story's edit; the review) is ONE copy since 2026-12-17: Shared/video-engine/src/reelBrain.ts.
  // (2026-12-17 before it: Android had lost "|| fitOn()" and slowed 3 clips to 0.34x; both let a clip's shots each have the
  // whole clip, and moved the drop a beat early.) Neither engine may grow its own copy again.
  it("making the Reel: one shared copy, none of its own in either engine", () => {
    const shared = read(path.join(root, "Shared/video-engine/src/reelBrain.ts"));
    for (const k of ["    const footAll = ", "  const pick = (i, allowNeighbour", "function landTransitions(list){", "const at = (j) => j ? (sc[j-1].b + sc[j].a)/2 : 0;", "ES.fitClips !== false"]) {
      expect([k, shared.includes(k)]).toEqual([k, true]);
      expect([k, web.includes(k)]).toEqual([k, false]);
      for (const f of fs.readdirSync(path.join(root, "FE/mobile-app/engine/brain")).filter((x) => x.endsWith(".ts"))) expect([f, k, brain(f).includes(k)]).toEqual([f, k, false]);
    }
    for (const n of ["landTransitions", "reviewOf", "colourMatch", "tasteFx", "motionMatch"]) expect([n, new RegExp(`^function ${n}\\(`, "m").test(web)]).toEqual([n, false]);
    // the website's bridge: the brain made once, "as long as my clips" read from the box, the three ways in
    expect(web).toContain("return (reelBrainMade = createReelBrain(ES, EH, { repace, TR_DUR }));");
    expect(web).toContain("get fitClips(){ return fitOn(); }");
    for (const n of ["makeEditNow", "editReview", "storyEdit"]) expect(web).toContain(`function ${n}(){ return reelBrain().${n}(); }`);
    expect(brain("reel.ts")).toContain("return createSharedReelBrain(ES, EH, { repace, TR_DUR });");
  });
  // The pure helpers (a moment's reading, black parts, AI's look, cuts on the beat, the split of a long take, speeds...) are
  // ONE copy since 2026-12-17: Shared/video-engine/src/reelPure.ts, used by both (shared-copies.test keeps the app's copy
  // the same text). Neither engine may grow its own copy again: that is how the two drifted.
  it("the pure helpers: one shared copy, none of their own in either engine", () => {
    const shared = read(path.join(root, "Shared/video-engine/src/reelPure.ts"));
    const names = [...shared.matchAll(/^export (?:async )?(?:function (\w+)|const (\w+) =)/gm)].map((m) => m[1] || m[2]);
    expect(names).toEqual(expect.arrayContaining(["windowStats", "statsIndex", "blackPart", "blackEnds", "aiBonus", "seqBeatCuts", "seqFoot", "splitPoint", "findScenes"]));
    const own = (text: string) => names.filter((n) => new RegExp(`^[ \\t]*(export )?(async )?(function ${n}\\(|const ${n} = )`, "m").test(text));
    expect(own(web)).toEqual([]);
    for (const f of fs.readdirSync(path.join(root, "FE/mobile-app/engine/brain")).filter((x) => x.endsWith(".ts"))) expect([f, own(brain(f))]).toEqual([f, []]);
    expect(web).toMatch(/from '@shubix\/video-engine';   \/\/ the Reel brain's pure helpers/);
    expect(brain("pure.ts")).toContain('from "@mobile/video-engine"');
  });
});
