/** A Reel's own key for teaching Shubix (server/studio/styles.ts: the same Reel under another name is the same Reel,
 * and two Reels both called "video.mp4" are two): SHA-1 of its first and last 2 MB and its size. Fast for thousands of
 * files (4 MB read each). "" where the browser has no SubtleCrypto (not https). */
export async function reelKey(f: Blob): Promise<string> {
  try {
    const M = 2 << 20, parts = f.size > 2 * M ? [f.slice(0, M), f.slice(f.size - M)] : [f];
    const buf = await new Blob([...parts, String(f.size)]).arrayBuffer();
    return "h1:" + [...new Uint8Array(await crypto.subtle.digest("SHA-1", buf))].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return "";
  }
}
