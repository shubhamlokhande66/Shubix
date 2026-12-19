/** A public ads file from the API (it follows the ids in Admin → Settings → Ads). Every page asks for ads.txt (the root
 * layout's AdSense tag): kept 5 minutes in this server's memory too, because Cloudflare Workers has no Next.js data cache
 * (on Vercel `revalidate` did that), else each page waited for the API. */
/** The AdSense publisher id the root layout's tag loads (app/layout.tsx): what ads.txt says when the API cannot be asked. */
export const ADSENSE_PUB = "pub-2674245962230934";

/** The live site (shubix.in, PUBLIC_BASE_URL of the deploy): the only one search engines index and AdSense runs on. qa and
 * uat are copies of it: kept out of search (noindex) and without ads, so Google sees one site, and ads only where the
 * AdSense account approved them. Unset (the laptop): as the live site. */
export const LIVE_SITE = !process.env.PUBLIC_BASE_URL || new URL(process.env.PUBLIC_BASE_URL).hostname === "shubix.in";
/** In the browser: is this page on the live site (or the laptop)? */
export const liveHost = (host: string) => ["shubix.in", "www.shubix.in", "localhost", "127.0.0.1"].includes(host);

const kept = new Map<string, { at: number; status: number; body: string }>();
const KEEP_MS = 300_000;

/** wait: how long the API may take (the file itself waits longer than a page that only reads the id) */
export async function fetchAdsFile(name: "ads.txt" | "app-ads.txt", wait = 2500): Promise<Response> {
  const k = kept.get(name);
  if (k && Date.now() - k.at < KEEP_MS) return new Response(k.body, { status: k.status });
  // a new address every 5 minutes: a copy Cloudflare keeps of the API's file (hours, whatever it says) is never read
  const r = await fetch(`${(process.env.API_URL || "http://localhost:4000").replace(/\/$/, "")}/${name}?v=${Math.floor(Date.now() / KEEP_MS)}`, { next: { revalidate: 300 }, signal: AbortSignal.timeout(wait) })
    .then(async (x) => ({ status: x.status, ok: x.ok, body: await x.text() }))
    .catch(() => null);   // the API asleep or slow (it wakes in a few seconds)
  if (r && (r.ok || r.status === 404)) { kept.set(name, { at: Date.now(), status: r.status, body: r.body }); return new Response(r.body, { status: r.status }); }
  // the API did not answer: the last copy, however old, rather than an error (an ad crawler that gets an error reads "not found")
  if (k) return new Response(k.body, { status: k.status });
  // no copy yet (a fresh worker while the API sleeps): the site's own AdSense id, never an error. A 503 here told Google's
  // checker "no ads.txt" and took the AdSense tag off the page it was reading (both read through this)
  if (name === "ads.txt") return new Response(`google.com, ${ADSENSE_PUB}, DIRECT, f08c47fec0942fa0\n`, { status: 200 });
  return new Response("# Try again in a minute.\n", { status: 503, headers: { "Retry-After": "60" } });
}

/** The file as this site's own answer, not a rewrite: Vercel cached a rewrite's compressed copy and gave it to every client, which ad crawlers may not read. */
export async function adsFileResponse(name: "ads.txt" | "app-ads.txt") {
  const r = await fetchAdsFile(name, 8000);
  return new Response(await r.text(), { status: r.status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
}
