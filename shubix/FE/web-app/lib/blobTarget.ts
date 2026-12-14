/**
 * A copy made in the browser, written out piece by piece instead of held whole in the page's memory.
 *
 * mediabunny's BufferTarget keeps the whole file in one ArrayBuffer (and Fast Start 'in-memory' keeps every frame until the
 * end, then copies it once more): a 1080p copy of a few minutes of footage is hundreds of MB inside the page, and an
 * iPhone closes a tab past about 1.5 GB ("This webpage was reloaded because it was using significant memory"). Here the
 * file is written with its index at the end (Fast Start off: the least memory, mediabunny's docs), and each piece goes into
 * a Blob as it comes: the browser keeps Blobs out of the page (Chrome moves big ones to disk), so the page holds only the
 * file's first part, where the muxer comes back once at the end to write the media box's size.
 *
 * Use: `const t = blobTarget(mb); new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: false }), target: t.target })`,
 * then after `output.finalize()`: `t.blob(mime)`.
 *
 * A finished Reel keeps Fast Start (its index at the front: it plays at once when shared or opened from My Reels) with
 * `fastStart: 'reserve'`: the muxer leaves room at the start for the index and writes it there at the end. That room must
 * lie inside the start the page keeps: `blobTarget(mb, reserveHead(videoPackets, audioPackets))`.
 */
type Mb = typeof import("mediabunny");

/** the start of the file the page keeps by default (the muxer may write there again; the rest is only appended) */
const HEAD = 1 << 20;

/** The start to keep for an MP4 written with `fastStart: 'reserve'`: mediabunny's own upper bound for the index of this
 * many packets (stts, stss, ctts, stsc, stsz and co64 at their largest: under 36 bytes a packet), twice over, plus room
 * for the file's other boxes. A 3-minute 60 fps Reel is about 1.5 MB; never less than the default. */
export function reserveHead(...packets: number[]) {
  const n = packets.reduce((t, k) => t + Math.max(0, Math.ceil(k || 0)), 0);
  return Math.max(HEAD, n * 72 + (256 << 10));
}
/** pieces gathered up to this size before each Blob is made (fewer, bigger Blobs) */
const PIECE = 4 << 20;

export function blobTarget(mb: Mb, headBytes = HEAD) {
  const KEEP = Math.max(1 << 16, Math.ceil(headBytes)), head = new Uint8Array(KEEP);
  let headLen = 0, end = 0, pending: Uint8Array[] = [], pendingLen = 0;
  const parts: Blob[] = [];
  const flush = () => { if (pendingLen) { parts.push(new Blob(pending as BlobPart[])); pending = []; pendingLen = 0; } };
  const write = (data: Uint8Array, position: number) => {
    let d = data, p = position;
    // the part inside the kept start: written (or written again) in place. A gap there is the room reserved for the index
    // ('reserve': the muxer jumps past it and fills it at the end); it stays zeros until then
    if (p < KEEP) {
      const n = Math.min(d.length, KEEP - p);
      head.set(d.subarray(0, n), p); headLen = Math.max(headLen, p + n); end = Math.max(end, headLen);
      d = d.subarray(n); p += n;
      if (!d.length) return;
    }
    // past the kept start, the file only grows (a jump past the kept start would leave a hole the page cannot fill later)
    if (p !== end) throw new Error("blobTarget: a write away from the end of the file");
    pending.push(d.slice()); pendingLen += d.length; end += d.length;
    if (pendingLen >= PIECE) flush();
  };
  const writable = new WritableStream<{ type: "write"; data: Uint8Array; position: number }>({ write: (c) => write(c.data, c.position) });
  const target = new mb.StreamTarget(writable as unknown as WritableStream<import("mediabunny").StreamTargetChunk>);
  return {
    target,
    /** the file (call after the output is finalized) */
    blob(type: string) { flush(); return new Blob([head.slice(0, headLen), ...parts], { type }); },
  };
}
