// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

/** Only the administrator teaches Shubix: making or changing a trend and saving a style are refused for everyone else
 * (the pages hide them too); reading them (to make Reels) and offering a copied Reel stay open. */
vi.mock("@/server/core/config", async (orig) => {
  const m = await orig<typeof import("../../src/server/core/config")>();
  return { ...m, settings: { ...m.settings, authEnabled: false } };
});
// who is the administrator is server/core/admin.ts's job (tested in admins.test.ts): here, a request marked as theirs
vi.mock("@/server/core/admin", async (orig) => {
  const m = await orig<typeof import("../../src/server/core/admin")>();
  const { AppError } = await import("../../src/server/core/errors");
  const isAdmin = async (req: Request) => req.headers.get("x-test-admin") === "1";
  return { ...m, isAdmin, isPlanAdmin: isAdmin,
    requireAdmin: async (req: Request) => { if (!(await isAdmin(req))) throw new AppError("This part of the app is for the administrator.", { code: "ADMIN_ONLY", status: 403 }); } };
});
// the kind of a Reel (no AI in this test)
vi.mock("@/server/studio/reelKind", async (orig) => ({ ...(await orig<typeof import("../../src/server/studio/reelKind")>()), reelKind: async () => ({ kind: "travel", sure: 1, by: "ai" }) }));
vi.mock("@/server/trends/references", () => ({
  listReferences: async () => [], createReference: async () => ({ id: "t" }), updateReference: async () => ({}), deleteReference: async () => undefined,
  addVideos: async () => ({}), removeVideo: async () => ({}),
}));
vi.mock("@/server/studio/styles", async (orig) => ({ ...(await orig<typeof import("../../src/server/studio/styles")>()), saveStyle: async () => ({ id: "s" }), moveStyle: async () => ({ id: "s", category: "car", from: "travel" }), suggestStyle: async () => ({ ok: true }), listSuggestions: async () => ({ items: [], total: 0 }),
  // the learning log (no database in this test: it answered 500 for the administrator)
  learnReport: async () => ({ reels: 0 }), learnedNames: async () => ({ names: [] }), saveLearnLog: async () => ({ ok: true }) }));

const req = (url: string, method: string, admin: boolean, body?: unknown) =>
  new Request("http://x" + url, { method, headers: { "content-type": "application/json", ...(admin ? { "x-test-admin": "1" } : {}) }, body: body ? JSON.stringify(body) : undefined });
const ctx = (p: Record<string, string> = {}) => ({ params: Promise.resolve(p) });

describe("training is the administrator's", () => {
  it("refuses a user and lets the administrator in", async () => {
    const refs = await import("../../src/routes/api/references/route");
    const ref = await import("../../src/routes/api/references/[refId]/route");
    const vids = await import("../../src/routes/api/references/[refId]/videos/route");
    const vid = await import("../../src/routes/api/references/[refId]/videos/[index]/route");
    const styles = await import("../../src/routes/api/studio/styles/route");
    const sugg = await import("../../src/routes/api/admin/style-suggestions/route");
    const learning = await import("../../src/routes/api/admin/learning/route");
    const kind = await import("../../src/routes/api/admin/learning/kind/route");
    const styleId = await import("../../src/routes/api/studio/styles/[id]/route");
    const id = "0123456789abcdef01234567";
    const calls: [string, (admin: boolean) => Promise<Response>][] = [
      ["new trend", (a) => refs.POST(req("/api/references", "POST", a), ctx() as never)],
      ["rename trend", (a) => ref.PATCH(req(`/api/references/${id}`, "PATCH", a, { name: "x" }), ctx({ refId: id }) as never)],
      ["delete trend", (a) => ref.DELETE(req(`/api/references/${id}`, "DELETE", a), ctx({ refId: id }) as never)],
      ["add Reels", (a) => vids.POST(req(`/api/references/${id}/videos`, "POST", a), ctx({ refId: id }) as never)],
      ["remove a Reel", (a) => vid.DELETE(req(`/api/references/${id}/videos/0`, "DELETE", a), ctx({ refId: id, index: "0" }) as never)],
      ["save a style", (a) => styles.POST(req("/api/studio/styles", "POST", a, { name: "x", category: "dance", fp: { dur: 15, bpm: 120, medianBeats: 1, medianSec: 0.5, hookBeats: 2, hookSec: 1, onBeat: 0.9, energy: "steady", zoomShare: 0.3, trans: {} } }), ctx() as never)],
      ["list users' Reels", (a) => sugg.GET(req("/api/admin/style-suggestions", "GET", a), ctx() as never)],
      ["the learning log", (a) => learning.GET(req("/api/admin/learning", "GET", a), ctx() as never)],
      ["log a taught Reel", (a) => learning.POST(req("/api/admin/learning", "POST", a, { name: "x", category: "dance", ok: true, cuts: 3, known: { hard: 2 }, unread: { cuts: [{ at: 1.2, guess: "not known", ours: null, sig: "2 frames" }], fx: [] } }), ctx() as never)],
      ["move a taught Reel to another kind", (a) => styleId.PATCH(req(`/api/studio/styles/${id}`, "PATCH", a, { category: "car" }), ctx({ id }) as never)],
      ["decide a Reel's kind", (a) => kind.POST(req("/api/admin/learning/kind", "POST", a, { name: "x", dur: 10, frames: [{ t: 1, image: "/9j/AAAA" }, { t: 2, image: "/9j/AAAA" }] }), ctx() as never)],
    ];
    for (const [what, call] of calls) {
      expect((await call(false)).status, what + " (user)").toBe(403);
      expect((await call(true)).status, what + " (admin)").toBeLessThan(300);
    }
    expect((await refs.GET(req("/api/references", "GET", false), ctx() as never)).status).toBeLessThan(300);   // reading stays open
  });
});
