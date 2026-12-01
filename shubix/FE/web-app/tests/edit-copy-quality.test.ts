import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** mediabunny's `new Quality(n)` takes a quality LEVEL, not a bitrate: `new Quality(15_000_000)` asked Android's encoder
 * for an impossible quality, it refused (no_encodable_target_codec), the edit copy fell back to recording the player live,
 * and on an S24 with iPhone 4K HDR 60 fps clips the Reel froze 4-5 frames and jumped (2026-12-01). A bitrate goes in
 * `{ bitrate }`. */
describe("edit copies are asked for a bitrate, not a quality level", () => {
  for (const f of ["lib/previewProxy.ts", "lib/shrinkVideo.ts"]) {
    it(f, () => {
      const src = fs.readFileSync(path.join(import.meta.dirname, "..", f), "utf8");
      const uses = [...src.matchAll(/new mb\.Quality\(([^)]*)\)/g)].map((m) => m[1].trim());
      expect(uses.length).toBeGreaterThan(0);
      for (const u of uses) expect(u).toMatch(/^\{\s*bitrate:/);
    });
  }
});
