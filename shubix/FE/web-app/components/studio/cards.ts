/* Story Maker's "Text & shapes" look (/create/story): each scene an animated card (bold words, pills, checkboxes, numbers,
 * shapes) on a slowly moving gradient, drawn here on a canvas and made into a short video in the browser (the same
 * encoder as photoClip), so the story's edit, narration and export are the same as with pictures. Shubix AI designs the
 * cards (BE/api server/studio/storyCards.ts, as Autopost's motion videos: Marketing/autopost motion.mjs); this file only
 * draws what it chose, kept on the screen, apart and readable. Nothing is uploaded. */

export type CardPart = {
  kind: string; text: string; x: number; y: number; w: number; h: number; size: number; colour: string; fill: boolean;
  style: string; align: string; at: number; tick: number; enter: string; shape: string; icon: string; rotate: number; value: number;
};
export type Card = { parts: CardPart[] };
export type Palette = { bg: string[]; accent: string; soft: string; text: string; background: string; pattern: string };

const W = 1080, H = 1920, FPS = 30;
const KINDS = ["text", "pill", "checkbox", "check", "box", "line", "arrow", "number", "icon", "shape", "progress"];
const ENTERS = ["pop", "zoom", "fade", "slide-up", "slide-down", "slide-left", "slide-right", "type", "draw", "count", "spin", "none"];
const HEX = /^[0-9A-F]{6}$/i;
const num = (v: unknown, lo: number, hi: number, d: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

/** a part made safe: a known kind, on the screen (clear of the app's buttons), never too small to read on a phone */
export function normPart(p: Partial<CardPart>): CardPart {
  const kind = KINDS.includes(p.kind ?? "") ? p.kind! : "text";
  const least = ({ text: 56, pill: 56, checkbox: 60, check: 60, number: 96, icon: 120, arrow: 60, shape: 24 } as Record<string, number>)[kind] ?? 20;
  return { kind, text: String(p.text ?? "").replace(/\s+/g, " ").trim().slice(0, 80), x: num(p.x, 5, 95, 50), y: num(p.y, 10, 86, 50), w: num(p.w, 0, 92, 0), h: num(p.h, 0, 60, 0),
    size: Math.max(least, num(p.size, 20, kind === "shape" ? 700 : 320, kind === "text" ? 84 : 70)),   // (a shape may be big: a ring round a number)
    colour: String(p.colour || "text").trim().replace(/^#/, ""), fill: p.fill !== false,
    style: ["bold", "regular", "outline", "highlight", "underline"].includes(p.style ?? "") ? p.style! : "bold", align: ["left", "center", "right"].includes(p.align ?? "") ? p.align! : "center",
    at: num(p.at, 0, 8000, 0), tick: num(p.tick, 0, 8000, 0), enter: ENTERS.includes(p.enter ?? "") ? p.enter! : "pop", shape: p.shape || "circle", icon: p.icon || "star",
    rotate: num(p.rotate, -180, 180, 0), value: num(p.value, 0, 100, 100) };
}

/** about how much room a part with words takes: to move two apart that the AI put on each other (it places by numbers) */
function room(p: CardPart) {
  const len = Math.max(1, p.text.length), s = p.size, two = len > 22 ? 2 : 1;
  if (p.kind === "text") { const size = Math.min(s, (p.w ? (p.w / 100) * W : 950) * two / (len * 0.58)); return { w: Math.min(W * 0.9, (len * size * 0.6) / two), h: size * (two === 2 ? 2.5 : 1.3) }; }
  if (p.kind === "pill") return { w: len * Math.min(s, 90) * 0.6 + 90, h: Math.min(s, 90) * 2.05 };
  if (p.kind === "checkbox" || p.kind === "check") return { w: len * Math.min(s, 96) * 0.6 + Math.min(s, 110) + 30, h: Math.min(s, 110) * 1.15 };
  if (p.kind === "icon") return { w: Math.max(s, p.text ? len * 40 : 0), h: s + (p.text ? 90 : 0) };
  if (p.kind === "number") return { w: Math.min(W * 0.9, len * s * 0.6), h: s * 1.2 };
  return null;
}
/** the room a part takes as it will be drawn (its words measured on the canvas, wrapped as drawCard wraps them) */
function measured(g: CanvasRenderingContext2D, p: CardPart) {
  const maxW = ((p.w || (p.align === "center" ? 88 : 92 - p.x)) / 100) * W;
  if (p.kind === "text" && p.text) { const f = fitText(g, p.text, p.size, maxW, p.style === "regular" ? 600 : 800), w = Math.max(...f.lines.map((l) => g.measureText(l).width));
    return { w: w + (p.style === "highlight" ? 70 : 0), h: f.lines.length * f.size * 1.12 + (p.style === "highlight" || p.style === "underline" ? f.size * 0.45 : 0) }; }
  if (p.kind === "pill" && p.text) { const f = fitText(g, p.text, Math.min(p.size, 90), maxW - 80, 800); return { w: g.measureText(f.lines.join(" ")).width + 90, h: f.size * 2.05 }; }
  if (p.kind === "number" && p.text) { const f = fitText(g, p.text, p.size, maxW, 800); return { w: g.measureText(p.text).width, h: f.size * 1.1 }; }
  if (p.kind === "checkbox" || p.kind === "check") { const s = Math.min(p.size, 110), f = fitText(g, p.text || " ", Math.min(p.size, 96), maxW - s - 30, 700); return { w: s + 30 + (p.text ? g.measureText(f.lines.join(" ")).width : 0), h: Math.max(s, f.size) * 1.1 }; }
  if (p.kind === "icon") return { w: Math.max(p.size, p.text ? p.text.length * 40 : 0), h: p.size + (p.text ? 90 : 0) };
  return null;
}
/** top to bottom, each part with words under the one above it with a gap, then all lifted if they ran off the bottom;
 * with the canvas (g), measured as drawn, else estimated */
export function unlap(parts: Partial<CardPart>[], g?: CanvasRenderingContext2D): CardPart[] {
  const ps = parts.slice(0, 12).map(normPart), boxes: { x0: number; x1: number; y0: number; y1: number; i: number }[] = [];
  const size = (p: CardPart) => (g ? measured(g, p) : room(p));
  const order = ps.map((_, i) => i).filter((i) => size(ps[i])).sort((i, j) => ps[i].y - ps[j].y);
  for (const i of order) {
    const p = ps[i], r = size(p)!;
    let x0 = p.align === "left" ? (p.x / 100) * W : p.align === "right" ? (p.x / 100) * W - r.w : (p.x / 100) * W - r.w / 2;
    // on the screen sideways too: a part running off the left or right edge is moved in
    const dx = x0 < 30 ? 30 - x0 : x0 + r.w > W - 30 ? Math.max(30 - x0, W - 30 - (x0 + r.w)) : 0;
    if (dx) { x0 += dx; p.x += (dx / W) * 100; }
    let y = (p.y / 100) * H;
    for (const b of boxes) if (x0 < b.x1 && x0 + r.w > b.x0 && y - r.h / 2 < b.y1 + 24 && y + r.h / 2 > b.y0 - 24) y = Math.max(y, b.y1 + 34 + r.h / 2);
    p.y = (y / H) * 100; boxes.push({ x0, x1: x0 + r.w, y0: y - r.h / 2, y1: y + r.h / 2, i });
  }
  const low = Math.max(0, ...boxes.map((b) => b.y1)), over = low - 0.86 * H;
  if (over > 0) { const top = Math.min(...boxes.map((b) => b.y0)), lift = Math.min(over, Math.max(0, top - 0.1 * H)); for (const b of boxes) ps[b.i].y -= (lift / H) * 100; }
  return ps;
}

const lum = (hex: string) => { const v = [0, 2, 4].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const rgba = (hex: string, a = 1) => `rgba(${parseInt(hex.slice(0, 2), 16)},${parseInt(hex.slice(2, 4), 16)},${parseInt(hex.slice(4, 6), 16)},${a})`;
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const easeOut = (x: number) => 1 - (1 - clamp01(x)) ** 3;
const backOut = (x: number) => { const c = 1.7, t = clamp01(x) - 1; return 1 + (c + 1) * t ** 3 + c * t ** 2; };
let FONT = "";
// the site's heading face (Bricolage Grotesque, app/layout.tsx --font-bricolage), then the phone's own for Hindi and Marathi
const font = () => { if (!FONT) { const f = getComputedStyle(document.documentElement).getPropertyValue("--font-bricolage").trim(); FONT = `${f ? f + ", " : ""}system-ui, "Noto Sans Devanagari", "Segoe UI", sans-serif`; } return FONT; };

const rr = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, Math.min(r, h / 2, w / 2)); };
const poly = (g: CanvasRenderingContext2D, pts: number[][]) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
const starPts = (n: number, r1: number, r2: number) => Array.from({ length: n * 2 }, (_, i) => { const a = -Math.PI / 2 + (i * Math.PI) / n, r = i % 2 ? r2 : r1; return [Math.cos(a) * r, Math.sin(a) * r]; });
function heartPath(g: CanvasRenderingContext2D, s: number) {
  g.beginPath(); g.moveTo(0, s * 0.85);
  g.bezierCurveTo(-s * 1.6, -s * 0.2, -s * 0.7, -s * 1.3, 0, -s * 0.5);
  g.bezierCurveTo(s * 0.7, -s * 1.3, s * 1.6, -s * 0.2, 0, s * 0.85); g.closePath();
}
function checkMark(g: CanvasRenderingContext2D, s: number, col: string, p = 1) {
  g.save(); g.strokeStyle = col; g.lineWidth = Math.max(4, s * 0.22); g.lineCap = "round"; g.lineJoin = "round";
  const pts = [[-s * 0.55, 0], [-s * 0.15, s * 0.4], [s * 0.6, -s * 0.45]], a = clamp01(p * 2), b = clamp01(p * 2 - 1);
  g.beginPath(); g.moveTo(pts[0][0], pts[0][1]); g.lineTo(pts[0][0] + (pts[1][0] - pts[0][0]) * a, pts[0][1] + (pts[1][1] - pts[0][1]) * a);
  if (b > 0) g.lineTo(pts[1][0] + (pts[2][0] - pts[1][0]) * b, pts[1][1] + (pts[2][1] - pts[1][1]) * b);
  g.stroke(); g.restore();
}
/** a shape round (0, 0), filled or as an outline */
function shape(g: CanvasRenderingContext2D, name: string, s: number, col: string, fill: boolean) {
  g.fillStyle = col; g.strokeStyle = col; g.lineWidth = Math.max(4, s / 11); g.lineJoin = "round";
  switch (name) {
    case "ring": g.beginPath(); g.arc(0, 0, s, 0, Math.PI * 2); g.stroke(); return;
    case "dot": g.beginPath(); g.arc(0, 0, s / 3, 0, Math.PI * 2); g.fill(); return;
    case "plus": { const w = s * 0.32; poly(g, [[-w / 2, -s], [w / 2, -s], [w / 2, -w / 2], [s, -w / 2], [s, w / 2], [w / 2, w / 2], [w / 2, s], [-w / 2, s], [-w / 2, w / 2], [-s, w / 2], [-s, -w / 2], [-w / 2, -w / 2]]); break; }
    case "triangle": poly(g, [[0, -s], [s * 0.9, s * 0.65], [-s * 0.9, s * 0.65]]); break;
    case "sparkle": poly(g, starPts(4, s, s * 0.28)); break;
    case "star": poly(g, starPts(5, s, s * 0.45)); break;
    case "heart": heartPath(g, s); break;
    case "square": rr(g, -s * 0.8, -s * 0.8, s * 1.6, s * 1.6, s * 0.25); break;
    case "cross": g.save(); g.lineWidth = s * 0.28; g.lineCap = "round"; g.beginPath(); g.moveTo(-s * 0.7, -s * 0.7); g.lineTo(s * 0.7, s * 0.7); g.moveTo(s * 0.7, -s * 0.7); g.lineTo(-s * 0.7, s * 0.7); g.stroke(); g.restore(); return;
    default: g.beginPath(); g.arc(0, 0, s, 0, Math.PI * 2);
  }
  if (fill) g.fill(); else g.stroke();
}
/** an icon's drawing on its circle (r: the circle's radius), in the dark colour */
function iconGlyph(g: CanvasRenderingContext2D, name: string, r: number, col: string) {
  const s = r * 0.5; g.fillStyle = col; g.strokeStyle = col; g.lineWidth = Math.max(4, r * 0.09); g.lineCap = "round"; g.lineJoin = "round";
  switch (name) {
    case "money": g.font = `800 ${Math.round(r * 1.05)}px ${font()}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText("₹", 0, r * 0.04); return;
    case "check": checkMark(g, s * 1.1, col); return;
    case "heart": heartPath(g, s * 0.75); g.fill(); return;
    case "time": g.beginPath(); g.arc(0, 0, s, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -s * 0.65); g.moveTo(0, 0); g.lineTo(s * 0.5, s * 0.2); g.stroke(); return;
    case "growth": g.beginPath(); g.moveTo(-s, s * 0.7); g.lineTo(-s * 0.2, -s * 0.05); g.lineTo(s * 0.2, s * 0.3); g.lineTo(s, -s * 0.6); g.stroke(); poly(g, [[s * 1.05, -s * 0.85], [s * 1.05, -s * 0.2], [s * 0.45, -s * 0.75]]); g.fill(); return;
    case "idea": g.beginPath(); g.arc(0, -s * 0.25, s * 0.7, Math.PI * 0.8, Math.PI * 2.2); g.stroke(); g.beginPath(); g.moveTo(-s * 0.35, s * 0.55); g.lineTo(s * 0.35, s * 0.55); g.moveTo(-s * 0.25, s * 0.85); g.lineTo(s * 0.25, s * 0.85); g.stroke(); return;
    case "fire": g.beginPath(); g.moveTo(0, -s); g.bezierCurveTo(s * 0.9, -s * 0.2, s * 0.9, s, 0, s); g.bezierCurveTo(-s * 0.9, s, -s * 0.9, -s * 0.1, -s * 0.2, -s * 0.4); g.bezierCurveTo(-s * 0.1, -s * 0.1, 0, -s * 0.4, 0, -s); g.fill(); return;
    case "phone": rr(g, -s * 0.55, -s, s * 1.1, s * 2, s * 0.25); g.stroke(); g.beginPath(); g.arc(0, s * 0.7, s * 0.1, 0, Math.PI * 2); g.fill(); return;
    case "voice": rr(g, -s * 0.32, -s, s * 0.64, s * 1.2, s * 0.32); g.fill(); g.beginPath(); g.arc(0, -s * 0.15, s * 0.62, 0.15 * Math.PI, 0.85 * Math.PI); g.stroke(); g.beginPath(); g.moveTo(0, s * 0.5); g.lineTo(0, s * 0.85); g.stroke(); return;
    default: poly(g, starPts(5, s, s * 0.45)); g.fill();
  }
}
/** the lines of a text at the biggest size (up to `size`) that fits `maxW`, in one line or two */
function fitText(g: CanvasRenderingContext2D, text: string, size: number, maxW: number, weight: number) {
  const words = text.split(" ");
  for (let s = size; s >= 30; s -= 4) {
    g.font = `${weight} ${s}px ${font()}`;
    if (g.measureText(text).width <= maxW) return { size: s, lines: [text] };
    if (words.length > 1 && text.length > 14) {   // two lines, split where they are most even
      let best: string[] | null = null, bw = Infinity;
      for (let k = 1; k < words.length; k++) { const a = words.slice(0, k).join(" "), b = words.slice(k).join(" "), m = Math.max(g.measureText(a).width, g.measureText(b).width); if (m < bw) { bw = m; best = [a, b]; } }
      if (best && bw <= maxW) return { size: s, lines: best };
    }
  }
  g.font = `${weight} 30px ${font()}`; return { size: 30, lines: [text] };
}

/** the background at time t (s): the palette's gradient slowly moving, its pattern, and soft lights floating */
function background(g: CanvasRenderingContext2D, pal: Palette, t: number) {
  const [a, b, c = pal.bg[0]] = pal.bg.length >= 2 ? pal.bg : ["2A1060", "0B0620", "120A33"];
  if (pal.background === "solid") g.fillStyle = "#" + a;
  else if (pal.background === "linear") { const ang = 0.6 + 0.25 * Math.sin(t * 0.25), dx = Math.cos(ang) * H * 0.6, dy = Math.sin(ang) * H * 0.6, lg = g.createLinearGradient(W / 2 - dx, H / 2 - dy, W / 2 + dx, H / 2 + dy); lg.addColorStop(0, "#" + a); lg.addColorStop(0.55, "#" + c); lg.addColorStop(1, "#" + b); g.fillStyle = lg; }
  else { const cx = W * (0.5 + 0.18 * Math.sin(t * 0.3)), cy = H * (0.38 + 0.1 * Math.cos(t * 0.23)), rg = g.createRadialGradient(cx, cy, 40, cx, cy, H * 0.85); rg.addColorStop(0, "#" + a); rg.addColorStop(0.5, "#" + c); rg.addColorStop(1, "#" + b); g.fillStyle = rg; }
  g.fillRect(0, 0, W, H);
  if (pal.pattern === "grid") { g.strokeStyle = "rgba(255,255,255,.05)"; g.lineWidth = 2; g.beginPath(); const o = (t * 12) % 90; for (let x = -90 + o; x < W; x += 90) { g.moveTo(x, 0); g.lineTo(x, H); } for (let y = -90 + o; y < H; y += 90) { g.moveTo(0, y); g.lineTo(W, y); } g.stroke(); }
  if (pal.pattern === "dots") { g.fillStyle = "rgba(255,255,255,.07)"; const o = (t * 10) % 64; for (let x = 32; x < W; x += 64) for (let y = -64 + o; y < H; y += 64) { g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill(); } }
  for (let k = 0; k < 6; k++) {   // soft lights, each on its own slow path
    const x = W * (0.5 + 0.42 * Math.sin(t * (0.11 + k * 0.03) + k * 1.7)), y = H * (0.5 + 0.44 * Math.cos(t * (0.09 + k * 0.025) + k * 2.3)), r = 70 + 50 * (k % 3);
    const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, rgba(k % 2 ? pal.soft : pal.accent, 0.16)); rg.addColorStop(1, rgba(pal.accent, 0)); g.fillStyle = rg; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}

/** one card at `ms` from its start, over the background at `t` (the story's time, so the gradient flows on between cards) */
export function drawCard(g: CanvasRenderingContext2D, parts: CardPart[], pal: Palette, ms: number, t: number) {
  background(g, pal, t);
  const named: Record<string, string> = { accent: pal.accent, soft: pal.soft, text: pal.text, white: "FFFFFF", dark: "141414", black: "000000" };
  const hexOf = (c: string) => named[c] || (HEX.test(c) ? c.toUpperCase() : pal.text);
  const bg0 = (pal.bg[0] || "2A1060").toUpperCase(), DARK = "#141414";
  // words must read on the background: a colour too close to it is drawn white (or dark on a light background)
  const readable = (c: string) => (contrast(hexOf(c), bg0) >= 3.2 ? "#" + hexOf(c) : contrast("FFFFFF", bg0) >= contrast("141414", bg0) ? "#FFFFFF" : DARK);
  const col = (c: string) => "#" + hexOf(c);
  for (const p of parts) {
    const local = ms - p.at; if (local < 0) continue;
    const X = (p.x / 100) * W, Y = (p.y / 100) * H, C = ["text", "number"].includes(p.kind) && p.style !== "highlight" ? readable(p.colour) : col(p.colour);
    const e = p.enter, q = local / (e === "spin" ? 360 : e === "draw" ? 420 : 300);
    const alpha = e === "none" ? 1 : clamp01(local / (e === "fade" ? 260 : 160));
    const sc = e === "pop" ? 0.55 + 0.45 * backOut(q) : e === "zoom" ? 1.4 - 0.4 * easeOut(q) : 1;
    const off = ({ "slide-up": [0, 70], "slide-down": [0, -70], "slide-left": [70, 0], "slide-right": [-70, 0] } as Record<string, number[]>)[e];
    const k = easeOut(local / 320), dx = off ? off[0] * (1 - k) : 0, dy = off ? off[1] * (1 - k) : 0;
    const rot = ((e === "spin" ? -90 * (1 - easeOut(q)) : 0) + p.rotate) * Math.PI / 180;
    g.save(); g.globalAlpha = alpha; g.translate(X + dx, Y + dy); g.rotate(rot); g.scale(sc, sc);
    const maxW = ((p.w || (p.align === "center" ? 88 : 92 - p.x)) / 100) * W;
    const ax = (w: number) => (p.align === "left" ? 0 : p.align === "right" ? -w : -w / 2);   // the left edge from X
    const words = (s: string, x: number, y: number, size: number, colr: string, weight: number, align: CanvasTextAlign = "left") => { g.font = `${weight} ${size}px ${font()}`; g.textAlign = align; g.textBaseline = "middle"; g.fillStyle = colr; g.fillText(s, x, y); };
    if (p.kind === "text" && p.text) {
      const weight = p.style === "regular" ? 600 : 800, f = fitText(g, p.text, p.size, maxW, weight), lh = f.size * 1.12;
      const tw = Math.max(...f.lines.map((l) => g.measureText(l).width)), top = -((f.lines.length - 1) * lh) / 2;
      if (p.style === "highlight") { const w = Math.min(W - 40, tw + 70), h = f.lines.length * lh + f.size * 0.4; g.fillStyle = C; rr(g, ax(w) + (p.align === "left" ? -35 : p.align === "right" ? 35 : 0), -h / 2, w, h, h * 0.22); g.fill(); }
      if (p.style === "underline" && local > 200) { const w = tw * easeOut((local - 200) / 400); g.fillStyle = col("accent"); rr(g, ax(tw), top + (f.lines.length - 1) * lh + f.size * 0.62, w, Math.max(6, f.size / 12), 4); g.fill(); }
      const fillC = p.style === "highlight" ? DARK : C, al: CanvasTextAlign = p.align === "left" ? "left" : p.align === "right" ? "right" : "center";
      g.font = `${weight} ${f.size}px ${font()}`; g.textAlign = al; g.textBaseline = "middle";
      if (e === "type") {   // word by word
        const all = p.text.split(" "), step = Math.min(240, 2400 / Math.max(1, all.length)); let shown = Math.floor(local / step) + 1;
        f.lines.forEach((l, i) => { const ws = l.split(" "), part = ws.slice(0, Math.max(0, shown)).join(" "); shown -= ws.length; if (!part) return;
          const lw = g.measureText(l).width, x0 = al === "center" ? -lw / 2 : al === "right" ? -lw : 0; g.textAlign = "left"; g.fillStyle = fillC; g.fillText(part, x0, top + i * lh); });
      } else f.lines.forEach((l, i) => { if (p.style === "outline") { g.strokeStyle = C; g.lineWidth = Math.max(3, f.size / 18); g.strokeText(l, 0, top + i * lh); } else { g.fillStyle = fillC; g.fillText(l, 0, top + i * lh); } });
    } else if (p.kind === "pill" && p.text) {
      const f = fitText(g, p.text, Math.min(p.size, 90), maxW - 80, 800), tw = g.measureText(f.lines.join(" ")).width, w = Math.min(W - 40, tw + 90), h = f.size * 2.05, x = ax(w);
      rr(g, x, -h / 2, w, h, h / 2); if (p.fill) { g.fillStyle = C; g.fill(); } else { g.strokeStyle = C; g.lineWidth = 5; g.stroke(); }
      words(f.lines.join(" "), x + w / 2, 0, f.size, p.fill ? DARK : C, 800, "center");
    } else if (p.kind === "checkbox" || p.kind === "check") {
      const s = Math.min(p.size, 110) * (p.kind === "check" ? 0.9 : 1.05), f = fitText(g, p.text || " ", Math.min(p.size, 96), maxW - s - 30, 700), tw = p.text ? g.measureText(f.lines.join(" ")).width : 0, x = ax(s + 30 + tw);
      if (p.kind === "checkbox") { g.strokeStyle = C; g.lineWidth = 6; rr(g, x, -s / 2, s, s, s * 0.22); g.stroke();
        const tick = Math.max(p.at, p.tick || p.at + 450); if (ms >= tick) { g.save(); g.translate(x + s / 2, 0); checkMark(g, s * 0.42, col("accent"), (ms - tick) / 260); g.restore(); } }
      else { g.fillStyle = C; g.beginPath(); g.arc(x + s / 2, 0, s / 2, 0, Math.PI * 2); g.fill(); g.save(); g.translate(x + s / 2, 0); checkMark(g, s * 0.3, DARK, (local - 120) / 260); g.restore(); }
      if (p.text) words(f.lines.join(" "), x + s + 30, 0, f.size, readable("text"), 700);
    } else if (p.kind === "box") {
      const w = ((p.w || 80) / 100) * W, h = ((p.h || 12) / 100) * H; rr(g, ax(w), -h / 2, w, h, Math.min(48, h / 4));
      if (p.fill) { g.fillStyle = rgba(hexOf(p.colour), 0.3); g.fill(); } else { g.strokeStyle = C; g.lineWidth = 5; g.stroke(); }
    } else if (p.kind === "line" || p.kind === "progress") {
      const w = ((p.w || 60) / 100) * W, h = Math.max(6, p.size / 10), x = ax(w), grow = e === "draw" || p.kind === "progress" ? easeOut(local / 600) : 1;
      if (p.kind === "progress") { g.fillStyle = "rgba(255,255,255,.22)"; rr(g, x, -h / 2, w, h, h / 2); g.fill(); }
      g.fillStyle = C; rr(g, x, -h / 2, Math.max(h, w * grow * (p.kind === "progress" ? p.value / 100 : 1)), h, h / 2); g.fill();
    } else if (p.kind === "arrow") {
      const s = p.size / 46; g.fillStyle = C; poly(g, [[-44, -9], [12, -9], [12, -26], [46, 0], [12, 26], [12, 9], [-44, 9]].map(([a, b]) => [a * s, b * s])); g.fill();
    } else if (p.kind === "shape") shape(g, p.shape, p.size / 2, C, p.fill);
    else if (p.kind === "icon") {
      const r = p.size / 2; g.fillStyle = C; g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill(); iconGlyph(g, p.icon, r, DARK);
      if (p.text) { const f = fitText(g, p.text, 64, 420, 800); words(f.lines.join(" "), 0, r + 24 + f.size / 2, f.size, readable("text"), 800, "center"); }
    } else if (p.kind === "number" && p.text) {
      let shown = p.text; const m = /(\d[\d,]*)/.exec(p.text);
      if (e === "count" && m) { const n = Number(m[1].replace(/,/g, "")), v = Math.round(n * easeOut(local / 720)); shown = p.text.replace(m[1], v.toLocaleString("en-IN")); }
      const f = fitText(g, p.text, p.size, maxW, 800); words(shown, 0, 0, f.size, C, 800, p.align === "left" ? "left" : p.align === "right" ? "right" : "center");
    }
    g.restore();
  }
}

/** a card's parts made safe and its times fitted to the scene: the AI timed them for about 2.5 words a second; a slower
 * or faster voice moves them with it, and the last part lands by two thirds of the scene so it is seen */
export function cardParts(card: Card, sceneMs: number, g?: CanvasRenderingContext2D): CardPart[] {
  const ps = unlap(card.parts || [], g), last = Math.max(1, ...ps.map((p) => Math.max(p.at, p.tick)));
  const k = Math.min(1.6, (sceneMs * 0.66) / last);
  return ps.map((p) => ({ ...p, at: Math.round(p.at * k), tick: Math.round(p.tick * k) }));
}

/** a still of a card, finished (for the strip of scenes while the story is made) */
export function cardStill(card: Card, pal: Palette, width = 216): string {
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!; drawCard(g, cardParts(card, 4000, g), pal, 8000, 0);
  const s = document.createElement("canvas"); s.width = width; s.height = Math.round((width * H) / W);
  s.getContext("2d")!.drawImage(c, 0, 0, s.width, s.height);
  return s.toDataURL("image/jpeg", 0.8);
}

/** a card as a short video, `seconds` long, encoded in the browser (WebCodecs, as photoClip); `t0`: where the story is
 * when it starts, so the background flows on from the card before */
export async function cardClip(card: Card, pal: Palette, seconds: number, t0: number, name: string): Promise<File> {
  const mb = await import("mediabunny");
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!;
  const codec = await mb.getFirstEncodableVideoCodec(["avc", "vp9", "vp8"], { width: W, height: H });
  if (!codec) throw new Error("This browser cannot make video. Try Chrome.");
  const mp4 = codec === "avc";
  const output = new mb.Output({ format: mp4 ? new mb.Mp4OutputFormat({ fastStart: "in-memory" }) : new mb.WebMOutputFormat(), target: new mb.BufferTarget() });
  const vs = new mb.CanvasSource(c, { codec, bitrate: 4e6, keyFrameInterval: 1 });
  output.addVideoTrack(vs, { frameRate: FPS });
  await output.start();
  const parts = cardParts(card, seconds * 1000, g), frames = Math.max(FPS, Math.ceil(seconds * FPS));
  for (let k = 0; k < frames; k++) {
    drawCard(g, parts, pal, (k / FPS) * 1000, t0 + k / FPS);
    await vs.add(k / FPS, 1 / FPS);
  }
  await output.finalize();
  const buf = (output.target as InstanceType<typeof mb.BufferTarget>).buffer!;
  return new File([buf], `${name}.${mp4 ? "mp4" : "webm"}`, { type: mp4 ? "video/mp4" : "video/webm" });
}
