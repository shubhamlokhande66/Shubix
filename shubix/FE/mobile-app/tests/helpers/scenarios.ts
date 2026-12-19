// Every way a Beat Reel is made on the phone, made with the app's own engine (no page) and checked for the same rules.
// The app is live on Google Play: a rule broken in one corner (a style, an order, the "as long as my clips" box, a song
// length, few or many clips) is found here by name, with every rule it broke at once, before a person meets it.
import { expect } from "vitest";
import { SR, song, world } from "./world";

/** a song as songs are: 120 BPM, a quiet intro (pad, soft kick), a build (hats come in, louder), a drop (kick, snare,
 * hats, bass, loud), a break (pad only), then the drop again; the test click (song()) is one flat part, a "break"
 * everywhere, so the styles could not show what they do with drops and breaks */
export function realSong(seconds: number) {
  const n = seconds * SR, x = new Float32Array(n), beat = 0.5;
  let r = 7; const noise = () => { r = (r * 16807) % 2147483647; return (r - 1) / 1073741823 - 1; };   // the same song every run
  const part = (t: number) => { const c = t % 32; return c < 8 ? "intro" : c < 14 ? "build" : c < 24 ? "drop" : c < 28 ? "break" : "drop"; };
  const hit = (at: number, len: number, f: (k: number, tt: number) => number) => { const a = Math.floor(at * SR); for (let k = 0; k < len * SR && a + k < n; k++) x[a + k] += f(k, k / SR); };
  for (let b = 0; b * beat < seconds; b++) {
    const t = b * beat, p = part(t), g = p === "drop" ? 1 : p === "build" ? 0.35 + 0.5 * ((t % 32) - 8) / 6 : p === "intro" ? 0.25 : 0;
    if (g) hit(t, 0.25, (k, tt) => g * 0.9 * Math.exp(-tt * 18) * Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-tt * 30)) * tt));   // kick
    if (p === "drop" && b % 2) hit(t, 0.18, (k, tt) => 0.5 * Math.exp(-tt * 25) * noise());                         // snare
    if (p === "drop" || p === "build") for (const h of [0, beat / 2]) hit(t + h, 0.04, (k, tt) => g * 0.15 * Math.exp(-tt * 120) * noise());   // hats
  }
  for (let i = 0; i < n; i++) { const t = i / SR, p = part(t);
    x[i] += (p === "break" || p === "intro" ? 0.12 : 0.05) * Math.sin(2 * Math.PI * 220 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 0.25 * t));   // pad
    if (p === "drop") x[i] += 0.18 * Math.sin(2 * Math.PI * 55 * t); }   // bass
  return x;
}

export type Mode = "auto" | "smooth" | "fast";
export type Order = "order" | "mix";
/** "Make the Reel as long as my clips": on (the default; the app sets the length to the footage, fitLength), off with the
 * whole song, off with a length set by hand */
export type Fit = "on" | "off-song" | "off-20s";
export type Clips = { name: string; n: number; seed: number; durs?: number[]; blackFirst?: boolean; songSecs?: number; real?: boolean };

/** the clip sets: one clip, short clips under a long song (the owner's phone, 2026-12-16), many clips over a short song,
 * a clip longer than the song, a clip that opens on black */
export const CLIP_SETS: Clips[] = [
  { name: "1 clip of 8 s", n: 1, seed: 4, durs: [8] },
  { name: "1 clip longer than the song (40 s)", n: 1, seed: 6, durs: [40] },
  { name: "3 short clips, 44 s song (owner's phone)", n: 3, seed: 2, songSecs: 44 },
  { name: "3 short clips, 30 s song", n: 3, seed: 9 },
  { name: "6 clips", n: 6, seed: 13 },
  { name: "6 clips, one opening on black", n: 6, seed: 21, blackFirst: true },
  { name: "12 clips (more video than song)", n: 12, seed: 19 },
  { name: "6 clips, a song with intro, drop and break", n: 6, seed: 13, real: true, songSecs: 40 },
  { name: "12 clips, a song with intro, drop and break", n: 12, seed: 19, real: true, songSecs: 40 },
  { name: "3 short clips, a song with drops, 44 s", n: 3, seed: 2, real: true, songSecs: 44 },
];

type Out = { start: number; end: number; src: number; in: number; scaleR?: number; sp: string; type?: string };

/** a clip made longer or shorter than world() made it: its readings repeated (10 a second) to the length asked */
function resize(c: { dur: number; samples: Record<string, number>[] }, dur: number) {
  const base = c.samples, n = dur * 10;
  c.samples = Array.from({ length: n }, (_, i) => ({ ...base[i % base.length], t: i / 10 })); c.dur = dur;
}

