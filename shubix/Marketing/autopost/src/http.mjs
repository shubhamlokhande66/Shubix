// One place for every request to a platform: a time limit, a few tries when the platform is busy, and errors that
// never carry a token.
import { redact } from "./guard.mjs";

export class PlatformError extends Error {
  constructor(platform, message, status = 0, body = "") { super(`${platform}: ${message}`); this.platform = platform; this.status = status; this.body = body; }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function makeHttp({ fetchImpl = globalThis.fetch, secrets = [], wait = sleep } = {}) {
  return async function http(platform, url, init = {}, { tries = 3, timeoutMs = 120000, raw = false } = {}) {
    for (let a = 1; ; a++) {
      let r;
      try { r = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) }); }
      catch (e) { if (a < tries) { await wait(2000 * a); continue; } throw new PlatformError(platform, "could not be reached"); }
      if ((r.status === 429 || r.status >= 500) && a < tries) { await wait(Math.min(60000, 5000 * a)); continue; }
      const text = await r.text();
      let json = null; try { json = text ? JSON.parse(text) : {}; } catch { /* not JSON */ }
      if (!r.ok) throw new PlatformError(platform, `refused (${r.status}) ${redact((json?.error?.message) || text.slice(0, 200), secrets)}`, r.status, redact(text.slice(0, 500), secrets));
      return raw ? { headers: r.headers, body: json ?? text } : (json ?? text);
    }
  };
}
