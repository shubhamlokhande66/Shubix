/**
 * A video made in the browser (a clip's copy, the exported Reel) written straight to the device's disk, into the site's
 * own files (OPFS), through lib/disk/diskWriter.worker.ts. What comes back is a File read from the disk: it costs the
 * page no memory, on any phone, however big.
 *
 * Why: lib/blobTarget.ts keeps the page's memory low on Chrome (it moves big Blobs to disk), but an iPhone (Safari, and
 * Chrome on iPhone, which is Safari inside) keeps every Blob made in the page in memory: the copies of ten 10 GB clips
 * (about 1 GB each) would be 10 GB there, and the tab is closed long before. Where this cannot work (an older browser, a
 * private window, the worker does not start) `diskTarget` gives null and the caller writes with blobTarget as before.
 *
 * Use: `const t = await diskTarget(mb, "edit") ?? blobTarget(mb)`, `new mb.Output({ ..., target: t.target })`, then after
 * `output.finalize()`: `await t.blob(mime)`; the file's name for keeping it (diskName), and `drop()` when not used.
 */
type Mb = typeof import("mediabunny");
type Reply = { id: number; ok: boolean; error?: string };

export const DISK_DIR = "copies";
/** pieces gathered up to this size before each goes to the worker */
const PIECE = 4 << 20;
/** bytes on their way to the disk before the muxer waits (the page holds at most this much) */
const IN_FLIGHT = 32 << 20;

let worker: Worker | null = null, broken = false, nextId = 1;
/** the disk name of each file read back from the disk (kept with a draft by its name, never copied into IndexedDB) */
const names = new WeakMap<Blob, string>();
export const diskNameOf = (b: unknown): string | null => (b instanceof Blob && names.get(b)) || null;
const waiting = new Map<number, { ok: () => void; no: (e: Error) => void }>();

function ask(op: string, name: string, data?: Uint8Array, at?: number): Promise<void> {
  if (!worker) return Promise.reject(new Error("no disk writer"));
  const id = nextId++;
  return new Promise<void>((ok, no) => {
    waiting.set(id, { ok, no });
    worker!.postMessage({ id, op, name, data, at }, data ? [data.buffer] : []);
  });
}
function start(): boolean {
  if (worker) return true;
  if (broken || typeof Worker === "undefined" || typeof navigator === "undefined" || !navigator.storage?.getDirectory) return false;
  try {
    worker = new Worker(new URL("./diskWriter.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<Reply>) => {
      const w = waiting.get(e.data.id); if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.ok) w.ok(); else w.no(new Error(e.data.error || "the file could not be written"));
    };
    worker.onerror = () => { broken = true; for (const w of waiting.values()) w.no(new Error("the disk writer stopped")); waiting.clear(); worker?.terminate(); worker = null; };
    return true;
  } catch { broken = true; return false; }
}
const inTime = <T,>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error("the disk did not answer")), ms))]);

/** a file kept on the disk, by its name (null when it is gone: the browser cleared the site's data, or swept) */
export async function diskFile(name: string, type = ""): Promise<Blob | null> {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) return null;
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(DISK_DIR);
    const f = await (await dir.getFileHandle(name)).getFile();
    if (!f.size) return null;
    const b = type ? f.slice(0, f.size, type) : f; names.set(b, name); return b;
  } catch { return null; }
}

/** Files on the disk that nothing keeps any more (`keep`: the names still kept), older than `age` ms (a copy being written
 * now, or in another tab, is never taken). Never throws. */
export async function sweepDisk(keep: Set<string>, age = 24 * 3600e3) {
  try {
    if (typeof navigator === "undefined" || !navigator.storage?.getDirectory) return 0;
    const dir = await (await navigator.storage.getDirectory()).getDirectoryHandle(DISK_DIR, { create: true });
    let n = 0;
    for await (const [name, h] of (dir as unknown as { entries(): AsyncIterable<[string, FileSystemHandle]> }).entries()) {
      if (keep.has(name) || h.kind !== "file") continue;
      try { const f = await (h as FileSystemFileHandle).getFile(); if (Date.now() - f.lastModified < age) continue; await dir.removeEntry(name); n++; } catch { /* in use */ }
    }
    return n;
  } catch { return 0; }
}

export async function diskTarget(mb: Mb, kind: string) {
  if (!start()) return null;
  const name = kind.replace(/[^a-z0-9-]/gi, "") + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8) + ".bin";
  try { await inTime(ask("open", name), 8000); }
  catch (e) { console.info("disk copy not used:", e instanceof Error ? e.message : e); broken = true; return null; }

  let pend: Uint8Array[] = [], pendAt = 0, pendLen = 0, failed: Error | null = null, flying = 0;
  // the writes on their way, oldest first (the worker does them in order, so the oldest is always the next to end)
  const line: Promise<void>[] = [];
  const send = async () => {
    if (!pendLen) return;
    const data = new Uint8Array(pendLen); let o = 0; for (const p of pend) { data.set(p, o); o += p.length; }
    const at = pendAt, len = pendLen; pend = []; pendLen = 0;
    flying += len;
    const job: Promise<void> = ask("write", name, data, at)
      .catch((e) => { failed = failed || e; })
      .finally(() => { flying -= len; const i = line.indexOf(job); if (i >= 0) line.splice(i, 1); });
    line.push(job);
    // the disk is slower than the encoder: the muxer waits here, so the page never holds more than IN_FLIGHT
    while (flying > IN_FLIGHT && line.length && !failed) await line[0];
  };
  const write = async (data: Uint8Array, position: number) => {
    if (failed) throw failed;
    // a piece that follows the one gathered is added to it; any other (the muxer going back to the file's start) is sent alone
    if (pendLen && position === pendAt + pendLen && pendLen < PIECE) { pend.push(data.slice()); pendLen += data.length; return; }
    await send();
    pend = [data.slice()]; pendAt = position; pendLen = data.length;
  };
  const writable = new WritableStream<{ type: "write"; data: Uint8Array; position: number }>({ write: (c) => write(c.data, c.position) });
  const target = new mb.StreamTarget(writable as unknown as WritableStream<import("mediabunny").StreamTargetChunk>);
  return {
    target,
    /** the name the file is kept by on the disk */
    diskName: name,
    /** the finished file, read from the disk (call after the output is finalized) */
    async blob(type: string): Promise<Blob> {
      await send(); await Promise.all(line);
      if (failed) throw failed;
      await ask("close", name);
      const f = await diskFile(name, type);
      if (!f) throw new Error("the copy is not on the disk");
      return f;
    },
    /** take the file away (not finished, or not used) */
    drop() { void ask("drop", name).catch(() => undefined); },
  };
}
