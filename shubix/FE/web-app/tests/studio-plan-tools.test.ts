import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyOverrides, DEFAULT_LOCKS, needMap } from "@shubix/core/lib/plan-locks";
import { STUDIO_HTML } from "@/components/studio/markup";
import { initViews, PLAN_TOOLS } from "@/components/studio/views";

describe("plan locks: Studio tools", () => {
  // "edit" (the full editor) joined the Studio tools when Edit became Pro (plan-locks.ts); this test still had the four
  it("Edit, Motion, Layers, Background and Voice need Pro by default", () => {
    const g = DEFAULT_LOCKS.groups.find((x) => x.id === "studio")!;
    expect(g.items.map((it) => [it.key, it.plan])).toEqual([["edit", "pro"], ["motion", "pro"], ["layers", "pro"], ["bg", "pro"], ["voice", "pro"]]);
    expect([...PLAN_TOOLS]).toEqual(["edit", "motion", "layers", "bg", "voice"]);
  });
  it("the administrator can move a Studio tool to another plan", () => {
    expect(needMap(applyOverrides({ items: { "studio:voice": "creator" } }))["studio:voice"]).toBe("creator");
  });
});

describe("the tool bar's plan tags", () => {
  let root: HTMLDivElement, stop: () => void;
  const tool = (k: string) => root.querySelector<HTMLButtonElement>(`.tool[data-tool="${k}"]`)!;
  const plan = (p: string, open = false, need = needMap(DEFAULT_LOCKS)) => root.dispatchEvent(new CustomEvent("brs-plan", { detail: { plan: p, open, need } }));
  beforeEach(() => {
    localStorage.clear();
    window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia;
    root = document.createElement("div"); root.className = "brs"; root.innerHTML = STUDIO_HTML; document.body.append(root);
    stop = initViews(root, () => {}).cleanup;
  });
  afterEach(() => { stop(); root.remove(); });

  // the editor is open and free (the owner, 2026-12-10): plans limit the export only, no tool is locked or tagged
  it("no plan locks a tool", () => {
    for (const p of ["free", "creator", "pro"]) {
      plan(p);
      for (const k of ["motion", "voice", "layers", "bg", "text"]) expect(tool(k).dataset.locked).toBe("false");
    }
  });
  it("View as Free does not lock a tool either", () => {
    plan("free");
    root.classList.add("admin", "planadmin");
    root.querySelector<HTMLButtonElement>("#tbasfree")!.click();
    expect(tool("layers").dataset.locked).toBe("false");
    root.querySelector<HTMLButtonElement>("#tbasfree")!.click();
  });
});
