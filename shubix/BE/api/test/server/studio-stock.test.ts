import { describe, expect, it } from "vitest";
import { settings } from "../../src/server/core/config";
import { stockHits } from "../../src/server/studio/stock";

/** free stock pictures for B-roll: the services take turns, a service without a key is skipped */
describe("stock pictures", () => {
  it("asks each service with a key and mixes their photos", async () => {
    Object.assign(settings, { pexelsApiKey: "p", pixabayApiKey: "x", unsplashAccessKey: "" });
    const asked: string[] = [];
    const f = (async (url: string) => {
      asked.push(new URL(url).host);
      const body = url.includes("pexels") ? { photos: [{ id: 1, src: { large2x: "a" }, photographer: "A" }, { id: 2, src: { large2x: "b" } }] }
        : { hits: [{ id: 9, largeImageURL: "c", user: "C" }] };
      return new Response(JSON.stringify(body), { status: 200 });
    }) as unknown as typeof fetch;
    const hits = await stockHits("wall clock", true, f);
    expect(asked.sort()).toEqual(["api.pexels.com", "pixabay.com"]);
    expect(hits.map((h) => h.id)).toEqual(["pexels:1", "pixabay:9", "pexels:2"]);
    expect(hits[0].credit).toBe("A (Pexels)");
  });
  it("keeps going when one service fails", async () => {
    Object.assign(settings, { pexelsApiKey: "p", pixabayApiKey: "x", unsplashAccessKey: "" });
    const f = (async (url: string) => (url.includes("pexels") ? new Response("no", { status: 500 }) : new Response(JSON.stringify({ hits: [{ id: 3, largeImageURL: "z" }] })))) as unknown as typeof fetch;
    expect((await stockHits("lion", true, f)).map((h) => h.from)).toEqual(["Pixabay"]);
  });
});
