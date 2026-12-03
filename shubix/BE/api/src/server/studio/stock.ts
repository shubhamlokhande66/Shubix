/**
 * Free stock pictures for B-roll (the owner, 2026-12-03: Pexels, Pixabay and Unsplash before any paid or AI picture):
 * a few English words in, one real photo at the Reel's shape out. The keys stay on the server (PEXELS_API_KEY,
 * PIXABAY_API_KEY, UNSPLASH_ACCESS_KEY, all free); a service without a key is skipped. Pexels and Pixabay allow use
 * without credit; Unsplash asks for its download to be counted and the photographer named, so the credit is returned.
 */
import sharp from "sharp";
import { z } from "zod";
import { AppError } from "../core/errors";
import { settings as cfg } from "../core/config";
import { ASPECTS } from "./broll";

export const StockIn = z.object({
  query: z.string().trim().min(2, "Say what the picture shows in a few words.").max(80),
  aspect: z.enum(Object.keys(ASPECTS) as [keyof typeof ASPECTS, ...(keyof typeof ASPECTS)[]]).default("9:16"),
  /** pictures already used in this Reel (their ids), never given twice */
  skip: z.array(z.string().max(80)).max(40).default([]),
});
export type StockHit = { id: string; url: string; from: "Pexels" | "Pixabay" | "Unsplash"; credit: string; ping?: string };
type Fetch = typeof fetch;

export const stockReady = () => Boolean(cfg.pexelsApiKey || cfg.pixabayApiKey || cfg.unsplashAccessKey);

async function getJson(f: Fetch, url: string, headers: Record<string, string> = {}) {
  const r = await f(url, { headers, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
  return r.json() as Promise<any>;   // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** the photos each service has for the words, upright ones first */
export async function stockHits(query: string, upright: boolean, f: Fetch = fetch): Promise<StockHit[]> {
  const q = encodeURIComponent(query), orient = upright ? "portrait" : "landscape", out: StockHit[] = [];
  const tries: Promise<void>[] = [];
  if (cfg.pexelsApiKey) tries.push(getJson(f, `https://api.pexels.com/v1/search?query=${q}&orientation=${orient}&per_page=12`, { Authorization: cfg.pexelsApiKey })
    .then((j) => { for (const p of j.photos ?? []) if (p.src?.large2x) out.push({ id: `pexels:${p.id}`, url: p.src.large2x, from: "Pexels", credit: `${p.photographer ?? ""} (Pexels)` }); }));
  if (cfg.pixabayApiKey) tries.push(getJson(f, `https://pixabay.com/api/?key=${encodeURIComponent(cfg.pixabayApiKey)}&q=${q}&image_type=photo&orientation=${upright ? "vertical" : "horizontal"}&safesearch=true&per_page=12`)
    .then((j) => { for (const h of j.hits ?? []) if (h.largeImageURL) out.push({ id: `pixabay:${h.id}`, url: h.largeImageURL, from: "Pixabay", credit: `${h.user ?? ""} (Pixabay)` }); }));
  if (cfg.unsplashAccessKey) tries.push(getJson(f, `https://api.unsplash.com/search/photos?query=${q}&orientation=${orient}&per_page=10&content_filter=high`, { Authorization: `Client-ID ${cfg.unsplashAccessKey}` })
    .then((j) => { for (const p of j.results ?? []) if (p.urls?.regular) out.push({ id: `unsplash:${p.id}`, url: p.urls.regular, from: "Unsplash", credit: `${p.user?.name ?? ""} (Unsplash)`, ping: p.links?.download_location }); }));
  await Promise.allSettled(tries);
  // the services take turns (Pexels, Pixabay, Unsplash, Pexels...), each in its own order of relevance
  const by = (s: StockHit["from"]) => out.filter((h) => h.from === s), lists = [by("Pexels"), by("Pixabay"), by("Unsplash")], mixed: StockHit[] = [];
  for (let k = 0; mixed.length < out.length; k++) for (const l of lists) if (l[k]) mixed.push(l[k]);
  return mixed;
}

/** one free photo for the words, cut to the Reel's shape; a 404-style error when no service has one (the caller then
 * makes an AI picture) */
export async function stockPicture(p: z.infer<typeof StockIn>, f: Fetch = fetch): Promise<{ image: string; source: "stock"; from: string; credit: string; id: string; charged: 0 }> {
  if (!stockReady()) throw new AppError("Free stock pictures are not connected on this server yet.", { code: "STOCK_UNAVAILABLE", status: 503 });
  const [w, h] = ASPECTS[p.aspect];
  const hits = (await stockHits(p.query, h >= w, f)).filter((x) => !p.skip.includes(x.id));
  // one of the best few at random, so two Reels on the same words do not look the same
  for (const hit of [...hits.slice(0, 4).sort(() => Math.random() - 0.5), ...hits.slice(4, 8)]) {
    try {
      const r = await f(hit.url, { signal: AbortSignal.timeout(20_000) });
      if (!r.ok) continue;
      const jpg = await sharp(Buffer.from(await r.arrayBuffer()), { limitInputPixels: 60_000_000, failOn: "error" }).rotate().resize(w, h, { fit: "cover", position: sharp.strategy.attention }).jpeg({ quality: 86 }).toBuffer();
      if (hit.ping && cfg.unsplashAccessKey) void f(hit.ping, { headers: { Authorization: `Client-ID ${cfg.unsplashAccessKey}` } }).catch(() => {});   // Unsplash counts its downloads
      return { image: `data:image/jpeg;base64,${jpg.toString("base64")}`, source: "stock", from: hit.from, credit: hit.credit, id: hit.id, charged: 0 };
    } catch { /* the next one */ }
  }
  throw new AppError("No free picture was found for this.", { code: "STOCK_NONE", status: 404 });
}
