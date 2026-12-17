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
    expect(web).toContain("return (reelBrain.made = createReelBrain(ES, EH, { repace, TR_DUR }));");
    expect(web).toContain("get fitClips(){ return fitOn(); }");
    for (const n of ["makeEditNow", "editReview", "storyEdit"]) expect(web).toContain(`function ${n}(){ return reelBrain().${n}(); }`);
    expect(brain("reel.ts")).toContain("return createSharedReelBrain(ES, EH, { repace, TR_DUR });");
  });
  // The edit's core (the song's parts, the picker In my order and in Mix: seqSlots, seqPick, teaserOpen, storyRole, the shot
  // flow, noFlashCuts, paceWell; the camera; Copy a Reel; Talking's speech parts; the undo history) is ONE copy since
  // 2026-12-17: Shared/video-engine/src/editBrain.ts. These parts were compared line by line before; now neither engine
  // may have its own copy of any of them.
  it("the edit's core: one shared copy, none of its own in either engine", () => {
    const shared = read(path.join(root, "Shared/video-engine/src/editBrain.ts"));
    const own = [...shared.matchAll(/^function (\w+)\(|^const (\w+) = (?:\(|\w+ =>|async)/gm)].map((m) => m[1] || m[2]);
    expect(own.length).toBeGreaterThan(100);
    for (const n of ["seqSlots", "seqPick", "teaserOpen", "storyRole", "flowLook", "flowNear", "noFlashCuts", "paceWell", "speechParts", "scoreWindow", "buildPlan", "copyPlan"]) expect(own).toContain(n);
    // the website: only its one-line ways in (editBrain().name), never the code
    const webOwn = own.filter((n) => new RegExp(`^(async )?function ${n}\\((?!\\)\\{ return editBrain\\(\\)\\.)`, "m").test(web) || new RegExp(`^const ${n} = `, "m").test(web));
    expect(webOwn).toEqual([]);
    expect(web).toContain("return (editBrain.made = createEditBrain(ES, EH, { TR_DUR, sfxRecorded, describeCut, soundMap, sectionsOf }));");
    // the app: the brain's parts only pass it on
    for (const f of fs.readdirSync(path.join(root, "FE/mobile-app/engine/brain")).filter((x) => x.endsWith(".ts"))) {
      const b = brain(f); expect([f, own.filter((n) => new RegExp(`^\\s*(async )?function ${n}\\(`, "m").test(b))]).toEqual([f, []]);
    }
    expect(brain("edit.ts")).toContain("return createSharedEditBrain(ES, EH, { TR_DUR, sfxRecorded, describeCut, soundMap, sectionsOf });");
  });
  // The engine's core (reading the song and the clips, Shubix AI's plans and chat, the shot tools, undo, the finishing touches,
  // Copy a Reel's look, drafts) is ONE copy since 2026-12-17: Shared/video-engine/src/coreBrain.ts. What only one app can do
  // (its canvas, cutting a picture, the logo file, its voices, its disk) stays in it and the brain asks through EH.
  it("the engine's core: one shared copy, none of its own in either engine", () => {
    const shared = read(path.join(root, "Shared/video-engine/src/coreBrain.ts"));
    const own = [...shared.matchAll(/^(?:async )?function (\w+)\(|^const (\w+) = (?:\(|\w+ =>|async)/gm)].map((m) => m[1] || m[2]);
    expect(own.length).toBeGreaterThan(90);
    for (const n of ["makeEdit", "autoFinish", "shotTrim", "shotSlip", "histGo", "remixNow", "checkBeatsWithAi", "directorMaybe", "copyLook", "lockedSay", "planCaptions", "capsOut"]) expect(own).toContain(n);
    const NATIVE = ["subjectPop", "photoBoxes", "brandFinish", "keptSweep", "putFile", "ttsMake", "drawCaptions"];
    for (const n of NATIVE) expect(own).not.toContain(n);
    const webOwn = own.filter((n) => new RegExp(`^(async )?function ${n}\\((?!\\)\\{ return coreBrain\\(\\)\\.)`, "m").test(web) || new RegExp(`^const ${n} = `, "m").test(web));
    expect(webOwn).toEqual([]);
    expect(web).toContain("return (coreBrain.made = createCoreBrain(ES, EH, { parseDirectorVisualIntent, TR_DUR, autoHook, safeMessage }));");
    // (host.ts: the app's own calls of the same names, e.g. account() reads the person's plan: not the brain's parts)
    for (const f of fs.readdirSync(path.join(root, "FE/mobile-app/engine/brain")).filter((x) => x.endsWith(".ts") && x !== "host.ts")) {
      const b = brain(f); expect([f, own.filter((n) => new RegExp(`^\\s*(async )?function ${n}\\(`, "m").test(b))]).toEqual([f, []]);
    }
    expect(brain("core.ts")).toContain("const C = createSharedCoreBrain(ES, EH, { parseDirectorVisualIntent, TR_DUR, autoHook, safeMessage });");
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
