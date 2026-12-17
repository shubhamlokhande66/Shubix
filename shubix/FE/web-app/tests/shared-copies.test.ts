import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** The Android app has its own copy of the shared packages (FE/mobile-app/shared). A fix in one copy that misses the
 * other gives the website and the app different behaviour, so every file the two have in common must be the same text.
 * The files in DIFFERENT are the ones that already differed on 2026-11-14 (a few lines each; some are the app's own
 * additions). They are not checked, but the list may only shrink: a file made alike again must leave it, and a new
 * difference is never added here without a reason next to it. */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.."), web = path.join(root, "Shared"), phone = path.join(root, "FE/mobile-app/shared");
const PACKAGES = ["core", "validations", "types", "utils"];   // (video-engine: no copy since 2026-12-17, see below)
const DIFFERENT = [
  "core/src/lib/features-list.ts", "core/src/lib/nav.ts", "core/src/lib/plan-locks.ts",
  "core/src/lib/shaders.ts",       // the app adds BEAUTY_FRAG (skin smoothing as one pass)
  "validations/src/editor.ts", "types/src/index.ts",
];
/** what the Reel itself is made by: these may never be in DIFFERENT */
const ENGINE = ["video-engine/src/index.ts", "video-engine/src/review.ts", "video-engine/src/budget.ts", "video-engine/src/shotWords.ts", "video-engine/src/pop.ts", "video-engine/src/finish.ts", "video-engine/src/clear.ts", "video-engine/src/exportCheck.ts", "video-engine/src/colorMatch.ts", "video-engine/src/retakes.ts", "video-engine/src/lookFit.ts", "video-engine/src/story.ts", "video-engine/src/clipAdvice.ts", "video-engine/src/shotFlow.ts", "video-engine/src/reactions.ts", "video-engine/src/instaCard.ts", "video-engine/src/reelPure.ts", "video-engine/src/reelBrain.ts", "video-engine/src/editBrain.ts", "video-engine/src/coreBrain.ts", "video-engine/src/partsBrain.ts", "video-engine/src/dub.ts", "core/src/engine/studio/song.ts"];

function filesOf(dir: string, base = dir): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? filesOf(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name)).split(path.sep).join("/")]);
}
const text = (file: string) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");
const inBoth = PACKAGES.flatMap((p) => filesOf(path.join(web, p, "src")).map((f) => `${p}/src/${f}`)).filter((f) => fs.existsSync(path.join(phone, f))).sort();
const alike = (f: string) => text(path.join(web, f)) === text(path.join(phone, f));

describe("the shared files the website and the Android app both have", () => {
  it("are the same text in both copies", () => {
    expect(inBoth.filter((f) => !DIFFERENT.includes(f) && !alike(f))).toEqual([]);
  });
  it("the list of files that differ only shrinks", () => {
    expect(DIFFERENT.filter((f) => !inBoth.includes(f) || alike(f))).toEqual([]);
  });
  it("the files a Reel is made by are ONE copy: the app links Shared/video-engine, it keeps no copy of its own", () => {
    // 2026-12-17: FE/mobile-app/package.json "@mobile/video-engine": "link:../../Shared/video-engine" (the brains, the
    // review, the dub: every file below); a copy back in FE/mobile-app/shared would drift again
    expect(fs.existsSync(path.join(phone, "video-engine"))).toBe(false);
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "FE/mobile-app/package.json"), "utf8"));
    expect(pkg.dependencies["@mobile/video-engine"]).toBe("link:../../Shared/video-engine");
    expect(ENGINE.filter((f) => !fs.existsSync(path.join(web, f)) || DIFFERENT.includes(f))).toEqual([]);
    expect(inBoth.length).toBeGreaterThan(20);
  });
});

/** AI dub's pure parts: the website's components/studio/dub.ts, copied into the Android engine (engine/brain/dub.ts)
 * so both dub a talk alike */
describe("the AI dub's parts the website and the Android app both have", () => {
  it("are the same text in both copies", () => {
    // ONE copy since 2026-12-17: Shared/video-engine/src/dub.ts (in the ENGINE list above); both apps only pass it on
    for (const f of ["FE/mobile-app/engine/brain/dub.ts", "FE/web-app/components/studio/dub.ts"]) { const t = text(path.join(root, f)); expect(t).toContain("export { DUB_LANGS, DUB_MAX_SECONDS, dubSegments, stretch, resample, placeDub, activity } from '@"); expect(t).not.toMatch(/function /); }
  });
});
