// @vitest-environment node
import { describe, expect, it } from "vitest";
import { richBlocks } from "../../../Shared/ui/src/rich";

/** Admin texts (CMS) read as the website's RichText reads them: one rule for the website and the app (Shared/ui rich.tsx) */
describe("rich text blocks", () => {
  it("reads headings, lists and paragraphs, never shows ## or -", () => {
    const b = richBlocks("## How to make a Reel\n- **Add your sound:** a song\n- Add clips\n\nA Beat Reel is cut\nto a song.");
    expect(b).toEqual([
      { kind: "h", text: "How to make a Reel" },
      { kind: "ul", items: ["**Add your sound:** a song", "Add clips"] },
      { kind: "p", text: "A Beat Reel is cut to a song." },
    ]);
  });
  it("is empty for no text", () => { expect(richBlocks("")).toEqual([]); });
});
