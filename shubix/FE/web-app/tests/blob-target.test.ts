// @vitest-environment node
import { describe, expect, it } from "vitest";
import * as mb from "mediabunny";
import { blobTarget, reserveHead } from "@/lib/blobTarget";
import { shortOfRoom, videoBytes } from "@/lib/spaceLeft";

// An MP4 written the way the export writes it (fastStart 'reserve' into blobTarget), from made-up packets: no encoder
// needed, the file's layout is what is checked
async function writeReel(seconds: number, fps: number, room: { v: number; a: number }) {
  const t = blobTarget(mb, reserveHead(room.v, room.a));
  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "reserve" }), target: t.target });
  const vs = new mb.EncodedVideoPacketSource("vp9"), as = new mb.EncodedAudioPacketSource("aac");
  output.addVideoTrack(vs, { frameRate: fps, maximumPacketCount: room.v });
  output.addAudioTrack(as, { maximumPacketCount: room.a });
  await output.start();
  const frames = Math.round(seconds * fps), audio = Math.ceil((seconds * 48000) / 1024);
  const vMeta = { decoderConfig: { codec: "vp09.00.10.08", codedWidth: 1080, codedHeight: 1920 } };
  const aMeta = { decoderConfig: { codec: "mp4a.40.2", numberOfChannels: 2, sampleRate: 48000, description: new Uint8Array([0x11, 0x90]) } };
  let a = 0;
  for (let f = 0; f < frames; f++) {
    const ts = f / fps;
    await vs.add(new mb.EncodedPacket(new Uint8Array(400 + (f % 7)).fill(f % 251), f % 60 ? "delta" : "key", ts, 1 / fps), f ? undefined : vMeta);
    while (a < audio && (a * 1024) / 48000 <= ts) {
      await as.add(new mb.EncodedPacket(new Uint8Array(180).fill(7), "key", (a * 1024) / 48000, 1024 / 48000), a ? undefined : aMeta);
      a++;
    }
  }
  while (a < audio) { await as.add(new mb.EncodedPacket(new Uint8Array(180).fill(7), "key", (a * 1024) / 48000, 1024 / 48000), a ? undefined : aMeta); a++; }
  await output.finalize();
  return { blob: t.blob("video/mp4"), frames, audio };
}
const boxes = async (blob: Blob) => {
  const b = new DataView(await blob.slice(0, 8 << 20).arrayBuffer()), out: string[] = [];
  for (let p = 0; p + 8 <= b.byteLength && out.length < 4;) {
    const size = b.getUint32(p), type = String.fromCharCode(b.getUint8(p + 4), b.getUint8(p + 5), b.getUint8(p + 6), b.getUint8(p + 7));
    out.push(type); if (size < 8 || type === "mdat") break; p += size;
  }
  return out;
};

describe("the exported Reel, written piece by piece (blobTarget + fastStart 'reserve')", () => {
  it("keeps its index at the front, before the pictures (plays at once when shared)", async () => {
    const r = await writeReel(20, 30, { v: 20 * 30 + 120, a: 20 * 50 + 200 });
    expect((await boxes(r.blob)).slice(0, 4)).toEqual(["ftyp", "moov", "free", "mdat"]);
  });

  it("has every picture and sound packet, read back", async () => {
    const r = await writeReel(12, 60, { v: 12 * 60 + 180, a: 12 * 50 + 200 });
    const input = new mb.Input({ source: new mb.BlobSource(r.blob), formats: mb.ALL_FORMATS });
    const v = await input.getPrimaryVideoTrack(), a = await input.getPrimaryAudioTrack();
    expect((await v!.computePacketStats()).packetCount).toBe(r.frames);
    expect((await a!.computePacketStats()).packetCount).toBe(r.audio);
    expect(await input.computeDuration()).toBeCloseTo(12, 1);
  });

  it("keeps room enough at the front for a long 60 fps Reel", () => {
    // 10 minutes at 60 fps with its sound: mediabunny's own bound is under 36 bytes a packet
    const v = 600 * 60, a = 600 * 50;
    expect(reserveHead(v, a)).toBeGreaterThan(36 * (v + a) + 64 * 1024);
    expect(reserveHead(10, 10)).toBe(1 << 20);   // never under the default
  });
});

describe("room on the device (lib/spaceLeft.ts)", () => {
  it("warns only when the room is clearly short", () => {
    const need = videoBytes(60, 16e6);   // a 1-minute 4K Reel
    expect(need).toBeGreaterThan(120e6);
    expect(shortOfRoom(need, null)).toBeNull();          // the browser does not say: nothing on a guess
    expect(shortOfRoom(need, need * 2)).toBeNull();
    expect(shortOfRoom(need, 50e6)).toMatch(/^Low storage: this needs about \d+ MB and about 48 MB is free/);
    expect(shortOfRoom(3 * 1024 ** 3, 1024 ** 3)).toMatch(/about 3\.0 GB and about 1\.0 GB/);
  });
});
