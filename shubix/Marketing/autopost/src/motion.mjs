/**
 * Motion-graphics videos (the owner, 2026-12-03: "jaise Canva varun edit hota, motion graphic type video Shubix pe
 * banane chahiye"): no pictures, animated text cards on a moving gradient, in time with the voice, the way the
 * trending Canva / After Effects Reels look: a big word popping in, a giant number, rounded labels appearing one by one,
 * a list sliding in, a question that shakes, a sentence revealed word by word, a before/after split; a progress bar,
 * a voice waveform and soft floating lights over all of it. Drawn by FFmpeg (gradients) and libass (the cards), so a
 * video costs no picture at all and is light enough for the laptop.
 */
import { run } from "./finish.mjs";
import { W, H, ts } from "./overlay.mjs";

/** a theme: the gradient's colours (0xRRGGBB) and the accents (RRGGBB) */
export const THEMES = {
  violet: { c: ["0x2a1060", "0x0b0620", "0x120a33"], accent: "8B5CF6", soft: "C4B5FD" },
  sunset: { c: ["0x5a1630", "0x1a0710", "0x3a1020"], accent: "FF6B4A", soft: "FFC2A8" },
  ocean: { c: ["0x0b3a5c", "0x03111f", "0x082a44"], accent: "22D3EE", soft: "A5F3FC" },
  forest: { c: ["0x0f4a34", "0x03140e", "0x0b3526"], accent: "34D399", soft: "A7F3D0" },
  gold: { c: ["0x4a3608", "0x120c02", "0x2e2205"], accent: "FFD60A", soft: "FFE58A" },
  mono: { c: ["0x2a2a2e", "0x0a0a0c", "0x1a1a1e"], accent: "FFFFFF", soft: "BBBBBB" },
  shubix: { c: ["0x2e2817", "0x0c0b07", "0x1d1a10"], accent: "D8BD7B", soft: "F1E3B8" },
};
export const LAYOUTS = ["big", "number", "pills", "list", "question", "statement", "split"];
export const ICONS = ["money", "time", "voice", "star", "heart", "growth", "idea", "fire", "phone", "check"];

const bgr = (hex) => `&H00${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}&`.toUpperCase();
const WHITE = "&H00FFFFFF&", FONT = "Poppins";
const clean = (s) => String(s || "").replace(/[{}\\]/g, "").trim();
const ms = (s) => Math.round(s * 1000);

/** the moving background: a slow radial gradient of the theme's colours with a vignette, for the whole video */
export async function motionBackground(total, out, theme = "violet") {
  const t = THEMES[theme] || THEMES.violet;
  const g = `gradients=s=${W}x${H}:c0=${t.c[0]}:c1=${t.c[1]}:c2=${t.c[2]}:nb_colors=3:type=radial:speed=0.006:seed=7:duration=${total.toFixed(2)}:rate=30`;
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", g, "-vf", "vignette=PI/4.5,format=yuv420p",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-t", total.toFixed(2), out]);
  return out;
}

/** a rounded rectangle drawn from its top-left corner (libass drawing) */
export const roundRect = (w, h, r) => { r = Math.min(r, h / 2, w / 2);
  return `m ${r} 0 l ${w - r} 0 b ${w} 0 ${w} 0 ${w} ${r} l ${w} ${h - r} b ${w} ${h} ${w} ${h} ${w - r} ${h} l ${r} ${h} b 0 ${h} 0 ${h} 0 ${h - r} l 0 ${r} b 0 0 0 0 ${r} 0`; };

/** the font size that fits a text in a width (Poppins Bold is about 0.58 of its size per letter), between lo and hi */
export const fit = (text, width, hi, lo = 60) => Math.max(lo, Math.min(hi, Math.floor(width / (Math.max(1, clean(text).length) * 0.58))));

