/* Story Maker on the phone (the Story Maker canvas, approved 2026-12-14; the website's components/story/StoryMaker.tsx):
 * Shubix plans the scenes and finds (or makes) a picture for each (/api/studio/story, /story/picture), the narration is
 * the server's AI voice, charged once per story (/api/studio/story/voice), joined here as the website's engine.ts
 * storyVoice joins it (each sentence without its silent ends, a short pause between). The song, if any, plays softly
 * under it. The engine then lays the pictures on the narration (brain reel.ts storyEdit) with the story's own words as
 * the captions. */
import { Directory, File, Paths } from "expo-file-system";
import { sentencesOf } from "@mobile/core/lib/story-style";
import { pcmOfWav } from "./nativeEngine";
import { readMono, serverCall } from "./engine";

export type StoryScene = { a: number; b: number; text: string };
export type StoryWord = { text: string; start: number; end: number };
export type StoryPicture = { uri: string; credit: string };
type Say = (step: "pics" | "voice", p: number, detail?: string) => void;

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function fromBase64(s: string) {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, ""), out = new Uint8Array(Math.floor(clean.length * 3 / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const n = (B64.indexOf(clean[i]) << 18) | (B64.indexOf(clean[i + 1]) << 12) | ((B64.indexOf(clean[i + 2]) & 63) << 6) | (B64.indexOf(clean[i + 3]) & 63);
    if (o < out.length) out[o++] = (n >> 16) & 255;
    if (o < out.length && clean[i + 2] !== undefined) out[o++] = (n >> 8) & 255;
    if (o < out.length && clean[i + 3] !== undefined) out[o++] = n & 255;
  }
  return out;
}
function folder(id: string) {
  const dir = new Directory(Paths.document, "projects", id);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Pictures: the scenes planned, then a picture for each, kept in the Reel's folder (a scene without one keeps the one before) */
export async function storyPictures(id: string, text: string, style: string, say: Say) {
  const sentences = sentencesOf(text);
  say("pics", 0.02, "Reading your story");
  const plan = await serverCall("/api/studio/story", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sentences, style }) }) as { scenes: unknown[]; characters: unknown; per: number };
  const n = plan.scenes.length, seen: string[] = [], out: StoryPicture[] = [], reelId = "story" + Date.now().toString(36);
  for (let i = 0; i < n; i++) {
    say("pics", i / n, `Scene ${i + 1} of ${n}`);
    let pic: { image: string; ref: string; credit: string } | null = null;
    try { pic = await serverCall("/api/studio/story/picture", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ scene: plan.scenes[i], style, characters: plan.characters, skip: seen, reelId, i }) }) as { image: string; ref: string; credit: string }; }
    catch (e) { if (!out.length) throw e; }
    if (!pic) { out.push(out[out.length - 1]); continue; }
    if (pic.ref) seen.push(pic.ref);
    const f = new File(folder(id), `scene-${i + 1}.jpg`);
    f.write(fromBase64(pic.image.slice(pic.image.indexOf(",") + 1)));
    out.push({ uri: f.uri, credit: `Scene ${i + 1}: ${pic.credit}` });
  }
  say("pics", 1);
  return { pictures: out, per: plan.per };
}

/** the narration: every sentence in one request (charged once), joined with its timing; the song softly under it */
export async function storyNarration(id: string, text: string, voice: string, song: { uri: string } | null, say: Say) {
  const ss = sentencesOf(text);
  say("voice", 0.1);
  const j = await serverCall("/api/studio/story/voice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ sentences: ss, voice }) }) as { parts?: string[] };
  const parts = (j.parts ?? []).map((b) => { const u = fromBase64(b); return pcmOfWav(u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer); });
  if (parts.length !== ss.length || !parts.length) throw new Error("The narration could not be made. Please try again.");
  const sr = parts[0].sr;
  // (as the website's storyVoice: each sentence without its silent ends, then a short pause; a breath before and after)
  const trim = (x: Float32Array) => { let a = 0, b = x.length; while (a < b && Math.abs(x[a]) < 0.01) a++; while (b > a && Math.abs(x[b - 1]) < 0.01) b--; return x.subarray(Math.max(0, a - Math.round(0.03 * sr)), Math.min(x.length, b + Math.round(0.05 * sr))); };
  const lead = Math.round(0.35 * sr), gap = Math.round(0.32 * sr), tail = Math.round(0.8 * sr), cut = parts.map((p) => trim(p.pcm));
  const N = lead + cut.reduce((q, x) => q + x.length, 0) + gap * (cut.length - 1) + tail, pcm = new Float32Array(N), scenes: StoryScene[] = [], words: StoryWord[] = [];
  let o = lead;
  cut.forEach((x, k) => {
    pcm.set(x, o); const a = o / sr, b = (o + x.length) / sr; scenes.push({ a, b, text: ss[k] });
    const ws = ss[k].split(/\s+/).filter(Boolean), L = ws.reduce((q, w) => q + w.length + 1, 0); let c = 0;
    for (const w of ws) { const s0 = a + (b - a) * c / L; c += w.length + 1; words.push({ text: w, start: s0, end: a + (b - a) * c / L }); }
    o += x.length + gap;
  });
  say("voice", 0.7, "Setting the sound");
  if (song) {   // the song under the voice, softly, faded out at the end
    const s = await readMono(song.uri), step = s.sr / sr, fade = Math.round(1.5 * sr);
    for (let i = 0; i < N; i++) { const k = Math.floor(i * step); if (k >= s.mono.length) break; const g = 0.22 * Math.min(1, (N - i) / fade); pcm[i] += s.mono[k] * g; }
  }
  let pk = 0; for (let i = 0; i < N; i++) pk = Math.max(pk, Math.abs(pcm[i]));
  const gain = pk > 0.98 ? 0.98 / pk : 1;
  const dv = new DataView(new ArrayBuffer(44 + N * 2)), str = (at: number, t: string) => { for (let i = 0; i < t.length; i++) dv.setUint8(at + i, t.charCodeAt(i)); };
  str(0, "RIFF"); dv.setUint32(4, 36 + N * 2, true); str(8, "WAVE"); str(12, "fmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); str(36, "data"); dv.setUint32(40, N * 2, true);
  for (let i = 0; i < N; i++) dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, pcm[i] * gain)) * 32767, true);
  const f = new File(folder(id), "story.wav");
  f.write(new Uint8Array(dv.buffer));
  say("voice", 1);
  return { uri: f.uri, scenes, words, dur: N / sr };
}
