import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** What the website's engine does that the Android brain must do alike (found missing on Android, 2026-11-29). */
const read = (f: string) => fs.readFileSync(path.resolve(__dirname, f), "utf8").replace(/\r\n/g, "\n");
// the website's engine: engine.ts and the shared brain it runs (one copy with the app since 2026-12-17)
const web = ["../components/studio/engine.ts", "../../../Shared/video-engine/src/reelPure.ts", "../../../Shared/video-engine/src/reelBrain.ts", "../../../Shared/video-engine/src/editBrain.ts", "../../../Shared/video-engine/src/coreBrain.ts", "../../../Shared/video-engine/src/partsBrain.ts"].map(read).join("\n");
const B = "../../mobile-app/engine/brain/";
const edit = read("../../../Shared/video-engine/src/editBrain.ts"), reel = read("../../../Shared/video-engine/src/reelBrain.ts")   /* making the Reel: one copy for both since 2026-12-17 */, chat = read("../../../Shared/video-engine/src/partsBrain.ts") + "\n" + read(B + "chat.ts")   /* the other parts: one shared copy since 2026-12-17 */, core = read("../../../Shared/video-engine/src/coreBrain.ts") + "\n" + read(B + "core.ts")   /* the core: one shared copy since 2026-12-17, the app's own parts in core.ts */, ai = read("../../../Shared/video-engine/src/partsBrain.ts") + "\n" + read(B + "ai.ts");
const native = read("../../mobile-app/lib/nativeEngine.ts");
const flat = (s: string) => s.replace(/\b(ES|EH|S)\./g, "");   // (S.: an app part asking its shared rules)

describe("Android does what the website does", () => {
  it("Natural edit: family, festival and travel clips as filmed, one shot per phrase", () => {
    for (const line of [
      "const LIFE_TAGS = /travel|wedding|devot|temple|prayer|festival|diwali|holi|ganpati|puja|family|home|house|food|nature|landscape|baby|kid|child|garden|decor|rangoli|light/;",
      "return life > 0 || (faces/n >= 0.3 && period >= 0.6) || period >= 0.66;",
      "const keep = !last || (part && since >= 2.4) || since >= want - 0.1 || s.end - last.start > 8.5;",
    ]) { expect(flat(web)).toContain(line); expect(flat(edit)).toContain(line); }
    expect(flat(edit)).toContain("|| (!ai && naturalFootage()) ||");
    // clips shorter than the Reel play slowed to fill it: never "as filmed" (QA 2026-11-29: it ran a 4 s clip past its end)
    const short = "if(buf && sources.reduce((a, s) => a + (s.removed ? 0 : s.dur || 0), 0) < buf.duration) return false;";
    expect(flat(web)).toContain(short); expect(flat(edit)).toContain(short);
    expect(flat(reel)).toContain("if(!e.fxByDir){ e.efx = 'none'; e.why = 'natural: the clip as filmed'; }");
    expect(flat(reel)).toContain("if(!natural) motionMatch();");
  });
  it("Copy a Reel picks moments that move like the reference's", () => {
    const line = "if(rm && rm.mo !== undefined){ sc += 1.4*(1 - Math.min(1, 1.6*Math.abs(m - rm.mo))) - 0.7;";
    expect(web).toContain(line); expect(edit).toContain(line);
  });
  it("Ask Shubix says nothing changed, and uses no credits, when the plan is the Reel as it is", () => {
    const same = "const CHAT_SAME = 'Sorry, I didn\\'t get that, or your Reel is already that way. Tell me how it should feel, for example \"faster cuts\" or \"more of the beach\". No credit was used for this.';";
    expect(web).toContain(same); expect(chat).toContain(same);
    expect(flat(chat)).toContain("if(res.chat && res.chat.unchanged){ chatAnswer(CHAT_SAME); return; }");
    expect(flat(chat)).toContain("chatAsk = { n, id, text, current: ready ? chatCurrent() : null };");
    expect(flat(core)).toContain("...(chatAsk.current && chatAsk.current.length ? { current: chatAsk.current } : {})");
    expect(flat(core)).toContain("if(chatWaiting && chatSame){ chatSame = false;");
    expect(flat(ai)).toContain("chatSame = !!(res.chat && res.chat.unchanged);");
  });
  it("a late answer about an earlier song, or an earlier logo run, changes nothing", () => {
    expect(flat(ai)).toContain("if(songHeard === key) songFeel = feel;");
    expect(flat(core)).toContain("if(editGen !== gen || run !== brandBusy) return;");
  });
  it("Copy a Reel's colour look is measured at the reference's own moments", () => {
    expect(flat(web)).toContain("if(!edit.length || !R || !R.lookAt || R.lookAt.length < 3) return null;");
    // the moments chosen by the brain's own copyLookPoints (one copy since 2026-12-18), not a copy of it
    expect(native).toContain(".brain.copyLookPoints(R)");
    expect(native).toContain("[srcPos(e, local(e))]");
    // each moment against its own frame, the shared lookStep: what the moments agree on, not their average (2026-11-30)
    expect(flat(web)).toContain("Object.assign(G, lookStep(Os ? pts.map(p => p.look) : [T], Os || [O], G, k, pass === 0));");
    expect(native).toContain("V.GRADES.copy = lookStep(paired ? targets : [T], paired ? looks : [O],");
  });
});