const ev = (layer, from, to, tags, text) => `Dialogue: ${layer},${ts(from)},${ts(to)},MText,,0,0,0,,{${tags}}${text}`;
const shape = (layer, from, to, x, y, colour, d, extra = "") => `Dialogue: ${layer},${ts(from)},${ts(to)},MShape,,0,0,0,,{\\an7\\pos(${x},${y})\\bord0\\shad0\\1c${colour}${extra}\\p1}${d}{\\p0}`;
// smooth: from 85% to 100% while fading in, easing out, never past 100% (an overshoot to 112% and back looked like the
// text jumping back and forth: the owner, 2026-12-03); a short slide up
const pop = (at = 0) => `\\fscx85\\fscy85\\alpha&HFF&\\t(${at},${at + 260},0.5,\\fscx100\\fscy100\\alpha&H00&)`;
const slideUp = (x, y, at = 0, d = 34) => `\\move(${x},${y + d},${x},${y},${at},${at + 300})\\alpha&HFF&\\t(${at},${at + 240},\\alpha&H00&)`;
const fadeIn = (at = 0, to = "&H00&") => `\\alpha&HFF&\\t(${at},${at + 240},\\alpha${to})`;
/** shapes drawn round their centre (\an5): a circle, a plus, a triangle, a 4-point sparkle, a check mark */
export const circle = (r) => `m 0 ${-r} b ${r * 0.55} ${-r} ${r} ${-r * 0.55} ${r} 0 b ${r} ${r * 0.55} ${r * 0.55} ${r} 0 ${r} b ${-r * 0.55} ${r} ${-r} ${r * 0.55} ${-r} 0 b ${-r} ${-r * 0.55} ${-r * 0.55} ${-r} 0 ${-r}`;
const plus = (s, w = s / 4) => `m ${-w} ${-s} l ${w} ${-s} l ${w} ${-w} l ${s} ${-w} l ${s} ${w} l ${w} ${w} l ${w} ${s} l ${-w} ${s} l ${-w} ${w} l ${-s} ${w} l ${-s} ${-w} l ${-w} ${-w}`;
const tri = (s) => `m 0 ${-s} l ${s} ${s * 0.8} l ${-s} ${s * 0.8}`;
const sparkle = (s) => { const k = s * 0.22; return `m 0 ${-s} l ${k} ${-k} l ${s} 0 l ${k} ${k} l 0 ${s} l ${-k} ${k} l ${-s} 0 l ${-k} ${-k}`; };
const check = "m -16 0 l -6 10 l 14 -12 l 19 -7 l -6 19 l -21 5";
/** a path drawn round 0,0 moved by `by` into positive space (libass places a drawing by its own coordinates: one round
 * 0,0 came out off its place) */
const shift = (d, by) => d.replace(/-?\d+(\.\d+)?/g, (n) => String(Math.round((Number(n) + by) * 10) / 10));
const reach = (d) => Math.ceil(Math.max(...(d.match(/-?\d+(\.\d+)?/g) || ["0"]).map((n) => Math.abs(Number(n)))));
/** a shape drawn round its centre (x, y): a circle, a plus, a sparkle, a check... */
const at5 = (layer, from, to, x, y, colour, d, extra = "") => { const r = reach(d);
  return `Dialogue: ${layer},${ts(from)},${ts(to)},MShape,,0,0,0,,{\\an7\\pos(${x - r},${y - r})\\org(${x},${y})\\bord0\\shad0\\1c${colour}${extra}\\p1}${shift(d, r)}{\\p0}`; };

/** one card: the events of one spoken line, from `from` to `to` (seconds), in the theme's colours */
/** a card as the AI wrote it, made right: a layout it can show, the words cleaned, the icon known */
export function normCard(card) {
  const c = { icon: ICONS.includes(card?.icon) ? card.icon : "", layout: LAYOUTS.includes(card?.layout) ? card.layout : "statement", top: clean(card?.top), main: clean(card?.main), bottom: clean(card?.bottom), items: (card?.items || []).map(clean).filter(Boolean).slice(0, 4) };
  // a card the AI filled for the wrong layout still shows its words: labels or a list with no items, a number with no
  // digit, a before/after with no sides (a "Pro tip" card came out empty, 2026-12-03)
  if ((c.layout === "pills" || c.layout === "list") && c.items.length < 2) c.layout = c.main ? "big" : "statement";
  if (c.layout === "number" && !/\d/.test(c.main)) c.layout = "big";
  if (c.layout === "split" && c.items.length < 2) c.items = ["Before", "After"];
  if (c.layout === "statement" && !c.main) { c.main = c.bottom || c.top; c.bottom = ""; }
  if (c.layout === "big" && !c.main) { c.main = c.top || c.bottom; c.top = ""; }
  return c;
}

