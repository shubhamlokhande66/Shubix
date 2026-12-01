import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { convertOnServer } from "@/lib/previewProxy";

/** Shubix converts at most 2 videos at once: the page sends 2 at a time, and one that finds the server busy waits and is
 * sent again (a Reel of 24 iPhone clips left 3 out as unreadable: "Many videos are being converted right now"). */
let busy = 0, inFlight = 0, most = 0, sent = 0;
class FakeXhr {
  status = 0; response: Blob | null = null; responseType = ""; withCredentials = false; upload = { onprogress: null };
  onload: (() => void) | null = null; onerror: (() => void) | null = null;
  open() {} setRequestHeader() {} abort() {}
  send() {
    sent++; inFlight++; most = Math.max(most, inFlight);
    setTimeout(() => {
      if (busy > 0) { busy--; inFlight--; this.status = 503; this.response = new Blob([JSON.stringify({ error: { code: "CONVERT_BUSY", message: "Many videos are being converted right now." } })]); }
      else { this.status = 200; this.response = new Blob([JSON.stringify({ id: "job" + sent })]); }
      this.onload?.();
    }, 10);
  }
}

beforeEach(() => {
  vi.useFakeTimers(); busy = 0; inFlight = 0; most = 0; sent = 0;
  vi.stubGlobal("XMLHttpRequest", FakeXhr);
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    if (url.endsWith("/file")) { inFlight--; return new Response("mp4", { headers: { "content-type": "video/mp4" } }); }
    return new Response(JSON.stringify({ status: "done", progress: 1 }), { headers: { "content-type": "application/json" } });
  }));
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

const file = () => new File(["x"], "IMG_1817.MOV", { type: "video/quicktime" });

describe("converting on Shubix", () => {
  it("a busy server is asked again, not given up on", async () => {
    busy = 2;
    const p = convertOnServer(file());
    await vi.advanceTimersByTimeAsync(120_000);
    expect(await p).toMatchObject({ size: 3, type: "video/mp4" });
    expect(sent).toBe(3);
  });
  it("many clips: at most 2 are sent at once, all are converted", async () => {
    const all = Promise.all(Array.from({ length: 6 }, () => convertOnServer(file())));
    await vi.advanceTimersByTimeAsync(60_000);
    expect((await all).length).toBe(6);
    expect(most).toBeLessThanOrEqual(2);
  });
});
