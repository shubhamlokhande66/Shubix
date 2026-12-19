/** A story's narration joined from its sentences' speech, with each scene's and each word's time. One copy for the
 * website's studio (editBrain storyVoice) and the Android app's Story Maker (lib/story.ts storyNarration); each had the
 * same numbers in its own copy. Plain arithmetic on the samples: nothing is read or played here. */
export type NarrationScene = { a: number; b: number; text: string };
export type NarrationWord = { text: string; start: number; end: number };

/** `parts`: each sentence's speech (mono samples at `sr`), in the order of `sentences`. Each sentence without its silent
 * ends, then a short pause; a breath before the first and after the last. A word's time is its share of the sentence's
 * letters (the voice speaks at an even pace). */
export function stitchNarration(parts: Float32Array[], sr: number, sentences: string[]) {
  const trim = (x: Float32Array) => { let a = 0, b = x.length; while (a < b && Math.abs(x[a]) < 0.01) a++; while (b > a && Math.abs(x[b - 1]) < 0.01) b--; return x.subarray(Math.max(0, a - Math.round(0.03 * sr)), Math.min(x.length, b + Math.round(0.05 * sr))); };
  const lead = Math.round(0.35 * sr), gap = Math.round(0.32 * sr), tail = Math.round(0.8 * sr), cut = parts.map(trim);
  const N = lead + cut.reduce((q, x) => q + x.length, 0) + gap * Math.max(0, cut.length - 1) + tail, pcm = new Float32Array(N);
  const scenes: NarrationScene[] = [], words: NarrationWord[] = [];
  let o = lead;
  cut.forEach((x, k) => {
    pcm.set(x, o); const a = o / sr, b = (o + x.length) / sr; scenes.push({ a, b, text: sentences[k] });
    const ws = sentences[k].split(/\s+/).filter(Boolean), L = ws.reduce((q, w) => q + w.length + 1, 0); let c = 0;
    for (const w of ws) { const s0 = a + (b - a) * c / L; c += w.length + 1; words.push({ text: w, start: s0, end: a + (b - a) * c / L }); }
    o += x.length + gap;
  });
  return { pcm, sr, scenes, words, dur: N / sr };
}
