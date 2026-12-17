import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const read = (f: string) => fs.readFileSync(path.resolve(__dirname, f), "utf8").replace(/\r\n/g, "\n");
// the website's engine: engine.ts and the shared brain it runs; the app's edit: the shared edit brain (one copy since 2026-12-17)
const web = ["../components/studio/engine.ts", "../../../Shared/video-engine/src/reelPure.ts", "../../../Shared/video-engine/src/reelBrain.ts", "../../../Shared/video-engine/src/editBrain.ts", "../../../Shared/video-engine/src/coreBrain.ts", "../../../Shared/video-engine/src/partsBrain.ts"].map(read).join("\n"), app = read("../../../Shared/video-engine/src/editBrain.ts");

describe("a reopened Reel is the same Reel to the server", () => {
  it("saves its id, Shubix AI choice, plan and Ask Shubix count with the draft", () => {
    expect(web).toContain("reel: reelId ? { id: reelId, yes: aiReel === reelId ? 1 : aiReel === 'no:' + reelId ? -1 : 0, planned: dirPlannedReel === reelId, used: chatUsed } : null");
  });
  it("gets them back on opening; the choice and plan only for a Reel that reached the editor", () => {
    expect(web).toContain("function aiRestoreSaved(a, made){");
    expect(web).toContain("reelId = R.id; chatUsed = Math.max(0, +R.used || 0);");
    expect(web).toContain("if(R.planned) dirPlannedReel = reelId;");
    expect(web).toContain("aiRestoreSaved(st.ai, savedMade && !!(st.edit && st.edit.length));");
  });
});

describe("song parts keep the song's own tempo (website and Android alike)", () => {
  it("extends the intro and ending from nearby beats, not one song-wide average", () => {
    for (const src of [web, app]) {
      expect(src).toContain("const startPeriod = median(beats.slice(1, Math.min(beats.length, 6)).map((t,i)=>t-beats[i]));");
      expect(src).toContain("const p = median(beats.slice(1).map((t,i)=>t-beats[i]));");
      expect(src).not.toContain("const p = (beats[n-1]-beats[0])/(n-1), dur = mono.length/sr;");
    }
  });
});
