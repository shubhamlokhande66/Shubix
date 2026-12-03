// A comedy skit as a 2D cartoon: its two characters are drawn ONCE by Cloudflare's AI (each alone on green, cut out
// here), so they look the same in every scene, and each scene's place is drawn without people. The animation is drawn
// frame by frame on a canvas in the box's Chrome (Playwright, as the Reel maker uses): the one who speaks bounces and
// leans with their own voice (its loudness, frame by frame), the other breathes and reacts; they slide in at the start;
// a funny line ends with a punch-in, a shake and a "HAHA!" burst; a new place comes with a quick flash; at the end they
// wave. 30 fps, 1080x1920, then the voices, song and captions are put on by story.mjs.
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const FPS = 30, W = 1080, H = 1920;

/** a line's loudness for each frame (0-1), from its WAV */
export async function loudness(wav, frames) {
  const raw = await new Promise((ok, bad) => { const p = spawn("ffmpeg", ["-v", "error", "-i", wav, "-ac", "1", "-ar", "8000", "-f", "s16le", "-"]); const b = []; p.stdout.on("data", (d) => b.push(d)); p.on("close", (c) => (c ? bad(new Error("ffmpeg: loudness")) : ok(Buffer.concat(b)))); });
  const n = raw.length >> 1, per = Math.max(1, Math.floor(8000 / FPS)), out = [];
  for (let f = 0; f < frames; f++) {
    let s = 0, c = 0;
    for (let i = f * per; i < Math.min(n, (f + 1) * per); i++) { const v = raw.readInt16LE(i * 2) / 32768; s += v * v; c++; }
    out.push(c ? Math.sqrt(s / c) : 0);
  }
  const top = Math.max(0.05, ...out.slice().sort((a, b) => a - b).slice(Math.floor(out.length * 0.95)));
  return out.map((v) => Math.min(1, v / top));
}

const dataUrl = (file) => `data:${file.endsWith(".png") ? "image/png" : "image/jpeg"};base64,${fs.readFileSync(file).toString("base64")}`;

// the page: everything is drawn by draw(t); characters are cut out of their green once
/** the cartoon's look: 3D animated (the Pixar-like look of the most-liked Indian AI comedy Reels on Instagram, 2026-12-02:
 * a 3D snake-family skit at 895K likes in a day), no longer the flat comic one */
