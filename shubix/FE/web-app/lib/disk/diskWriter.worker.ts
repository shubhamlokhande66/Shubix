/// <reference lib="webworker" />
/**
 * Writes the clips' copies and the exported Reel into the site's own files on the device (the Origin Private File
 * System), for lib/disk/diskTarget.ts. Only a worker may write there piece by piece at any place in the file (a sync
 * access handle: Chrome, Android, Safari 16.4+ and every iPhone browser since iOS 16.4). What is written is on the
 * device's disk, not in the page: an iPhone keeps a Blob made in the page in memory, so ten copies of 10 GB clips (about
 * 1 GB each) closed the tab; files here cost no memory however many and however big.
 *
 * In: { id, op: "open" | "write" | "close" | "drop", name, data?, at? }. Out: { id, ok, error? }.
 * Older Safari returned promises from the handle's methods: every call is awaited (a number awaited is the number).
 */
type In = { id: number; op: "open" | "write" | "close" | "drop"; name: string; data?: Uint8Array; at?: number };
type Handle = { write(d: Uint8Array, o: { at: number }): number | Promise<number>; flush(): void | Promise<void>; close(): void | Promise<void>; truncate(n: number): void | Promise<void> };

const DIR = "copies";
const handles = new Map<string, Handle>();
const folder = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(DIR, { create: true });

async function run(m: In) {
  if (m.op === "open") {
    const fh = await (await folder()).getFileHandle(m.name, { create: true });
    const h = await (fh as unknown as { createSyncAccessHandle(): Promise<Handle> }).createSyncAccessHandle();
    await h.truncate(0);
    handles.set(m.name, h);
  } else if (m.op === "write") {
    const h = handles.get(m.name), d = m.data!;
    if (!h) throw new Error("not open");
    for (let off = 0; off < d.length;) {
      const n = await h.write(d.subarray(off), { at: (m.at || 0) + off });
      if (!(n > 0)) throw new Error("the disk took nothing (full?)");
      off += n;
    }
  } else if (m.op === "close") {
    const h = handles.get(m.name);
    if (h) { handles.delete(m.name); await h.flush(); await h.close(); }
  } else if (m.op === "drop") {
    const h = handles.get(m.name);
    if (h) { handles.delete(m.name); try { await h.close(); } catch { /* gone already */ } }
    try { await (await folder()).removeEntry(m.name); } catch { /* not there */ }
  }
}

// one message after another, in order: writes to a file never overtake each other or its close
let chain: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<In>) => {
  const m = e.data;
  chain = chain.then(() => run(m)).then(
    () => (self as unknown as Worker).postMessage({ id: m.id, ok: true }),
    (err) => (self as unknown as Worker).postMessage({ id: m.id, ok: false, error: String((err && err.message) || err) }),
  );
};
export {};