/** one Reel made as the Create screen makes it (app/create/[kind].tsx): song, choices, clips, the footage read for the
 * order chosen, the length ("as long as my clips": the footage, or the whole song when there is more), Make Reel */
export async function makeReel(mode: Mode, order: Order, fit: Fit, set: Clips) {
  const full = set.songSecs ?? 30, w = world(set.n, set.seed, { mono: set.real ? realSong(full) : song(full) }), e = w.e;
  set.durs?.forEach((d, i) => resize(w.clips[w.paths[i].path], d));
  const blackUntil = set.blackFirst ? w.clips["/c2.mp4"].dur * 0.4 : 0;
  if (set.blackFirst) w.clips["/c2.mp4"].samples.forEach((x) => { x.b = x.t < blackUntil ? 0.02 : 0.5; x.sh = 100; });
  const choices = { order, fit: fit === "on", text: "none", aspect: "9:16", mode };
  await e.call("song", { path: "/s.mp3", name: "s.mp3" });
  await e.call("choose", choices);
  await e.call("clips", { paths: w.paths });
  const f = (await e.call("footage", { order })) as { have: number; exact: number };
  // fitLength: whole seconds of good video; shorter than the song: the Reel is that long, else the whole song (0)
  const secs = Math.floor(f.have), length = fit === "on" ? (secs < full * 0.95 ? secs : 0) : fit === "off-20s" ? 20 : 0;
  await e.call("choose", { length });
  await e.call("choose", choices);
  const got = (await e.call("ready")) as { state: { edit: Out[] } };
  // the footage each shot uses, as the engine counts it (its speed's own curve: a speed ramp uses more than its length)
  const live = (e.host() as unknown as { ES: { edit: { start: number; end: number; scaleR?: number; sp: { pos: (l: number) => number } }[] } }).ES.edit;
  const used = live.map((x) => x.sp.pos(x.end - x.start) * (x.scaleR ?? 1));
  const review = ((await e.call("review")) as { review: { status: string; issues?: { code?: string; message?: string }[] } | null }).review;
  // each clip's longest stretch that can be seen (not dark, not soft), as the engine reads them (10 a second)
  const goodRun = w.paths.map((p) => { let best = 0, run = 0; for (const x of w.clips[p.path].samples) { run = x.b >= 0.08 && x.sh >= 40 ? run + 1 : 0; best = Math.max(best, run); } return best / 10; });
  return { edit: got.state.edit, used, durs: w.paths.map((p) => w.clips[p.path].dur), goodRun, have: f.have, full, length, blackUntil, review };
}

type Reel = Awaited<ReturnType<typeof makeReel>>;

