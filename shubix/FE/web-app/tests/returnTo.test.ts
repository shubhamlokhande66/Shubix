import { afterEach, describe, expect, it, vi } from "vitest";
import { keepNext, needsSignIn, takeNext } from "@/lib/returnTo";

/** Generate Reel needs an account, free or paid (lib/returnTo.ts): only a signed-in person, or a studio without
 * accounts, goes on; when it cannot be checked, the person signs in first. */
const me = (body: unknown, ok = true) => vi.stubGlobal("fetch", vi.fn(async () => ({ ok, json: async () => body })));
afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear(); });

describe("Generate asks for an account", () => {
  it("lets a signed-in person go on, free or paid", async () => {
    me({ authEnabled: true, user: { id: "u", plan: "free" } });
    expect(await needsSignIn()).toBe(false);
  });
  it("asks when nobody is signed in", async () => {
    me({ authEnabled: true, user: null });
    expect(await needsSignIn()).toBe(true);
  });
  it("asks when it cannot be checked (offline, server asleep or down)", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    expect(await needsSignIn()).toBe(true);
    me({}, false);
    expect(await needsSignIn()).toBe(true);
  });
  it("lets a studio without accounts go on", async () => {
    me({ authEnabled: false, user: null });
    expect(await needsSignIn()).toBe(false);
  });
});

describe("the page to come back to", () => {
  it("is kept once, and only on this site", () => {
    keepNext("/create/music?p=1&step=clips&go=1");
    expect(takeNext()).toBe("/create/music?p=1&step=clips&go=1");
    expect(takeNext()).toBe("/");
    keepNext("//evil.com");
    expect(takeNext()).toBe("/");
  });
});

describe("signing in tries 3 times when the server cannot be reached", () => {
  it("sends again while the server cannot be reached, then signs in", async () => {
    vi.useFakeTimers();
    const { patiently, ApiError } = await import("@/lib/api");
    let n = 0;
    const p = patiently(async () => { if (++n < 3) throw new ApiError(0, { code: "NETWORK_ERROR", message: "x" }); return "in"; });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await p).toBe("in");
    expect(n).toBe(3);
    vi.useRealTimers();
  });
  it("after the third try says it is a technical issue", async () => {
    vi.useFakeTimers();
    const { patiently, ApiError, TECH_ISSUE } = await import("@/lib/api");
    let n = 0;
    const p = patiently(async () => { n++; throw new ApiError(502, { code: "SERVER_DOWN", message: TECH_ISSUE }); });
    const caught = p.catch((e: Error) => e);
    await vi.advanceTimersByTimeAsync(10_000);
    expect((await caught).message).toMatch(/Technical issue: our team is looking into it/);
    expect(n).toBe(3);
    vi.useRealTimers();
  });
  it("does not send again a wrong password (the server answered)", async () => {
    const { patiently, ApiError } = await import("@/lib/api");
    let n = 0;
    await expect(patiently(async () => { n++; throw new ApiError(401, { code: "BAD_CREDENTIALS", message: "The email or password is not correct." }); })).rejects.toThrow(/not correct/);
    expect(n).toBe(1);
  });
});

describe("signing in over the Reel", () => {
  it("opens the popup, and goes on only when it says so", async () => {
    const { signInHere, SIGN_IN } = await import("@/lib/returnTo");
    const done = vi.fn();
    let got: (() => void) | null = null;
    const on = (e: Event) => { e.preventDefault(); got = (e as CustomEvent<{ onDone: () => void }>).detail.onDone; };
    window.addEventListener(SIGN_IN, on);
    signInHere(done);
    window.removeEventListener(SIGN_IN, on);
    expect(done).not.toHaveBeenCalled();
    got!();
    expect(done).toHaveBeenCalledTimes(1);
  });
});

describe("signing in with no page asked for", () => {
  it("goes back to the page last seen, and an older wait does not win over it", async () => {
    const { noteLast } = await import("@/lib/returnTo");
    keepNext("/pricing");
    noteLast("/templates?q=beat");
    expect(takeNext()).toBe("/templates?q=beat");
    noteLast("//evil.com");
    expect(takeNext()).toBe("/");
  });
});

describe("a busy button", () => {
  it("has its spinner from one place only (two rules drew two)", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync("tailwind.config.ts", "utf8")).not.toContain("aria-busy");
    // (the small Shubix logo beating, since the one loader for the whole website; it was a turning ring before)
    expect(readFileSync("app/globals.css", "utf8").match(/\[aria-busy="true"\]:not\(\[data-loading\], \.fgen, \.fnext, :has\(\.animate-spin, \.sxl\)\)::before \{/g)).toHaveLength(1);
  });
});
