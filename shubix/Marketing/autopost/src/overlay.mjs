// What every video gets on top, as one ASS file (libass shapes Devanagari right, draws shapes and animates them):
//  - the spoken words as captions, word by word: two or three words at a time, big and bold, the word being said in
//    yellow and a little bigger (the trending "talking captions" look; most people watch muted)
//  - a FOLLOW pop-up with a ringing bell once in the middle (just before the best moment: the follow prompt that works)
//  - the end: Like · Share · Follow with their icons popping in one after another, the handle and "Free on shubix.in"
//  - an app demo's steps: "STEP 1 · Song chuno" at the top and a tap ring where the finger goes
// The words' timing is their share of the letters of the line (the voices give no word times): close enough on a short line.
import fs from "node:fs";
import path from "node:path";
import { FONT } from "./finish.mjs";

export const W = 1080, H = 1920;
const DEVANAGARI = /[\u0900-\u097F]/;
const YELLOW = "&H000AD6FF&", RED = "&H004030FF&", WHITE = "&H00FFFFFF&", DARK = "&H00141414&";

/** the key word's colour, from what the video feels like (not one colour for all): ASS colours are &HBBGGRR& */
const ACCENTS = { epic: "&H0030A0FF&", tense: "&H003C3CFF&", sad: WHITE, calm: WHITE, love: "&H00B469FF&", happy: "&H0066E07A&",
  funny: "&H0000D7FF&", tech: "&H00FFE04A&", tip: "&H00FFE04A&", money: "&H0066E07A&", travel: "&H00FFC85A&", wedding: "&H0080C8FF&" };
export const accentOf = (mood) => ACCENTS[String(mood || "").toLowerCase()] || WHITE;
export const ts = (s) => { s = Math.max(0, s); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = (s % 60).toFixed(2).padStart(5, "0"); return `${h}:${String(m).padStart(2, "0")}:${x}`; };
const clean = (s) => String(s).replace(/[{}\\]/g, "").replace(/\s+/g, " ").trim();
const font = (s) => (DEVANAGARI.test(s) ? "Noto Sans Devanagari" : path.basename(FONT, path.extname(FONT)) === "poppins" ? "Poppins" : "DejaVu Sans");

/** a line's words, each with its time: the letters' share of the line's length */
export function wordTimes(text, start, dur) {
  const w = clean(text).split(" ").filter(Boolean), total = w.reduce((a, x) => a + x.length + 1, 0) || 1;
  let t = start;
  return w.map((x) => { const d = dur * (x.length + 1) / total, o = { w: x, from: t, to: t + d }; t += d; return o; });
}

/** words grouped into what is shown at once: up to 3 words and 18 letters, a new group after a full stop */
export function groups(words, most = 2, letters = 14) {
  const out = []; let g = [];
  for (const x of words) {
    if (g.length && (g.length >= most || [...g, x].map((y) => y.w).join(" ").length > letters)) { out.push(g); g = []; }
    g.push(x);
    if (/[.!?।]$/.test(x.w)) { out.push(g); g = []; }
  }
  if (g.length) out.push(g);
  return out;
}

/** the caption events of one spoken line, the way podcast Reels show them ("kinetic" captions): a few words at a time,
 * the small words in a line on top and the group's key word (its longest) very big and heavy under them, white with a
 * soft shadow; the small words come in first and the key word pops in when it is said */
