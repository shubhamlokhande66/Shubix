// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import * as mb from "mediabunny";

// The device's own files (OPFS) and the worker, made up here: the real worker code (lib/disk/diskWriter.worker.ts) runs on
// this pretend disk, so both sides of lib/disk/diskTarget.ts are what is tested.
class FakeFile { bytes = new Uint8Array(0); size = 0; modified = Date.now();
  write(d: Uint8Array, at: number) { const end = at + d.length; if (end > this.bytes.length) { const b = new Uint8Array(Math.max(end, this.bytes.length * 2)); b.set(this.bytes.subarray(0, this.size)); this.bytes = b; } this.bytes.set(d, at); this.size = Math.max(this.size, end); this.modified = Date.now(); return d.length; } }
class FakeDir { files = new Map<string, FakeFile>(); dirs = new Map<string, FakeDir>();
  async getDirectoryHandle(n: string, o?: { create?: boolean }) { if (!this.dirs.has(n)) { if (!o?.create) throw new Error("NotFound"); this.dirs.set(n, new FakeDir()); } return this.dirs.get(n)!; }
  async getFileHandle(n: string, o?: { create?: boolean }) {
    if (!this.files.has(n)) { if (!o?.create) throw new Error("NotFound"); this.files.set(n, new FakeFile()); }
    const f = this.files.get(n)!;
    return { kind: "file", createSyncAccessHandle: async () => ({ write: (d: Uint8Array, o: { at: number }) => f.write(d, o.at), flush: () => undefined, close: () => undefined, truncate: (k: number) => { f.size = k; } }),
      getFile: async () => new File([f.bytes.slice(0, f.size)], n, { lastModified: f.modified }) };
  }
  async removeEntry(n: string) { this.files.delete(n); }
  async *entries() { for (const n of this.files.keys()) yield [n, await this.getFileHandle(n)]; }
}
const disk = new FakeDir();
const workerSelf: { onmessage?: (e: { data: unknown }) => void; postMessage?: (m: unknown) => void } = {};
class FakeWorker { onmessage?: (e: { data: unknown }) => void; onerror?: () => void;
  constructor() { workerSelf.postMessage = (m) => setTimeout(() => this.onmessage?.({ data: m }), 0); }
  postMessage(m: unknown) { setTimeout(() => workerSelf.onmessage?.({ data: m }), 0); }
  terminate() {} }

let diskTarget: typeof import("@/lib/disk/diskTarget").diskTarget, diskFile: typeof import("@/lib/disk/diskTarget").diskFile;
let diskNameOf: typeof import("@/lib/disk/diskTarget").diskNameOf, sweepDisk: typeof import("@/lib/disk/diskTarget").sweepDisk;
beforeAll(async () => {
  Object.defineProperty(globalThis, "navigator", { value: { storage: { getDirectory: async () => disk } }, configurable: true });
  (globalThis as Record<string, unknown>).self = workerSelf;
  (globalThis as Record<string, unknown>).Worker = FakeWorker;
  await import("@/lib/disk/diskWriter.worker");
  ({ diskTarget, diskFile, diskNameOf, sweepDisk } = await import("@/lib/disk/diskTarget"));
});

