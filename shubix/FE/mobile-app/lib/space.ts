/**
 * Room on the phone before work that writes big files: a heavy clip's edit copy and the export (the website's
 * lib/spaceLeft.ts, which can only guess; here Android says exactly how much is free). A file that does not fit stops
 * halfway (Media3 fails near the end, after minutes of work), so a clear "free some space" comes first instead.
 */

/** bytes free where the app writes, from `read` (ShubixVideoModule.kt freeSpace: passed in, so the engine runs in tests
 * without the native module); null when unknown or an older app without it */
export function freeBytes(read?: () => number | undefined): number | null {
  try { const n = read?.(); return typeof n === "number" && n >= 0 ? n : null; } catch { return null; }
}

/** kept free beyond the file itself: the phone needs room to go on working */
export const SPARE = 200 * 1024 * 1024;

/** what a video of `seconds` at `bitsPerSecond` takes, with its sound and a little to spare */
export function videoBytes(seconds: number, bitsPerSecond: number) {
  const s = Math.max(0, seconds || 0), b = Math.max(0, bitsPerSecond || 0);
  return Math.ceil((s * (b + 320_000)) / 8 * 1.15);
}

const size = (b: number) => b >= 1024 ** 3 ? (b / 1024 ** 3).toFixed(1) + " GB" : Math.max(1, Math.round(b / 1024 ** 2)) + " MB";

/** the message when `need` bytes (plus SPARE) do not fit in `free`; null when they do or the room is unknown */
export function shortOfRoom(need: number, free: number | null, what: string): string | null {
  if (free === null || !(need > 0) || free >= need + SPARE) return null;
  return `Not enough free space on your phone for ${what}: it needs about ${size(need + SPARE)} and ${size(free)} is free. Free some space and try again.`;
}
