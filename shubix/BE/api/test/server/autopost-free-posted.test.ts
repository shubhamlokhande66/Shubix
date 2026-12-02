// @vitest-environment node
import { describe, expect, it } from "vitest";
import { allPosted } from "../../src/server/autopostJobs";

/** A video posted on every platform it goes to has its files deleted (the storage freed); only then. */
describe("Autopost: posted everywhere", () => {
  const j = { jobId: "2026-12-01-ab", status: "posted", postAt: 0 };
  const ok = (platform: string) => ({ jobId: j.jobId, platform, remoteId: "x", at: 0 });
  it("all three posted: yes; one failed or missing: no", () => {
    expect(allPosted(j, [ok("instagram"), ok("facebook"), ok("youtube")])).toBe(true);
    expect(allPosted(j, [ok("instagram"), ok("facebook"), { jobId: j.jobId, platform: "youtube", error: "invalid_grant", at: 0 }])).toBe(false);
    expect(allPosted(j, [ok("instagram"), ok("facebook")])).toBe(false);
  });
  it("a song that may not go to YouTube: Instagram and Facebook are enough", () => {
    expect(allPosted({ ...j, noYoutube: true }, [ok("instagram"), ok("facebook")])).toBe(true);
  });
  it("not before it is posted", () => {
    expect(allPosted({ ...j, status: "approved" }, [ok("instagram"), ok("facebook"), ok("youtube")])).toBe(false);
  });
});
