/* eslint-disable @typescript-eslint/no-require-imports */
// The studio from start to end in a real browser, as a creator uses it: choose a song, add clips, let Shubix make the
// Reel, play it, export it. What happened is written down (report.json) and the exported file is kept, for analyze.py to
// measure. Nothing here is a guess about the page: a step that cannot be done is reported with what the page showed.
//   BASE=http://localhost:3001 MEDIA=<make-media.mjs out> OUT=<folder> node run.cjs
// PLAYWRIGHT=<path to playwright or playwright-core> and CHANNEL=chrome (the installed Chrome) can be set.
// how long the Reel may take to open after Generate (OPEN_MIN, default 5 minutes; a slow machine reading many clips needs more)
const OPEN_TRIES = Math.round(Number(process.env.OPEN_MIN || 5) * 30);
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const BASE = process.env.BASE || 'http://localhost:3001';
const MEDIA = path.resolve(process.env.MEDIA || 'media'), OUT = path.resolve(process.env.OUT || 'e2e-out');
const media = JSON.parse(fs.readFileSync(path.join(MEDIA, 'media.json'), 'utf8'));
fs.mkdirSync(OUT, { recursive: true });
// ONLY=look: not a Reel, a look at the phone screens of the Create flow (look.cjs)
if (/^look/i.test(process.env.ONLY || '')) { require('./look.cjs'); return; }
// ONLY=google: "Continue with Google" on a phone, the API and Google played by the script (google.cjs)
if (/^google/i.test(process.env.ONLY || '')) { require('./google.cjs'); return; }

