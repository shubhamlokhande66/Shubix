/** Fast Studio's AI pictures (B-roll) on the website: /api/studio/broll in the shape the studio takes (`aiPicture` in
 * components/studio/engine.ts): its styles, and make → a JPEG file the studio puts on the Reel like any photo. */

import { skipSignedOut } from "@/lib/boot";

export type AiPicture = {
  styles: { id: string; name: string }[];
  hd: boolean;
  make: (prompt: string, o: { style: string; aspect: string; hd?: boolean }) => Promise<{ file: File; charged: number }>;
  /** a free stock photo (Pexels, Pixabay, Unsplash) for a few English words, or null when none fits or the server has
   * none: the studio then makes an AI picture (the owner, 2026-12-03: free pictures first) */
  stock: (query: string, o: { aspect: string; skip?: string[] }) => Promise<{ file: File; id: string; credit: string } | null>;
};

const fileOf = (dataUrl: string, name: string) => {
  const bytes = Uint8Array.from(atob(String(dataUrl).split(",")[1] ?? ""), (c) => c.charCodeAt(0));
  return new File([bytes], name, { type: "image/jpeg", lastModified: Date.now() });
};

/** The service, or null when this server makes no pictures (or cannot be reached quickly). */
export async function loadAiPicture(): Promise<AiPicture | null> {
  let info: { available?: boolean; hd?: boolean; styles?: { id: string; name: string }[] } = {};
  try {
    if (await skipSignedOut("/api/studio/broll")) return null;
    const r = await fetch("/api/studio/broll", { signal: AbortSignal.timeout(5000) });
    if (!r.ok) return null;
    info = await r.json();
  } catch { return null; }
  if (!info.available) return null;
  return {
    styles: info.styles ?? [],
    hd: !!info.hd,
    async stock(query, o) {
      try {
        const r = await fetch("/api/studio/broll/stock", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ query, aspect: o.aspect, skip: o.skip ?? [] }), signal: AbortSignal.timeout(40_000) });
        if (!r.ok) return null;
        const j = await r.json();
        return { file: fileOf(j.image, "Photo " + query.replace(/[^\p{L}\p{N} ]/gu, "").trim().slice(0, 40) + ".jpg"), id: String(j.id || ""), credit: String(j.credit || "") };
      } catch { return null; }
    },
    async make(prompt, o) {
      let r: Response | null = null;
      for (let n = 1; n <= 2; n++) {
        try { r = await fetch("/api/studio/broll", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, style: o.style, aspect: o.aspect, hd: !!o.hd }) }); }
        catch { r = null; }
        if (r && r.status < 500) break;
        if (n < 2) await new Promise((ok) => setTimeout(ok, 2000));
      }
      if (!r) throw new Error("No connection. Check your internet and try again.");
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j?.error?.message || (r.status === 402 ? "AI pictures are part of the Editor and Pro plans, or use credits." : `The picture could not be made (${r.status}). Please try again.`));
      const bytes = Uint8Array.from(atob(String(j.image).split(",")[1] ?? ""), (c) => c.charCodeAt(0));
      const name = "AI " + prompt.replace(/[^\p{L}\p{N} ]/gu, "").trim().slice(0, 40) + ".jpg";
      return { file: new File([bytes], name, { type: "image/jpeg", lastModified: Date.now() }), charged: Number(j.charged) || 0 };
    },
  };
}
