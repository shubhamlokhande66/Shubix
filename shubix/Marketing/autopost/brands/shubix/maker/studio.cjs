/* eslint-disable @typescript-eslint/no-require-imports */
// Shubix's maker: the Reel made by the Shubix studio itself, in a real browser, as a creator makes one (the same steps as
// FE/web-app/scripts/studio-e2e/run.cjs): the song, the clips, Generate, Export at 1080p. The website runs beside it
// (BASE, `pnpm start` in FE/web-app); no API is needed: nobody has to sign in and the model files come from BE/api.
//   BASE=http://localhost:3001 PLAYWRIGHT=<playwright-core> CHANNEL=chrome node studio.cjs [--record=<dir>] [--ref=<reel>] <song> <out.mp4> <clip>...
// --record: the screen is filmed while the studio works (a video showing Shubix itself: its path is given back).
// --phone (with --record): filmed as on a phone (540x1196, the phone's step-by-step screens tapped through like a person:
// Let's Start, the song, Next, the clips); each step's time is in `marks` and where the finger went in `taps` (the
// finish shows a tap ring there and says each step).
// --ref: Copy a Reel: once the Reel is made, this Reel's style (cuts, moves, look) is copied onto the clips, and the copy
// is what is exported.
// The last line printed is JSON: { ok, seconds, shots, clipsUsed, recording?, copied? } or { ok: false, failure }.
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const BASE = process.env.BASE || 'http://localhost:3001';
const API = path.resolve(process.env.API_DIR || path.join(__dirname, '../../../../../BE/api'));
const argv = process.argv.slice(2), opt = Object.fromEntries(argv.filter((a) => a.startsWith('--')).map((a) => { const [k, ...v] = a.slice(2).split('='); return [k, v.join('=') || '1']; }));
const [song, outFile, ...clips] = argv.filter((a) => !a.startsWith('--'));
const say = (s) => console.log(`[maker] ${s}`);

