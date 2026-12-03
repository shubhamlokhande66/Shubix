// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

/** The plans: Free has no Shubix AI; an AI Reel is charged once however many requests it makes; each chat change once;
 * the administrator can put a person on a plan; prices saved before these plans give way to them. */
type Doc = Record<string, unknown>;
const st = vi.hoisted(() => ({ user: "u1" as string | null, cols: new Map<string, Doc[]>() }));
const match = (d: Doc, q: Doc) => Object.entries(q).every(([k, v]) => {
  const x = d[k];
  if (v && typeof v === "object" && !(v instanceof Date)) { const o = v as Record<string, unknown>;
    if ("$lt" in o) return typeof x === "number" && x < (o.$lt as number);
    if ("$ne" in o) return x !== o.$ne; }
  return v instanceof String ? x === String(v) : x === v;
});
const coll = (name: string) => {
  if (!st.cols.has(name)) st.cols.set(name, []);
  const L = st.cols.get(name)!;
  return {
    findOne: async (q: Doc) => L.find((d) => match(d, q)) ?? null,
    insertOne: async (d: Doc) => { if (d._id !== undefined && L.some((x) => x._id === d._id)) throw Object.assign(new Error("dup"), { code: 11000 }); L.push({ ...d }); },
    updateOne: async (q: Doc, u: { $set?: Doc; $pull?: Record<string, unknown> }, o?: { upsert?: boolean }) => { const d = L.find((x) => match(x, q));
      for (const [k, v] of Object.entries(u.$pull ?? {})) if (d) d[k] = (d[k] as unknown[]).filter((x) => x !== v);
      if (d) Object.assign(d, u.$set ?? {}); else if (o?.upsert) L.push({ ...q, ...u.$set }); },
    findOneAndUpdate: async (q: Doc, u: { $set?: Doc; $inc?: Record<string, number>; $addToSet?: Record<string, unknown> }, o?: { upsert?: boolean }) => {
      let d = L.find((x) => match(x, q)); if (!d && o?.upsert) { d = { ...q }; L.push(d); } if (!d) return null;
      for (const [k, v] of Object.entries(u.$addToSet ?? {})) { const a = (d[k] as unknown[]) ?? []; if (!a.includes(v)) a.push(v); d[k] = a; }
      Object.assign(d, u.$set ?? {}); for (const [k, v] of Object.entries(u.$inc ?? {})) d[k] = Number(d[k] ?? 0) + v; return { ...d };
    },
    find: (q: Doc) => ({ sort: () => ({ limit: () => ({ toArray: async () => L.filter((d) => match(d, q)) }) }) }),
  };
};
vi.mock("@/server/core/db", () => ({ mainDb: async () => ({ collection: coll }), db: async () => ({ collection: coll }), ObjectId: class { constructor(id: string) { return Object(id); } static isValid() { return true; } } }));
vi.mock("@/server/core/auth", () => ({ currentUser: () => st.user, AuthRequired: Error }));
vi.mock("@/server/ai", () => ({ getProvider: () => ({}) }));
vi.mock("@/server/ai/config", () => ({ effective: () => ({}) }));
vi.mock("@/server/core/config", () => ({ settings: { billingEnabled: true, authEnabled: true, cashfreeAppId: "", cashfreeSecretKey: "cfsecret", cashfreeEnv: "sandbox", businessName: "Shubix", adminEmails: "" }, env: () => "" }));

beforeEach(() => { st.cols.clear(); st.user = "u1"; });