export const CARTOON_STYLE = "3d";
const PAGE = `<!doctype html><html><body style="margin:0;background:#000"><canvas id="c" width="${W}" height="${H}"></canvas><script>
const C = document.getElementById('c'), X = C.getContext('2d');
const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
function cutGreen(img) {
  const o = document.createElement('canvas'); o.width = img.width; o.height = img.height; const g = o.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, o.width, o.height), p = d.data, w = o.width, h = o.height;
  // the background is whatever green the AI drew (a 3D one is shaded and yellowish, never pure #00ff00, qa 2026-12-03):
  // filled from the picture's edges through every neighbouring pixel of a close colour, so its shading goes too
  const greenish = (i) => p[i + 1] > p[i] + 12 && p[i + 1] > p[i + 2] + 12;
  const near = (i, j) => Math.abs(p[i] - p[j]) + Math.abs(p[i + 1] - p[j + 1]) + Math.abs(p[i + 2] - p[j + 2]) < 42;
  const gone = new Uint8Array(w * h), q = [];
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) q.push(y * w + x);
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) q.push(y * w + x);
  for (let k = 0; k < q.length; k++) { const c = q[k]; if (gone[c] || !greenish(c * 4)) continue; gone[c] = 1; p[c * 4 + 3] = 0;
    const x = c % w, y = (c / w) | 0;
    for (const n of [x > 0 ? c - 1 : -1, x < w - 1 ? c + 1 : -1, y > 0 ? c - w : -1, y < h - 1 ? c + w : -1]) if (n >= 0 && !gone[n] && greenish(n * 4) && near(c * 4, n * 4)) q.push(n); }
  // pure green left inside (between an arm and the body) and the green fringe on the character's edge
  for (let c = 0; c < w * h; c++) { if (gone[c]) continue; const i = c * 4, r = p[i], gg = p[i + 1], b = p[i + 2], k = gg - Math.max(r, b);
    const edge = (c % w > 0 && gone[c - 1]) || (c % w < w - 1 && gone[c + 1]) || (c >= w && gone[c - w]) || (c < w * (h - 1) && gone[c + w]);
    if (k > 70) p[i + 3] = 0; else if (edge && k > 0) { p[i + 1] = Math.max(r, b); p[i + 3] = 170; } }
  g.putImageData(d, 0, 0);
  let x0 = o.width, y0 = o.height, x1 = 0, y1 = 0;                      // trimmed to the character
  for (let y = 0; y < o.height; y += 2) for (let x = 0; x < o.width; x += 2) if (p[(y * o.width + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (x1 <= x0 || y1 <= y0) return o;
  const t = document.createElement('canvas'); t.width = x1 - x0; t.height = y1 - y0; t.getContext('2d').drawImage(o, x0, y0, t.width, t.height, 0, 0, t.width, t.height); return t;
}
let S;
// where each character stands over time, from the lines' actions: walks as pieces {t0, t1, x0, x1} (both walk in at
// the start; a new place puts them back on their spots; they come back for the ending)
function track(L, n) {
  const side = n === 0 ? -1 : 1, id = n === 0 ? 'a' : 'b', spot = ${W / 2} + side * 265, off = ${W / 2} + side * ${W / 2 + 420}, near = ${W / 2} + side * 95;
  const seg = [{ t0: 0, t1: 1.3, x0: off, x1: spot }]; let cur = spot;
  const go = (t0, d, to) => { seg.push({ t0, t1: t0 + d, x0: cur, x1: to }); cur = to; };
  L.forEach((l, j) => {
    if (j > 0 && l.pic !== L[j - 1].pic && cur !== spot) go(l.start, 0, spot);
    if (l.end) { if (cur !== spot) go(l.start, 1, spot); return; }
    if (l.speaker !== id) return;
    if (l.action === 'walk-out') go(l.start + 0.25, 1.5, off);
    else if (l.action === 'walk-in') { if (cur === spot) cur = off; go(l.start, 1.3, spot); }
    else if (l.action === 'walk-to') go(l.start, 1.1, near);
    else if (cur !== spot) go(l.start, Math.abs(cur - spot) > 400 ? 1.3 : 0.8, spot);
  });
  return seg;
}
function at_(seg, t) {
  let s = seg[0]; for (const x of seg) if (x.t0 <= t) s = x;
  if (t >= s.t1 || s.x0 === s.x1) return { x: s.x1, walking: false, x0: s.x0, x1: s.x1, t0: s.t0 };
  const k = (t - s.t0) / (s.t1 - s.t0), e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  return { x: s.x0 + (s.x1 - s.x0) * e, walking: true, x0: s.x0, x1: s.x1, t0: s.t0 };
}
window.setup = async (s) => { S = s; S.bg = await Promise.all(s.bgs.map(load)); S.ch = {}; for (const k of Object.keys(s.chars)) S.ch[k] = cutGreen(await load(s.chars[k])); S.track = { a: track(s.lines, 0), b: track(s.lines, 1) }; return true; };
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
function burst(x, y, k) {
  if (k <= 0) return; const s = ease(k * 3) * (1 - Math.max(0, k - 0.7) / 0.3);
  X.save(); X.translate(x, y); X.rotate(-0.12); X.scale(s, s);
  X.beginPath(); for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r = i % 2 ? 95 : 150; X.lineTo(Math.cos(a) * r * 1.3, Math.sin(a) * r); }
  X.closePath(); X.fillStyle = '#FFD60A'; X.fill(); X.lineWidth = 8; X.strokeStyle = '#000'; X.stroke();
  X.font = '900 72px sans-serif'; X.textAlign = 'center'; X.textBaseline = 'middle'; X.lineWidth = 10; X.strokeText('HAHA!', 0, 4); X.fillStyle = '#E63946'; X.fillText('HAHA!', 0, 4);
  X.restore();
}
window.draw = (t) => {
  const L = S.lines, at = L.findIndex((l) => t >= l.start && t < l.start + l.dur), i = at < 0 ? (t < L[0].start ? 0 : L.length - 1) : at, l = L[i], k = Math.min(1, (t - l.start) / l.dur);   // after the last line: the end stays
  const f = Math.min(S.amp[i].length - 1, Math.max(0, Math.floor((t - l.start) * ${FPS}))), amp = S.amp[i][f] || 0;
  const funny = l.mood === 'funny' && !l.end;
  // the camera: a slow drift, a punch-in on a funny line's last third, a shake as it lands
  const punch = funny ? ease((k - 0.66) * 4) * 0.12 : 0, shake = funny && k > 0.7 && k < 0.82 ? Math.sin(t * 90) * 14 : 0;
  X.save(); X.fillStyle = '#000'; X.fillRect(0, 0, ${W}, ${H});
  X.translate(${W / 2} + shake, ${H * 0.62}); X.scale(1.02 + 0.03 * Math.sin(t * 0.3) + punch, 1.02 + 0.03 * Math.sin(t * 0.3) + punch); X.translate(-${W / 2}, -${H * 0.62});
  const bg = S.bg[l.pic] || S.bg[0]; X.drawImage(bg, 0, 0, ${W}, ${H});
  // the two characters on the lower part, each a puppet of three pieces (head, body, legs) cut from its one picture:
  // they walk (steps, a bob and a sway), talk (the head moves and the jaw opens with the voice), jump, turn away and nod,
  // as the AI chose for each line (its action)
  ['a', 'b'].forEach((id, n) => {
    const img = S.ch[id]; if (!img) return;
    const talks = l.speaker === id, act = talks ? l.action : 'talk', since = t - l.start;
    let h = 1060, w = img.width * h / img.height; if (w > 560) { h = h * 560 / w; w = 560; }   // big (the stars of the video), a wide one smaller
    const side = n === 0 ? -1 : 1, base = ${H} - 110;   // big: the stars of the video
    const m = at_(S.track[id], t), x = m.x, walking = m.walking;
    if (Math.abs(x - ${W / 2}) > ${W / 2} + w) return;                        // walked off
    const ph = walking ? (t - m.t0) * Math.PI * 2 * 2.1 : 0;
    const bob = walking ? Math.abs(Math.sin(ph)) * 20 : 0, sway = walking ? Math.sin(ph) * 0.035 : 0, legs = walking ? Math.sin(ph) * 0.16 : 0;
    const jump = act === 'jump' && since < 0.6 ? Math.sin(Math.PI * since / 0.6) * 170 : 0;
    const land = act === 'jump' && since >= 0.6 && since < 0.8 ? Math.sin(Math.PI * (since - 0.6) / 0.2) * 0.07 : 0;
    const bounce = talks && !walking ? amp * 16 : 0, breathe = Math.sin(t * 2.2 + n) * 0.012;
    const lean = talks && !walking ? Math.sin(t * 7) * 0.03 * amp - side * 0.02 : l.end ? Math.sin(t * 9 + n) * 0.08 : Math.sin(t * 1.5 + n) * 0.01;
    // facing: towards the other one; while walking, the way it walks; away when it turns away
    const home = n === 1 ? -1 : 1, flip = walking ? (Math.sign(m.x1 - m.x0) === -side ? home : -home) : act === 'turn-away' ? -home : home;
    const nod = act === 'nod' && since < 1.4 ? Math.sin(since * 12) * 0.09 : 0;
    const tilt = talks ? Math.sin(t * 5.3 + n) * 0.045 * (0.4 + amp) : Math.sin(t * 1.1 + n) * 0.015, jaw = talks ? amp * h * 0.012 : 0;
    // a soft shadow on the ground (smaller in the air)
    X.save(); X.fillStyle = 'rgba(0,0,0,0.28)'; X.beginPath(); X.ellipse(x, base + 6, w * 0.32 * (1 - jump / 400), 22, 0, 0, Math.PI * 2); X.fill(); X.restore();
    X.save(); X.translate(x, base - bounce - bob - jump); X.rotate(lean + sway); X.scale(flip * (1 + land), 1 + breathe - land);
    X.globalAlpha = talks || l.speaker === 'narrator' || l.end ? 1 : 0.94;
    const iw = img.width, ih = img.height, s = h / ih, HE = ih * 0.25, LE = ih * 0.6, ov = ih * 0.02;
    // legs: sheared from the hip, so the feet step
    X.save(); X.translate(0, -h + LE * s); X.transform(1, 0, legs, 1, 0, 0); X.drawImage(img, 0, LE - ov, iw, ih - LE + ov, -w / 2, -ov * s, w, (ih - LE + ov) * s); X.restore();
    X.drawImage(img, 0, HE - ov, iw, LE - HE + ov * 2, -w / 2, -h + (HE - ov) * s, w, (LE - HE + ov * 2) * s);          // body
    // head: turns on the neck; its lower part (mouth and chin) drops with the voice, under the upper part
    X.save(); X.translate(0, -h + HE * s); X.rotate(tilt + nod);
    const J = HE * 0.62;
    X.drawImage(img, 0, J - ov, iw, HE - J + ov, -w / 2, (J - ov - HE) * s + jaw, w, (HE - J + ov) * s);
    X.drawImage(img, 0, 0, iw, J, -w / 2, -HE * s, w, J * s);
    X.restore(); X.restore();
  });
  if (funny) burst(l.speaker === 'a' ? ${W * 0.72} : ${W * 0.28}, ${H * 0.36}, (k - 0.7) / 0.3);
  X.restore();
  // a new place: a quick white flash
  const prev = L[i - 1]; if (prev && prev.pic !== l.pic && t - l.start < 0.18) { X.fillStyle = 'rgba(255,255,255,' + 0.6 * (1 - (t - l.start) / 0.18) + ')'; X.fillRect(0, 0, ${W}, ${H}); }
};
window.frames = (from, n) => { const out = []; for (let j = 0; j < n; j++) { draw((from + j) / ${FPS}); out.push(C.toDataURL('image/jpeg', 0.88).slice(23)); } return out; };
</script></body></html>`;

