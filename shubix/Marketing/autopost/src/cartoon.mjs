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
const PAGE = `<!doctype html><html><body style="margin:0;background:#000"><canvas id="c" width="${W}" height="${H}"></canvas><script>
const C = document.getElementById('c'), X = C.getContext('2d');
const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
function cutGreen(img) {
  const o = document.createElement('canvas'); o.width = img.width; o.height = img.height; const g = o.getContext('2d'); g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, o.width, o.height), p = d.data;
  for (let i = 0; i < p.length; i += 4) { const r = p[i], gg = p[i + 1], b = p[i + 2], k = gg - Math.max(r, b);
    if (k > 60) p[i + 3] = 0; else if (k > 20) { p[i + 3] = 255 * (1 - (k - 20) / 40); p[i + 1] = Math.max(r, b); } }
  g.putImageData(d, 0, 0);
  let x0 = o.width, y0 = o.height, x1 = 0, y1 = 0;                      // trimmed to the character
  for (let y = 0; y < o.height; y += 2) for (let x = 0; x < o.width; x += 2) if (p[(y * o.width + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
  if (x1 <= x0 || y1 <= y0) return o;
  const t = document.createElement('canvas'); t.width = x1 - x0; t.height = y1 - y0; t.getContext('2d').drawImage(o, x0, y0, t.width, t.height, 0, 0, t.width, t.height); return t;
}
let S;
window.setup = async (s) => { S = s; S.bg = await Promise.all(s.bgs.map(load)); S.ch = {}; for (const k of Object.keys(s.chars)) S.ch[k] = cutGreen(await load(s.chars[k])); return true; };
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
  // the two characters, standing on the lower part, facing each other
  const enter = ease(t / 0.6), who = ['a', 'b'];
  who.forEach((id, n) => {
    const img = S.ch[id]; if (!img) return;
    const talks = l.speaker === id, h = 860, w = img.width * h / img.height, side = n === 0 ? -1 : 1;
    const x = ${W / 2} + side * (250 + (1 - enter) * 700), base = ${H} - 150;
    const bounce = talks ? amp * 34 : 0, squash = talks ? amp * 0.05 : 0, breathe = Math.sin(t * 2.2 + n) * 0.012;
    const lean = talks ? Math.sin(t * 7) * 0.035 * amp - side * 0.02 : l.end ? Math.sin(t * 9 + n) * 0.08 : Math.sin(t * 1.5 + n) * 0.01;
    X.save(); X.translate(x, base - bounce); X.rotate(lean); X.scale((n === 1 ? -1 : 1) * (1 + (talks ? 0.04 : 0) - squash * 0.5), 1 + squash + breathe);
    X.globalAlpha = talks || l.speaker === 'narrator' || l.end ? 1 : 0.93;
    X.shadowColor = 'rgba(0,0,0,0.45)'; X.shadowBlur = 30; X.drawImage(img, -w / 2, -h, w, h); X.restore();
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
    const p = await api.picture({ visual: `${c.name}: ${c.look}`, style: "comic", cutout: true }, path.join(tmp, `char-${c.id}.png`));
    chars[c.id] = dataUrl(p.file);
  }
  const bgs = [];
  for (const [i, s] of script.scenes.entries()) {
    const p = await api.picture({ visual: `${s.visual}. Only the place, empty: no people, no characters, no animals in it; room in the lower half for two cartoon characters to stand.`, style: "comic" }, path.join(tmp, `bg${i}.jpg`));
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
    await page.evaluate((s) => window.setup(s), { chars, bgs, lines: timeline.map(({ start, dur, speaker, mood, pic, end }) => ({ start, dur, speaker, mood, pic, end: !!end })), amp });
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

