import * as FileSystem from "expo-file-system/legacy";
import { useEffect, useState } from "react";
import { getThumbnailAsync } from "expo-video-thumbnails";

const made = new Map<string, Promise<string | null>>();
/** A picture of a video (its frame at `at` seconds) to show for it, made once per video and moment; a photo is its own picture.
 * null while it is made, or when it cannot be. */
export function useThumb(uri: string | undefined, kind: "video" | "image" = "video", at = 0.5): string | null {
  const [thumb, setThumb] = useState<string | null>(kind === "image" ? uri ?? null : null);
  useEffect(() => {
    if (!uri || kind === "image") { setThumb(uri ?? null); return; }
    let live = true;
    const key = at === 0.5 ? uri : `${uri}#${Math.round(at * 10)}`;   // (a shot list asks for several moments of one clip)
    if (!made.has(key)) made.set(key, getThumbnailAsync(uri, { time: Math.round(at * 1000), quality: 0.6 }).then((t) => t.uri).catch(() => null));
    void made.get(key)!.then((t) => live && setThumb(t));
    return () => { live = false; };
  }, [uri, kind, at]);
  return thumb;
}

/** The drafts' pictures (their first shot), by draft id, for a list of them. */
export function useDraftThumbs(drafts: { id: string; clips: { uri: string; kind: "video" | "image" }[] }[] | null) {
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const key = drafts?.map((d) => d.id + (d.clips[0]?.uri ?? "")).join("|") ?? "";
  useEffect(() => {
    let live = true;
    for (const d of drafts ?? []) {
      const c = d.clips[0];
      if (!c) continue;
      if (c.kind === "image") { setThumbs((t) => ({ ...t, [d.id]: c.uri })); continue; }
      if (!made.has(c.uri)) made.set(c.uri, getThumbnailAsync(c.uri, { time: 500, quality: 0.6 }).then((t) => t.uri).catch(() => null));
      void made.get(c.uri)!.then((t) => { if (live && t) setThumbs((x) => ({ ...x, [d.id]: t })); });
    }
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return thumbs;
}

/** A finished Reel's picture for My Reels (the website sends one too): a frame as a small JPEG, as data, under the server's
 * 80 KB; none when even the smallest is bigger (the card then has no picture, as before). */
export async function reelThumbData(path: string): Promise<string | undefined> {
  const uri = /^[a-z]+:/.test(path) ? path : `file://${path}`;
  for (const quality of [0.25, 0.1, 0.03]) {
    try {
      const t = await getThumbnailAsync(uri, { time: 500, quality });
      const data = `data:image/jpeg;base64,${(await FileSystem.readAsStringAsync(t.uri, { encoding: FileSystem.EncodingType.Base64 })).replace(/\s+/g, "")}`;   // one line: the server takes nothing else
      void FileSystem.deleteAsync(t.uri, { idempotent: true });
      if (data.length < 79_000) return data;
    } catch { return undefined; }
  }
  return undefined;
}
