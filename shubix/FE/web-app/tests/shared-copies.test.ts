import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/** What the website and the Android app share is ONE copy each, in Shared/. The app used to keep its own copies in
 * FE/mobile-app/shared and they drifted; since 2026-12-19 it links every one of them. Nothing may be copied back. */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.."), web = path.join(root, "Shared"), phone = path.join(root, "FE/mobile-app/shared");
const PACKAGES = ["core", "validations", "types", "utils", "video-engine", "ui-core"];
/** what the Reel itself is made by */
const ENGINE = ["video-engine/src/index.ts", "video-engine/src/review.ts", "video-engine/src/budget.ts", "video-engine/src/shotWords.ts", "video-engine/src/pop.ts", "video-engine/src/finish.ts", "video-engine/src/clear.ts", "video-engine/src/exportCheck.ts", "video-engine/src/colorMatch.ts", "video-engine/src/retakes.ts", "video-engine/src/lookFit.ts", "video-engine/src/story.ts", "video-engine/src/clipAdvice.ts", "video-engine/src/shotFlow.ts", "video-engine/src/reactions.ts", "video-engine/src/instaCard.ts", "video-engine/src/reelPure.ts", "video-engine/src/reelBrain.ts", "video-engine/src/editBrain.ts", "video-engine/src/coreBrain.ts", "video-engine/src/partsBrain.ts", "video-engine/src/dub.ts", "video-engine/src/soundmap.ts", "core/src/lib/visual-intent.ts", "core/src/engine/studio/song.ts"];
const text = (file: string) => fs.readFileSync(file, "utf8").replace(/\r\n/g, "\n");

describe("the shared packages", () => {
  it("are linked by the app, which keeps no copy of its own", () => {
    const pkg = JSON.parse(text(path.join(root, "FE/mobile-app/package.json")));
    for (const p of PACKAGES) {
      expect(fs.existsSync(path.join(phone, p, "src")), p).toBe(false);
      expect(pkg.dependencies[`@mobile/${p}`]).toBe(`link:../../Shared/${p}`);
    }
  });
  it("hold every file a Reel is made by", () => {
    expect(ENGINE.filter((f) => !fs.existsSync(path.join(web, f)))).toEqual([]);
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
