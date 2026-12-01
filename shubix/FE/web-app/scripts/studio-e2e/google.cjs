/* eslint-disable @typescript-eslint/no-require-imports */
// "Continue with Google" on a phone, start to end (ONLY=google in the start-to-end job). There is no API and no Google
// here: both are played by this script, as the real ones answer (BE/api/src/server/googleSignIn.ts: a state cookie on
// /api/auth/google, Google's page, back to /api/auth/google/callback, which checks the state and signs in). What is
// looked at is the website itself on a phone: which tabs open, what each shows, whether the page that asked goes on.
//   BASE=http://localhost:3001 OUT=<folder> ONLY=google node run.cjs
const fs = require('fs');
const path = require('path');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const BASE = process.env.BASE || 'http://localhost:3001';
const OUT = path.resolve(process.env.OUT || 'e2e-out');
fs.mkdirSync(OUT, { recursive: true });
const PHONE = { viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36' };
// the pages open before signing in (Shared/core/src/lib/access.ts, as it comes)
const OPEN = ['/', '/guides', '/pricing', '/templates', '/create/music', '/create/talking', '/create/clips', '/create/vlog', '/create/photo', '/create/copy', '/editor'];
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const short = (u) => { try { const x = new URL(u); return (x.host === new URL(BASE).host ? '' : x.host) + x.pathname + (x.search.length > 1 ? x.search.slice(0, 70) : ''); } catch { return u; } };

// one run: `how` says how the API and Google behave
async function run(browser, id, how) {
  const log = (...a) => console.log(`[${id}]`, ...a);
  const ctx = await browser.newContext({ ...PHONE, ...(how.ua ? { userAgent: how.ua } : {}), serviceWorkers: 'block' });
  let signedIn = false, n = 0, starts = 0, callbacks = 0;
  const cookieOf = (h, k) => (new RegExp('(?:^|;\\s*)' + k + '=([^;]*)').exec(h || '') || [])[1] || '';
  const me = () => ({ authEnabled: true, user: signedIn ? { id: 'u1', email: 'someone@example.com', emailVerified: true } : null });
  const apiOn = (ctx) => Promise.all([ctx.route(/\/api\//, async (route) => {
    const req = route.request(), u = new URL(req.url()), p = u.pathname, cookie = (await req.allHeaders()).cookie || '';
    if (u.host !== new URL(BASE).host) return route.continue();
    if (p === '/api/boot') return route.fulfill({ json: { me: me(), access: { open: OPEN, google: true, googleReady: true } } });
    if (p === '/api/auth/me') return route.fulfill({ json: me() });
    if (p === '/api/access') return route.fulfill({ json: { open: OPEN, google: true, googleReady: true } });
    if (p === '/api/health') return route.fulfill({ json: { ok: true } });
    if (p === '/api/auth/google') {
      starts++; const state = 'st' + (++n);
      log(`API: start #${starts} (next ${u.searchParams.get('next')}), state ${state}`);
      const g = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      g.search = new URLSearchParams({ redirect_uri: BASE + '/api/auth/google/callback', state, prompt: 'select_account' }).toString();
      const next = u.searchParams.get('next') || '/';
      // (as a page that goes on at once, not a 302: a redirect's next request is not seen by this script, and Google's
      // real page would answer)
      // (as the API does: the starts still waiting are kept, three at most, newest first)
      const kept = [`${state}.${Buffer.from(JSON.stringify({ n: next })).toString('base64url')}`, ...cookieOf(cookie, 'g_oauth').split('~').filter(Boolean)].slice(0, 3).join('~');
      return route.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><script>location.replace(${JSON.stringify(g.toString())})</script>`, headers: { 'Set-Cookie': `g_oauth=${kept}; Max-Age=600; Path=/api/auth/google; HttpOnly; SameSite=Lax` } });
    }
    if (p === '/api/auth/google/callback') {
      callbacks++;
      const starts = cookieOf(cookie, 'g_oauth').split('~').filter(Boolean), mine = starts.find((x) => x.split('.')[0] === u.searchParams.get('state')) || starts[0] || '';
      const [state, packed = ''] = mine.split('.');
      let saved = {}; try { saved = JSON.parse(Buffer.from(packed, 'base64url').toString()); } catch { /* none */ }
      const next = saved.n || '/';
      log(`API: callback #${callbacks}, cookie state ${state || '(none)'}, Google's state ${u.searchParams.get('state')}, signed in already: ${signedIn}`);
      if (how.slow && callbacks === 1) { log(`API: asleep, answers in ${how.slow / 1000} s`); await wait(how.slow); }
      if ((!state || u.searchParams.get('state') !== state) && signedIn) return route.fulfill({ status: 302, headers: { Location: BASE + (saved.n ? next : '/signed-in') } });
      const fail = (why) => route.fulfill({ status: 302, headers: { Location: `${BASE}/login?error=${why}&next=${encodeURIComponent(next)}`, 'Set-Cookie': 'g_oauth=; Max-Age=0; Path=/api/auth/google' } });
      if (!state || u.searchParams.get('state') !== state) return fail('google_state');
      if (how.failFirst && callbacks === 1) return fail('google_failed');
      signedIn = true;
      return route.fulfill({ status: 302, headers: { Location: BASE + next, 'Set-Cookie': 'g_oauth=; Max-Age=0; Path=/api/auth/google' } });
    }
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_HERE', message: 'not in this check' } } });
  }),
  // Google's account chooser: one account, as a person picks it
  ctx.route(/^https:\/\/accounts\.google\.com\//, (route) => {
    const u = new URL(route.request().url()), back = new URL(u.searchParams.get('redirect_uri'));
    back.search = new URLSearchParams({ state: u.searchParams.get('state'), code: 'code' + (++n) }).toString();
    return route.fulfill({ contentType: 'text/html', body: `<!doctype html><meta name=viewport content="width=device-width"><title>Sign in - Google Accounts</title><h1>Choose an account</h1><a id=acct href="${back}">someone@example.com</a>` });
  })]);
  // Shubix installed as an app (display-mode standalone: no browser bar)
  const asApp = (c) => c.addInitScript(() => { const mm = window.matchMedia.bind(window);
    window.matchMedia = (q) => (/display-mode:\s*standalone/.test(q) ? { matches: true, media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, onchange: null, dispatchEvent: () => false } : mm(q)); });
  await apiOn(ctx);
  if (how.app) await asApp(ctx);
  const pages = [];
  const watch = (p, why) => { const k = pages.length; pages.push(p); log(`TAB ${k} opened (${why}) at ${short(p.url())}`);
    p.on('framenavigated', (f) => { if (f === p.mainFrame()) log(`TAB ${k} → ${short(f.url())}`); });
    p.on('close', () => log(`TAB ${k} closed`)); p.on('pageerror', (e) => log(`TAB ${k} PAGE ERROR ${String(e.message).slice(0, 200)}`)); };
  const result = { id, how, starts: 0, callbacks: 0, tabsOpened: 0, tabsOpenAtEnd: 0, wentOn: false, signedIn: false };
  const page = await ctx.newPage(); watch(page, 'by the person');
  ctx.on('page', (p) => { if (!pages.includes(p)) watch(p, 'by the page'); });
  const open = () => pages.filter((p) => !p.isClosed());
  const tapGoogle = async (p) => { const b = p.getByRole('button', { name: /google/i }).first(); await b.waitFor({ timeout: 30000 }); await b.tap(); log(`tapped Continue with Google on ${short(p.url())}`); };
  const shot = async (p, name) => { try { const b = await p.screenshot({ type: 'jpeg', quality: 40 }); fs.writeFileSync(path.join(OUT, `${id}-${name}.jpg`), b); if (process.env.SHOTS_IN_LOG !== '0') console.log(`SHOT ${id}-${name} ${b.toString('base64')} END`); } catch { /* closed */ } };
  // the newest tab on Google's page (or wherever it got to)
  const googleTab = async () => { for (let k = 0; k < 60; k++) { const g = open().find((p) => /accounts\.google\.com/.test(p.url()) && !p.__picked); if (g) { g.__picked = true; return g; } await wait(500); } return null; };
  const pickAccount = async () => { const g = await googleTab(); if (!g) { log('no tab reached Google'); return false; }
    log(`Google's page in TAB ${pages.indexOf(g)} (its window name: "${await g.evaluate(() => window.name).catch(() => '?')}")`); await shot(g, 'google');
    if (how.answerToApp) {
      // a phone with Shubix installed hands the answer (a link to the site) to the app: the Chrome tab stays on Google's page
      const back = await g.locator('#acct').getAttribute('href');
      const app = await browser.newContext({ ...PHONE, serviceWorkers: 'block', storageState: await ctx.storageState() });
      await apiOn(app); await asApp(app);
      const w = await app.newPage(); log('the answer opens in the installed app');
      w.on('framenavigated', (f) => { if (f === w.mainFrame()) log(`APP → ${short(f.url())}`); });
      await w.goto(back, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch((e) => log('APP did not open: ' + e.message.split('\n')[0]));
      await wait(3000);
      result.app = { at: short(w.url()), says: (await w.locator('h1').first().innerText({ timeout: 2000 }).catch(() => '')).slice(0, 60) };
      log(`APP shows ${result.app.at} · "${result.app.says}"`); await shot(w, 'app');
      await page.bringToFront();   // the person goes back to Chrome's tab with the sign-in page
      await app.close(); return true;
    }
    await g.locator('#acct').tap(); return true; };
  try {
    if (how.from === 'studio') {
      await page.goto(BASE + '/create/music', { waitUntil: 'domcontentloaded', timeout: 120000 });
      await page.waitForFunction(() => document.querySelector('.brs') && document.querySelector('.brs').__studio, null, { timeout: 120000 });
      // Make Reel with nobody signed in: the studio asks for an account in its popup (lib/returnTo.ts signInHere)
      await page.evaluate(() => { window.__wentOn = 0; window.dispatchEvent(new CustomEvent('shubix-sign-in', { detail: { onDone: () => { window.__wentOn++; } }, cancelable: true })); });
    } else {
      await page.goto(BASE + '/login?next=%2Fpricing', { waitUntil: 'domcontentloaded', timeout: 120000 });
    }
    await wait(1500); await shot(page, '1-before');
    await tapGoogle(page);
    if (how.inApp) {   // an app's own browser: no Google, the way out said
      await wait(2500); await shot(page, '2-in-app');
      log(`in an app's browser: ${open().length - 1} tab(s) opened; says: ${(await page.locator('[role=alert]').first().innerText({ timeout: 3000 }).catch(() => '(nothing)')).slice(0, 200)}`);
    } else if (how.twice) {   // the person comes back to the studio before choosing an account, and taps Google again
      await googleTab().then((g) => { if (g) g.__picked = false; }); await page.bringToFront(); await wait(800); await tapGoogle(page);
      await wait(3000); log(`tapped twice: ${open().length - 1} tab(s) open beside the studio`);
      await pickAccount();   // the account chosen in the FIRST Google tab
    } else if (await pickAccount()) {
      if (how.failFirst || how.stateLost) {
        if (how.stateLost) await ctx.clearCookies({ name: 'g_oauth' }).catch(async () => { const keep = (await ctx.cookies()).filter((c) => c.name !== 'g_oauth'); await ctx.clearCookies(); await ctx.addCookies(keep); });
        await wait(4000);
        const t = open().find((p) => /\/login/.test(p.url()) && p !== page) || open()[open().length - 1];
        log(`after the failed try: TAB ${pages.indexOf(t)} shows ${short(t.url())}, says: ${(await t.locator('[role=alert]').first().innerText({ timeout: 3000 }).catch(() => '(no error shown)')).slice(0, 120)}`);
        await shot(t, '2-failed');
        await tapGoogle(t);   // the person tries again where the error is shown
        for (const p of pages) p.__picked = false;   // (the same tab may reach Google again)
        await pickAccount();
      }
    }
    // the page that asked goes on by itself
    for (let k = 0; k < 40 && !result.wentOn; k++) {
      await wait(1000);
      if (page.isClosed()) break;
      result.wentOn = how.from === 'studio' ? (how.ua && /iPhone/.test(how.ua) ? /\/create\/music/.test(page.url()) && signedIn : await page.evaluate(() => window.__wentOn > 0).catch(() => false)) : !/\/login|accounts\.google/.test(page.url());
    }
    await wait(1500);
  } catch (e) { log('FAILED ' + String(e.message).split('\n')[0]); }
  for (const [k, p] of pages.entries()) if (!p.isClosed()) { log(`TAB ${k} still open at the end: ${short(p.url())} · "${(await p.locator('h1').first().innerText({ timeout: 1500 }).catch(() => '')).slice(0, 60)}"`); await shot(p, `end-tab${k}`); }
  Object.assign(result, { starts, callbacks, tabsOpened: pages.length - 1, tabsOpenAtEnd: open().length, signedIn });
  log('RESULT ' + JSON.stringify(result));
  await ctx.close();
  return result;
}

(async () => {
  const browser = await chromium.launch({ ...(process.env.CHANNEL ? { channel: process.env.CHANNEL } : {}) });
  const all = [];
  for (const [id, how] of [
    ['app-login', { from: 'login', app: true }],
    ['app-iphone-studio', { from: 'studio', app: true, ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1' }],
    ['chrome-answer-to-app', { from: 'login', answerToApp: true }],
    ['studio-ok', { from: 'studio' }],
    ['studio-api-asleep', { from: 'studio', slow: 25000 }],
    ['studio-fails-then-again', { from: 'studio', failFirst: true }],
    ['studio-google-twice', { from: 'studio', twice: true }],
    ['login-in-instagram', { from: 'login', inApp: true, ua: 'Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.58 Mobile Safari/537.36 Instagram 356.0.0.41.101 Android' }],
  ]) all.push(await run(browser, id, how));
  console.log('GOOGLE ' + JSON.stringify(all));
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), base: BASE, media: { clips: [], songs: [] }, scenarios: [] }, null, 1));
  await browser.close();
})();
