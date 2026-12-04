/**
 * A Talking Reel's B-roll on the phone, as the website's "Pictures for what you say" (components/studio/engine.ts
 * brollAuto): the words said, in sentences; the AI picks the moments a picture helps (/api/studio/broll/plan); each is a
 * free stock photo first (Pexels, Pixabay, Unsplash: /api/studio/broll/stock), an AI picture only when none fits, laid
 * over the speaker from the moment its word is said (the owner, 2026-12-03: "ghante" -> a clock, "sher" -> a lion).
 * The pure parts, tested in tests/broll-auto.test.ts.
 */
export type Word = { text: string; start: number; end: number };
export type Sentence = { i: number; start: number; end: number; text: string };

const MAX_CHARS = 150, MAX_SEG = 12, GAP = 0.6;

/** the words in sentences: a full stop (। too), a pause over 0.6 s, 12 s or 150 letters end one (as the website's dub.ts) */
export function sentences(words: Word[]): Sentence[] {
  const out: Sentence[] = [];
  let cur: Word[] = [];
  const close = () => {
    if (!cur.length) return;
    const text = cur.map((w) => w.text.trim()).filter(Boolean).join(" ").replace(/\s+([,.?!।])/g, "$1").trim();
    if (text) out.push({ i: out.length, start: cur[0].start, end: cur[cur.length - 1].end, text });
    cur = [];
  };
  const ws = words.filter((w) => w.text && w.text.trim() && w.end >= w.start).sort((a, b) => a.start - b.start);
  ws.forEach((w, k) => {
    const next = ws[k + 1], chars = cur.reduce((n, x) => n + x.text.length + 1, 0) + w.text.length;
    if (cur.length && chars > MAX_CHARS) close();
    cur.push(w);
    if (/[.?!।॥]["')]*$/.test(w.text.trim()) || !next || next.start - w.end > GAP || w.end - cur[0].start > MAX_SEG) close();
  });
  close();
  return out;
}

const bare = (s: string) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** when a picture's word is said in its sentence (a word that starts with it counts: "ghante" in "ghanton"); the
 * sentence's start when it is not found */
export function wordAt(word: string, s: Sentence, words: Word[]): number {
  const key = bare(word);
  if (!key) return s.start;
  const stem = key.slice(0, Math.max(3, key.length - 2));
  const w = words.find((x) => x.start >= s.start - 0.05 && x.start <= s.end && bare(x.text).startsWith(stem));
  return w ? Math.max(s.start, w.start - 0.1) : s.start;
}

/** how long the picture stays: to the end of its sentence, at least 1.5 s, at most 2.6 s, never past the Reel */
export const shownUntil = (at: number, s: Sentence, len: number) => Math.min(Math.max(s.end, at + 1.5), at + 2.6, len);

/** how many pictures a Reel gets: about one per 15 s, 1 to 4 */
export const picturesFor = (len: number) => Math.min(4, Math.max(1, Math.round(len / 15)));
