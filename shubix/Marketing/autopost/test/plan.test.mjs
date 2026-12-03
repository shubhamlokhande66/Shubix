import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { addPlanned } from "../src/run.mjs";
import { lengthOf } from "../src/words.mjs";

const item = { id: "a1b2c3d4", day: "2026-12-02", time: "13:00", postAt: Date.parse("2026-12-02T07:30:00Z"), kind: "series", lang: "hindi", idea: "Mahabharat: the next part", hook: "Ek vachan", topic: "", seconds: 120, why: "series day" };

describe("the month plan in the box", () => {
  it("makes one job per planned video, once, with the plan's idea, length and time", () => {
    const st = { jobs: [], posts: [] };
    const j = addPlanned(st, item);
    assert.equal(j.jobId, "2026-12-02-a1b2c3d4"); assert.equal(j.status, "planned"); assert.equal(j.postAt, item.postAt);
    assert.equal(j.plan.kind, "series"); assert.equal(j.plan.idea, item.idea); assert.equal(j.plan.seconds, 120); assert.equal(j.plan.fromPlan, true);
    assert.equal(addPlanned(st, item), null); assert.equal(st.jobs.length, 1);
  });
  it("a day with the owner's own script takes it to the story maker; a day without has none", () => {
    const st = { jobs: [], posts: [] };
    assert.equal(addPlanned(st, { ...item, script: "Arjun ne kaha: main ladunga." }).plan.script, "Arjun ne kaha: main ladunga.");
    assert.ok(!("script" in addPlanned({ jobs: [], posts: [] }, item).plan));
  });
  it("a day made as a preview (Admin → Make it now to see) is that day's video; a failed one is planned again", () => {
    const st = { jobs: [{ jobId: "2026-12-02-a1b2c3d4", status: "waiting", videoUrl: "https://x/v.mp4", plan: { preview: true } }], posts: [] };
    assert.equal(addPlanned(st, item), null); assert.equal(st.jobs[0].status, "waiting");
    st.jobs[0].status = "failed";
    assert.equal(addPlanned(st, item).status, "planned"); assert.equal(st.jobs.length, 1);
  });
  it("the plan's length in seconds is the video's length (a Reel up to a minute, a story longer)", () => {
    assert.equal(lengthOf(55), 55); assert.equal(lengthOf(180), 180);
    const n = lengthOf("36-60s", () => 0.5); assert.ok(n >= 36 && n <= 60);
  });
});