async function writeReel(seconds: number, fps: number, fastStart: false | "reserve") {
  const t = await diskTarget(mb, "reel");
  if (!t) throw new Error("no disk target");
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart }), target: t.target });
  const vs = new mb.EncodedVideoPacketSource("vp9"), as = new mb.EncodedAudioPacketSource("aac");
  const frames = Math.round(seconds * fps), audio = Math.ceil((seconds * 48000) / 1024);
  output.addVideoTrack(vs, { frameRate: fps, ...(fastStart ? { maximumPacketCount: frames + 60 } : {}) });
  output.addAudioTrack(as, fastStart ? { maximumPacketCount: audio + 60 } : {});
  await output.start();
  const vMeta = { decoderConfig: { codec: "vp09.00.10.08", codedWidth: 1080, codedHeight: 1920 } };
  const aMeta = { decoderConfig: { codec: "mp4a.40.2", numberOfChannels: 2, sampleRate: 48000, description: new Uint8Array([0x11, 0x90]) } };
  let a = 0;
  const addA = () => as.add(new mb.EncodedPacket(new Uint8Array(180).fill(a % 200), "key", (a * 1024) / 48000, 1024 / 48000), a ? undefined : aMeta);
  for (let f = 0; f < frames; f++) {
    // big pictures (40-60 KB): many MB in all, so the writes queue up behind the disk
    await vs.add(new mb.EncodedPacket(new Uint8Array(40_000 + (f % 9) * 2000).fill(f % 251), f % 30 ? "delta" : "key", f / fps, 1 / fps), f ? undefined : vMeta);
    while (a < audio && (a * 1024) / 48000 <= f / fps) { await addA(); a++; }
  }
  while (a < audio) { await addA(); a++; }
  await output.finalize();
  return { blob: await t.blob("video/mp4"), name: t.diskName, frames, audio };
}
const top = async (b: Blob) => { const d = new DataView(await b.slice(0, 8 << 20).arrayBuffer()), out: string[] = [];
  for (let p = 0; p + 8 <= d.byteLength && out.length < 4;) { const n = d.getUint32(p), t = String.fromCharCode(...[4, 5, 6, 7].map((i) => d.getUint8(p + i))); out.push(t); if (n < 8 || t === "mdat") break; p += n; }
  return out; };

describe("copies and the Reel written onto the device's disk (lib/disk/diskTarget.ts + its worker)", () => {
  it("writes an exported Reel with its index at the front, every packet there, read back from the disk", async () => {
    const r = await writeReel(30, 30, "reserve");   // ~40 MB: more than the bytes allowed on their way at once
    expect(r.blob.size).toBeGreaterThan(36e6);
    expect(r.blob.type).toBe("video/mp4");
    expect(await top(r.blob)).toEqual(["ftyp", "moov", "free", "mdat"]);
    const input = new mb.Input({ source: new mb.BlobSource(r.blob), formats: mb.ALL_FORMATS });
    expect((await (await input.getPrimaryVideoTrack())!.computePacketStats()).packetCount).toBe(r.frames);
    expect((await (await input.getPrimaryAudioTrack())!.computePacketStats()).packetCount).toBe(r.audio);
    // the bytes are the ones written: a picture read back is the one put in
    const pkt = await new mb.EncodedPacketSink((await input.getPrimaryVideoTrack())!).getPacket(10);
    expect(pkt!.data[0]).toBe((10 * 30) % 251);   // the picture at 10 s: frame 300
  });

  it("writes a clip's copy (index at the end) and knows it by its disk name", async () => {
    const r = await writeReel(4, 30, false);
    expect(await top(r.blob)).toEqual(["ftyp", "mdat"]);
    expect(diskNameOf(r.blob)).toBe(r.name);
    const again = await diskFile(r.name, "video/mp4");
    expect(again!.size).toBe(r.blob.size);
    expect(diskNameOf(again)).toBe(r.name);
    expect(await diskFile("not-there.bin")).toBeNull();
  });

  it("sweeps only old files nothing keeps", async () => {
    const keep = await writeReel(1, 30, false), lose = await writeReel(1, 30, false), fresh = await writeReel(1, 30, false);
    const dir = await disk.getDirectoryHandle("copies");
    dir.files.get(keep.name)!.modified = dir.files.get(lose.name)!.modified = Date.now() - 2 * 24 * 3600e3;
    await sweepDisk(new Set([keep.name]));
    expect(await diskFile(keep.name)).not.toBeNull();
    expect(await diskFile(lose.name)).toBeNull();
    expect(await diskFile(fresh.name)).not.toBeNull();   // a day old at least before it goes
  });
});
