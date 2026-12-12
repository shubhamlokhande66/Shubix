/**
 * Room left for this site on the device, before big work that writes files (the clips' copies, the export).
 *
 * The browser does not say how full the phone is; it says how much this site may still store (`navigator.storage.estimate`:
 * quota minus usage). Chrome's quota follows the free space on the disk, so a nearly full phone shows a small quota; Safari's
 * is less exact. So this only warns, and only when the room is clearly short: nothing is stopped on a guess (the work may
 * still fit: Blobs are kept outside the quota), but a Reel that fails at 90% for want of space is said before it starts.
 */

/** bytes the site may still store; null where the browser does not say */
export async function spaceLeft(): Promise<number | null> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.estimate) return null;
    const e = await navigator.storage.estimate();
    if (!e || !(Number(e.quota) > 0)) return null;
    return Math.max(0, Number(e.quota) - (Number(e.usage) || 0));
  } catch { return null; }
}

/** what a video of `seconds` at `bitsPerSecond` takes, with room for the file's sound and some to spare */
export function videoBytes(seconds: number, bitsPerSecond: number) {
  const s = Math.max(0, seconds || 0), b = Math.max(0, bitsPerSecond || 0);
  return Math.ceil((s * (b + 320_000)) / 8 * 1.15) + 20 * 1024 * 1024;
}

/** short of room for `need` bytes: the warning to show (sizes rounded for people), else null */
export function shortOfRoom(need: number, left: number | null): string | null {
  if (left === null || !(need > 0) || left >= need) return null;
  const size = (b: number) => b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(1) + " GB" : Math.max(1, Math.round(b / 1024 ** 2)) + " MB";
  return `Low storage: this needs about ${size(need)} and about ${size(left)} is free. Free some space on your device so it does not stop halfway.`;
}
