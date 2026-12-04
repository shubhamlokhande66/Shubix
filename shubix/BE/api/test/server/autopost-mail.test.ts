import { describe, expect, it } from "vitest";
import { autopostNotes } from "../../src/server/autopostMail";

/** Autopost's emails to the admins: a video ready, not made, posted or not (read from what a run writes) */
const job = (o: Record<string, unknown> = {}) => ({ jobId: "2026-12-03-abc", status: "planned", postAt: Date.parse("2026-12-03T13:30:00Z"), title: "Shubix tip", ...o });

describe("autopost emails", () => {
  it("tells when a video is ready and that it posts by itself", () => {
    const n = autopostNotes({ jobs: [job()], posts: [] }, { jobs: [job({ status: "approved", videoUrl: "https://x/v.mp4", madeAt: 1 })], posts: [] });
    expect(n).toHaveLength(1);
    expect(n[0].subject).toContain("video ready");
    expect(n[0].line).toContain("posted by itself");
  });
  it("tells again when a rejected video is made anew", () => {
    const n = autopostNotes({ jobs: [job({ status: "remake", videoUrl: "https://x/v.mp4", madeAt: 1 })], posts: [] }, { jobs: [job({ status: "approved", videoUrl: "https://x/v2.mp4", madeAt: 2 })], posts: [] });
    expect(n[0].subject).toContain("video ready");
  });
  it("tells whether each platform posted", () => {
    const made = job({ status: "approved", videoUrl: "https://x/v.mp4", madeAt: 1 });
    const n = autopostNotes({ jobs: [made], posts: [] }, { jobs: [{ ...made, status: "posted" }], posts: [
      { jobId: made.jobId, platform: "instagram", remoteId: "1", at: 1 }, { jobId: made.jobId, platform: "youtube", at: 1, error: "quota" }] });
    expect(n).toHaveLength(1);
    expect(n[0].subject).toContain("posted on some platforms");
    expect(n[0].rows).toEqual(["Instagram: posted", "YouTube: failed (quota)"]);
  });
  it("tells all posted, and nothing for a write that changes nothing", () => {
    const made = job({ status: "posted", videoUrl: "https://x/v.mp4", madeAt: 1 }), p = { jobId: made.jobId, platform: "facebook", remoteId: "9", at: 1 };
    expect(autopostNotes({ jobs: [{ ...made, status: "approved" }], posts: [] }, { jobs: [made], posts: [p] })[0].subject).toBe('Autopost: posted, "Shubix tip"');
    expect(autopostNotes({ jobs: [made], posts: [p] }, { jobs: [made], posts: [p] })).toEqual([]);
  });
  it("tells when a video could not be made", () => {
    expect(autopostNotes({ jobs: [job()], posts: [] }, { jobs: [job({ status: "failed", error: "x" })], posts: [] })[0].subject).toContain("could not be made");
  });
});
