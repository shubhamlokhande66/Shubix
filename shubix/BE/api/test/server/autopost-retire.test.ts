import { describe, expect, it } from "vitest";
import { isDone, withoutJobs } from "../../src/server/autopostJobs";

/** a posted video goes off the list with its files; its posts and numbers stay, knowing what kind it was (2026-12-03) */
describe("posted videos taken off the list", () => {
  const state = {
    jobs: [
      { jobId: "2026-12-03-a", status: "posted", title: "A story", plan: { kind: "story" } },
      { jobId: "2026-12-03-b", status: "posted", title: "Failed everywhere", plan: { kind: "comedy" } },
      { jobId: "2026-12-04-c", status: "approved", title: "Tomorrow", plan: { kind: "motion" } },
    ],
    posts: [
      { jobId: "2026-12-03-a", platform: "instagram", remoteId: "1", at: 1, score: 1.4 },
      { jobId: "2026-12-03-a", platform: "youtube", error: "not connected", at: 1 },
      { jobId: "2026-12-03-b", platform: "instagram", error: "refused", at: 1 },
    ],
  } as never;
  it("is done once one platform took it, even when another failed", () => {
    const s = state as { jobs: never[]; posts: never[] };
    expect(s.jobs.map((j) => isDone(j, s.posts))).toEqual([true, false, false]);
  });
  it("keeps the posts, each knowing its video's kind and title", () => {
    const out = withoutJobs(state, new Set(["2026-12-03-a"])) as unknown as { jobs: { jobId: string }[]; posts: { kind?: string; title?: string; score?: number }[] };
    expect(out.jobs.map((j) => j.jobId)).toEqual(["2026-12-03-b", "2026-12-04-c"]);
    expect(out.posts).toHaveLength(3);
    expect(out.posts[0]).toMatchObject({ kind: "story", title: "A story", score: 1.4 });
    expect(out.posts[2].kind).toBeUndefined();
  });
});