export function captionEvents(text, start, dur, { y = 1250, accent = WHITE, colour = WHITE, keywords = [], scale = 1 } = {}) {
  const ev = [], isKey = keyTest(keywords);
  for (const g of groups(wordTimes(text, start, dur), 4, 26)) {
    const all = g.map((x) => x.w).join(" "), f = font(all), deva = DEVANAGARI.test(all), end = g[g.length - 1].to;
    let k = g.findIndex((x) => isKey(x.w));   // the AI's key word, else the longest
    if (k < 0) { k = 0; g.forEach((x, i) => { if (bare(x.w).length >= bare(g[k].w).length) k = i; }); }
    const key = g[k], small = g.filter((_, i) => i !== k).map((x) => x.w).join(" ");
    const big = Math.round((key.w.length > 9 ? (deva ? 104 : 116) : (deva ? 124 : 150)) * scale);
    const keyAt = Math.max(0, Math.round((key.from - g[0].from) * 1000));
    const line1 = small ? `{\\fs${Math.round((deva ? 58 : 62) * scale)}\\fsp0\\c${colour}}${small}\\N` : "";
    ev.push(`Dialogue: 2,${ts(g[0].from)},${ts(end)},Talk,,0,0,0,,{\\an2\\pos(${W / 2},${y})\\fn${f}\\fad(60,0)}${line1}{\\fs${big}\\fsp${deva ? 0 : -3}\\c${accent}\\alpha&HFF&\\fscx70\\fscy70\\t(${keyAt},${keyAt + 1},\\alpha&H00&)\\t(${keyAt},${keyAt + 110},\\fscx108\\fscy108)\\t(${keyAt + 110},${keyAt + 180},\\fscx100\\fscy100)}${key.w}`);
  }
  return ev;
}

/** trending "pop" captions (what comedy, talking, tips and youth Reels use now): one or two words at a time, big, each
 * bouncing in with a little tilt; a key word in a box of the key colour (dark letters on a light box) */