// what each run is: the song, which clips, and why it is here
const PHONE = { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' };
const SCENARIOS = [
  { id: 'A-12clips-fourfloor', song: 'four_floor_124', clips: media.clips.filter((c) => !c.short).map((c) => c.index), why: 'a computer, as it comes (clips in my order, 1080p): 12 clips, a steady 124 BPM song' },
  { id: 'B-5clips-bhangra-mix', song: 'bhangra_dhol_98', clips: [0, 3, 5, 8, 10], mix: true, wholeSong: true, res: '720p', why: 'a computer, Mix all clips for the whole song: 5 clips (one half dark), bhangra; the edit reviews and repairs itself here' },
  ...((media.talk || []).length ? [{ id: 'D-talking-vlog', talk: true, res: '720p', path: '/create/talking', why: 'a computer, a Talking Reel (a vlog, a tutorial): three clips of speech in English, Hindi and Marathi with known pauses, no song' }] : []),
  { id: 'C-phone-8clips-dembow', song: 'bollywood_dembow_96', clips: [1, 2, 4, 5, 6, 7, 9, 11], phone: true, res: '720p', why: 'a phone-sized screen with touch, as it comes: 8 clips, a dembow song' },
  // one clip of 4 s: its Reel is made with no "add more clips", and the song decides how (video-engine short.ts)
  ...(media.clips.some((c) => c.short) && media.songs.some((s) => s.name === 'slow_72') ? [
    { id: 'E-1clip-4s-slow-song', song: 'slow_72', clips: [media.clips.find((c) => c.short).index], res: '720p', why: 'one clip of 4 s under a slow song (72 BPM): a slow motion Reel of about 8 s' },
    { id: 'F-1clip-4s-fast-song', song: 'four_floor_124', clips: [media.clips.find((c) => c.short).index], res: '720p', why: 'one clip of 4 s under a fast song (124 BPM): a Reel about as long as the clip, nearly as filmed' },
  ] : []),
  // 100 clips at once on a phone (mixed 1080p 30, 1080p 60 and 4K): read, made, played and exported without the page
  // stalling; the preview's own watch (__studio.previewStats) and the page's memory are kept
  ...(media.clips.filter((c) => c.many).length >= 100 ? [
    { id: 'K-phone-100-clips', song: 'four_floor_124', clips: media.clips.filter((c) => c.many).map((c) => c.index), phone: true, res: '1080p', why: 'a phone screen, 100 clips at once (80 × 1080p 30 fps, 15 × 1080p 60 fps, 5 × 4K): read, made, played smoothly, exported' },
  ] : []),
  // long footage on a phone (4 clips of 5 minutes): how long reading takes for each minute of video, and the memory
  ...(media.clips.filter((c) => c.long).length ? [
    { id: 'L-phone-20-minutes', song: 'four_floor_124', clips: media.clips.filter((c) => c.long).map((c) => c.index), phone: true, res: '720p', why: 'a phone screen, 4 clips of 5 minutes (20 minutes of 1080p): read and made without the page stalling, memory kept low' },
  ] : []),
  // clips filmed at 60 pictures a second on a phone (an iPhone's): smooth in the export at normal speed and in slow motion
  ...(media.clips.some((c) => c.hfr) ? [
    { id: 'M-phone-60fps-copy-by-playing', song: 'four_floor_124', clips: media.clips.filter((c) => c.hfr).map((c) => c.index), phone: true, res: '1080p', fps: 60, copyBy: 'player', cpu: 4,
      why: 'a busy phone (4 × slower) whose copies are made by playing each 60 fps clip: no picture skipped, so a 60 fps export shows each picture once' },
    { id: 'I-phone-60fps-clips', song: 'four_floor_124', clips: media.clips.filter((c) => c.hfr).map((c) => c.index), phone: true, res: '720p', why: 'a phone screen, six clips filmed at 60 fps (1080 × 1920): each moving picture shown once, none twice' },
    { id: 'J-phone-60fps-slow', song: 'four_floor_124', clips: media.clips.filter((c) => c.hfr).map((c) => c.index), phone: true, res: '720p', say: 'clip slow kar', why: 'the same, then "clip slow kar": slow motion from 60 fps clips stays smooth (a 30 fps copy shows each picture twice)' },
  ] : []),
  // "clip slow kar" typed to Shubix: real slow motion on every shot, and a longer Reel where the clips allow
  { id: 'H-5clips-slow-asked', song: 'bhangra_dhol_98', clips: [0, 2, 4, 6, 8], res: '720p', say: 'clip slow kar', why: 'five clips, then "clip slow kar" typed to Shubix: every shot at half speed' },
  // one clip of 10 s is one take: as filmed up to the song's moment, in slow motion from there, the Reel longer than the clip
  ...(media.clips.some((c) => c.file === 'take10.webm') ? [
    { id: 'G-1clip-10s-one-take', song: 'bhangra_dhol_98', clips: [media.clips.find((c) => c.file === 'take10.webm').index], res: '720p', why: 'one clip of 10 s: one take, as filmed and then in slow motion from the song\'s moment, a Reel of about 14 s' },
  ] : []),
].filter((s) => !process.env.ONLY || process.env.ONLY.split(',').some((o) => s.id.startsWith(o.trim())))
  // CLIPS=1,4,17: these clips instead of the scenario's own (a look at a feature on chosen footage)
  .map((s) => (process.env.CLIPS && !s.talk ? { ...s, clips: process.env.CLIPS.split(',').map(Number) } : s));

const now = () => Date.now();

// the edit as it is now (in the page): each shot's place, transition, effect, speed and camera move, and the look
// the studio's effects that are a camera move (Copy a Reel copies these as the move itself, keyframes, not by name)
const CAM_FX = ['pan', 'punch-soft', 'pan-soft', 'drift', 'hook', 'punch'];
function shotsNow() {
  const CAM_FX = ['pan', 'punch-soft', 'pan-soft', 'drift', 'hook', 'punch'];   // (runs in the page: its own copy)
  const S = document.querySelector('.brs').__studio, e = S.edit || [], t0 = e.length ? e[0].start : 0;
  const G = S.grade || {};
  return { mode: S.mode, match: S.copyMatch ? S.copyMatch() : null,
    look: Object.fromEntries(['con', 'sat', 'bri', 'warm', 'teal', 'mono', 'vig', 'grain', 'lift'].map((k) => [k, +(+(G[k] || 0)).toFixed(3)])),
    shots: e.map((s) => { const L = s.end - s.start, need = (s.sp && s.sp.pos ? s.sp.pos(L) : L) * (s.scaleR || 1);
      return { a: +(s.start - t0).toFixed(3), b: +(s.end - t0).toFixed(3), src: s.src, in: +(+s.in).toFixed(2), tr: s.tr || 'hard', efx: s.efx || 'none',
        speed: +(need / Math.max(0.01, L)).toFixed(3), move: !!(s.ak && s.ak.length >= 2) || CAM_FX.includes(s.efx) }; }) };
}
/** the copy against the original: cuts within 2 frames, then for the cuts both have the same transition, and per moment
 * of the Reel the same effect, speed (within 15%), camera move and clip; the look by its numbers. All 0..100. */
function compareEdits(o, c) {
  const pc = (x) => Math.round(x * 100), N = 0.07;
  const oc = o.shots.slice(1).map((s) => s.a), cc = c.shots.slice(1).map((s) => s.a), used = new Set();
  const pairs = oc.map((t, i) => { let j = -1, d = N; cc.forEach((u, k) => { if (!used.has(k) && Math.abs(u - t) <= d) { d = Math.abs(u - t); j = k; } }); if (j >= 0) used.add(j); return j < 0 ? null : [i + 1, j + 1, d]; }).filter(Boolean);
  const hit = pairs.length, recall = oc.length ? hit / oc.length : 1, precision = cc.length ? hit / cc.length : 1;
  const trSame = pairs.filter(([i, j]) => o.shots[i].tr === c.shots[j].tr).length;
  const trWrong = pairs.filter(([i, j]) => o.shots[i].tr !== c.shots[j].tr).map(([i, j]) => o.shots[i].tr + '->' + c.shots[j].tr);
  // per 0.1 s of the Reel: the shot each edit shows there
  const at = (E, t) => E.shots.find((s) => t < s.b) || E.shots[E.shots.length - 1];
  const len = Math.min(o.shots[o.shots.length - 1].b, c.shots[c.shots.length - 1].b);
  let n = 0, fx = 0, sp = 0, mv = 0, src = 0; const fxWrong = {};
  for (let t = 0.05; t < len; t += 0.1) { const a = at(o, t), b = at(c, t); n++;
    // the same effect; or a camera-move effect copied as the move (keyframes): the same motion
    if (a.efx === b.efx || (CAM_FX.includes(a.efx) && (CAM_FX.includes(b.efx) || (b.efx === 'none' && b.move)))) fx++; else fxWrong[a.efx + '->' + b.efx] = (fxWrong[a.efx + '->' + b.efx] || 0) + 1;
    if (Math.abs(Math.log(a.speed / b.speed)) < Math.log(1.15)) sp++; if (a.move === b.move) mv++; if (a.src === b.src) src++; }
  const lk = Object.keys(o.look).map((k) => Math.max(0, 1 - Math.abs(o.look[k] - c.look[k]) / (k === 'warm' ? 0.5 : 0.15)));
  const parts = { cuts: pc((2 * recall * precision) / Math.max(1e-9, recall + precision)), transitions: hit ? pc(trSame / hit) : null, effects: n ? pc(fx / n) : null,
    speed: n ? pc(sp / n) : null, moves: n ? pc(mv / n) : null, look: pc(lk.reduce((q, x) => q + x, 0) / lk.length) };
  const w = { cuts: 0.3, transitions: 0.2, effects: 0.15, speed: 0.15, moves: 0.1, look: 0.1 }; let s = 0, ws = 0;
  for (const k of Object.keys(w)) if (parts[k] !== null) { s += w[k] * parts[k]; ws += w[k]; }
  return { total: Math.round(s / ws), ...parts, sameClip: n ? pc(src / n) : null, shots: [o.shots.length, c.shots.length], length: [o.shots[o.shots.length - 1].b, c.shots[c.shots.length - 1].b],
    cutsOff: pairs.length ? +(pairs.reduce((q, x) => q + x[2], 0) / pairs.length).toFixed(3) : null, transitionsWrong: trWrong, effectsWrong: fxWrong, readerSays: c.match, copyMode: c.mode };
}
const studio = () => document.querySelector('.brs');

async function scenario(browser, sc) {
  const rep = { id: sc.id, why: sc.why, song: sc.song || null, isTalk: !!sc.talk, popups: [], steps: [], errors: [], consoleErrors: [], failedRequests: 0, ok: false };
  const step = (name, data) => { rep.steps.push({ name, ...data }); console.log(`[${sc.id}] ${name}`, data ? JSON.stringify(data).slice(0, 600) : ''); };
  const ctx = await browser.newContext({ ...(sc.phone ? PHONE : { viewport: { width: 1300, height: 1000 } }), acceptDownloads: true });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => rep.errors.push(String(e.message).slice(0, 300)));
  p.on('console', (m) => { if (m.type() === 'error' && rep.consoleErrors.length < 40) rep.consoleErrors.push(m.text().slice(0, 200)); });
  p.on('console', (m) => { if (/subject pop|vision model|u2net/i.test(m.text())) console.log(`[${sc.id}]   console ${m.type()}: ${m.text().slice(0, 300)}`); });
  p.on('requestfailed', () => { rep.failedRequests++; });
  // (run M) the edit copies made by playing each clip, as on a phone whose WebCodecs cannot decode it; a busy phone (the
  // processor 4 times slower); a 60 fps export
  if (sc.copyBy) await p.addInitScript((by) => { window.__shubixCopyBy = by; }, sc.copyBy);
  if (sc.fps) await p.addInitScript((f) => { try { const v = JSON.parse(localStorage.getItem('studio-export') || '{}'); localStorage.setItem('studio-export', JSON.stringify({ ...v, fps: f })); } catch (e) { /* none */ } }, sc.fps);
  if (sc.cpu) { const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: sc.cpu }); }
  await p.addInitScript(() => {
    window.__long = [];
    // each block of the page with what the studio was doing then (its own note of the stage, lib: life())
    const stage = () => { try { const n = JSON.parse(sessionStorage.getItem('brs-life') || '{}'); return String(n.stage || '?').slice(0, 40); } catch (e) { return '?'; } };
    try { new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__long.push(Math.round(e.duration)); (window.__longAt = window.__longAt || []).push([Math.round(e.duration), stage()]); } }).observe({ type: 'longtask', buffered: true }); } catch (e) { /* no long task timing here */ }
  });
  const shot = async (name) => { try { const buf = await p.screenshot({ type: 'jpeg', quality: 38 }); fs.writeFileSync(path.join(OUT, `${sc.id}-${name}.jpg`), buf);
    if (process.env.SHOTS_IN_LOG !== '0') console.log(`SHOT ${sc.id}-${name} ${buf.toString('base64')} END`); } catch (e) { /* the page is gone */ } };
  // what the page shows now, in words: the statuses, the open popups and their buttons, the buttons that can be pressed
  const see = async (name) => { try { const v = await p.evaluate(() => {
      const vis = (el) => { const r = el.getBoundingClientRect(), st = getComputedStyle(el); return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight && st.visibility !== 'hidden' && st.display !== 'none'; };
      const txt = (id) => { const el = document.getElementById(id); return el ? el.textContent.trim().slice(0, 120) : null; };
      const dialogs = [...document.querySelectorAll('[role=dialog],[aria-modal=true],dialog[open]')].filter(vis).map((d) => ({ id: d.id || null, text: d.innerText.replace(/\s+/g, ' ').slice(0, 260), buttons: [...d.querySelectorAll('button,a[href]')].filter(vis).map((b) => (b.id ? '#' + b.id + ' ' : '') + b.innerText.replace(/\s+/g, ' ').trim().slice(0, 40)) }));
      const buttons = [...document.querySelectorAll('button')].filter((b) => vis(b) && !b.disabled).map((b) => (b.id ? '#' + b.id + ' ' : '') + b.innerText.replace(/\s+/g, ' ').trim().slice(0, 30)).slice(0, 60);
      return { url: location.pathname + location.search, s1st: txt('s1st'), s3st: txt('s3st'), qinfo: txt('qinfo'), fgent: txt('fgent'), freadys: txt('freadys'), xmsg: txt('xmsg'), dialogs, buttons };
    }); console.log(`[${sc.id}] SEE ${name} ` + JSON.stringify(v)); return v; } catch (e) { console.log(`[${sc.id}] SEE ${name} failed: ` + e.message); return null; } };
  const long = async () => p.evaluate(() => { const l = window.__long.splice(0), at = (window.__longAt || []).splice(0), by = {};
    for (const [d, st] of at) { const b = by[st] || (by[st] = { ms: 0, n: 0, longest: 0 }); b.ms += d; b.n++; if (d > b.longest) b.longest = d; }
    const byStage = Object.fromEntries(Object.entries(by).sort((x, y) => y[1].ms - x[1].ms).slice(0, 6));
    return { blocks: l.length, longestMs: Math.max(0, ...l), over200: l.filter((x) => x > 200).length, totalMs: l.reduce((a, b) => a + b, 0), byStage }; });
  // The popups a creator answers on the way, answered as one would: the server is not there in this check ("Shubix is
  // not answering": Close), and with more clips than song Shubix is let to pick ("Shubix picks the best 30 s"). Every
  // popup answered is written down; one this does not know is left open and said.
  const answered = [];
  const settle = async (rounds = 6) => {
    for (let k = 0; k < rounds; k++) {
      const did = await p.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(), st = getComputedStyle(el); return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight && st.visibility !== 'hidden' && st.display !== 'none'; };
        for (const d of [...document.querySelectorAll('[role=dialog],[aria-modal=true],dialog[open]')].filter(vis)) {
          const text = d.innerText.replace(/\s+/g, ' ').slice(0, 160);
          // the answer to this check's own "Pop out the subject" on clips that have none (one colour each): read, then closed
          if (/No shot has one clear subject|could not be cut out|no shot long enough for a pop/i.test(text)) { const b = [...d.querySelectorAll('button')].find((x) => /^ok$/i.test(x.innerText.trim())); if (b) { b.click(); return 'OK · ' + text.slice(0, 60); } }
          if (/not answering right now/i.test(text)) { const b = [...d.querySelectorAll('button')].find((x) => /^close$/i.test(x.innerText.trim())); if (b) { b.click(); return 'Close · ' + text.slice(0, 60); } }
          // too little good video for the song: the shorter Reel Shubix offers is taken (not "Add clips")
          if (/Not enough clips/i.test(text)) { const no = d.querySelector('#cconfno'); if (no && vis(no)) { const t = no.innerText.trim(); no.click(); return t + ' · ' + text.slice(0, 60); } }
          const ok = d.querySelector('#cconfok'); if (ok && vis(ok)) { const t = ok.innerText.trim(); ok.click(); return t + ' · ' + text.slice(0, 60); }
        }
        return null;
      });
      if (!did) return;
      answered.push(did); console.log(`[${sc.id}]   popup answered: ${did}`);
      await p.waitForTimeout(700);
    }
  };
  // the phone flow goes screen by screen: its one bottom button that can be pressed (Let's Start, Next)
  const next = async (why) => { const ok = await p.evaluate(() => { const b = [...document.querySelectorAll('[data-fnext]')].find((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && !el.disabled; }); if (b) { b.click(); return b.innerText.trim(); } return null; }); console.log(`[${sc.id}]   ${why}: ${ok ? 'pressed "' + ok + '"' : 'no button to press'}`); await p.waitForTimeout(600); return ok; };
  const openDialogs = () => p.evaluate(() => [...document.querySelectorAll('[role=dialog],[aria-modal=true],dialog[open]')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight && getComputedStyle(el).visibility !== 'hidden'; }).map((d) => d.innerText.replace(/\s+/g, ' ').slice(0, 120)));
  try {
    // ---- 1. the studio opens
    let t0 = now();
    // no API runs behind this website: the one thing the Create flow must know from it is that nobody has to sign in
    await ctx.route('**/api/auth/me', (route) => route.fulfill({ json: { authEnabled: false, user: null } }));
    // the model files the page downloads (beats, speech, faces, the subject pop), from the API's folder as the API serves them
    const API = path.resolve(__dirname, '../../../../BE/api'), MODELS = JSON.parse(fs.readFileSync(path.join(API, 'src/server/studio/model-files.json'), 'utf8')).files;
    await ctx.route('**/api/studio/model/*', (route) => { const m = MODELS.find((f) => route.request().url().endsWith('/' + f.name));
      return m ? route.fulfill({ body: fs.readFileSync(path.join(API, m.dir, m.name)), contentType: 'application/octet-stream' }) : route.fulfill({ status: 404, body: '' }); });
    // NOWRITE=1 (a run against the live website): nothing is written to its server (every POST, PUT, PATCH, DELETE to
    // /api is answered here); CPU=4: the page's processor slowed four times, as a mid-range phone's (Chrome's own throttle)
    if (process.env.NOWRITE === '1') await ctx.route('**/api/**', (route) => (route.request().method() === 'GET' ? route.fallback() : route.fulfill({ json: { ok: true } })));
    if (sc.phone && +process.env.CPU > 1) { const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU }); }
    await p.goto(BASE + (sc.path || process.env.STUDIO_PATH || '/create/music'), { waitUntil: 'domcontentloaded', timeout: 120000 });
    await p.waitForFunction(() => document.querySelector('.brs') && document.querySelector('.brs').__studio, null, { timeout: 120000 });
    step('studio open', { ms: now() - t0, ...(await long()) });
    await see('open'); await shot('open');
    if (sc.phone) { await next('the first screen'); await see('after-start'); }

    // ---- 2. the song: read, its beats found (a Talking Reel needs none)
    if (sc.song) {
    const song = media.songs.find((s) => s.name === sc.song);
    t0 = now();
    await p.setInputFiles('#mfile', path.join(MEDIA, song.file));
    await p.waitForFunction(() => /confirmed|double-checked|^Ready$/.test(document.getElementById('s1st').textContent), null, { timeout: 300000 });
    const songInfo = await p.evaluate(() => { const S = document.querySelector('.brs').__studio, r = S.songR || {}, x = S.section || {};
      return { status: document.getElementById('s1st').textContent, bpm: r.period ? +(60 / r.period).toFixed(1) : null, beatSource: r.beatSource || null, beats: (S.beats || []).length,
        section: { start: x.start, len: x.len, whole: x.whole, auto: x.auto } }; });
    step('song ready', { ms: now() - t0, ...songInfo, ...(await long()) });
    await see('song');
    if (sc.phone) { await shot('song'); await next('after the song'); await see('clips-screen'); }

    // ---- 3. the clips: read, and the Reel made by itself
    }
    // what a creator can choose before the clips: every clip mixed (not in my order), the whole song (not only as long as the clips)
    if (sc.mix || sc.wholeSong) { const set = await p.evaluate(({ mix, whole }) => { const out = {};
        if (mix) { const b = document.querySelector('#seq button[data-q=mix]'); if (b) { b.click(); out.mix = b.getAttribute('aria-pressed'); } else out.mix = 'no such button'; }
        if (whole) { const c = document.getElementById('fitclips'); if (c) { if (c.checked) c.click(); out.fitclips = c.checked; } else out.fitclips = 'no such box'; }
        return out; }, { mix: !!sc.mix, whole: !!sc.wholeSong }); step('options set', set); }
    const files = sc.talk ? media.talk.map((c) => path.join(MEDIA, c.file)) : sc.clips.map((i) => path.join(MEDIA, media.clips[i].file));
    t0 = now();
    await p.setInputFiles('#vfile', files);
    // the Create flow: Generate Reel comes on when the song, the beats and the clips are read; pressing it opens the Reel
    const GEN = sc.phone ? 'fclipsnext' : 'fgen';
    await p.waitForFunction((id) => { const g = document.getElementById(id), r = g && g.getBoundingClientRect(); return g && !g.disabled && r.width > 0 && r.height > 0; }, GEN, { timeout: (files.length > 40 ? 45 : 10) * 60000 });
    const readMs = now() - t0;
    const mem = await p.evaluate(() => { const m = performance.memory; return { heapMB: m ? Math.round(m.usedJSHeapSize / 1e6) : null, videos: document.querySelectorAll('video').length, videosLoaded: [...document.querySelectorAll('video')].filter((v) => v.getAttribute('src')).length, clips: (document.querySelector('.brs').__studio.sources || []).length }; }).catch(() => ({}));
    step('clips read', { ms: readMs, ...mem, ...(await long()) });
    await see('before-generate'); await shot('before-generate');
    await p.evaluate((id) => document.getElementById(id).click(), GEN);
    // what comes after Generate is watched and said, popup by popup, until the Reel can be played
    const tGen = now(); let opened = false;
    for (let k = 0; k < OPEN_TRIES * (files.length > 40 ? 4 : sc.id.startsWith('L') ? 12 : 1) && !opened; k++) {
      await p.waitForTimeout(2000); await settle();
      opened = (await openDialogs()).filter((t) => !/Crafting your Reel/.test(t)).length === 0 && await p.evaluate(() => { const pl = document.getElementById('play'), r = pl && pl.getBoundingClientRect(); return !!pl && !pl.disabled && r.width > 0 && r.height > 0 && (document.querySelector('.brs').__studio.edit || []).length > 0; });
      if (!opened && (k < 6 || k % 10 === 0)) { const v = await see('after-generate-' + (k * 2) + 's'); if (k === 2 || (v && v.dialogs.length && k < 12)) await shot('after-generate-' + (k * 2) + 's'); }
    }
    if (!opened) { await see('reel-not-opened'); throw new Error(`the Reel did not open within ${OPEN_TRIES * 2 / 60} minutes of Generate`); }
    const editMs = readMs + (now() - tGen);
    step('reel opened', { msAfterGenerate: now() - tGen, popups: answered.slice() });
    await see('reel-opened'); await shot('reel-opened');
    // the neural beat check and the reading of the clips can remake the edit once more: wait until it has stopped changing
    let gen = -1, same = 0;
    for (let k = 0; k < 60 && same < 4; k++) { const g = await p.evaluate(() => document.querySelector('.brs').__studio.editGen); same = g === gen ? same + 1 : 0; gen = g; await p.waitForTimeout(500); }
    await settle();
    // clips filmed at 60 fps (run I, J): what copy the studio made of each, and which shots it blends (Smooth slow-mo)
    if (sc.clips && sc.clips.some((i) => (media.clips[i] || {}).hfr)) {
      const copies = await p.evaluate(async () => { const S = document.querySelector('.brs').__studio, out = [];
        for (const s of (S.sources || []).slice(0, 3)) {
          const f = s.edFile; let fps = null;
          if (f) { const v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(f);
            try { await new Promise((r, j) => { v.onloadeddata = r; v.onerror = j; setTimeout(j, 8000); }); let n = 0, t0 = null, t1 = null;
              await new Promise((r) => { const cb = (_, m) => { n++; if (t0 === null) t0 = m.mediaTime; t1 = m.mediaTime; if (n < 40 && !v.ended) v.requestVideoFrameCallback(cb); else r(); }; v.requestVideoFrameCallback(cb); v.playbackRate = 0.25; v.play().catch(r); setTimeout(r, 12000); });
              fps = t1 > t0 ? +((n - 1) / (t1 - t0)).toFixed(1) : null; } catch (e) { fps = 'unread'; } v.pause(); }
          out.push({ name: s.name, filmedFps: s.facts && s.facts.fps, copy: f ? { mb: +(f.size / 1e6).toFixed(1), w: s.edW, h: s.edH, how: s.edHow, fps } : null });
        }
        return { copies: out, blended: S.edit.filter((e) => e.cs && e.cs.smooth > 0).length, shots: S.edit.length }; }).catch((e) => ({ err: String(e) }));
      step('edit copies', copies);
    }
    // words typed to Shubix once the Reel is made (run H: "clip slow kar"): what it answers and what changed
    if (sc.say) {
      const said = await p.evaluate(async (t) => { const S = document.querySelector('.brs').__studio, sp = () => S.edit.map((s) => +((s.sp && s.sp.pos ? s.sp.pos(s.end - s.start) : s.end - s.start) * (s.scaleR || 1) / (s.end - s.start)).toFixed(2));
        const before = { len: +S.dur.toFixed(2), speeds: sp() }; let r = null, err = null; try { r = await S.chatApp(t); } catch (e) { err = String(e); }
        return { asked: t, answer: r && r.answer, err, before, after: { len: +S.dur.toFixed(2), speeds: sp() } }; }, sc.say);
      step('said to Shubix', said); await settle();
    }
    const made = await p.evaluate(() => {
      const root = document.querySelector('.brs'), S = root.__studio, e = S.edit || [], x = S.section || {};
      const srcs = (S.sources || []).map((s) => ({ name: s.name, dur: s.dur, samples: (s.samples || []).length }));
      return { status: document.getElementById('s3st').textContent, sources: srcs, fitnote: (document.getElementById('fitnote') || {}).textContent || '',
        section: { start: x.start, len: x.len }, songStatus: document.getElementById('s1st').textContent, beatSource: (S.songR || {}).beatSource || null,
        beats: (S.beats || []).map((b) => +b.toFixed(4)),
        plan: (S.plan || []).map((x) => ({ start: +x.start.toFixed(3), end: +x.end.toFixed(3), type: x.type })), songCuts: ((S.songR || {}).cuts || []).map((c, k) => ({ t: +c.toFixed(3), type: ((S.songR || {}).cutType || [])[k] })), parts: S.parts || null, mode: S.mode,
        edit: e.map((s) => ({ start: +s.start.toFixed(4), end: +s.end.toFixed(4), src: s.src, in: +(+s.in).toFixed(3), need: +((s.sp && s.sp.pos ? s.sp.pos(s.end - s.start) : s.end - s.start) * (s.scaleR || 1)).toFixed(3), type: s.type, tr: s.tr || 'hard', efx: s.efx || 'none', ...(s.take ? { take: s.take } : {}) })),
        review: root.__lastEditReview || null,
        talk: S.talk ? { seconds: +S.talk.parts.reduce((q, x) => q + x.b - x.a, 0).toFixed(3), parts: S.talk.parts.length, detector: [...new Set((S.sources || []).map((x) => x.voice && x.voice.how))] } : null };
    });
    step('reel made', { ms: editMs, shots: made.edit.length, status: made.status, length: +(made.edit[made.edit.length - 1].end - made.edit[0].start).toFixed(2), fitnote: made.fitnote,
      ...(made.edit.some((s) => s.take) ? { take: { slowFrom: +((made.edit.find((s) => s.take === 'slow') || made.edit[0]).start - made.edit[0].start).toFixed(2), runsOn: made.edit.every((s, i) => !i || Math.abs(s.in - (made.edit[i - 1].in + made.edit[i - 1].need)) < 0.02) } } : {}),
      videoPerSecond: +(made.edit.reduce((t, s) => t + s.need, 0) / Math.max(0.01, made.edit[made.edit.length - 1].end - made.edit[0].start)).toFixed(2), clipsUsed: new Set(made.edit.map((s) => s.src)).size, clipsGiven: files.length,
      review: made.review ? { score: made.review.score, status: made.review.status, beatSync: made.review.metrics.beatSync, drops: made.review.metrics.drops, issues: made.review.issues.map((i) => i.code + (i.shot === undefined ? '' : '@' + i.shot)) } : null, ...(await long()) });
    // the subject pop Shubix offers by itself (a beat Reel of 8 s or more with a clear subject): wait for it a little
    if (!sc.talk) {
      const popAt = Date.now();
      await p.waitForFunction(() => (document.querySelector('.brs').__studio.layers || []).some((L) => L.pop), null, { timeout: 90000 }).catch(() => {});
      made.pop = await p.evaluate(() => { const L = (document.querySelector('.brs').__studio.layers || []).find((x) => x.pop); return L ? { t0: +L.t0.toFixed(3), t1: +L.t1.toFixed(3), x: +L.x.toFixed(3), y: +L.y.toFixed(3), s: +L.s.toFixed(3), grow: L.grow, shade: L.shade, by: L.pop } : null; });
      if (!made.pop) { made.popAsked = await p.evaluate(async () => { const S = document.querySelector('.brs').__studio; let r = null, err = null; try { r = await S.subjectPop(false); } catch (e) { err = String(e); } return { r, err, auto: document.querySelector('.brs').__lastPop || null }; }).catch((e) => ({ err: String(e) }));
        made.pop = await p.evaluate(() => { const L = (document.querySelector('.brs').__studio.layers || []).find((x) => x.pop); return L ? { t0: +L.t0.toFixed(3), t1: +L.t1.toFixed(3), x: +L.x.toFixed(3), y: +L.y.toFixed(3), s: +L.s.toFixed(3), grow: L.grow, shade: L.shade, by: L.pop } : null; }); }
      step('subject pop', { ms: Date.now() - popAt, pop: made.pop, asked: made.popAsked || null, looked: await p.evaluate(() => document.querySelector('.brs').__lastPop || null) });
      if (made.pop) for (const [k, t] of [['start', made.pop.t0 + 0.05], ['middle', (made.pop.t0 + made.pop.t1) / 2], ['end', made.pop.t1 - 0.05], ['after', made.pop.t1 + 0.05], ['later', made.pop.t1 + 0.5]]) {
        await p.evaluate((x) => { const S = document.querySelector('.brs').__studio; if (S.seek) S.seek(x); }, t).catch(() => {});
        await p.waitForTimeout(1500); await shot(`pop-${k}`);
      }
    }
    // FINISH=1: My brand (a test logo and @handle) and the three finish toggles, then what the Reel carries
    if (process.env.FINISH && !sc.talk) {
      made.finish = await p.evaluate(async () => {
        const S = document.querySelector('.brs').__studio, c = document.createElement('canvas'); c.width = 300; c.height = 120;
        const g = c.getContext('2d'); g.fillStyle = '#E8B04A'; g.font = 'bold 80px sans-serif'; g.fillText('VP', 70, 95);
        await S.brandSave({ handle: 'vp_cinematic_90', logo: c.toDataURL('image/png'), mark: true, end: true });
        const drop = ((S.songR || {}).cutType || []).includes('drop'), r = { bars: S.finishSet('bars', true), tint: S.finishSet('tint', true), bw: drop ? S.finishSet('bw', true) : 'no drop in this song' };
        return { set: r, layers: S.brandLayers, texts: S.overlays.filter((o) => o.brand).map((o) => o.text) };
      });
      await p.getByRole('button', { name: 'OK', exact: true }).click({ timeout: 3000 }).catch(() => {});   // a finish this song cannot take says why
      step('finish', made.finish);
    }
    rep.made = made;
    fs.writeFileSync(path.join(OUT, `${sc.id}-made.json`), JSON.stringify(made));   // the edit, kept as soon as it is made
    if (process.env.STOP_AFTER === 'made') { rep.ok = true; rep.stopped = 'after the Reel was made (STOP_AFTER=made)'; return rep; }
    if (sc.talk) {
      // against the phrases really spoken (make_talk.py): how much of the speech is in the Reel, how much of the long pauses
      let speech = 0, kept = 0, gaps = 0, gapsKept = 0;
      made.sources.forEach((src, si) => { const tr = media.talk.find((c) => src.name === c.name + '.webm'); if (!tr) return;
        const sh = made.edit.filter((e) => e.src === si).map((e) => [e.in, e.in + (e.end - e.start)]);
        const ov = (a, b) => sh.reduce((q, [u, v]) => q + Math.max(0, Math.min(b, v) - Math.max(a, u)), 0);
        tr.speech.forEach(([a, b]) => { speech += b - a; kept += ov(a, b); });
        tr.speech.slice(1).forEach(([a], k) => { const g0 = tr.speech[k][1]; if (a - g0 >= 1) { gaps += a - g0; gapsKept += ov(g0, a); } }); });
      rep.talk = { clipsSeconds: +media.talk.reduce((q, c) => q + c.dur, 0).toFixed(2), talkSeconds: made.talk && made.talk.seconds, speechSeconds: +speech.toFixed(2), speechKept: speech ? +(kept / speech).toFixed(4) : null,
        longPausesSeconds: +gaps.toFixed(2), longPausesLeft: gaps ? +(gapsKept / gaps).toFixed(4) : null, detector: made.talk && made.talk.detector };
      step('talk measured', rep.talk);
    }
    await shot('made');

    // ---- 4. the preview plays: how far it gets in 5 seconds, and how evenly the screen was drawn
    await settle();
    await p.click('#play', { timeout: 15000 });
    const play = await p.evaluate(async () => {
      const S = document.querySelector('.brs').__studio, gaps = []; let last = performance.now(), on = true;
      const tick = (t) => { gaps.push(t - last); last = t; if (on) requestAnimationFrame(tick); }; requestAnimationFrame(tick);
      const t0 = performance.now(); while (!S.playing && performance.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 50));
      const startMs = Math.round(performance.now() - t0), a = S.now, w0 = performance.now(); gaps.length = 0;
      await new Promise((r) => setTimeout(r, 5000));
      const b = S.now, wall = (performance.now() - w0) / 1000; on = false;
      const g = gaps.slice().sort((x, y) => x - y);
      return { started: S.playing, startMs, reelSeconds: +(b - a).toFixed(2), wallSeconds: +wall.toFixed(2), frames: gaps.length, fps: +(gaps.length / wall).toFixed(1),
        medianGapMs: g.length ? +g[g.length >> 1].toFixed(1) : null, worstGapMs: g.length ? +g[g.length - 1].toFixed(0) : null, over100ms: gaps.filter((x) => x > 100).length };
    });
    await p.evaluate(() => document.querySelector('.brs').__studio.stopPreview && document.querySelector('.brs').__studio.stopPreview());
    // the studio's own watch of the preview (from Play to stop): stopped by Play itself, as a person does
    const watch = await p.evaluate(async () => { const S = document.querySelector('.brs').__studio; if (S.playing) document.getElementById('play').click();
      await new Promise((r) => setTimeout(r, 300)); const m = performance.memory;
      return { previewStats: S.previewStats, heapMB: m ? Math.round(m.usedJSHeapSize / 1e6) : null, videos: document.querySelectorAll('video').length, videosLoaded: [...document.querySelectorAll('video')].filter((v) => v.getAttribute('src')).length }; }).catch((e) => ({ err: String(e) }));
    step('preview played', { ...play, ...watch, ...(await long()) });

    // ---- 5. export, and the file kept
    await p.waitForTimeout(500);
    t0 = now();
    await settle(); await see('before-export');
    // the editor's own Export (the top bar's on a computer; the studio's where that one is not shown)
    { const which = await p.evaluate(() => ['topexport', 'export'].find((id) => { const el = document.getElementById(id), r = el && el.getBoundingClientRect(); return el && !el.disabled && r.width > 0 && r.height > 0; }) || null);
      if (!which) throw new Error('no Export button can be pressed');
      await p.click('#' + which, { timeout: 15000 }); }
    await p.waitForTimeout(1500); await see('export-sheet'); await shot('export-sheet');
    await p.waitForSelector('#xgo', { state: 'visible', timeout: 30000 });
    if (sc.res) { const got = await p.evaluate((res) => { const b = [...document.querySelectorAll('#xres button')].find((x) => x.innerText.trim().startsWith(res)); if (!b || b.disabled) return b ? 'cannot be chosen' : 'no such choice'; b.click(); return b.getAttribute('aria-pressed'); }, sc.res); step('export size chosen', { res: sc.res, pressed: got }); await p.waitForTimeout(400); }
    await p.click('#xgo');
    let lastMsg = '';
    const done = await (async () => {
      const until = now() + 25 * 60000;
      while (now() < until) {
        const s = await p.evaluate(() => { const a = document.getElementById('dlvid'), m = document.getElementById('xmsg');
          return { href: a ? a.getAttribute('href') || '' : '', name: a ? a.getAttribute('download') || '' : '', msg: m && !m.hidden ? m.textContent : '', err: m ? m.classList.contains('err') : false }; });
        if (s.msg && s.msg !== lastMsg && !/^Exporting/.test(s.msg)) console.log(`[${sc.id}]   says: ${s.msg}`);
        if (s.msg) lastMsg = s.msg;
        if (s.href.startsWith('blob:')) return s;
        await settle(2);
        if (s.err) return { failed: s.msg };
        await p.waitForTimeout(1000);
      }
      return { failed: 'no exported file after 25 minutes; the last message: ' + lastMsg };
    })();
    if (done.failed) { step('export FAILED', { ms: now() - t0, said: done.failed }); throw new Error('export: ' + done.failed); }
    const exp = await p.evaluate(async () => {
      const a = document.getElementById('dlvid'), blob = await (await fetch(a.href)).blob(), buf = new Uint8Array(await blob.arrayBuffer());
      let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
      return { type: blob.type, size: blob.size, name: a.getAttribute('download') || '', b64: btoa(s), quality: document.querySelector('.brs').__lastQualityReport || null };
    });
    const ext = /webm/.test(exp.type) ? 'webm' : 'mp4', file = `${sc.id}.${ext}`;
    fs.writeFileSync(path.join(OUT, file), Buffer.from(exp.b64, 'base64'));
    rep.exported = { file, type: exp.type, bytes: exp.size, name: exp.name, quality: exp.quality };
    step('exported', { ms: now() - t0, file, type: exp.type, mb: +(exp.size / 1048576).toFixed(2), quality: exp.quality, ...(await long()) });
    await shot('exported');
    // ---- 6. ROUNDTRIP=1: the exported Reel is the Reel to copy (Copy a Reel), on the same clips. What the original edit
    // really had is known here, so the copy is measured against the truth, not against what the reader saw (copyMatch)
    if (process.env.ROUNDTRIP && !sc.talk) {
      const before = await p.evaluate(shotsNow);
      t0 = now();
      await p.setInputFiles('#reffile', path.join(OUT, file));
      await p.waitForFunction(() => { const S = document.querySelector('.brs').__studio; return S.ref && !document.querySelector('.brs').classList.contains('refread'); }, null, { timeout: 900000 });
      step('reference read', { ms: now() - t0, read: await p.evaluate(() => { const R = document.querySelector('.brs').__studio.ref; return { shots: (R.moments || []).length, dur: R.dur, trans: R.trans || null, look: R.look || null }; }) });
      await settle();
      if (await p.evaluate(() => document.querySelector('.brs').__studio.mode !== 'copy')) await p.click('#mode [data-m=copy]', { timeout: 15000 });
      let g2 = -1, same2 = 0;
      for (let k = 0; k < 240 && same2 < 6; k++) { await settle(2); const g = await p.evaluate(() => document.querySelector('.brs').__studio.editGen); same2 = g === g2 ? same2 + 1 : 0; g2 = g; await p.waitForTimeout(500); }
      await p.waitForTimeout(4000);   // the copied look is tuned on the edit's own frames after it is made
      const after = await p.evaluate(shotsNow);
      rep.roundtrip = { ms: now() - t0, ...compareEdits(before, after) };
      fs.writeFileSync(path.join(OUT, `${sc.id}-roundtrip.json`), JSON.stringify({ original: before, copy: after, score: rep.roundtrip }, null, 1));
      step('roundtrip', rep.roundtrip);
      await shot('copied');
    }
    rep.ok = true;
    rep.popups = answered;
  } catch (e) {
    rep.failure = String(e && e.message || e).slice(0, 500);
    console.log(`[${sc.id}] FAILED: ${rep.failure}`);
    await see('failure'); await shot('failure');
    try { rep.pageText = (await p.evaluate(() => document.body.innerText)).slice(0, 1500); } catch (e2) { /* the page is gone */ }
  }
  await ctx.close();
  return rep;
}

(async () => {
  const browser = await chromium.launch({ ...(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}),
    args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const report = { base: BASE, browser: browser.version(), at: new Date().toISOString(), media: { talk: media.talk || [], clips: media.clips, songs: media.songs.map((s) => ({ name: s.name, file: s.file, beats: s.beats })) }, scenarios: [] };
  for (const sc of SCENARIOS) report.scenarios.push(await scenario(browser, sc));
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(report, null, 1));
  console.log('REPORT ' + JSON.stringify({ ...report, media: undefined, scenarios: report.scenarios.map((s) => ({ ...s, made: s.made ? { ...s.made, beats: undefined, edit: s.made.edit.length + ' shots', review: undefined } : undefined })) }));
  console.log('report: ' + path.join(OUT, 'report.json'), '·', report.scenarios.map((s) => s.id + (s.ok ? ' ok' : ' FAILED')).join(', '));
})().catch((e) => { console.error('FAIL', e); process.exit(1); });
