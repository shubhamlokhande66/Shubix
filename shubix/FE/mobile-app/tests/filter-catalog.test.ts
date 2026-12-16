import { describe, expect, it } from "vitest";
import { CATALOG_FILTERS, ESSENTIALS, FILTER_CATS, catalogPlan } from "../shared/core/src/lib/filter-catalog";
import { DEFAULT_LOCKS } from "../shared/core/src/lib/plan-locks";

/** The filter library (shared filter-catalog.ts): one list for the website, the Android app and the AI. */
describe("the filter library", () => {
  const ids = [...ESSENTIALS, ...CATALOG_FILTERS.map((f) => f.id)];
  it("has 200+ filters, each id once, each in a known category", () => {
    expect(ids.length).toBeGreaterThanOrEqual(200);
    expect(new Set(ids).size).toBe(ids.length);
    const cats = new Set(FILTER_CATS.map(([c]) => c));
    for (const f of CATALOG_FILTERS) expect(cats.has(f.cat), f.id).toBe(true);
    for (const [c] of FILTER_CATS.slice(1)) expect(CATALOG_FILTERS.filter((f) => f.cat === c).length, c).toBeGreaterThanOrEqual(8);
  });
  it("keeps every number where the shader draws a real picture (never black, white or broken)", () => {
    for (const { id, g } of CATALOG_FILTERS) {
      expect(g.con, id).toBeGreaterThanOrEqual(0.8); expect(g.con, id).toBeLessThanOrEqual(1.85);
      expect(g.sat, id).toBeGreaterThanOrEqual(0.35); expect(g.sat, id).toBeLessThanOrEqual(1.45);
      expect(g.bri, id).toBeGreaterThanOrEqual(0.84); expect(g.bri, id).toBeLessThanOrEqual(1.1);
      expect(Math.abs(g.warm ?? 0), id).toBeLessThanOrEqual(0.75);
      expect(g.lift ?? 0, id).toBeLessThanOrEqual(0.18); expect(g.grain, id).toBeLessThanOrEqual(0.15); expect(g.vig ?? 0, id).toBeLessThanOrEqual(0.65);
      for (const t of [g.tsh, g.thi]) if (t) { expect(t.length, id).toBe(4); for (const v of t.slice(0, 3)) { expect(v, id).toBeGreaterThanOrEqual(0.28); expect(v, id).toBeLessThanOrEqual(0.72); } expect(t[3], id).toBeGreaterThan(0); expect(t[3], id).toBeLessThanOrEqual(0.75); }   // a colour (0.5 none) and how strong
    }
  });
  it("no two filters are the same numbers", () => {
    const seen = new Map<string, string>();
    for (const { id, g } of CATALOG_FILTERS) { const k = JSON.stringify(g); expect(seen.get(k), `${id} = ${seen.get(k)}`).toBeUndefined(); seen.set(k, id); }
  });
  it("every filter has its plan lock (Admin → Plan locks), some free in each category", () => {
    const look = DEFAULT_LOCKS.groups.find((g) => g.id === "look")!;
    const keys = new Set(look.items.map((i) => i.key));
    for (const id of ids) expect(keys.has(id), id).toBe(true);
    for (const [c] of FILTER_CATS.slice(1)) expect(CATALOG_FILTERS.filter((f) => f.cat === c && catalogPlan(f.id) === "free").length, c).toBe(3);
  });
});
