// The app's own engine with no page (as native-engine.test.ts), on clips made up with known faults: each has a stretch that is
// too dark to see or soft, and they differ in length and movement. Shared by the engine tests (it was exported from
// edit-repairs.test.ts, so every file that imported it ran all of that file's tests again).
import { songAnalysis } from "@mobile/core/engine/studio/song";
import { createNativeEngine } from "../../lib/nativeEngine";

export const SR = 22050;
export function song(seconds: number) {
  const n = seconds * SR, x = new Float32Array(n);
  for (let b = 0; b * 0.5 < seconds; b++) for (let i = 0; i < 2000 && b * 11025 + i < n; i++) x[b * 11025 + i] = Math.exp(-i / 300) * Math.sin(i * 0.05);
  return x;
}
export type Sample = { t: number; m: number; b: number; sh: number };
export type Shot = { start: number; end: number; src: number; in: number; scaleR: number; sp: { pos: (l: number) => number }; byDir?: boolean };
export type State = { edit: Shot[]; sources: { dur: number; shMed?: number; samples: Sample[] }[]; beats: number[]; editTakes: { tried: number; kept: number; fixedDark: number; addedClips: number } };

export function world(nClips: number, seed: number, o: { pop?: boolean; face?: { x: number; y: number; s: number }; still?: boolean; mono?: Float32Array; sr?: number } = {}) {
  let r = seed; const rnd = () => { r = (r * 16807) % 2147483647; return (r - 1) / 2147483646; };
  const mono = o.mono ?? song(30), clips: Record<string, { dur: number; samples: Record<string, number>[] }> = {}, paths: { path: string; name: string }[] = [];
  for (let c = 0; c < nClips; c++) {
    const dur = 3 + Math.floor(rnd() * 8), n = dur * 10, badA = Math.floor(rnd() * n), badLen = Math.floor(n * (0.2 + 0.4 * rnd())), dark = rnd() < 0.5, base = 0.2 + rnd() * 0.6;
    const samples = Array.from({ length: n }, (_, i) => { const bad = i >= badA && i < badA + badLen;
      return { t: i / 10, m: o.still && i < n / 2 ? 0.0005 : Math.max(0.005, base * (0.5 + rnd())) * 0.1, b: bad && dark ? 0.03 : 0.35 + 0.3 * rnd(), cx: 0.5, sh: bad && !dark ? 20 : 90 + 30 * rnd(), sx: 0.5, sy: 0.5, sw: 0.2, gx: 0, gy: 0, ax: 0.5, ay: 0.5, aw: 0.3 }; });
    clips[`/c${c}.mp4`] = { dur, samples }; paths.push({ path: `/c${c}.mp4`, name: `c${c}.mp4` });
  }
  const ok = (body: unknown) => ({ ok: true, status: 200, text: async () => String(body), json: async () => body, arrayBuffer: async () => body as ArrayBuffer });
  const fetcher = async (url: string, init?: { method?: string; body?: unknown }) => {
    const u = new URL(url), path = u.pathname.slice(1), p = u.searchParams.get("p") ?? "";
    if (path === "sound") { const out = new ArrayBuffer(8 + mono.byteLength), v = new DataView(out); v.setInt32(0, o.sr ?? SR, true); v.setInt32(4, 1, true); new Float32Array(out, 8).set(mono); return ok(out); }
    if (path === "song") {
      const b = init!.body as Uint8Array, len = new DataView(b.buffer, b.byteOffset).getUint32(0, true), o = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + len)));
      const m = new Float32Array(b.slice(4 + len).buffer), a = songAnalysis(m, o.sr, o);
      return ok({ ...a, rmsF: Array.from(a.rmsF as unknown as Float32Array), pfArr: Array.from(a.pfArr as unknown as Float32Array), onEnv: Array.from(a.onEnv as unknown as Float64Array) });
    }
    if (path === "probe") return ok({ dur: clips[p].dur, w: 1080, h: 1920 });
    if (path === "scan") return ok(`0.5\n${JSON.stringify({ samples: clips[p].samples, scenes: [] })}\n`);
    // a face in every frame (BlazeFace's finds, as ClipFaces.kt gives them), when asked
    if (path === "faces") return ok(`${JSON.stringify(o.face ? Array.from({ length: clips[p].dur * 5 }, (_, i) => ({ t: i / 5, rects: [{ ...o.face, sc: 0.9 }] })) : [])}\n`);
    // the subject pop (SubjectPop.kt), when asked: a car-like subject in the middle of every frame, cut out as a PNG
    if (o.pop && path === "popmask") { const n = 320 * 320, b = new Uint8Array(1 + n * 5); b[0] = 1;
      for (let y = 0; y < 320; y++) for (let x = 0; x < 320; x++) b[1 + y * 320 + x] = x > 60 && x < 260 && y > 150 && y < 250 ? 250 : 5;
      b.fill(120, 1 + n); return ok(b.buffer); }
    if (o.pop && path === "popcut") return ok({ path: "/pop.png", w: 640, h: 320 });
    return { ok: false, status: 404, text: async () => "no", json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) };
  };
  return { e: createNativeEngine({ base: "http://phone", key: "k", apiWait: 0, fetch: fetcher }), paths, clips };
}