/** every rule a Beat Reel keeps, checked at once: the list of the ones it broke (empty: a good Reel) */
export function broken(r: Reel, mode: Mode, order: Order, fit: Fit, set: Clips): string[] {
  const bad: string[] = [], E = r.edit, f2 = (x: number) => x.toFixed(2);
  if (!E.length) return ["no shots"];
  const t0 = E[0].start, reelLen = E[E.length - 1].end - t0, part = r.length || r.full;
  if (r.used.length !== E.length) return [`the Reel the app gets has ${E.length} shots, the engine ${r.used.length}`];
  // (a speed the table does not know was NaN, and every check on it passed: each shot's use is the engine's own)
  const use = (s: Out) => r.used[E.indexOf(s)];
  E.forEach((s, i) => { if (!Number.isFinite(r.used[i]) || r.used[i] <= 0) bad.push(`shot ${i} uses ${r.used[i]} s of footage`); });
  // 1. the shots follow one another, no gap, no overlap, none too short to see
  E.forEach((s, i) => {
    if (i && Math.abs(s.start - E[i - 1].end) > 1e-3) bad.push(`shot ${i} starts at ${f2(s.start)}, the one before ends at ${f2(E[i - 1].end)}`);
    if (s.end - s.start < 0.1) bad.push(`shot ${i} is ${f2(s.end - s.start)} s (too short to see)`);
  });
  // 2. each shot shows its clip: never before its first picture, never past its last (it stood still there: a freeze)
  E.forEach((s, i) => {
    if (s.in < -1e-3) bad.push(`shot ${i} starts before its clip (${f2(s.in)} s)`);
    if (s.in + use(s) > r.durs[s.src] + 0.05) bad.push(`shot ${i} runs past the end of clip ${s.src} (${f2(s.in + use(s))} of ${f2(r.durs[s.src])} s): a freeze`);
  });
  // 3. never slower than 0.25x, whatever asked for it
  E.forEach((s, i) => { const rate = use(s) / (s.end - s.start); if (rate < 0.24) bad.push(`shot ${i} plays at ${f2(rate)}x`); });
  // 4. the Reel is never longer than the song part
  if (reelLen > part + 0.05) bad.push(`Reel ${f2(reelLen)} s is longer than the song part ${f2(part)} s`);
  // 5. "as long as my clips" on: no clip is slowed to fill the song; the Reel is as long as the clips (or the whole song)
  if (fit === "on") {
    // (slowed by the code: its scale under 1 and the clip plays slower than filmed; a speed ramp stretched to its length is not)
    E.forEach((s, i) => { if ((s.scaleR ?? 1) < 0.94 && use(s) / (s.end - s.start) < 0.94) bad.push(`shot ${i} (clip ${s.src}) slowed to ${f2(use(s) / (s.end - s.start))}x to fill the song`); });
    if (reelLen > Math.max(r.have, 0) + 1.5 && r.length) bad.push(`Reel ${f2(reelLen)} s is longer than the clips' good video (${r.have} s)`);
    if (r.length && reelLen < r.length * 0.75) bad.push(`Reel ${f2(reelLen)} s left out much of the clips' ${r.length} s`);
    if (!r.length && reelLen < r.full * 0.9) bad.push(`more video than song, but the Reel is ${f2(reelLen)} s of the ${r.full} s song`);
  }
  // 6. off: the length is the person's, filled
  if (fit !== "on" && reelLen < part * 0.95) bad.push(`length ${part} s was asked, the Reel is ${f2(reelLen)} s`);
  // 7. every clip given is in the Reel (when there are shots enough for them), unless it has no 2 s that can be seen: a
  // Smooth shot is ~2 s, and a clip dark but for 1 s is better left out than shown dark or as a flash
  const shown = new Set(E.map((s) => s.src));
  if (E.length >= set.n) for (let c = 0; c < set.n; c++) if (!shown.has(c) && r.goodRun[c] >= 2) bad.push(`clip ${c} (${r.goodRun[c]} s of good picture) is not in the Reel`);
  // 8. In my order: the clips one after another as given, never gone back to; a clip's shots go forward in it, no
  // footage shown twice
  if (order === "order" && set.n > 1) {
    const runs = E.map((s) => s.src).filter((s, i, a) => !i || s !== a[i - 1]);
    if (runs.some((s, i) => i && s <= runs[i - 1])) bad.push(`clips out of order: ${runs.join(" ")}`);
    E.forEach((s, i) => { const p = E[i - 1];
      if (i && s.src === p.src && s.in < p.in + use(p) - 0.05) bad.push(`shot ${i} goes back in clip ${s.src} (${f2(s.in)} s, the shot before reached ${f2(p.in + use(p))} s)`); });
  }
  // 9. no black shown from a clip that opens on black, where its footage after the black was there to use
  if (r.blackUntil) E.forEach((s, i) => { if (s.src === 2 && s.in < r.blackUntil - 0.15) bad.push(`shot ${i} shows the black start of clip 2 (from ${f2(s.in)} s)`); });
  // 10. the engine's own review of the finished edit does not fail it
  if (r.review && r.review.status === "fail") bad.push("the edit's own review fails it: " + JSON.stringify((r.review as { issues?: unknown[] }).issues ?? r.review).slice(0, 400));
  return bad;
}

export const MODES: Mode[] = ["auto", "smooth", "fast"];
export const ORDERS: Order[] = ["order", "mix"];
export const FITS: Fit[] = ["on", "off-song", "off-20s"];

/** one line of the table printed for each style: what the Reel was, so a change shows in numbers too */
export function line(r: Reel, order: Order, fit: Fit, set: Clips) {
  const E = r.edit, len = E.length ? E[E.length - 1].end - E[0].start : 0, slowed = E.filter((s) => (s.scaleR ?? 1) < 0.94).length;
  const slowMo = E.filter((s) => s.sp === "slow").length, fast = E.filter((s) => s.sp === "fast").length;
  return `${set.name.padEnd(42)} ${order.padEnd(5)} ${fit.padEnd(8)} reel ${len.toFixed(1).padStart(5)} s of ${String(r.length || r.full).padStart(2)} · good video ${String(r.have).padStart(3)} s · ${String(E.length).padStart(2)} shots · slow-mo ${slowMo} · fast ${fast} · slowed to fill ${slowed}`;
}