describe("plans and Shubix AI credits", () => {
  it("a paid order whose plan could not be given goes back, and the webhook's next try gives it, once", async () => {
    const { webhook } = await import("../../src/server/credits"), { createHmac } = await import("node:crypto");
    const body = JSON.stringify({ type: "PAYMENT_SUCCESS_WEBHOOK", data: { order: { order_id: "order_1" }, payment: { cf_payment_id: 5001, payment_status: "SUCCESS" } } }), ts = "1731250000";
    const hit = () => webhook(new Request("http://x/", { method: "POST", body, headers: { "x-webhook-timestamp": ts, "x-webhook-signature": createHmac("sha256", "cfsecret").update(ts + body).digest("base64") } }));
    const order = { _id: "order_1", userId: "u1", status: "created", amount: 19900, item: { kind: "plan", plan: "gone", period: "monthly", label: "Editor plan" } };
    st.cols.set("payments", [order]);
    await expect(hit()).rejects.toThrow();
    expect(order.status).toBe("created");
    order.item.plan = "creator";
    await hit(); await hit();
    expect(order.status).toBe("paid");
    expect(st.cols.get("wallets")?.[0]).toMatchObject({ plan: "creator", monthly: 200 });
    expect(st.cols.get("credit_ledger")?.filter((e) => e.ref === "order_1")).toHaveLength(1);
  });
  it("has Free without AI, Editor and Pro with it, and an AI Reel at 10 credits", async () => {
    const { getPricing } = await import("../../src/server/workspace");
    const p = await getPricing();
    const by = Object.fromEntries(p.plans.map((x) => [x.id, x]));
    expect([by.free.ai, by.creator.ai, by.pro.ai]).toEqual([false, true, true]);
    expect([by.creator.name, by.creator.monthly, by.pro.monthly]).toEqual(["Editor", 199, 499]);
    expect(by.business.hidden).toBe(true);
    expect([p.costs.studio_ai, p.costs.studio_chat_small, p.costs.studio_chat_big]).toEqual([10, 5, 5]); // prod prices (#365, 2026-12-02)
  });
  it("prices saved before the AI plans give way to them", async () => {
    st.cols.set("app_settings", [{ _id: "pricing", plans: [{ id: "free", name: "Free", monthly: 0, credits: 15 }], costs: { studio_ai: 0 } }]);
    const { getPricing } = await import("../../src/server/workspace");
    expect((await getPricing()).costs.studio_ai).toBe(10);
  });
  it("Free has no AI; a paid plan has; the administrator moves people between them", async () => {
    const { aiAllowed, setPlanByAdmin } = await import("../../src/server/credits");
    expect((await aiAllowed()).ok).toBe(false);
    await setPlanByAdmin("u1", "creator", 1);
    const a = await aiAllowed();
    expect([a.ok, a.balance]).toEqual([true, 200]);
    await setPlanByAdmin("u1", "free", 1);
    expect((await aiAllowed()).ok).toBe(false);
    expect((await aiAllowed(true)).ok).toBe(true); // the administrator always
  });
  it("takes nothing before the AI has answered, and says early when there are too few credits", async () => {
    const { canChargeOnce, chargeOnce, setPlanByAdmin, balanceNow } = await import("../../src/server/credits");
    await setPlanByAdmin("u1", "pro", 1);
    const before = await balanceNow();
    await canChargeOnce("studio_ai", "reelCancelled");
    expect(await balanceNow()).toBe(before); // cancelled now: nothing was taken
    expect((await chargeOnce("studio_ai", "reelCancelled", "AI Reel")).taken).toBe(10);
    await expect(canChargeOnce("studio_ai", "reelCancelled")).resolves.toBeUndefined(); // paid already: more clips cost nothing
  });
  it("takes a new charge when a Reel that has its plan gets another, whatever id the app sends", async () => {
    const { chargeOnce, setPlanByAdmin, balanceNow, markDelivered, reelChargeKey } = await import("../../src/server/credits");
    await setPlanByAdmin("u1", "pro", 1);
    const first = await chargeOnce("studio_ai", await reelChargeKey("studio_ai", "reelA", "plan1"), "AI Reel");
    expect(first.taken).toBe(10);
    expect(await reelChargeKey("studio_ai", "reelA", "plan2")).toBe("reelA"); // no plan yet: the same Reel (clips, pace, its plan)
    await markDelivered(first.ref, "plan1");
    expect(await reelChargeKey("studio_ai", "reelA", "plan1")).toBe("reelA"); // the same plan again: a retry, nothing more
    expect(await reelChargeKey("studio_ai", "reelA", "plan2")).toBe("reelA"); // planned again at once (clips still read): the same Reel
    vi.useFakeTimers({ now: Date.now() + 6 * 60_000, toFake: ["Date"] });       // minutes later: another Reel on the same id
    const other = await reelChargeKey("studio_ai", "reelA", "plan2");
    vi.useRealTimers();
    expect((await chargeOnce("studio_ai", other, "AI Reel")).taken).toBe(10); // another plan on the same id: a new charge
    expect((await chargeOnce("studio_ai", other, "AI Reel")).taken).toBe(0);  // and only once
    expect(await balanceNow()).toBe(500 - 20);
  });
  it("charges an AI Reel once and each chat message once", async () => {
    const { chargeOnce, setPlanByAdmin, balanceNow } = await import("../../src/server/credits");
    await setPlanByAdmin("u1", "pro", 1);
    expect((await chargeOnce("studio_ai", "reelA", "AI Reel")).taken).toBe(10);
    expect((await chargeOnce("studio_ai", "reelA", "AI Reel")).taken).toBe(0); // more clips, the plan, a retry
    expect((await chargeOnce("studio_chat_small", "reelA:chat1", "chat")).taken).toBe(5);
    expect((await chargeOnce("studio_chat_small", "reelA:chat1", "chat")).taken).toBe(0);
    expect((await chargeOnce("studio_chat_big", "reelA:chat2", "chat")).taken).toBe(5);
    expect(await balanceNow()).toBe(500 - 20);
  });
  it("gives an AI Reel's credits back when its plan never came, and keeps them once it did", async () => {
    const { chargeOnce, setPlanByAdmin, balanceNow, markDelivered, refundUndelivered } = await import("../../src/server/credits");
    await setPlanByAdmin("u1", "pro", 1);
    const a = await chargeOnce("studio_ai", "reelA", "AI Reel");
    expect(await refundUndelivered(a.ref)).toBe(10);        // the AI failed: back
    expect(await balanceNow()).toBe(500);
    expect(await refundUndelivered(a.ref)).toBe(0);         // only once
    const b = await chargeOnce("studio_ai", "reelB", "AI Reel");
    await markDelivered(b.ref);                             // the plan came
    expect(await refundUndelivered(b.ref)).toBe(0);         // a later failure (another part of the song) keeps it
    expect(await balanceNow()).toBe(490);
  });
  it("gives Editor 2 and Pro 5 free chat changes per Reel, then charges", async () => {
    const { chatTurn, setPlanByAdmin, balanceNow } = await import("../../src/server/credits");
    await setPlanByAdmin("u1", "creator", 1);
    const t = (id: string) => chatTurn("reelB", id, "studio_chat_big", "chat");
    expect((await t("m1")).free).toBe(true);
    expect((await t("m1")).free).toBe(true); // a retry is the same turn
    const second = await t("m2");
    expect([second.free, second.left]).toEqual([true, 0]);
    const third = await t("m3");
    expect([third.free, third.taken]).toEqual([false, 5]);
    expect(await balanceNow()).toBe(200 - 5);
    await third.undo(); // the AI failed: the credits come back
    expect(await balanceNow()).toBe(200);
    await setPlanByAdmin("u1", "pro", 1);
    for (const id of ["p1", "p2", "p3", "p4", "p5"]) expect((await chatTurn("reelC", id, "studio_chat_small", "chat")).free).toBe(true);
    expect((await chatTurn("reelC", "p6", "studio_chat_small", "chat")).taken).toBe(5);
  });
});