(async () => {
  if (!song || !outFile || !clips.length) throw new Error('usage: studio.cjs <song> <out.mp4> <clip>...');
  const browser = await chromium.launch({ ...(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}),
    args: ['--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    // in a container /dev/shm is small (64 MB): Chrome's shared memory goes to /tmp instead, or a big page crashes
    '--disable-dev-shm-usage'] });
  // the film is the page at its own size: a film bigger than the page left the page in its top-left corner and the rest
  // grey (qa 2026-12-02); 540x1196 is still the phone layout (under 1023 px) and only a little enlarged in the video
  const phone = !!(opt.record && opt.phone), view = phone ? { width: 540, height: 1196 } : { width: 1300, height: 1000 };
  const ctx = await browser.newContext({ viewport: view, acceptDownloads: true,
    ...(opt.record ? { recordVideo: { dir: path.resolve(opt.record), size: view } } : {}) });
  const marks = {}, taps = {}, t0 = Date.now(), mark = (k) => { if (marks[k] == null) marks[k] = +((Date.now() - t0) / 1000).toFixed(2); };
  const p = await ctx.newPage();
  p.on('pageerror', (e) => say('page error: ' + String(e.message).slice(0, 200)));
  try {
    await ctx.route('**/api/auth/me', (r) => r.fulfill({ json: { authEnabled: false, user: null } }));
    // the AI model files from the repository's API when it is here (a local site has no API); on the live site (the
    // Cloudflare container, BASE=https://...) the site serves them itself
    const list = path.join(API, 'src/server/studio/model-files.json');
    if (fs.existsSync(list)) {
      const MODELS = JSON.parse(fs.readFileSync(list, 'utf8')).files;
      await ctx.route('**/api/studio/model/*', (r) => { const m = MODELS.find((f) => r.request().url().endsWith('/' + f.name));
        return m ? r.fulfill({ body: fs.readFileSync(path.join(API, m.dir, m.name)), contentType: 'application/octet-stream' }) : r.fulfill({ status: 404, body: '' }); });
    }

    // the popups on the way, answered as a creator would (the server is not here: Close; too few clips: the shorter Reel)
    const settle = async (rounds = 6) => { for (let k = 0; k < rounds; k++) {
      const did = await p.evaluate(() => {
        const vis = (el) => { const r = el.getBoundingClientRect(), st = getComputedStyle(el); return r.width > 0 && r.height > 0 && st.visibility !== 'hidden' && st.display !== 'none'; };
        for (const d of [...document.querySelectorAll('[role=dialog],[aria-modal=true],dialog[open]')].filter(vis)) {
          const text = d.innerText.replace(/\s+/g, ' ').slice(0, 160), btn = (re) => [...d.querySelectorAll('button')].find((x) => re.test(x.innerText.trim()));
          if (/No shot has one clear subject|could not be cut out|no shot long enough for a pop/i.test(text)) { const b = btn(/^ok$/i); if (b) { b.click(); return 'OK · ' + text.slice(0, 60); } }
          if (/not answering right now/i.test(text)) { const b = btn(/^close$/i); if (b) { b.click(); return 'Close · ' + text.slice(0, 60); } }
          if (/Not enough clips/i.test(text)) { const no = d.querySelector('#cconfno'); if (no && vis(no)) { no.click(); return 'shorter · ' + text.slice(0, 60); } }
          const ok = d.querySelector('#cconfok'); if (ok && vis(ok)) { ok.click(); return ok.innerText.trim() + ' · ' + text.slice(0, 60); }
        }
        return null; });
      if (!did) return; say('popup: ' + did); await p.waitForTimeout(700); } };

    await p.goto(BASE + '/create/music', { waitUntil: 'domcontentloaded', timeout: 120000 });
    await p.waitForFunction(() => document.querySelector('.brs') && document.querySelector('.brs').__studio, null, { timeout: 120000 });
    say('studio open'); mark('open');
    // where the finger goes: the centre of the first of these on screen (in the page's own pixels)
    const tapAt = async (k, ...sels) => { const at = await p.evaluate((ss) => { for (const s of ss) { const el = document.querySelector(s), r = el && el.getBoundingClientRect();
      if (r && r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight) return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; } return null; }, sels).catch(() => null);
      if (at) taps[k] = { x: +at.x.toFixed(1), y: +at.y.toFixed(1) }; return at; };
    const next = async () => { const at = await tapAt('next', '[data-fnext]:not([disabled]):not(.hidden)'); if (at) await p.mouse.click(at.x, at.y).catch(() => {}); await p.waitForTimeout(900); };
    if (phone) {
      // the phone's first screen (what Shubix makes), seen for a moment, then Let's Start
      await p.waitForTimeout(1500);
      const at = await tapAt('start', '#fgot');
      if (at) { mark('start'); await p.mouse.click(at.x, at.y).catch(() => {}); await p.waitForTimeout(1200); }
    }
    await tapAt('song', '#mpick'); mark('song');
    await p.setInputFiles('#mfile', path.resolve(song));
    await p.waitForFunction(() => /confirmed|double-checked|^Ready$/.test(document.getElementById('s1st').textContent), null, { timeout: 300000 });
    say('song ready: ' + await p.evaluate(() => document.getElementById('s1st').textContent)); mark('songReady');
    // the whole song (it is already cut to the length wanted), every clip mixed
    await p.evaluate(() => { const c = document.getElementById('fitclips'); if (c && c.checked) c.click(); const b = document.querySelector('#seq button[data-q=mix]'); if (b) b.click(); });
    // phones: Next until the clips' screen is up (the song's length screen may come between)
    if (phone) for (let k = 0; k < 4 && !await p.evaluate(() => { const r = document.getElementById('dropzone')?.getBoundingClientRect(); return !!r && r.width > 0; }); k++) { await settle(2); await next(); }
    await tapAt('clips', '#dropzone', '#vfile'); mark('clipsAdd');
    await p.setInputFiles('#vfile', clips.map((c) => path.resolve(c)));
    // the clips read: Generate Reel can be pressed (computers), or the phone's Make Reel at the bottom
    await p.waitForFunction(() => ['fgen', 'fclipsnext'].some((id) => { const g = document.getElementById(id), r = g && g.getBoundingClientRect(); return g && !g.disabled && r.width > 0; }), null, { timeout: 900000 });
    say('clips read'); mark('clips');
    // Generate Reel pressed and the editor waited for (open, nothing over it), then the edit left to settle: it can be
    // remade once more (the beat check, the clips' reading)
    const generate = async () => {
      // a phone: its Make Reel tapped like a person (Generate is hidden there); else Generate Reel
      const mk = phone ? await p.evaluate(() => { const g = document.getElementById('fclipsnext'), r = g && g.getBoundingClientRect(); return g && !g.disabled && r.width > 0 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; }) : null;
      if (mk) await p.mouse.click(mk.x, mk.y);
      else await p.evaluate(() => { const g = document.getElementById('fgen'); g.disabled = false; g.click(); });
      let opened = false;
      for (let k = 0; k < 300 && !opened; k++) {
        await p.waitForTimeout(2000); await settle();
        // a popup counts only when it is really on screen (a phone keeps some sheets in the page, sized but moved off it)
        const st = await p.evaluate(() => { const pl = document.getElementById('play'), r = pl && pl.getBoundingClientRect();
          const shown = (d) => { const b = d.getBoundingClientRect(), cs = getComputedStyle(d); return b.width > 0 && b.height > 0 && b.bottom > 0 && b.right > 0 && b.top < innerHeight && b.left < innerWidth && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05 && !d.closest('[aria-hidden=true],[hidden],.hidden'); };
          const busy = [...document.querySelectorAll('[role=dialog],[aria-modal=true],dialog[open]')].find((d) => shown(d) && !/Crafting your Reel/.test(d.innerText));
          return { opened: !!pl && !pl.disabled && r.width > 0 && !busy, busy: busy ? (busy.id || busy.className || 'dialog') + ': ' + busy.innerText.replace(/\s+/g, ' ').slice(0, 80) : '' }; });
        opened = st.opened;
        if (!opened && st.busy && k % 15 === 14) say('waiting on: ' + st.busy);
      }
      if (!opened) throw new Error('the Reel did not open within 10 minutes of Generate');
      let gen = -1, same = 0;
      for (let k = 0; k < 80 && same < 4; k++) { const g = await p.evaluate(() => document.querySelector('.brs').__studio.editGen); same = g === gen ? same + 1 : 0; gen = g; await p.waitForTimeout(500); }
      await settle();
    };
    const exportable = () => p.evaluate(() => ['topexport', 'export'].find((id) => { const el = document.getElementById(id), r = el && el.getBoundingClientRect(); return el && !el.disabled && r.width > 0 && r.height > 0; }) || null);
    await tapAt('generate', ...(phone ? ['#fclipsnext', '#fgen'] : ['#fgen', '#fclipsnext'])); mark('generate');
    await generate();
    const made = await p.evaluate(() => { const e = document.querySelector('.brs').__studio.edit || []; return { shots: e.length, seconds: e.length ? +(e[e.length - 1].end - e[0].start).toFixed(2) : 0, clipsUsed: new Set(e.map((s) => s.src)).size }; });
    say(`made: ${made.shots} shots, ${made.seconds} s, ${made.clipsUsed} clips`); mark('made');
    // Copy a Reel: the reference read, the copy made over the same clips (as FE/web-app/scripts/studio-e2e/run.cjs ROUNDTRIP)
    if (opt.ref) {
      await p.setInputFiles('#reffile', path.resolve(opt.ref));
      await p.waitForFunction(() => { const S = document.querySelector('.brs').__studio; return S.ref && !document.querySelector('.brs').classList.contains('refread'); }, null, { timeout: 900000 });
      await settle();
      if (await p.evaluate(() => document.querySelector('.brs').__studio.mode !== 'copy')) await p.click('#mode [data-m=copy]', { timeout: 15000 });
      let g2 = -1, same2 = 0;
      for (let k = 0; k < 240 && same2 < 6; k++) { await settle(2); const g = await p.evaluate(() => document.querySelector('.brs').__studio.editGen); same2 = g === g2 ? same2 + 1 : 0; g2 = g; await p.waitForTimeout(500); }
      await p.waitForTimeout(4000);   // the copied look is tuned on the edit's own frames after it is made
      // the reference chosen takes the studio back to its Create page ("Press Generate Reel to open it again"): the
      // copy is made but Export is not on screen, so the editor is opened again (the copy stays: it is the edit)
      if (!await exportable()) { say('editor closed by the reference: opened again'); await generate(); await p.waitForTimeout(2000); }
      made.copied = await p.evaluate(() => { const S = document.querySelector('.brs').__studio, e = S.edit || []; return { mode: S.mode, shots: e.length, seconds: e.length ? +(e[e.length - 1].end - e[0].start).toFixed(2) : 0 }; });
      if (made.copied.mode !== 'copy') throw new Error('Copy a Reel did not take the reference');
      say(`copied: ${made.copied.shots} shots, ${made.copied.seconds} s`); mark('copied');
    }
    // a filmed studio: the Reel played once in the editor, so the film shows it too
    if (opt.record) { await tapAt('play', '#play'); mark('play'); await p.click('#play', { timeout: 15000 }).catch(() => {}); await p.waitForTimeout(Math.min(12000, (made.copied || made).seconds * 1000)); await p.evaluate(() => { const S = document.querySelector('.brs').__studio; if (S.stopPreview) S.stopPreview(); }).catch(() => {}); mark('played'); }

    const which = await exportable();
    if (!which) throw new Error('no Export button can be pressed');
    await tapAt('export', '#' + which); mark('export');
    await p.click('#' + which, { timeout: 15000 });
    await p.waitForSelector('#xgo', { state: 'visible', timeout: 30000 });
    await p.evaluate(() => { const b = [...document.querySelectorAll('#xres button')].find((x) => x.innerText.trim().startsWith('1080')); if (b && !b.disabled) b.click(); });
    await p.click('#xgo');
    const until = Date.now() + 40 * 60000; let href = '';   // a copy has many shots (22 in 11 s): its export is the longest
    while (Date.now() < until) {
      const s = await p.evaluate(() => { const a = document.getElementById('dlvid'), m = document.getElementById('xmsg'); return { href: a ? a.getAttribute('href') || '' : '', err: m && !m.hidden && m.classList.contains('err') ? m.textContent : '' }; });
      if (s.href.startsWith('blob:')) { href = s.href; mark('exported'); break; }
      if (s.err) throw new Error('export: ' + s.err);
      await settle(2); await p.waitForTimeout(1000);
    }
    if (!href) throw new Error('no exported file after 40 minutes');
    const b64 = await p.evaluate(async () => { const a = document.getElementById('dlvid'), buf = new Uint8Array(await (await (await fetch(a.href)).blob()).arrayBuffer());
      let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); return btoa(s); });
    fs.writeFileSync(outFile, Buffer.from(b64, 'base64'));
    say(`exported ${(fs.statSync(outFile).size / 1048576).toFixed(1)} MB`);
    let recording = null;
    if (opt.record) { const v = p.video(); await ctx.close(); recording = v ? await v.path() : null; }
    console.log(JSON.stringify({ ok: true, ...made, marks, taps, view: phone ? { ...view, phone: true } : view, recording }));
  } catch (e) {
    try { fs.writeFileSync(outFile + '.failure.jpg', await p.screenshot({ type: 'jpeg', quality: 50 })); } catch { /* the page is gone */ }
    console.log(JSON.stringify({ ok: false, failure: String(e && e.message || e).slice(0, 400) }));
    process.exitCode = 1;
  } finally { await browser.close(); }
})().catch((e) => { console.log(JSON.stringify({ ok: false, failure: String(e.message || e) })); process.exit(1); });