/** a number's steps as it counts up (0 -> 23, "₹1,499"), in its own form; null when it is no plain number */
export function countSteps(main, steps = 14) {
  const m = /^(\D*?)(\d[\d,]*)(\D*)$/.exec(String(main || "").trim());
  if (!m) return null;
  const n = Number(m[2].replace(/,/g, ""));
  if (!Number.isSafeInteger(n) || n < 2 || m[2].replace(/,/g, "").length > 9) return null;
  const form = (v) => (m[2].includes(",") ? v.toLocaleString("en-IN") : String(v));
  return Array.from({ length: steps }, (_, k) => `${m[1]}${form(Math.round(n * (1 - (1 - k / steps) ** 3)))}${m[3]}`).concat(`${m[1]}${form(n)}${m[3]}`);
}

/** the moments a card's parts appear (seconds from its start): a soft pop is heard on each */
export function cardPops(card) {
  const c = normCard(card);
  if (c.layout === "pills") return c.items.map((_, k) => (200 + k * 280) / 1000);
  if (c.layout === "list") return c.items.map((_, k) => (200 + k * 320) / 1000);
  if (c.layout === "number") return [countSteps(c.main) ? 0.84 : 0.12];
  if (c.layout === "split") return [0.1, 0.6];
  if (c.layout === "big") return [0.12];
  return [];
}

/** a small icon (about 90 px) drawn round 0,0 in parts: [path, extra tags] */
const move = (d, dx, dy) => { let k = 0; return d.replace(/-?\d+(\.\d+)?/g, (n) => String(Math.round((Number(n) + (k++ % 2 ? dy : dx)) * 10) / 10)); };
const star5 = (r) => Array.from({ length: 10 }, (_, k) => { const a = -Math.PI / 2 + k * Math.PI / 5, q = k % 2 ? r * 0.45 : r; return `${k ? "l" : "m"} ${Math.round(Math.cos(a) * q)} ${Math.round(Math.sin(a) * q)}`; }).join(" ");
const ring = "\\bord7\\1a&HFF&";
function iconParts(name) {
  switch (name) {
    case "time": return [[circle(36), ring], ["m -4 -24 l 4 -24 l 4 2 l -4 2", ""], ["m -3 -5 l 20 8 l 16 15 l -7 3", ""]];
    case "voice": return [["m -14 -40 l 14 -40 b 22 -40 22 -32 22 -26 l 22 2 b 22 20 -22 20 -22 2 l -22 -26 b -22 -32 -22 -40 -14 -40", ""],
      ["m -34 -2 l -26 -2 b -26 26 26 26 26 -2 l 34 -2 b 34 36 -34 36 -34 -2", ""], ["m -4 26 l 4 26 l 4 40 l -4 40", ""], ["m -20 38 l 20 38 l 20 46 l -20 46", ""]];
    case "star": return [[star5(42), ""]];
    case "heart": return [["m 0 34 b -66 -8 -50 -60 0 -26 b 50 -60 66 -8 0 34", ""]];
    case "growth": return [["m -38 34 l -20 34 l -20 8 l -38 8", ""], ["m -9 34 l 9 34 l 9 -10 l -9 -10", ""], ["m 20 34 l 38 34 l 38 -30 l 20 -30", ""], ["m -40 -14 l -8 -38 l -14 -44 l 8 -46 l 4 -24 l -2 -32 l -34 -8", ""]];
    case "idea": return [[move(circle(30), 0, -12), ""], ["m -14 20 l 14 20 l 14 30 l -14 30", ""], ["m -10 34 l 10 34 l 10 42 l -10 42", ""]];
    case "fire": return [["m 0 -44 b 30 -10 36 12 28 26 b 20 44 -20 44 -28 26 b -36 10 -16 -4 -8 -22 b -2 -6 6 -2 8 6 b 14 -10 8 -28 0 -44", ""]];
    case "phone": return [["m -24 -42 l 24 -42 l 24 42 l -24 42", ring], [move(circle(5), 0, 30), ""]];
    case "check": return [["m -32 0 l -12 20 l 28 -24 l 38 -14 l -12 38 l -42 10", ""]];
    default: return [];
  }
}