describe("Cashfree payments", () => {
  it("refuses a webhook not signed with the secret key, and gives nothing", async () => {
    const { webhook } = await import("../../src/server/credits"), { createHmac } = await import("node:crypto");
    const body = JSON.stringify({ type: "PAYMENT_SUCCESS_WEBHOOK", data: { order: { order_id: "order_2" }, payment: { cf_payment_id: 7, payment_status: "SUCCESS" } } }), ts = "1731250000";
    const order = { _id: "order_2", userId: "u1", status: "created", amount: 19900, item: { kind: "plan", plan: "creator", period: "monthly", label: "Editor plan" } };
    st.cols.set("payments", [order]);
    const forged = createHmac("sha256", "not-the-secret").update(ts + body).digest("base64");
    await expect(webhook(new Request("http://x/", { method: "POST", body, headers: { "x-webhook-timestamp": ts, "x-webhook-signature": forged } }))).rejects.toThrow();
    await expect(webhook(new Request("http://x/", { method: "POST", body }))).rejects.toThrow();
    expect(order.status).toBe("created");
  });
  it("a new account gets its welcome credits once, for one AI Reel, and the same inbox never twice", async () => {
    const { wallet, charge, refund } = await import("../../src/server/credits");
    st.cols.set("users", [{ _id: "n1", email: "New.User@gmail.com" }, { _id: "n2", email: "newuser+again@gmail.com" }, { _id: "n3", email: "other@x.in" }]);
    expect(Number((await wallet("n1")).extra)).toBe(10);
    expect(Number((await wallet("n1")).extra)).toBe(10);
    expect(Number((await wallet("n2")).extra)).toBe(0);
    expect(Number((await wallet("n3")).extra)).toBe(10);
    st.user = "n1";
    expect(await charge("studio_ai", "r1", "AI Reel")).toBe(10);
    expect(await wallet("n1")).toMatchObject({ extra: 0, welcome: 0 });
    await expect(charge("studio_ai", "r2", "AI Reel")).rejects.toThrow();
    await refund("r1");
    expect(await wallet("n1")).toMatchObject({ extra: 10, welcome: 10 });
  });
  it("a Free account's Reel paid with its welcome credits keeps Shubix AI for that Reel only", async () => {
    const { chargeOnce, refund, aiAllowed } = await import("../../src/server/credits");
    st.cols.set("users", [{ _id: "f1", email: "f1@x.in" }]); st.user = "f1";
    expect((await aiAllowed(false, { credits: true })).ok).toBe(true);           // 10 welcome credits
    const c = await chargeOnce("studio_ai", "f1reel", "AI Reel");                         // spent on this Reel: 0 left
    expect((await aiAllowed(false, { credits: true })).ok).toBe(false);          // a new Reel needs credits
    expect((await aiAllowed(false, { credits: true, reelId: "f1reel" })).ok).toBe(true);   // its picks, its plan again
    expect((await aiAllowed(false, { credits: true, reelId: "other1" })).ok).toBe(false);
    await refund(c.ref);                                                       // given back: open as before (credits again)
    expect((await aiAllowed(false, { credits: true })).ok).toBe(true);
  });
  it("the administrator sets the welcome credits, or turns them off", async () => {
    const { wallet } = await import("../../src/server/credits"), { setMarketing, MARKETING_DEFAULTS, getMarketing } = await import("../../src/server/marketing");
    st.cols.set("users", [{ _id: "a1", email: "a1@x.in" }, { _id: "a2", email: "a2@x.in" }]);
    await setMarketing({ ...MARKETING_DEFAULTS, welcome: { on: true, credits: 25 } });
    expect(Number((await wallet("a1")).extra)).toBe(25);
    await setMarketing({ ...MARKETING_DEFAULTS, welcome: { on: false, credits: 25 } });
    expect((await getMarketing()).welcome.on).toBe(false);
    expect(Number((await wallet("a2")).extra)).toBe(0);
  });
  it("takes an Indian mobile number in the ways people write it", async () => {
    const { cleanPhone } = await import("../../src/server/credits");
    expect(["9876543210", "+91 98765 43210", "098765-43210", "919876543210"].map(cleanPhone)).toEqual(Array(4).fill("9876543210"));
    expect(["12345", "5876543210", "", null].map(cleanPhone)).toEqual([null, null, null, null]);
  });
});
