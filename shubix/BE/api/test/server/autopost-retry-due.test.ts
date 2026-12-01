// @vitest-environment node
import { describe, expect, it } from "vitest";
import { retryDue } from "../../src/server/autopostRunner";

/** A platform that failed makes a publish run due (the box runs publish only when the API says so: before, Facebook
 * posted + Instagram failed was never tried again). */
describe("Autopost retry due", () => {
  const DAY = 86_400_000, now = 10 * DAY, j = { jobId: "a", status: "posted", postAt: now - 3600_000 };
  const fb = { jobId: "a", platform: "facebook", remoteId: "F" }, ig = { jobId: "a", platform: "instagram", error: "x" };
  it("a failed platform within the day, fewer than 3 tries", () => {
    expect(retryDue(j, [fb, ig], now)).toBe(true);
    expect(retryDue(j, [fb, ig, ig, ig], now)).toBe(false);
    expect(retryDue({ ...j, postAt: now - DAY - 1 }, [fb, ig], now)).toBe(false);
  });
  it("not when every platform posted, nor for a video not posted yet", () => {
    expect(retryDue(j, [fb, ig, { jobId: "a", platform: "instagram", remoteId: "I" }], now)).toBe(false);
    expect(retryDue({ ...j, status: "approved" }, [fb, ig], now)).toBe(false);
  });
  it("Post again (retryNow): past the day and the 3 tries", () => {
    expect(retryDue({ ...j, postAt: now - 5 * DAY, retryNow: 1 }, [fb, ig, ig, ig], now)).toBe(true);
  });
});