export function cardEvents(card, from, to, { theme = "violet", keyword = "" } = {}) {
  const t = THEMES[theme] || THEMES.violet, A = bgr(t.accent), S = bgr(t.soft), out = [], cx = W / 2;
  const c = normCard(card);
  const fade = "\\fad(0,160)", txt = (y, size, colour, text, extra = "", layer = 5) => text && out.push(ev(layer, from, to, `\\an5\\pos(${cx},${y})\\fn${FONT}\\b1\\fs${size}\\c${colour}${fade}${extra}`, text));
  // the card's icon in a round badge of the accent, above its words (money, time, voice...)
  const badge = (y) => {
    if (!c.icon) return;
    out.push(at5(4, from, to, cx, y, A, circle(66), `${fadeIn(60)}\\fscx80\\fscy80\\t(60,320,0.5,\\fscx100\\fscy100)${fade}`));
    if (c.icon === "money") out.push(ev(5, from, to, `\\an5\\pos(${cx},${y})\\fnNoto Sans Devanagari\\b1\\fs84\\c&H00141414&\\bord0\\shad0${fadeIn(140)}${fade}`, "₹"));
    else for (const [d, extra] of iconParts(c.icon)) out.push(at5(5, from, to, cx, y, "&H00141414&", d, `\\3c&H00141414&${extra}${fadeIn(140)}${fade}`));
  };
  const topLine = (y = 720) => c.top && out.push(ev(5, from, to, `\\an5${slideUp(cx, y)}\\fn${FONT}\\b1\\fs${fit(c.top, 940, 76, 50)}\\c${S}\\bord0\\shad0${fade}`, c.top));
  const bottomLine = (y = 1180, at = 350) => c.bottom && out.push(ev(5, from, to, `\\an5${slideUp(cx, y, at)}\\fn${FONT}\\b1\\fs${fit(c.bottom, 960, 74, 50)}\\c${WHITE}\\bord0\\shad0${fade}`, c.bottom));
  if (c.layout === "big") {
    badge(c.top ? 600 : 700);
    topLine(760);
    const big = fit(c.main, 1000, 270, 110);
    txt(960, big, WHITE, c.main, `\\bord0\\shad8\\4c${A}\\4a&H60&${pop(120)}`);
    const uw = Math.min(760, Math.round(c.main.length * big * 0.5));
    out.push(shape(4, from, to, cx - uw / 2, Math.round(960 + big * 0.6), A, roundRect(uw, 12, 6), `\\fscx0\\t(260,560,0.5,\\fscx100)${fade}`));
    bottomLine(1160 + Math.max(0, big - 200) * 0.3);
  } else if (c.layout === "number") {
    topLine(615);
    // two sharp rings round the number, drawn in
    out.push(at5(4, from, to, cx, 960, A, circle(235), `\\bord6\\3c${A}\\1a&HFF&\\3a&HFF&\\t(150,420,\\3a&H00&)\\fscx92\\fscy92\\t(150,450,0.5,\\fscx100\\fscy100)${fade}`));
    out.push(at5(3, from, to, cx, 960, S, circle(262), `\\bord2\\3c${S}\\1a&HFF&\\3a&HFF&\\t(300,600,\\3a&H90&)${fade}`));
    const steps = countSteps(c.main), size = fit(c.main, 420, 400, 140);
    if (!steps) txt(960, size, A, c.main, `\\bord0\\shad0${pop(120)}`);
    else steps.forEach((v, k) => {   // each step 50 ms from 0.12 s; the last one stays to the end of the card
      const a = from + 0.12 + k * 0.05, b = k === steps.length - 1 ? to : a + 0.05;
      out.push(ev(5, a, b, `\\an5\\pos(${cx},960)\\fn${FONT}\\b1\\fs${size}\\c${A}\\bord0\\shad0${k === steps.length - 1 ? "\\fad(0,160)" : ""}`, v));
    });
    bottomLine(1310, 400);
  } else if (c.layout === "pills") {
    topLine(760);
    // rounded labels, centred in rows, appearing one by one; the last one filled with the accent
    const size = 62, h = 132, gap = 28, ws = c.items.map((s) => Math.round(s.length * size * 0.6 + 90));
    const rows = []; let row = [], wsum = 0;
    for (const [k, w] of ws.entries()) { if (row.length && wsum + gap + w > 960) { rows.push(row); row = []; wsum = 0; } row.push(k); wsum += (row.length > 1 ? gap : 0) + w; }
    if (row.length) rows.push(row);
    rows.forEach((r, ri) => {
      const total = r.reduce((a, k) => a + ws[k], 0) + gap * (r.length - 1); let x = cx - total / 2;
      const y = 900 + ri * (h + 30) - (rows.length - 1) * (h + 30) / 2 + 60;
      for (const k of r) {
        const at = 200 + k * 280, last = k === c.items.length - 1, w = ws[k];
        out.push(shape(4, from, to, x, y, last ? A : "&H00FFFFFF&", roundRect(w, h, h / 2), `${last ? "" : "\\1a&HD0&"}\\alpha&HFF&\\t(${at},${at + 160},\\alpha${last ? "&H00&" : "&HD0&"})${fade}`));
        out.push(ev(5, from, to, `\\an5\\pos(${x + w / 2},${y + h / 2})\\fn${FONT}\\b1\\fs${size}\\c${last ? "&H00141414&" : WHITE}\\bord0\\shad0${fadeIn(at)}${fade}`, c.items[k]));
        x += w + gap;
      }
    });
    bottomLine(1260, 300 + c.items.length * 280);
  } else if (c.layout === "list") {
    topLine(700);
    c.items.forEach((s, k) => {
      const y = 860 + k * 175, at = 200 + k * 320;
      out.push(at5(4, from, to, 152, y, A, circle(32), `${fadeIn(at)}${fade}`));
      out.push(at5(4, from, to, 152, y, "&H00141414&", check, `${fadeIn(at + 120)}${fade}`));
      out.push(ev(5, from, to, `\\an4\\move(250,${y},226,${y},${at},${at + 260})\\fn${FONT}\\b1\\fs${fit(s, 780, 84, 50)}\\c${WHITE}\\bord0\\shad0\\alpha&HFF&\\t(${at},${at + 200},\\alpha&H00&)${fade}`, s));
    });
    bottomLine(860 + c.items.length * 175 + 60, 300 + c.items.length * 320);
  } else if (c.layout === "question") {
    badge(c.top ? 580 : 690);
    topLine(740);
    const q = c.main.replace(/\?*$/, "");
    txt(980, fit(q, 1800, 150, 84), WHITE, `${q}{\\c${A}}?`, `\\q0\\bord0\\shad6\\4a&H80&${pop(100)}`);
    out.push(at5(4, from, to, 900, 800, A, sparkle(34), `${fadeIn(350)}\\frz0\\t(350,${ms(to - from)},\\frz40)${fade}`));
    out.push(at5(4, from, to, 190, 1150, S, sparkle(22), `${fadeIn(500)}${fade}`));
    bottomLine(1220);
  } else if (c.layout === "split") {
    const [l1 = "", l2 = ""] = c.items;
    const label = (y, s, colour, at) => {
      if (!s) return; const w = Math.round(s.length * 52 * 0.62 + 80);
      out.push(shape(4, from, to, cx - w / 2, y - 46, colour, roundRect(w, 92, 46), `\\alpha&HFF&\\t(${at},${at + 150},\\alpha&H00&)${fade}`));
      out.push(ev(5, from, to, `\\an5\\pos(${cx},${y})\\fn${FONT}\\b1\\fs52\\c&H00141414&\\bord0\\shad0${fadeIn(at)}${fade}`, s.toUpperCase()));
    };
    label(640, l1, "&H00BBBBBB&", 100);
    out.push(ev(5, from, to, `\\an5${slideUp(cx, 780, 150)}\\fn${FONT}\\b1\\fs${fit(c.top, 960, 100, 56)}\\c&H00BBBBBB&\\bord0\\shad0${fade}`, c.top));
    out.push(shape(4, from, to, 240, 958, S, roundRect(600, 4, 2), `\\fscx0\\t(300,700,\\fscx100)${fade}`));
    label(1080, l2, A, 600);
    out.push(ev(5, from, to, `\\an5${slideUp(cx, 1220, 700)}\\fn${FONT}\\b1\\fs${fit(c.bottom || c.main, 980, 116, 60)}\\c${WHITE}\\bord0\\shad0${fade}`, c.bottom || c.main));
  } else {   // statement: the sentence revealed word by word over the line's time, its key word in the accent
    badge(c.top ? 600 : 700);
    topLine(760);
    const words = c.main.split(/\s+/).filter(Boolean), size = fit(c.main, 2600, 124, 72), step = Math.min(260, ((to - from) * 1000 * 0.6) / Math.max(1, words.length));
    const key = String(keyword || "").toLowerCase();
    const body = words.map((w, k) => `{\\alpha&HFF&\\t(${Math.round(k * step)},${Math.round(k * step + 140)},\\alpha&H00&)${key && w.toLowerCase().replace(/[^\w]/g, "") === key ? `\\c${A}` : `\\c${WHITE}`}}${w}`).join(" ");
    out.push(ev(5, from, to, `\\an5\\pos(${cx},${980})\\q0\\fn${FONT}\\b1\\fs${size}\\bord0\\shad6\\4a&H90&${fade}`, body));
    bottomLine(1240, Math.round(words.length * step + 100));
  }
  return out;
}

