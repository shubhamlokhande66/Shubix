import { describe, expect, it } from "vitest";
import { createNativeEngine } from "../lib/nativeEngine";

// AI dub on the phone (the website's makeDub, engine/brain/dub.ts, 2026-12-03): chosen before a Talking Reel is made,
// the talk's words are heard, translated and said by an AI voice where each sentence was said; the Reel's sound is that
// voice, as long as the talk was. A failed dub keeps the person's own voice and the Reel is still made.
const SR = 16000;
function talkSound(n: number, on: number, off: number) {
  const x = new Float32Array(Math.round(n * (on + off) * SR));
  let r = 7; const rnd = () => { r = (r * 16807) % 2147483647; return (r - 1) / 2147483646 - 0.5; };
  for (let k = 0; k < n; k++) {
    const a = Math.round(k * (on + off) * SR);
    for (let i = 0; i < x.length - a; i++) x[a + i] = i < on * SR ? 0.3 * Math.sin(i * 0.07) * (0.6 + rnd()) : 0.002 * rnd();
  }
  return x;
}
/** a 24 kHz WAV of `secs` of a tone: the AI voice's sentence */
function wav(secs: number) {
  const n = Math.round(secs * 24000), b = new ArrayBuffer(44 + n * 2), v = new DataView(b), s = (o: number, t: string) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); s(8, "WAVE"); s(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 24000, true); v.setUint32(28, 48000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(8000 * Math.sin(i * 0.05)), true);
  return b;
}
function phone(sound: Float32Array, translate = true) {
  const dur = sound.length / SR, asked: string[] = [];
  const samples = Array.from({ length: Math.floor(dur * 10) }, (_, i) => ({ t: i / 10, m: 0.01, b: 0.5, cx: 0.5, sh: 100, sx: 0.5, sy: 0.5, sw: 0 }));
  const ok = (body: unknown) => ({ ok: true, status: 200, text: async () => String(body), json: async () => body, arrayBuffer: async () => body as ArrayBuffer });
  const no = (status: number) => ({ ok: false, status, text: async () => "no", json: async () => ({ error: { message: "The translation failed." } }), arrayBuffer: async () => new ArrayBuffer(0) });
  const fetcher = async (url: string, o?: { method?: string }) => {
    const path = new URL(url).pathname.slice(1); asked.push(path);
    if (path === "sound") { const out = new ArrayBuffer(8 + sound.byteLength), v = new DataView(out); v.setInt32(0, SR, true); v.setInt32(4, 1, true); new Float32Array(out, 8).set(sound); return ok(out); }
    if (path === "probe") return ok({ dur, w: 1080, h: 1920 });
    if (path === "scan") return ok(`0.5\n${JSON.stringify({ samples, scenes: [] })}\n`);
    if (path === "faces") return ok("[]\n");
    // Shubix's server: the words (one sentence per spoken part), the translation, the AI voice
    if (path === "api/studio/transcribe") return ok({ words: [0, 1, 2].flatMap((k) => [{ text: "hello", start: k * 2.4 + 0.2, end: k * 2.4 + 0.9 }, { text: "there.", start: k * 2.4 + 1, end: k * 2.4 + 1.8 }]) });
    if (path === "api/studio/translate") return translate ? ok({ lines: [0, 1, 2].map((i) => ({ i, text: "नमस्ते" })) }) : no(400);
    if (path === "api/studio/speak") return o?.method === "POST" ? ok(wav(1.2)) : ok({ available: true, voices: [{ key: "openai:nova", label: "Nova" }] });
    return no(404);
  };
  return { e: createNativeEngine({ base: "http://phone", key: "k", apiWait: 0, fetch: fetcher as never }), asked };
}
type Talk = { voice: Float32Array; orig: Float32Array; sig: string };
const stateOf = (e: ReturnType<typeof createNativeEngine>) => (e.host() as unknown as { ES: { talk: Talk; buf: { duration: number }; edit: unknown[]; dub?: { lang: string; voice: string } } }).ES;

describe("AI dub of a Talking Reel on the phone", () => {
  it("says the talk in the language chosen, each sentence where it was said, the Reel as long as the talk", async () => {
    const plain = phone(talkSound(3, 2, 1.5));
    await plain.e.call("clips", { paths: [{ path: "/talk.mp4", name: "talk.mp4" }] });
    await plain.e.call("talk", { captions: false });
    const { e, asked } = phone(talkSound(3, 2, 1.5));
    await e.call("clips", { paths: [{ path: "/talk.mp4", name: "talk.mp4" }] });
    await e.call("talk", { captions: false, dub: "hi" });
    const ES = stateOf(e);
    expect(ES.dub).toMatchObject({ lang: "hi", voice: "openai:nova" });
    expect(ES.talk.sig).toContain("|dub:hi:openai:nova");
    expect(ES.talk.voice).not.toBe(ES.talk.orig);   // the AI voice, the person's own kept to go back to
    expect(ES.buf.duration).toBeCloseTo(stateOf(plain.e).buf.duration, 2);
    expect(ES.edit.length).toBe(stateOf(plain.e).edit.length);
    expect(asked.filter((p) => p === "api/studio/speak").length).toBe(4);   // the voices asked once, then 3 sentences
  });
  it("keeps the person's own voice when the dub fails, and the Reel is made", async () => {
    const { e } = phone(talkSound(3, 2, 1.5), false);
    await e.call("clips", { paths: [{ path: "/talk.mp4", name: "talk.mp4" }] });
    const r = await e.call("talk", { captions: false, dub: "mr" }) as { shots: number };
    const ES = stateOf(e);
    expect(r.shots).toBeGreaterThan(0);
    expect(ES.dub).toBeUndefined();
    expect(ES.talk.voice).toBe(ES.talk.orig);
  });
});