export function popEvents(text, start, dur, { y = 1250, colour = WHITE, key = YELLOW, keywords = [], scale = 1 } = {}) {
  const ev = [], isKey = keyTest(keywords), ink = luminance(key) > 0.55 ? DARK : WHITE;
  groups(wordTimes(text, start, dur), 2, 12).forEach((g, n) => {
    const words = g.map((x) => x.w).join(" "), f = font(words), deva = DEVANAGARI.test(words), end = g[g.length - 1].to;
    const size = Math.round((deva ? 116 : 128) * scale), tilt = n % 3 === 0 ? 0 : n % 3 === 1 ? -3 : 3;
    const bounce = "\\fscx55\\fscy55\\t(0,90,\\fscx118\\fscy118)\\t(90,170,\\fscx100\\fscy100)";
    ev.push(g.some((x) => isKey(x.w))
      ? `Dialogue: 3,${ts(g[0].from)},${ts(end)},PopBox,,0,0,0,,{\\an5\\pos(${W / 2},${y})\\fn${f}\\fs${Math.round(size * 1.08)}\\c${ink}\\3c${key}\\frz${tilt - 2}${bounce}}${words}`
      : `Dialogue: 3,${ts(g[0].from)},${ts(end)},Pop,,0,0,0,,{\\an5\\pos(${W / 2},${y})\\fn${f}\\fs${size}\\c${colour}\\frz${tilt}${bounce}}${words}`);
  });
  return ev;
}
const luminance = (ass) => { const m = /&H00(..)(..)(..)&/i.exec(ass); if (!m) return 1; const [b, g, r] = m.slice(1).map((h) => parseInt(h, 16) / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

const bare = (w) => String(w).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
const keyTest = (keywords) => { const k = new Set((keywords || []).map(bare).filter(Boolean)); return (w) => k.has(bare(w)); };
/** "RRGGBB" (the AI's colour) -> an ASS colour (&H00BBGGRR&) */
export const assColour = (hex, d = WHITE) => (/^[0-9A-Fa-f]{6}$/.test(String(hex || "")) ? `&H00${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}&`.toUpperCase() : d);

/** karaoke captions: 2-3 words at a time, the word being said in the key colour and a little bigger */
export function karaokeEvents(text, start, dur, { y = 1250, colour = WHITE, accent = YELLOW, scale = 1 } = {}) {
  const ev = [], size = Math.round(112 * scale);
  for (const g of groups(wordTimes(text, start, dur), 3, 18)) {
    const f = font(g.map((x) => x.w).join(" ")), end = g[g.length - 1].to;
    g.forEach((x, i) => {
      const body = g.map((o, k) => (k === i ? `{\\c${accent}\\fscx112\\fscy112}${o.w}{\\c${colour}\\fscx100\\fscy100}` : o.w)).join(" ");
      const pop = i === 0 ? "\\fscx60\\fscy60\\t(0,80,\\fscx112\\fscy112)\\t(80,150,\\fscx100\\fscy100)" : "";
      ev.push(`Dialogue: 2,${ts(x.from)},${ts(i === g.length - 1 ? end : g[i + 1].from)},Talk,,0,0,0,,{\\an5\\pos(${W / 2},${y})\\fn${f}\\fs${size}\\c${colour}${pop}}${body}`);
    });
  }
  return ev;
}

/** one spoken line's captions the way the AI's look for this video says (BE/api autopostLook.ts): its kind of captions,
 * place, size, colours and key words; with no look, kinetic white captions */
/** where captions sit (their baseline): "upper" stays below the title band at the top (to y 460) */
export const PLACE_Y = { upper: 760, middle: 1080, lower: 1420 };
export function lookCaptions(text, start, dur, look = null, { y: y0 = null } = {}) {
  const l = look || {}, scale = { small: 0.8, medium: 1, big: 1.2 }[l.size] || 1;
  const y = y0 ?? PLACE_Y[l.place] ?? 1250;
  const colour = assColour(l.text), key = assColour(l.key), accent = assColour(l.accent, YELLOW), keywords = l.keywords || [];
  const hi = key !== colour ? key : accent;   // the colour the key words stand out in
  if (l.captions === "sentence") return sentenceEvents(text, start, dur, { y, colour, accent: hi, keywords, scale });
  if (l.captions === "pop") return popEvents(text, start, dur, { y, colour, key: hi === WHITE ? YELLOW : hi, keywords, scale });
  if (l.captions === "karaoke") return karaokeEvents(text, start, dur, { y, colour, accent: hi, scale });
  return captionEvents(text, start, dur, { y, colour, accent: key, keywords, scale });
}

/** a story's subtitles, the way the big Hindi story Reels show them: the sentence as it is said (its own script:
 * Devanagari for Hindi/Marathi), white with a thick black outline, at most 2 lines in the middle, a part at a time */
export function sentenceEvents(text, start, dur, { y = 1120, line = 22, colour = WHITE, accent = null, keywords = [], scale = 1 } = {}) {
  const isKey = keyTest(keywords), say = (o) => (accent && isKey(o.w) ? `{\\c${accent}}${o.w}{\\c${colour}}` : o.w);
  const words = wordTimes(text, start, dur), parts = []; let p = [];
  for (const x of words) {
    if (p.length && [...p, x].map((o) => o.w).join(" ").length > line * 2) { parts.push(p); p = []; }
    p.push(x);
    if (/[.!?।]$/.test(x.w) && p.map((o) => o.w).join(" ").length > line) { parts.push(p); p = []; }
  }
  if (p.length) parts.push(p);
  return parts.map((g) => {
    const t = g.map((o) => o.w).join(" ");
    let body = g.map(say).join(" ");
    if (t.length > line) {   // two lines, broken at the word nearest the middle
      let best = 1, gap = Infinity;
      for (let k = 1; k < g.length; k++) { const a = g.slice(0, k).map((o) => o.w).join(" ").length, d = Math.abs(a - t.length / 2); if (d < gap) { gap = d; best = k; } }
      body = `${g.slice(0, best).map(say).join(" ")}\\N${g.slice(best).map(say).join(" ")}`;
    }
    const sc = scale !== 1 ? `\\fscx${Math.round(scale * 100)}\\fscy${Math.round(scale * 100)}` : "";
    return `Dialogue: 2,${ts(g[0].from)},${ts(g[g.length - 1].to)},Sub,,0,0,0,,{\\an5\\pos(${W / 2},${y})\\fn${font(t)}\\c${colour}${sc}\\fad(80,0)}${body}`;
  });
}

const BELL ="m 0 -46 b 26 -46 34 -24 34 0 l 34 22 l 46 34 l -46 34 l -34 22 l -34 0 b -34 -24 -26 -46 0 -46 m 12 40 b 12 54 -12 54 -12 40";
const HEART = "m 0 34 b -66 -8 -50 -60 0 -26 b 50 -60 66 -8 0 34";
const SHARE = "m -44 34 l -44 6 b -44 -18 -26 -24 0 -24 l 0 -46 l 46 -8 l 0 30 l 0 8 b -22 8 -38 14 -44 34";
const CIRCLE = (r) => `m 0 ${-r} b ${r * 0.55} ${-r} ${r} ${-r * 0.55} ${r} 0 b ${r} ${r * 0.55} ${r * 0.55} ${r} 0 ${r} b ${-r * 0.55} ${r} ${-r} ${r * 0.55} ${-r} 0 b ${-r} ${-r * 0.55} ${-r * 0.55} ${-r} 0 ${-r}`;
const shape = (layer, from, to, x, y, colour, d, extra = "") => `Dialogue: ${layer},${ts(from)},${ts(to)},Shape,,0,0,0,,{\\an7\\pos(${x},${y})\\bord0\\shad0\\1c${colour}${extra}\\p1}${d}{\\p0}`;
const pop = (ms = 0) => `\\fscx0\\fscy0\\t(${ms},${ms + 180},\\fscx115\\fscy115)\\t(${ms + 180},${ms + 260},\\fscx100\\fscy100)`;
/** the bell ringing (a swing left and right, smaller each time), from `ms` on */
const ring = (ms) => [18, -16, 12, -8, 0].map((a, i) => `\\t(${ms + i * 120},${ms + (i + 1) * 120},\\frz${a})`).join("");

/** the FOLLOW pop-up: a red FOLLOW box, a yellow bell ringing beside it, the handle under it */
export function followEvents(at, handle, { y = 760, dur = 2.4 } = {}) {
  const to = at + dur, fx = W / 2 + 50, bx = W / 2 - 170;
  return [
    `Dialogue: 4,${ts(at)},${ts(to)},Follow,,0,0,0,,{\\an5\\pos(${fx},${y})${pop(0)}\\fad(0,200)}FOLLOW`,
    shape(5, at, to, bx, y, YELLOW, BELL, `\\org(${bx},${y - 46})${pop(80)}${ring(340)}${ring(1100)}\\fad(0,200)`),
    `Dialogue: 4,${ts(at + 0.15)},${ts(to)},Handle,,0,0,0,,{\\an5\\pos(${W / 2},${y + 110})\\fad(150,200)}${clean(handle)}`,
  ];
}

/** the end: a dark band, Like · Share · Follow popping in one after another, then the handle and the free line */
export function endEvents(len, { handle, cta = ["Like", "Share", "Follow"], free = "Free on shubix.in", dur = 3 } = {}) {
  const from = Math.max(0, len - dur), to = len + 1, y = 1060, xs = [W / 2 - 300, W / 2, W / 2 + 300];
  const icons = [[HEART, RED], [SHARE, WHITE], [BELL, YELLOW]];
  const ev = [shape(3, from, to, 0, 760, "&H000000&", `m 0 0 l ${W} 0 l ${W} 760 l 0 760`, "\\alpha&H50&\\fad(200,0)")];
  icons.forEach(([d, c], i) => {
    const ms = 150 + i * 280;
    ev.push(shape(4, from, to, xs[i], y, DARK, CIRCLE(92), pop(ms)));
    ev.push(shape(5, from, to, xs[i], y, c, d, `${pop(ms + 60)}${i === 2 ? `\\org(${xs[i]},${y - 46})${ring(ms + 300)}` : ""}`));
    ev.push(`Dialogue: 5,${ts(from + (ms + 120) / 1000)},${ts(to)},Label,,0,0,0,,{\\an5\\pos(${xs[i]},${y + 150})\\fad(120,0)}${clean(cta[i] || "")}`);
  });
  ev.push(`Dialogue: 5,${ts(from + 1.0)},${ts(to)},Follow,,0,0,0,,{\\an5\\pos(${W / 2},${y + 290})\\fad(150,0)}${clean(handle)}`);
  if (free) ev.push(`Dialogue: 5,${ts(from + 1.2)},${ts(to)},Free,,0,0,0,,{\\an5\\pos(${W / 2},${y + 410})\\fad(150,0)}${clean(free)}`);
  return ev;
}

/** an app demo's step: its label at the top, and a tap ring that grows where the finger goes */
export function stepEvents(steps) {
  const ev = [];
  for (const [i, s] of steps.entries()) {
    const to = s.start + s.dur;
    if (s.label) ev.push(`Dialogue: 3,${ts(s.start)},${ts(to)},Step,,0,0,0,,{\\an5\\pos(${W / 2},190)\\fad(120,120)\\fscx80\\fscy80\\t(0,120,\\fscx100\\fscy100)}{\\c${YELLOW}}STEP ${i + 1}{\\c${WHITE}}  ${clean(s.label)}`);
    if (s.tap) {
      const { x, y } = s.tap, at = s.start + 0.25;
      ev.push(shape(4, at, at + 0.9, Math.round(x), Math.round(y), YELLOW, CIRCLE(46), "\\alpha&H40&\\fscx40\\fscy40\\t(0,500,\\fscx140\\fscy140\\alpha&HFF&)"));
      ev.push(shape(4, at, at + 0.6, Math.round(x), Math.round(y), WHITE, CIRCLE(22), "\\alpha&H30&\\fad(0,250)"));
    }
  }
  return ev;
}

const style = (name, size, colour, { box = false, bord = 7, shad = 3, back = "&H96000000", outline = "&H00000000" } = {}) =>
  `Style: ${name},Poppins,${size},${colour},${colour},${outline},${back},1,0,0,0,100,100,0,0,${box ? 3 : 1},${bord},${shad},5,40,40,40,1`;
/** the styles these events use (a story's ASS file adds them to its own) */
export const STYLES = [
  style("Talk", 150, "&H00FFFFFF", { bord: 2, shad: 5, back: "&H70000000", outline: "&H50000000" }),
  style("Pop", 112, "&H00FFFFFF", { bord: 8, shad: 4, back: "&H90000000" }),
  style("PopBox", 112, "&H00141414", { box: true, bord: 16, shad: 0, outline: "&H000AD6FF" }),
  style("Sub", 84, "&H00FFFFFF", { bord: 7, shad: 3, back: "&H80000000" }),   // 62 read too small on a phone (2026-12-03)
  style("Follow", 72, "&H00FFFFFF", { box: true, bord: 22, shad: 0, outline: "&H004030FF" }),
  style("Handle", 50, "&H00FFFFFF", { bord: 5, shad: 2 }),
  style("Label", 46, "&H00FFFFFF", { bord: 4, shad: 2 }),
  style("Free", 54, "&H000AD6FF", { bord: 5, shad: 2 }),
  style("Step", 58, "&H00FFFFFF", { box: true, bord: 18, shad: 0, outline: "&HC8000000" }),
  "Style: Shape,Poppins,20,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1",
].join("\n");

/** the whole ASS file: captions of every spoken line, the FOLLOW pop-up, the steps and the end */
export function overlayAss({ len, lines = [], follow = null, handle = "@shubix", cta, free, steps = [], capY = 1250, accent, look = null }) {
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
${STYLES}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const ev = [];
  for (const l of lines) if (clean(l.text)) ev.push(...(look ? lookCaptions(l.text, l.start, l.dur, look, { y: look.place ? null : capY }) : captionEvents(l.text, l.start, l.dur, { y: capY, accent })));
  ev.push(...stepEvents(steps));
  // the FOLLOW pop-up where nothing else is: the middle (tips, a demo's phone) unless the captions are there, then low
  const capAt = look?.place && !steps.length ? PLACE_Y[look.place] ?? capY : capY, followY = capAt > 600 && capAt < 1300 ? 1560 : 760;
  if (follow != null && follow > 0.5 && follow < len - 5) ev.push(...followEvents(follow, handle, { y: followY }));
  if (len >= 6) ev.push(...endEvents(len, { handle, cta, free }));
  return head + ev.join("\n") + "\n";
}

/** the FFmpeg filter that burns an ASS file in (the app's font folder given, the system's Noto found by fontconfig) */
export function assFilter(file) {
  const e = (s) => String(s).replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
  const dir = path.dirname(FONT);
  return `subtitles='${e(file)}'${fs.existsSync(dir) ? `:fontsdir='${e(dir)}'` : ""}`;
}

/** where the FOLLOW pop-up goes: just before the best moment when it is known (an app demo's result), else 40% in */
export const followAt = (len, best = null) => (len < 9 ? null : best != null ? Math.max(2.5, best - 2.6) : Math.max(3.5, len * 0.4));