/** what is over the whole video: a progress bar and the handle at the top, sharp shapes drifting, and a voice waveform
 * that moves while someone speaks (timeline: the spoken lines, with start and dur) */
export function decorEvents(timeline, total, { theme = "violet", handle = "" } = {}) {
  const t = THEMES[theme] || THEMES.violet, A = bgr(t.accent), S = bgr(t.soft), out = [];
  out.push(shape(1, 0, total, 60, 110, "&H00FFFFFF&", roundRect(960, 10, 5), "\\1a&HC8&"));
  out.push(shape(2, 0, total, 60, 110, A, roundRect(960, 10, 5), `\\fscx0\\t(0,${ms(total)},\\fscx100)`));
  if (handle) out.push(ev(2, 0, total, `\\an5\\pos(${W / 2},170)\\fn${FONT}\\b1\\fs46\\c${S}\\bord0\\shad0\\alpha&H40&`, clean(handle)));
  // no blurred lights: everything sharp (the owner, 2026-12-03: "blur nahi hona chahiye")
  // corner frames (top left, bottom right) and slow floating shapes: rings, plus signs, triangles, sparkles
  const L = (x, y, sx, sy) => `m ${x} ${y} l ${x + sx * 110} ${y} l ${x + sx * 110} ${y + sy * 8} l ${x + sx * 8} ${y + sy * 8} l ${x + sx * 8} ${y + sy * 110} l ${x} ${y + sy * 110}`;
  out.push(`Dialogue: 1,${ts(0)},${ts(total)},MShape,,0,0,0,,{\\an7\\pos(0,0)\\bord0\\shad0\\1c${A}\\1a&H70&\\p1}${L(60, 240, 1, 1)}{\\p0}`);
  out.push(`Dialogue: 1,${ts(0)},${ts(total)},MShape,,0,0,0,,{\\an7\\pos(0,0)\\bord0\\shad0\\1c${A}\\1a&H70&\\p1}${L(1020, 1700, -1, -1)}{\\p0}`);
  const T = ms(total), floats = [
    [circle(46), 180, 420, 230, 360, "\\bord4\\1a&HFF&\\3a&HA0&", A], [plus(20), 920, 360, 880, 430, "\\1a&HA0&", S], [tri(26), 880, 1420, 930, 1340, "\\1a&HB0&", A],
    [sparkle(22), 150, 1300, 190, 1240, "\\1a&H90&", S], [circle(28), 760, 1720, 700, 1660, "\\bord3\\1a&HFF&\\3a&HA0&", S], [plus(14), 330, 1700, 380, 1640, "\\1a&HB0&", A],
  ];
  for (const [d, x1, y1, x2, y2, look, colour] of floats) { const r = reach(d);
    out.push(`Dialogue: 1,${ts(0)},${ts(total)},MShape,,0,0,0,,{\\an7\\move(${x1 - r},${y1 - r},${x2 - r},${y2 - r},0,${T})\\bord0\\shad0\\1c${colour}\\3c${colour}${look}\\p1}${shift(d, r)}{\\p0}`); }
  // the waveform: 17 bars under the cards, each bar's height changing every 0.16 s while a line is said
  let seed = 3; const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (const l of timeline) {
    if (l.end) continue;
    const n = Math.max(1, Math.floor(l.dur / 0.16));
    for (let b = 0; b < 17; b++) {
      const x = W / 2 - 8 * 46 + b * 46, mid = 1 - Math.abs(b - 8) / 10;
      let tags = "";
      for (let k = 0; k < n; k++) tags += `\\t(${Math.round(k * 160)},${Math.round(k * 160 + 150)},\\fscy${Math.round(20 + 80 * mid * rnd())})`;
      out.push(`Dialogue: 2,${ts(l.start)},${ts(l.start + l.dur)},MShape,,0,0,0,,{\\an5\\pos(${x},1560)\\bord0\\shad0\\1c${b % 2 ? S : A}\\fscy20${tags}\\p1}${roundRect(20, 170, 10)}{\\p0}`);
    }
  }
  return out;
}

export const MOTION_STYLES = [
  `Style: MText,${FONT},80,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,0,0,5,60,60,0,1`,
  "Style: MShape,Poppins,20,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1",
].join("\n");
