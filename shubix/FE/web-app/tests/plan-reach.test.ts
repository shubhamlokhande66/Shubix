// @vitest-environment node
import { describe, expect, it } from "vitest";
import { lockedFor, planReach } from "@shubix/core/lib/plan-locks";

/** What a person may open (Shared/core plan-locks.ts planReach): one rule for the website's locks and the Android app's. */
describe("plan reach", () => {
  it("opens everything while billing is off or not known", () => {
    expect(planReach(null)).toEqual({ open: true, plan: "free" });
    expect(planReach({ enabled: false, billing: false })).toEqual({ open: true, plan: "free" });
  });
  it("is the plan while billing is on; Free when no plan is on", () => {
    expect(planReach({ enabled: true, billing: true, plan: "pro" })).toEqual({ open: false, plan: "pro" });
    expect(planReach({ enabled: false, billing: true, plan: "pro" })).toEqual({ open: false, plan: "free" });
  });
  it("opens everything for the administrator when admins see all", () => {
    expect(planReach({ enabled: true, billing: true, plan: "free" }, true).open).toBe(true);
  });
  it("locks what a higher plan has", () => {
    expect(lockedFor("pro", planReach({ enabled: true, billing: true, plan: "creator" }))).toBe(true);
    expect(lockedFor("creator", planReach({ enabled: true, billing: true, plan: "pro" }))).toBe(false);
  });
});