/** the skit drawn and animated: a silent 1080x1920 30 fps video of `total` seconds */
export async function renderCartoon({ script, timeline, api, tmp, total, log = console.log }) {
  const chars = {};
  for (const c of script.characters || []) {
    const p = await api.picture({ visual: `${c.name}: ${c.look}`, style: CARTOON_STYLE, cutout: true }, path.join(tmp, `char-${c.id}.png`));
    chars[c.id] = dataUrl(p.file);
  }
  const bgs = [];
  for (const [i, s] of script.scenes.entries()) {
    const p = await api.picture({ visual: `${(s.place || s.visual).slice(0, 380)}.  An empty place: NO people, no faces, no hands, no characters, no animals and no writing anywhere in it; open floor in the lower half for two cartoon characters to stand.`, style: CARTOON_STYLE, empty: true }, path.join(tmp, `bg${i}.jpg`));
    bgs.push(dataUrl(p.file));
  }
  log(`cartoon: ${Object.keys(chars).length} characters, ${bgs.length} places`);
  const amp = [];
  for (const l of timeline) amp.push(await loudness(l.wav, Math.ceil(l.dur * FPS) + 1));

  const req = createRequire(import.meta.url), { chromium } = req(process.env.PLAYWRIGHT || "playwright");
  const browser = await chromium.launch({ ...(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}), args: ["--disable-dev-shm-usage"] });
  const out = path.join(tmp, "cartoon.mp4"), n = Math.ceil(total * FPS);
  try {
    const page = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage();
    const html = path.join(tmp, "cartoon.html"); fs.writeFileSync(html, PAGE);
    await page.goto("file://" + html.replace(/\\/g, "/"));
    await page.evaluate((s) => window.setup(s), { chars, bgs, lines: timeline.map(({ start, dur, speaker, mood, pic, end, action }) => ({ start, dur, speaker, mood, pic, end: !!end, action: action || "talk" })), amp });
    const ff = spawn("ffmpeg", ["-y", "-v", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-r", String(FPS), out]);
    const done = new Promise((ok, bad) => ff.on("close", (c) => (c ? bad(new Error("ffmpeg: the cartoon")) : ok())));
    for (let f = 0; f < n; f += 15) {
      const batch = await page.evaluate(([a, b]) => window.frames(a, b), [f, Math.min(15, n - f)]);
      for (const b64 of batch) if (!ff.stdin.write(Buffer.from(b64, "base64"))) await new Promise((r) => ff.stdin.once("drain", r));
    }
    ff.stdin.end(); await done;
  } finally { await browser.close().catch(() => {}); }
  log(`cartoon: ${n} frames drawn`);
  return out;
}

