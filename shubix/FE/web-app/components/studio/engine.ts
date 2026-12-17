/* eslint-disable */
// @ts-nocheck
/**
 * Fast Studio: the whole Reel editor in the browser (nothing is uploaded).
 *  - music: own FFT, drum/voice split by median filtering, tempo, sudden rises/falls in loudness -> drops, hits, breaks
 *  - clips: motion, sharpness (Laplacian), brightness, faces (tracking.js, loaded by the page) -> best moments, face crop
 *  - edit: pacing by section and style (Auto / Smooth / Fast), no moment used twice, effects only where they suit the shot
 *  - picture: WebGL shaders (transitions, masks, blur, grade), 2D canvas fallback
 *  - export: WebCodecs through mediabunny (fast, frame-accurate MP4), MediaRecorder as the fallback
 * Plain JS on purpose (ported from the standalone page); the page mounts it with initStudio(root).
 */
import { createTasks } from './tasks';
import { confirmAction } from '@/components/molecules/ConfirmDialog';
import { safeMessage } from '@shubix/utils';
import { reelKey } from '@/lib/reelKey';
import { DUB_LANGS, DUB_MAX_SECONDS, dubSegments, placeDub, activity } from './dub';
import { createDirectorPlan, createAutonomousReelPlan, validateAutonomousReelPlan, assessAutonomousRenderQuality, inferAutonomousMood, evaluateKeyframes, reviewAutonomousEdit, describeEditReview, chooseEditTake, editTakesFor, EDIT_REVIEW_LIMITS, shortReelFor, SHORT_REEL, ONE_TAKE, clearOfFaces, textBoxEstimate } from '@shubix/video-engine';
import { frameTone, toneOf, matchTones } from '@shubix/video-engine';
import { budgetEffects, budgetLiftFrom, describeBudget, shotWords, momentsFound, bestMoment, bestMomentWords } from '@shubix/video-engine';
import { compareMoments, applyCompared, keepOneComparison } from '@shubix/video-engine';
import { findRetakes, wordsWithout } from '@shubix/video-engine';
import { clipUse, wasteShare, absorbRepeats } from '@shubix/video-engine';
import { storyRoles, storyBonus, teaserCut, teaserWorth, teaserFree, flowBonus, reactionBonus, reactionsOf, clipAdvice, adviceLine, boxFit, boxWords } from '@shubix/video-engine';
import { boxShots, boxShotsAt, boxSources, boxCrop, boxLayers, bumpAt, BOX_ASPECT, instaCardStart, coverMove, tiltMove, styleKindOrder, styleFxShots, REF_FX, REF_TRX, refTrOf, popScore, popAlpha, popShots, popWindow, popLayer, popAt, popSteady, POP_SIDE, handleOf, endCardTime, MARK, END_LOGO, barsBand, tintPulses, tintAt, bwShots, pictureOf, pictureWords, fitLook } from '@shubix/video-engine';
import { showablePhoto } from '@/lib/heic';
import { smallFrames, frameAt } from '@/lib/smallFrames';
import { i420Of, REC709 } from '@/lib/videoColor';
let ownYuvOff = false;   // this browser did not take our own video frames (lib/videoColor.ts): the canvas, as before
import { chatSize } from '@shubix/core/lib/chatSize';
import { commandsFor, choicesFor } from '@shubix/core/lib/chatCommands';
import { TEXT_TEMPLATES, templateTexts, autoHook } from '@shubix/core/lib/text-templates';
import { STICKERS } from '@shubix/core/lib/stickers';
import { SFX_REC, sfxRecorded } from '@shubix/core/lib/sfx-recorded';
import { MAIN_VERT, MAIN_FRAG, PASS_VERT, GRADE_FRAG, PIC_FRAG, PIC_FX, TR_DUR } from '@shubix/core/lib/shaders';
import { needMap, planRank, PLAN_NAME, DEFAULT_LOCKS } from '@shubix/core/lib/plan-locks';
import { DEFAULT_TEMPLATES, liveTemplates, edgeAt } from '@shubix/core/lib/studio-templates';
import { songAnalysis } from '@shubix/core/engine/studio/song';
import { soundMap, describeCut, sectionsOf, repace } from './soundmap';
import { shapeInside, SHAPE_REACH } from './refread';
import { readReel, greyOf as greyPic, lookStats as lookStatsOf, avgLook, lookStep, REF_KINDS, refStyleRows } from '@shubix/video-engine';
import { onsetCurve, alignInSong, refineAlign } from './songAlign';
import { Button, Chip } from "./ui";
import { blobTarget, reserveHead } from '../../lib/blobTarget';
import { diskTarget, diskFile, diskNameOf, sweepDisk } from '../../lib/disk/diskTarget';
import { spaceLeft, shortOfRoom, videoBytes } from '../../lib/spaceLeft';
import { createPreviewProxy, previewProxyPlan, probeVideo, editCopyPlan, convertOnServer, SERVER_CONVERT_MAX_BYTES, hasPicture } from '../../lib/previewProxy';
import { isHidden, whenVisible, isReclaimed, titleProgress, titleDone, askToNotify, notifyDone, holdAwake, breathe, breatheSoon, stayAlive } from '../../lib/background';
// was the page in the background at any time since `mark` (work that failed then is tried again when the page is back)
let readyToldGen = '', bgSeq = 0; if(typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if(isHidden()) bgSeq++; });
// the file the decoders read: an iPhone 4K HDR 60 fps clip's edit copy (H.264, 1080p, 30 fps) when it has one
const decFile = s => s.edFile || s.file;
import { parseDirectorVisualIntent } from './visualIntent';
import { bootPart } from '../../lib/boot';

export function initStudio(root, deps) {
  const { loadMediabunny, loadAacEncoder = null, beatThis: aiBeats = null, speechProbs = null, personMask = null, findFaces = null, subjectMask = null, loadRnnoise = null, cloud = null, loadVoices = null, loadPictures = null } = deps; let { tts = null, aiPicture = null } = deps;

const $ = id => root.querySelector('#'+id);
const tasks = createTasks(root);   // what is happening now, always in view (components/studio/tasks.ts)
const ac = new AbortController(), SIG = { signal: ac.signal };
// iPhone / iPad (iPadOS says it is a Mac): Safari there gives a page much less memory, and reloads it when it runs out
const IOS = typeof navigator !== 'undefined' && (/iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
// a phone or a tablet (a small screen too): its decoder is slow and few, so big clips are read from their light copies
const phoneLike = () => IOS || /Android|Mobi/i.test(navigator.userAgent) || matchMedia('(max-width:1023px)').matches;
// this browser makes H.264 copies of this size with WebCodecs (fast), not by recording them in real time
const fastEncoder = async plan => { try{ return typeof VideoEncoder !== 'undefined' && !!(await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: plan.width, height: plan.height, bitrate: plan.bitrate })).supported; }catch(e){ return false; } };
// Browser hints are advisory (Safari/iOS often hides deviceMemory). Prefer a smaller decoder working set
// on iOS and low-memory Android devices; this trades a little parallel decode for fewer export OOMs.
const DEVICE_MEMORY_GB = typeof navigator !== 'undefined' ? Number(navigator.deviceMemory) || 0 : 0;
const CPU_CORES = typeof navigator !== 'undefined' ? Number(navigator.hardwareConcurrency) || 0 : 0;
const LOW_MEMORY_DEVICE = IOS || (DEVICE_MEMORY_GB > 0 && DEVICE_MEMORY_GB <= 4) || (CPU_CORES > 0 && CPU_CORES <= 4);
const EXPORT_DECODER_LIMIT = LOW_MEMORY_DEVICE ? 2 : 4;
const EXPORT_FRAME_POOL = LOW_MEMORY_DEVICE ? 2 : 4;
/* ---- a page the phone reloaded (out of memory) ----
 * iPhone Safari reloads a page that uses too much memory, without a word: the person lands on the first screen, as if the
 * app went back. So the studio keeps a note in this tab (sessionStorage) while it works, removed when the page is left
 * normally. Found at the next start, it means the page died: it is reported (Admin → Errors), and the Reel is reopened
 * from this phone when it was saved (the clips' reading is kept, so the second time is fast). */
const LIFE_KEY = 'brs-life';
let lifeNote = {}, lifeOver = false;
// one Reel's log (Admin → Logs, lib/reelLog.ts): each step with its time and data, under this Reel's id
const rlog = (step, msg, data, level, ms) => { try{ window.__shubixReelLog && window.__shubixReelLog(step, msg, data, level, ms); }catch(e){} };
const mb2 = n => +((n || 0) / 1e6).toFixed(2);
function life(p){ if(lifeOver) return; lifeNote = { ...lifeNote, ...p, at: Date.now() }; try{ sessionStorage.setItem(LIFE_KEY, JSON.stringify(lifeNote)); }catch(e){} }
// the studio was left in the normal way: work still finishing must not write again, or the next studio takes it for a crash
const lifeEnd = () => { lifeOver = true; try{ sessionStorage.removeItem(LIFE_KEY); }catch(e){} };
let lifeBefore = null;
try{ lifeBefore = JSON.parse(sessionStorage.getItem(LIFE_KEY) || 'null'); }catch(e){}
life({ path: location.pathname + location.search, stage: 'open' });
window.addEventListener('pagehide', lifeEnd, SIG);
ac.signal.addEventListener('abort', lifeEnd);
// (not on the phone app's hidden engine page, app/engine: the phone itself starts it again and says so)
// (gone to Pricing on purpose and back: no crash, whatever the note says)
let toPricingBefore = false; try{ toPricingBefore = sessionStorage.getItem('brs-to-pricing') === '1'; sessionStorage.removeItem('brs-to-pricing'); }catch(e){}
if(lifeBefore && !toPricingBefore && Date.now() - lifeBefore.at < 10*60e3 && location.pathname !== '/engine'){
  try{ window.__shubixReport && window.__shubixReport('crash', 'The phone reloaded the studio at "' + (lifeBefore.stage || '?') + '"' + (lifeBefore.saving ? ' while saving' : '') + (IOS ? ' (iPhone)' : ''), JSON.stringify(lifeBefore)); }catch(e){}
  queueMicrotask(() => {
    if(ac.signal.aborted) return;
    const q = new URLSearchParams(location.search);
    if(WIP && lifeBefore.wip && lifeBefore.path === location.pathname + location.search){ if(lifeBefore.proj) proj = { id: lifeBefore.proj, created: Date.now() }; void wipRestore(lifeBefore.wip); return; }   // still in the Create steps: back there
    if(lifeBefore.proj && !q.get('p')){ location.replace('/editor?p=' + encodeURIComponent(lifeBefore.proj)); return; }
    setTimeout(() => { try{ notify('Your phone ran short of memory and reloaded. Add your clips again: what was read is kept, so it is quick now.', 'err'); }catch(e){} }, 800);
  });
}
/* ---- Create's work so far (the song, the clips in their order, In my order), kept on this phone while the Reel is set up
 * ('w:' in the file store, the note in `life`): a phone that reloads the page (short of memory while its picker was
 * open) puts them back on the clips screen instead of starting over. Cleared at the next normal start. */
const WIP = location.pathname.startsWith('/create');
const wipGet = fp => idb('files', 'readonly', s => s.get('w:' + fp)).catch(() => null);
// A clip over KEEP_MAX is not kept here nor with a draft (putFile): keeping it writes the whole file into the browser's
// storage a second time (ten 10 GB clips were 100 GB more, which no phone has, and minutes of writing that held the
// phone). Such a clip is added again after a reload; the draft says so (openProject: "not kept on this phone").
const KEEP_MAX = 1.5 * 1024 ** 3;
const keepable = f => !!f && (f.size || 0) <= KEEP_MAX;
function wipKeep(f){ if(WIP && keepable(f) && typeof indexedDB !== 'undefined') idb('files', 'readwrite', s => s.put(f, 'w:' + fileFp(f))).catch(() => {}); }
function wipNote(p){ if(WIP) life({ wip: { ...(lifeNote.wip || {}), clips: [...$('clips').children].map(c => c.__src && fileFp(c.__src.file)).filter(Boolean), seq: seqOn, ...p } }); }
async function wipRestore(w){
  const sf = w.song ? await wipGet(w.song) : null, cf = (await Promise.all((w.clips || []).map(wipGet))).filter(Boolean);
  if(!sf && !cf.length){ if((w.clips || []).length) setTimeout(() => { try{ notify('Your phone reloaded the page. Big clips (over 1.5 GB) are not kept: add your clips again.'); }catch(e){} }, 800); return; }
  if(w.seq === false) setSeq(false, false);
  if(sf) loadMusic(sf);
  if(cf.length) addVideos(cf, true);
  root.dispatchEvent(new CustomEvent('studio-restored'));
  const lost = (w.clips || []).length - cf.length;   // clips over 1.5 GB are not kept (wipKeep)
  setTimeout(() => { try{ notify(lost > 0 ? 'Your phone reloaded the page: ' + lost + ' big clip' + (lost > 1 ? 's were' : ' was') + ' not kept (over 1.5 GB). Add ' + (lost > 1 ? 'them' : 'it') + ' again.' : 'Your phone reloaded the page: your song and clips are back.'); }catch(e){} }, 800);
}
if(WIP && !(lifeBefore && Date.now() - lifeBefore.at < 10*60e3)) queueMicrotask(() => idb('files', 'readwrite', s => s.getAllKeys()).then(keys => (keys || []).filter(k => String(k).startsWith('w:')).length && idb('files', 'readwrite', s => { keys.filter(k => String(k).startsWith('w:')).forEach(k => s.delete(k)); })).catch(() => {}));
let exporting = false, expCancel = false;   // expCancel: Cancel export was tapped (the fast export stops at its next frame)
// the Shubix watermark on exported Reels (bottom right). Removing it ("Remove Watermark" in the export sheet) is for paid
// plans (and the administrator): wmPaid comes from the server when the sheet opens; until then the watermark stays
let wmOff = false, wmPaid = false;
/* ---- plans: what this person's plan unlocks (lib/plan-locks.ts, changed by the administrator). Kept on the phone for 7
 * days, so a Reel made offline follows the plan seen last; with no plan known yet, the free plan's rules. Billing off
 * (or the administrator): everything is open, except while the administrator looks with View as Free (views.ts): then
 * the free plan's rules. Signed out with billing on: the free plan. A crowned item can be tried in the preview; the
 * export asks. ---- */
let playGen = 0, starting = false;   // Preview's start / stop number (startPlayback, stopAll)
const PLAN_KEY = 'brs-plan';
let planNow = 'free', planOpen = false, LOCKS = needMap(DEFAULT_LOCKS), EXR = DEFAULT_LOCKS.export;
try{ const c = JSON.parse(localStorage.getItem(PLAN_KEY) || 'null'); if(c && Date.now() - c.at < 7*864e5){ planNow = c.plan; planOpen = !!c.open; if(c.need) LOCKS = c.need; if(c.ex) EXR = c.ex; } }catch(e){}
const lockNeed = (cat, key) => LOCKS[cat + ':' + key] || 'free';
const asFree = () => root.classList.contains('admin') && root.classList.contains('asfree');
const allOpen = () => !asFree() && (planOpen || root.classList.contains('planadmin'));
// the editor is open and free (the owner, 2026-12-10): every tool, effect, transition and filter for everyone; plans
// still decide the export (exRule: 4K, 60 fps, no watermark) and Shubix AI's credits
const isLocked = (cat, key) => cat === 'export' && !allOpen() && planRank(lockNeed(cat, key)) > planRank(asFree() ? 'free' : planNow);
const crown = (cat, key, name) => (isLocked(cat, key) ? '👑 ' : '') + name;
const exRule = () => allOpen() ? { maxRes: '4k', fps60: true, noWatermark: true } : asFree() ? EXR.free : (EXR[planNow] || EXR.free);
function planLoad(first = false){
  // the first read comes from the page's /api/boot answer (no extra requests: Cloudflare); later ones (export) ask again
  const get = (key, url, opts) => (first ? bootPart(key) : Promise.resolve(undefined)).then(v => v !== undefined ? v : fetch(url, opts).then(r => r.ok ? r.json() : null)).catch(() => null);
  Promise.all([get('planLocks', '/api/plan-locks'), get('credits', '/api/credits', { credentials: 'same-origin' })]).then(([L, c]) => {
    if(L && L.groups){ LOCKS = needMap(L); EXR = L.export || EXR; }
    // signed out with billing on (billing: true): the free plan, not everything open
    if(c){ planOpen = !c.enabled && !c.billing; planNow = c.enabled && c.plan ? c.plan : c.billing ? 'free' : planNow; }
    try{ localStorage.setItem(PLAN_KEY, JSON.stringify({ at: Date.now(), plan: planNow, open: planOpen, need: LOCKS, ex: EXR })); }catch(e){}
    root.dispatchEvent(new CustomEvent('brs-plan', { detail: { plan: planNow, open: planOpen, need: LOCKS } }));   // the tool bar's plan tools (views.ts)
    queueMicrotask(() => { try{ planPaint(); if(!$('xsheet').hidden) sheetPaint(); }catch(e){} });
  });
}
planLoad(true);
root.addEventListener('brs-asfree', () => { try{ planPaint(); if(!$('xsheet').hidden) sheetPaint(); }catch(e){} }, SIG);   // View as Free switched (views.ts)
const crownMap = (cat, M) => Object.fromEntries(Object.entries(M).map(([k, v]) => [k, crown(cat, k, v)]));
const wmImg = typeof Image !== 'undefined' ? Object.assign(new Image(), { src: '/brand/shubix-studio-sm.webp' }) : null;
/* ---- a flicker montage (Copy a Reel): a different picture on every frame, from sharp stills of the clips taken once at
 * the Reel's size (preview and export draw the same stills) ---- */
let flickPool = [], flickKey = '', flickBusy = false;
function flickPick(e, local){ const n = flickPool.length, f = Math.floor((e.start + local)*30 + 1e-6), st = n % 5 ? 5 : n % 3 ? 3 : 1; return flickPool[((f*st) % n + n) % n]; }
async function flickBuild(){
  if(flickBusy || !edit.some(e => e.flick) || !sources.length || !out.width) return;
  const W = out.width, H = out.height, key = sources.map(fpOf).join(';') + '|' + W + 'x' + H;
  if(key === flickKey && flickPool.length) return;
  flickBusy = true;
  try{
    const per = Math.max(2, Math.ceil(16/sources.length)), lists = [];
    for(const s of sources){
      // its sharpest moments, at least half a second apart (the clip's own reading: sharpness per sample)
      const smp = (s.samples || []).filter(x => x.t > 0.2 && x.t < s.dur - 0.3).slice().sort((a,b) => (b.sh||0) - (a.sh||0)), ts = [];
      for(const x of smp){ if(ts.length >= per) break; if(ts.every(t => Math.abs(t - x.t) >= 0.5)) ts.push(x.t); }
      while(ts.length < per) ts.push(s.dur*(0.15 + 0.7*ts.length/Math.max(1, per-1)));
      const v = makeVideo(s.url), got = [];
      try{ await waitEv(v, 'loadeddata', 8000);
        for(const t of ts.sort((a,b)=>a-b)){ v.currentTime = Math.min(Math.max(0.05, t), s.dur - 0.1); try{ await waitEv(v, 'seeked', 3000); }catch(err){ continue; }
          const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'), vw = v.videoWidth || W, vh = v.videoHeight || H, r = Math.max(W/vw, H/vh);
          g.drawImage(v, (W - vw*r)/2, (H - vh*r)/2, vw*r, vh*r); got.push(c); } }
      catch(err){ /* this clip gives none */ }
      v.removeAttribute('src'); v.load(); lists.push(got);
    }
    const pool = []; for(let k=0; lists.some(l => k < l.length); k++) lists.forEach(l => { if(l[k]) pool.push(l[k]); });   // the clips in turn
    flickPool = pool; flickKey = key; redraw();
  } finally { flickBusy = false; }
}
let blackC = null;
const blackPic = () => { if(!blackC){ blackC = document.createElement('canvas'); blackC.width = 16; blackC.height = 16; const g = blackC.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, 16, 16); } return blackC; };
// the export's picture of a shot: its decoded frame; while it is the outgoing shot of the next shot's transition, its
// own following frames (decoded for that: exportTail), so it keeps moving under a dissolve / whip / zoom as in the
// preview, instead of standing still on its last frame (a "photo" at every cut, seen only in the exported video)
let exportK = 0;
let exportTailN = 0;   // frames drawn from a tail (root.__prof.tail: tests)
const exportPic = e => { if(e.tail && e.tail.length && exportK >= e.tailF0){ exportTailN++; return e.tail[Math.min(e.tail.length - 1, exportK - e.tailF0)]; } return e.fc || e.fcLast; };
const texOf = (e, local) => e.black ? blackPic() : e.flick && flickPool.length ? flickPick(e, local || 0) : exporting ? exportPic(e) : e.rc && e.cs && e.cs.rev && local !== undefined ? revFrame(e, local) : smoothOn(e, local) ? smoothLive(e, local) : e.el;
/* ---- smooth slow motion (Clip tools -> Smooth slow-mo, as CapCut's): on a slowed shot every picture between two real frames
 * is the two mixed by how far between them the moment is, so a 0.25× shot glides instead of stepping. The two frames are the
 * last two the decoder gave (a, then b at ts); the mix runs a -> b over one frame's time, so it lags one frame and never jumps. ---- */
const smoothOn = (e, local) => !!(e.cs && e.cs.smooth > 0 && !e.cs.rev && local !== undefined && e.sp && rateAt(e, local) < 0.985);
function smoothPic(e, pic, ts, want, step){
  const w = pic.videoWidth || pic.width, h = pic.videoHeight || pic.height; if(!w || !h || !(step > 0)) return pic;
  const mk = () => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  let s = e.smo; if(!s || s.w !== w || s.h !== h) s = e.smo = { w, h, a: mk(), b: mk(), m: mk(), ts: null };
  if(s.ts !== ts){ const jump = s.ts === null || ts < s.ts || ts - s.ts > step*3;   // a seek: both frames are the new one
    [s.a, s.b] = [s.b, s.a]; s.b.getContext('2d').drawImage(pic, 0, 0); if(jump) s.a.getContext('2d').drawImage(pic, 0, 0); s.ts = ts; }
  const f = Math.max(0, Math.min(1, (want - ts)/step))*Math.min(1, e.cs.smooth), g = s.m.getContext('2d');
  g.globalAlpha = 1; g.drawImage(s.a, 0, 0); if(f > 0.01){ g.globalAlpha = f; g.drawImage(s.b, 0, 0); g.globalAlpha = 1; }
  return s.m;
}
// the preview: the video's own frame times (requestVideoFrameCallback), the picture mixed toward the next one
function smoothLive(e, local){ const v = e.el; if(!v || v.readyState < 2 || !v.requestVideoFrameCallback) return v;
  if(!v.__rvf){ v.__rvf = 1; const cb = (now, m) => { if(v.__mt !== undefined && m.mediaTime > v.__mt && m.mediaTime - v.__mt < 0.2) v.__dt = m.mediaTime - v.__mt; v.__mt = m.mediaTime; v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); }
  if(v.__mt === undefined) return v;
  // its frame times behind the video (Chrome tells them rarely for a video not on the page): the video as it is, never a
  // picture standing still while the song plays (2026-12-12)
  if(Math.abs(v.currentTime - v.__mt) > 0.15) return v;
  return smoothPic(e, v, v.__mt, srcPos(e, local), v.__dt || 1/30); }
const fmt = t => { t = Math.max(0,t); const m = Math.floor(t/60), s = t - m*60; return m + ':' + (s<10?'0':'') + s.toFixed(2); };
let ctx = null, buf = null, mono = null;
let period = 0, phase = 0, hopSec = 0, rmsF = null, hitsStr = [], barOff = 0, beatLvl = [];
let onEnv=null, onFps=0, onOff=0, hitsRaw=[];
let cutFx = [], pfArr = null;
const DRUM_MIN = 0.7;
let beats = [], beatAccents = [], drumHits = [], cuts = [], cutType = [], peaks = [], peakS = [], downbeats = [];   // downbeats: each bar's "1"
let userMarks = [];   // beats the creator tapped in (song time): cuts can land on them like on the song's own beats
function withMarks(b, dur){ if(!userMarks.length) return b; const out = b.slice();
  for(const m of userMarks){ const t = m - secStart; if(t > 0.05 && t < dur - 0.05 && !out.some(x => Math.abs(x - t) < 0.08)) out.push(t); }
  return out.sort((x, y) => x - y); }
function addMark(t){ if(!buf || !edit.length) return false; remakeOk(); userMarks.push(+(secStart + t).toFixed(3)); beats = withMarks(beats, buf.duration); makeEdit(); notify('Beat added at ' + t.toFixed(1) + ' s: a cut can land there now'); return true; }
function delMark(t){ const T = secStart + t, i = userMarks.findIndex(m => Math.abs(m - T) < 0.15); if(i < 0){ notify('No marker of yours here: move the playhead onto a yellow marker.'); return false; }
  remakeOk(); const m = userMarks.splice(i, 1)[0] - secStart; beats = beats.filter(b => Math.abs(b - m) > 0.005); makeEdit(); notify('Marker removed'); return true; }
function clearMarks(){ if(!userMarks.length) return false; remakeOk(); const ts = userMarks.map(m => m - secStart); userMarks = []; beats = beats.filter(b => !ts.some(t => Math.abs(t - b) < 0.005)); makeEdit(); notify('Your beats are cleared'); return true; }
// On an iPhone the page's sound is muted by the ring/silent switch unless it says it is playing media (Audio Session API)
function getCtx(){ if(!ctx){ try{ if(navigator.audioSession) navigator.audioSession.type = 'playback'; }catch(e){} ctx = new (window.AudioContext||window.webkitAudioContext)(); } return ctx; }
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const TCOL = {drop:'--drop', hit:'--hit', cut:'--cut', break:'--break'};
const TNAME = {drop:'DROP', hit:'HIT', cut:'CUT', break:'BREAK'};

/* =============== MUSIC ENGINE: songAnalysis, shared with the phone (@shubix/core/engine/studio/song) =============== */
function analyseInWorker(m, sr, opts){
  return new Promise((resolve, reject) => {
    // beats the creator tapped in are the page's: with any, the song is analysed on the page (they become its beats)
    if(userMarks.length) return reject(new Error('own beats: analysed on the page'));
    let url = null, w = null;
    try{
      const code = 'const songAnalysis = ' + songAnalysis.toString() + ';\n' +
        'onmessage = e => { try{ postMessage({ ok: true, r: songAnalysis(e.data.mono, e.data.sr, e.data.opts) }); } catch(err){ postMessage({ ok: false, err: String(err && err.message || err) }); } };';
      url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      w = new Worker(url);
      const done = () => { try{ w.terminate(); }catch(err){} URL.revokeObjectURL(url); };
      w.onmessage = ev => { done(); ev.data.ok ? resolve(ev.data.r) : reject(new Error(ev.data.err)); };
      w.onerror = ev => { done(); reject(new Error(ev.message || 'worker failed')); };
      const copy = m.slice(); w.postMessage({ mono: copy, sr, opts: opts || {} }, [copy.buffer]);
    }catch(err){ if(url) URL.revokeObjectURL(url); reject(err); }
  });
}
// the page keeps these for the edit (same as inside songAnalysis)
const mod = (a,n) => ((a%n)+n)%n;
function drumness(t){ const c=Math.round((t-onOff)*onFps); let m=0; for(let j=c-2;j<=c+4;j++) if(j>=0 && j<pfArr.length && pfArr[j]>m) m=pfArr[j]; return m; }
function snap(t, w){
  let best=t, bs=0;
  let lo=0, hi=peaks.length; while(lo<hi){ const m=(lo+hi)>>1; if(peaks[m]<t-w) lo=m+1; else hi=m; }
  for(let i=lo; i<peaks.length && peaks[i]<=t+w; i++){ const sc = peakS[i]*(1-Math.abs(peaks[i]-t)/(w*1.5)); if(sc>bs){ bs=sc; best=peaks[i]; } }
  return best;
}

/* =============== STEP 1: MUSIC =============== */
let plan = [], basePlan = [], normGain = 1, mode = 'auto', musicToken = 0, editGen = 0;
let keepCutsOnce = false;   // "Keep my cuts" after a new song in the editor: the next section leaves the edit as it is
let refUrl = '', refStage = { p: 0, what: '' }, refFailed = false;   // the Reel to match: its picture (for the new design's screens), how far its reading is, not readable
let refReading = false, refRun = 0, refJob = Promise.resolve(), refWaiters = [];   // a Reel to copy is being read: the AI waits for it (its pace and plan are for the copy)
// Copy a Reel: clips added while the Reel to copy is read wait for it (one heavy job at a time on a phone), and no Reel is
// made meanwhile (it would be an ordinary Reel, replaced moments later by the copy)
const refDone = () => refReading ? new Promise(r => refWaiters.push(r)) : Promise.resolve();
let tplKind = '';   // the template's kind of Reel (car, wedding...): with Shubix AI its trend leads the AI's guide
// Style: Auto follows the music as analysed; Smooth keeps fewer, longer shots on the strong beats; Fast cuts on every beat.
// (a copied Reel keeps its short shots: no flash-cut merging; another song puts them on its beats, copyPlan)
function adaptPlan(){ return copyTimed() ? copyPlanTimed() : mode === 'copy' && refProfile ? endWell(adaptPlan0()) : paceWell(beatEdit(endWell(noFlashCuts(adaptPlan0())))); }
/* ---- the beat edit of car, bike and sports Reels (measured on such Reels: cuts land on the drum hits, 88% of them) ----
 * Where the song's strong drum hits are dense (5 a second or more, for 2 s or longer: a fast verse, a dhol or snare roll,
 * a build-up) a cut on every hit, never closer than a third of a beat; where it stays loud with no strong hits for 1.5 s
 * or more and the drums come back right after (a riser, a held note before the drop) a flicker montage (a different still
 * of the clips on every frame, at most 3 s); elsewhere the plan as it is. "Strong": at least the song's median hit (all of
 * a busy mix's onsets are dense everywhere). Smooth keeps its calm; a copied Reel keeps its own edit. */
// ai: the AI's pace (its sections with "hits" and "flicker" are used as they are, in any style; nothing else is added)
function beatEdit(p, ai){
  if(!(mode === 'auto' || mode === 'fast' || ai) || mode === 'copy' || (!ai && naturalFootage()) || !buf || !rmsF || !hopSec || !hitsRaw || hitsRaw.length < 8 || p.length < 2 || !(period > 0)) return p;
  const dur = buf.duration, H = hitsRaw.filter(t => t > 0.1 && t < dur - 0.15), W = 1, step = 0.25;
  const ss = (hitsStr || []).slice().sort((a,b)=>a-b), sMed = ss.length ? ss[ss.length>>1] : 0;
  const HS = hitsRaw.filter((t, i) => (hitsStr[i] || 0) >= sMed && t > 0.1 && t < dur - 0.15);   // the strong hits
  const dbAt = (a, b) => { const fa = Math.max(0, Math.floor(a/hopSec)), fb = Math.min(rmsF.length, Math.ceil(b/hopSec)); let s2 = 0; for(let f=fa; f<fb; f++) s2 += rmsF[f]*rmsF[f]; return 10*Math.log10(s2/Math.max(1, fb-fa) + 1e-10); };
  const cnt = (A, a, b) => { let n = 0; for(const h of A) if(h >= a && h < b) n++; return n; };
  const wins = []; for(let t=0; t+W <= dur + 1e-6; t+=step) wins.push({ t, n: cnt(HS, t, t+W), db: dbAt(t, t+W) });
  if(wins.length < 8) return p;
  const lv = wins.map(w => w.db).filter(x => x > -60).sort((a,b)=>a-b), med = lv.length ? lv[lv.length>>1] : -20;
  const runsOf = (test, minLen) => { const out = []; let a = null;
    wins.forEach((w, i) => { const on = test(w); if(on && a === null) a = w.t; if((!on || i === wins.length-1) && a !== null){ const b = on ? w.t + W : wins[i-1].t + W; if(b - a >= minLen) out.push([a, Math.min(dur, b)]); a = null; } });
    return out; };
  const burst = ai ? ai.filter(x => x.every === 'hits').map(x => [x.t, Math.min(dur, x.t + x.len)]) : runsOf(w => w.n >= 5 && w.db >= med - 3, 2);
  const flick = (ai ? ai.filter(x => x.every === 'flicker').map(x => { const b = Math.min(dur - 0.15, x.t + x.len); return [Math.max(x.t, b - 3), b]; })
    : runsOf(w => w.n <= 1 && w.db >= med + 1, 1.5).filter(([, b]) => cnt(HS, b, b + 2) >= 6).map(([a, b]) => [Math.max(a + 0.25, b - 3.25), b - 0.25])).filter(([a, b]) => b - a >= 0.5);
  if(!burst.length && !flick.length) return p;
  const inR = (t, R) => R.some(([a, b]) => t > a + 0.02 && t < b - 0.02);
  // the cut points: the plan's own, outside the bursts and flickers; every hit inside a burst; both ends of a flicker
  // a drop's own cut stays where it is inside a burst (the hits beside it give way): an editor never misses the drop
  const keep = p.slice(1).filter(x => x.type === 'drop' && inR(x.start, burst) && !inR(x.start, flick)).map(x => x.start);
  let pts = p.slice(1).map(x => x.start).filter(t => !inR(t, burst) && !inR(t, flick)).concat(keep);
  const gap = Math.max(0.3, period/2);   // creators' shortest shots: about 0.33 s (a third of a beat made 0.17 s flashes)
  burst.forEach(([a, b]) => { let last = -9; H.forEach(h => { const t = h - 1/30; if(t > a && t < b && t - last >= gap && !inR(t, flick) && !keep.some(k => Math.abs(k - t) < gap)){ pts.push(t); last = t; } }); });
  flick.forEach(([a, b]) => { pts.push(a, b); });
  pts = pts.filter(t => t > 0.12 && t < dur - 0.15).sort((x,y)=>x-y).filter((t, i, A) => !i || t - A[i-1] >= 0.1);
  const of = t => p.find(x => t >= x.start - 1e-3 && t < x.end) || p[p.length-1];
  const starts = [0, ...pts], out = starts.map((a, i) => { const b = i + 1 < starts.length ? starts[i+1] : dur, src = of(a), own = Math.abs(src.start - a) < 0.02;
    return { ...src, start: a, end: b, type: own ? src.type : 'cut', fx: own ? src.fx : 'Hard cut', flick: flick.some(([fa, fb]) => Math.abs(fa - a) < 0.02 && Math.abs(fb - b) < 0.02) || undefined }; });
  return out;
}
/* ---- the pace of creators' beat Reels (measured on 19 of them: scripts/studio-references/README.md) ----
 * The opening shot holds about 4 beats (median 2.7 s) before the cutting starts; the shots get longer toward the end
 * (0.63 cuts a second in the first third, 0.48 in the middle, 0.2 in the last); few shots are under 0.5 s (8%), the
 * shortest about 0.33 s. Auto only (Fast cuts on every beat on purpose, Smooth and Natural are long already, a copied
 * Reel keeps its own edit); a drop, a break and a flicker montage keep their cut. */
function paceWell(p){
  if(mode !== 'auto' || p.length < 3 || !(period > 0) || !buf) return p;
  const dur = buf.duration, hard = s => s.type === 'drop' || s.type === 'break' || s.flick;
  // the opening: no cut before about 4 beats (when the next shot is long, it starts on the beat nearest 4 beats instead)
  const open = Math.min(3, Math.max(1.6, 4*period));
  while(p.length > 2 && p[1].start < open - 0.1 && !hard(p[1])){
    if(p[1].end <= open + 2*period){ p[0].end = p[1].end; p.splice(1, 1); continue; }
    const b = gridOf(dur).map(x => x - 1/30).filter(x => x >= open - 0.1 && x < p[1].end - 0.4)[0];
    if(b !== undefined){ p[0].end = b; p[1].start = b; }
    break;
  }
  // the last fifth: no shot shorter than two beats (it joins the shot before)
  const tail = 0.8*dur, least = Math.max(0.9, 2*period);
  for(let i = p.length - 1; i > 1 && p[i].start >= tail; i--) if(!hard(p[i]) && p[i].end - p[i].start < least){ p[i-1].end = p[i].end; p.splice(i, 1); }
  return endWell(p);
}
function noFlashCuts(p){
  for(let i=1;i<p.length;i++){ const s = p[i], pt = partAt(s.start + 0.05); if(s.end - s.start >= (pt === 'drop' || pt === 'up' ? 0.4 : 0.6)) continue;
    const keepStart = s.type === 'drop' || s.type === 'break' || isPartStart(s.start + 1/30);
    if(keepStart && p[i+1] && !(p[i+1].type === 'drop' || p[i+1].type === 'break' || isPartStart(p[i+1].start + 1/30))){ s.end = p[i+1].end; p.splice(i+1, 1); i--; }
    else if(!keepStart){ p[i-1].end = s.end; p.splice(i, 1); i--; } }
  return p;
}
/* ---- Natural: the edit a person makes in VN or CapCut of family, festival, travel and home clips (measured on such a
 * Reel: shots of 3-15 s, the clip's own camera only, a few soft transitions where the song's phrase changes, no zooms,
 * shakes or flashes). Chosen by the phone itself in the Auto style when the footage is people and places, not action:
 * a dance, gym, car or sports Reel keeps the beat edit. ---- */
const LIFE_TAGS = /travel|wedding|devot|temple|prayer|festival|diwali|holi|ganpati|puja|family|home|house|food|nature|landscape|baby|kid|child|garden|decor|rangoli|light/;
const ACTION_TAGS = /dance|gym|workout|sport|action|car|bike|race|stunt|party|club|skate/;
function naturalFootage(){
  if(mode !== 'auto' || !sources.length) return false;
  // clips shorter than the Reel play slowed to fill it (shortReel): "as filmed" would run them past their end (QA 2026-11-29)
  if(buf && sources.reduce((a, s) => a + (s.removed ? 0 : s.dur || 0), 0) < buf.duration) return false;
  let n = 0, act = 0, life = 0, faces = 0;
  for(const src of sources){
    const S = src.samples || []; if(!S.length) continue; n++;
    const m = S.reduce((a, x) => a + (Number(x.m) || 0), 0)/S.length, tags = aiTags(src).join(' ').toLowerCase();
    if(m > 0.68 || ACTION_TAGS.test(tags)) act++;
    if(LIFE_TAGS.test(tags)) life++;
    const F = src.faces || []; if(F.length && F.filter(x => x.n).length/F.length >= 0.3) faces++;
  }
  if(!n || act/n >= 0.4) return false;
  // family, festival, travel or home clips (the AI's tags), or people on a slow song (100 BPM or less); a beat song
  // (pop, EDM, Bollywood dance: 100-140 BPM) with people keeps the beat edit
  return life > 0 || (faces/n >= 0.3 && period >= 0.6) || period >= 0.66;
}
function adaptPlan0(){
  if(mode==='copy' && refProfile) return copyPlan();
  if(naturalFootage()){
    // one shot per musical phrase: 3-8 s, cut on the song's own part changes
    const bar = Math.max(1.4, period*4), want = Math.min(8, Math.max(3, 2*bar)), outP = [];
    basePlan.forEach(s=>{ const last = outP[outP.length-1], since = last ? s.start - last.start : 0;
      const part = s.type==='drop' || s.type==='break' || isPartStart(s.start);
      const keep = !last || (part && since >= 2.4) || since >= want - 0.1 || s.end - last.start > 8.5;
      if(keep) outP.push({...s}); else last.end = s.end; });
    return outP;
  }
  if(mode==='smooth'){
    const bar = Math.min(3, Math.max(1.4, period*4)), outP = [];
    basePlan.forEach(s=>{ const last = outP[outP.length-1], minLen = outP.length === 1 ? Math.min(bar, 2.6) : partAt(s.start) === 'drop' ? (bar > 2.2 ? bar/2 : bar) : Math.min(4, 2*bar);
      const keep = !last || s.type==='drop' || s.type==='break' || isPartStart(s.start) || (s.start-last.start) >= minLen - 0.1 || (s.end-last.start) > (partAt(s.start) === 'drop' ? 4.5 : 5.2);
      if(keep) outP.push({...s}); else last.end = s.end; });
    return outP;
  }
  if(mode==='fast'){
    const outP = [];
    basePlan.forEach(s=>{
      const G = gridOf(buf.duration), one = period < 0.4 ? 2*period - 0.02 : 0.3, bs = G.map(b=>b-1/30).filter(b=>b>s.start+0.3 && b<s.end-0.3);
      let a = s.start, first = true;
      for(const b of bs){ const pt = partAt(b), step = pt === 'drop' || pt === 'up' ? one : Math.max(one, 1.9*period);
        if(b-a >= step && s.end-b >= Math.min(step, 0.6)){ outP.push({...s, start:a, end:b, type:first?s.type:'cut', fx:first?s.fx:'Hard cut'}); a=b; first=false; } }
      outP.push({...s, start:a, end:s.end, type:first?s.type:'cut', fx:first?s.fx:'Hard cut'});
    });
    return outP;
  }
  return basePlan.map(s=>({...s}));
}   // [{start,end,type,fx}]
function buildPlan(){
  const dur = buf.duration, list = [];
  const cs = cuts.slice(), ts = cutType.slice(), fx = cutFx.slice();
  if(!cs.length || cs[0] > 0.05){ cs.unshift(0); ts.unshift('cut'); fx.unshift('Hard cut'); } else cs[0] = 0;
  // cut one frame (1/30 s) before the beat: on screen it feels exactly on the beat, with more energy
  for(let i=1;i<cs.length;i++) cs[i] = Math.max(cs[i-1]+0.05, cs[i]-1/30);
  for(let i=0;i<cs.length;i++){ const end = i+1<cs.length ? cs[i+1] : dur; if(end-cs[i] < 0.08) continue; list.push({start:cs[i], end, type:ts[i], fx:fx[i]}); }
  // pattern interrupt: no shot longer than 3.5 s; split long ones on a beat
  const outL = [], G = gridOf(dur);
  list.forEach(s=>{
    let a = s.start; const segs = [];
    while(s.end - a > 3.5){
      const mid = a + Math.min(3.0, (s.end-a)/2);
      const btG = G.filter(b=>b>a+1.2 && b<s.end-1.0).reduce((best,b)=>best==null || Math.abs(b-mid)<Math.abs(best-mid)?b:best, null) ?? mid;
      const bt = btG - 1/30;
      segs.push([a, bt]); a = bt;
    }
    segs.push([a, s.end]);
    segs.forEach(([x,y],k)=>outL.push({start:x, end:y, type: k ? 'cut' : s.type, fx: k ? 'Hard cut' : s.fx}));
  });
  basePlan = outL; planSong = song ? song.key : ''; plan = adaptPlan(); clipWantPaint();
}
// the clips step says how many clips (videos, photos, or either under Mix) this song asks for: read from the plan before any clip is in (the clips
// change the plan's pace a little, the advice stays), for this song's part and length (video-engine clipAdvice.ts)
// planSong: the song the plan was made for. A second song (Back, another song) was painted with the first one's plan
// and kept it ("5 clips" stayed: QA 2026-11-18); the advice waits for its own plan
let wantMemo = { key: '', song: '', a: null }, planSong = '';
function clipWantPaint(){
  const el = $('clipwant'); if(!el) return;
  const pick = root.classList.contains('photomode') ? 'photos' : root.classList.contains('mixmode') ? 'mix' : 'videos', talking = kind === 'talk' || root.classList.contains('talkmode');
  const have = sources.filter(s => !s.removed).length;
  const key = !talking && song && buf && plan.length && planSong === song.key ? [mode, pick, secStart.toFixed(2), buf.duration.toFixed(2)].join('|') : '';
  if(!key) wantMemo = { key: '', song: '', a: null };
  else if(key !== wantMemo.key && (!have || !wantMemo.a || wantMemo.song !== song.key || wantMemo.key.split('|')[1] !== pick)) wantMemo = { key, song: song.key, a: clipAdvice(plan, pick) };
  // "Your Reel has about N shots" and how far the clips are, a bar; the seconds a clip behind a link (the flow review with
  // ChatGPT, 2026-11-20: 15 boxes before any clip read as 15 clips required)
  const a = wantMemo.a, want = a ? a.clips + a.photos + (a.either || 0) : 0;
  const line = a ? 'Your Reel has about ' + a.shots + ' shots · ' + (have ? adviceLine(a, have) : 'about ' + want + ' clips is ideal. Fewer or longer clips are fine: Shubix finds several moments in a long clip.') : '';
  if(el.textContent !== line) el.textContent = line;
  el.hidden = !line;
  const bar = $('cwbar'), fill = $('cwfill');
  if(bar && fill){ bar.hidden = !line; fill.style.width = Math.min(100, Math.round(have / Math.max(1, want) * 100)) + '%'; }
  // one box a clip, with its seconds; the clips in the order added fill them (video-engine clipAdvice.ts adviceBoxes)
  const wrap = $('clipboxes'), list = $('cboxes'), boxes = (line && wantMemo.a && wantMemo.a.boxes) || [];
  if(!wrap || !list) return;
  const durs = sources.filter(s => !s.removed).map(s => s.dur || 0);
  const sig = boxes.join(',') + '|' + durs.map(d => d.toFixed(1)).join(',');
  if(list.dataset.sig !== sig){
    list.dataset.sig = sig; list.textContent = '';
    boxes.forEach((need, i) => { const b = document.createElement('span'), fit = boxFit(need, durs[i]);
      b.className = 'cbox' + (fit === 'empty' ? '' : ' ' + fit); b.setAttribute('role', 'listitem');
      const n = document.createElement('b'); n.textContent = 'Clip ' + (i + 1); b.append(n, document.createTextNode(boxWords(need, durs[i])));
      b.title = fit === 'short' ? 'This clip is shorter than its part: Shubix repeats or slows it. A longer clip looks better.' : fit === 'ok' ? 'Long enough: Shubix keeps its best part.' : 'A clip of ' + need + ' s or longer';
      list.appendChild(b); });
  }
  wrap.hidden = !boxes.length;
}
function drawMusic(){
  clipWantPaint();
  const cv = $('mwave'), dpr = window.devicePixelRatio||1, w = Math.max(1,Math.round(cv.clientWidth*dpr)), h = Math.round(84*dpr);
  cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.clearRect(0,0,w,h);
  const M = song ? song.mono : mono; if(!M) return;
  const D = song ? song.buf.duration : buf.duration, part = song && sec.len && buf !== song.buf;
  const a0 = part ? Math.round((dragStart ?? secStart)/D*w) : 0, a1 = part ? Math.round(((dragStart ?? secStart) + (dragStart != null ? secLenNow() : buf.duration))/D*w) : w;
  const spp = M.length/w, wave = css('--wave');
  for(let x=0;x<w;x++){ let mx=0; const a=Math.floor(x*spp), b=Math.min(M.length,Math.floor((x+1)*spp)); for(let i=a;i<b;i+=4){ const v=Math.abs(M[i]); if(v>mx) mx=v; } const bh=Math.max(1,mx*h*0.9);
    g.globalAlpha = (x >= a0 && x <= a1) ? 1 : 0.28; g.fillStyle = wave; g.fillRect(x,(h-bh)/2,1,bh); }
  g.globalAlpha = 1;
  if(part){ g.strokeStyle = css('--accent') || css('--drop'); g.lineWidth = 2*dpr; g.strokeRect(a0+dpr, dpr, Math.max(2, a1-a0-2*dpr), h-2*dpr); }
  if(dragStart == null) plan.forEach(s=>{ g.fillStyle = css(TCOL[s.type]); g.fillRect(Math.round((secStart + s.start)/D*w),0,Math.max(2,dpr*1.5),h); });
  // where the song's part is playing (or was paused)
  const ph = song && (partSrc || partPos != null) ? partNow() : null;
  if(ph != null && dragStart == null){ const x = Math.round(ph/D*w); g.fillStyle = css('--foreground') || '#fff'; g.fillRect(x - dpr, 0, 2*dpr, h); g.beginPath(); g.arc(x, 4*dpr, 4*dpr, 0, Math.PI*2); g.fill(); }
}
// The sound of any file: the browser's own decoder first (MP3, M4A, WAV, AAC, MP4 ...). Safari cannot decode the sound of a
// QuickTime .MOV (every iPhone video) that way, and decoding a big video whole would need it all in memory: for those,
// mediabunny copies just the sound track, unchanged, into a small .m4a that the browser's decoder accepts (fast, any
// browser); a sound that cannot be copied so is decoded with WebCodecs where the browser has an audio decoder.
// a clip's reactions (cheers, laughs: video-engine reactions.ts) from its own sound; none when it has no sound or this
// browser cannot read it (an iPhone does not decode a very big clip's sound: memory)
async function clipReacts(src){
  try{ if(!src.file) return [];
    const m = await clipMono(src.file);
    return reactionsOf(m.x, m.sr);
  }catch(e){ return []; }
}
// a Reel saved from Instagram: its sound without the card Instagram adds at its end (instaCard.ts)
function noInstaCard(b, m){
  const end = instaCardStart(m, b.sampleRate); if(end === null) return null;
  const n = Math.max(1, Math.floor(end*b.sampleRate)), out = getCtx().createBuffer(b.numberOfChannels, n, b.sampleRate);
  for(let c=0;c<b.numberOfChannels;c++) out.getChannelData(c).set(b.getChannelData(c).subarray(0, n));
  return { buf: out, mono: m.slice(0, n), end };
}
async function decodeAnyAudio(file){
  const c = getCtx(), isVideo = /^video\//.test(file.type) || /\.(mov|mp4|m4v|3gp|webm|mkv)$/i.test(file.name);
  let firstErr = null;
  if(!isVideo || file.size < 60e6){
    try{ return await c.decodeAudioData(await file.arrayBuffer()); }catch(e){ firstErr = e; }
  }
  const mb = await loadMediabunny();
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try{
    const track = await input.getPrimaryAudioTrack();
    if(!track) throw new Error('no sound in this file');
    try{
      const output = new mb.Output({ format: new mb.Mp4OutputFormat(), target: new mb.BufferTarget() });
      const conv = await mb.Conversion.init({ input, output, video: { discard: true }, audio: { forceTranscode: false } });
      if(conv.isValid){ await conv.execute(); return await c.decodeAudioData(output.target.buffer); }
    }catch(e){ console.warn('copying the sound track did not work', e); }
    if(!(await track.canDecode())) throw firstErr || new Error('this sound cannot be read here');
    // decoded here; a decoder that stops giving sound must not hang the page (8 s without output: give up)
    const parts = []; let n = 0, sr = track.sampleRate, ch = track.numberOfChannels;
    const it = new mb.AudioBufferSink(track).buffers();
    for(;;){
      let to; const r = await Promise.race([it.next(), new Promise(res=>{ to = setTimeout(()=>res(null), 8000); })]); clearTimeout(to);
      if(!r){ try{ it.return(); }catch(e){} throw new Error('the audio decoder stopped'); }
      if(r.done) break;
      parts.push(r.value.buffer); n += r.value.buffer.length; sr = r.value.buffer.sampleRate; ch = r.value.buffer.numberOfChannels;
    }
    if(!n) throw new Error('no sound in this file');
    const out = c.createBuffer(ch, n, sr);
    for(let k=0;k<ch;k++){ const d = out.getChannelData(k); let o = 0; for(const p of parts){ d.set(p.getChannelData(Math.min(k, p.numberOfChannels-1)), o); o += p.length; } }
    return out;
  } finally { try{ input.dispose(); }catch(e){} }
}
// A clip's own sound as one mono line ({ x, sr }), read piece by piece: never the whole clip's sound in stereo at once (an
// hour of a big video was 1.4 GB of sound decoded in the page: a phone's tab closed or froze). A long clip is kept at a
// lower rate (a half or a quarter: the line stays under ~160 MB), plenty for its voice, cheers and the mix. A small file,
// or a browser without an audio decoder (an iPhone before iOS 26), is read as before; there a very long one is not read.
const MONO_MAX = 40e6;   // samples
// `most`: the most samples the line may have (a lower rate for a longer clip: a half, a third ... at most an eighth)
async function clipMono(file, most = MONO_MAX){
  const isVideo = /^video\//.test(file.type) || /\.(mov|mp4|m4v|3gp|webm|mkv)$/i.test(file.name);
  const whole = async () => { const b = await decodeAnyAudio(file), m = new Float32Array(b.length);
    for(let c=0;c<b.numberOfChannels;c++){ const d = b.getChannelData(c); for(let i=0;i<m.length;i++) m[i] += d[i]/b.numberOfChannels; }
    return { x: m, sr: b.sampleRate }; };
  if(!isVideo || file.size < 60e6) return whole();
  const mb = await loadMediabunny(), input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try{
    const track = await input.getPrimaryAudioTrack();
    if(!track) throw new Error('no sound in this file');
    const dur = await input.computeDuration().catch(() => 0);
    if(!(await track.canDecode().catch(() => false))){
      if(dur > 8*60) throw new Error('this long sound cannot be read on this device');
      return whole();
    }
    const sr0 = track.sampleRate || 48000, k = Math.min(8, Math.max(1, Math.ceil(dur*sr0 / most)));
    // the line made once at its size (pieces gathered and joined at the end held it twice: a 300 MB peak for a long clip)
    let x = new Float32Array(Math.max(1024, Math.ceil(dur*sr0/k) + 4096)), n = 0, carry = 0, acc = 0, sr = sr0;
    const it = new mb.AudioBufferSink(track).buffers();
    for(;;){
      let to; const r = await Promise.race([it.next(), new Promise(res=>{ to = setTimeout(()=>res(null), 8000); })]); clearTimeout(to);
      if(!r){ try{ it.return(); }catch(e){} throw new Error('the audio decoder stopped'); }
      if(r.done) break;
      const b = r.value.buffer, ch = b.numberOfChannels, len = b.length, chans = []; sr = b.sampleRate / k;
      for(let c=0;c<ch;c++) chans.push(b.getChannelData(c));
      if(n + Math.ceil((len + carry) / k) + 1 > x.length){ const y = new Float32Array(Math.ceil(x.length * 1.25) + len); y.set(x.subarray(0, n)); x = y; }   // longer than its header said
      for(let i=0;i<len;i++){ let v = 0; for(let c=0;c<ch;c++) v += chans[c][i]; acc += v/ch;
        if(++carry === k){ x[n++] = acc/k; acc = 0; carry = 0; } }
      { const b = breatheSoon(); if(b) await b; }
    }
    if(!n) throw new Error('no sound in this file');
    return { x: n === x.length ? x : x.subarray(0, n), sr };
  } finally { try{ input.dispose(); }catch(e){} }
}
// Choose song shows a spinner while the song is read and its beats found (a long song or a video takes seconds; the
// Create flow hides the status line on phones, so the button itself says it is working)
function songBusy(on){ const b = $('mpick'); b.classList.toggle('busy', on); b.setAttribute('aria-busy', String(on)); b.disabled = on;
  b.querySelector('span').textContent = on ? 'Reading the song…' : 'Add your song'; $('rlist').classList.toggle('busy', on); }
let lastSong = null, songCancelled = false, clipsStopped = false;   // what the popup's Cancel stopped: Next offers it again
// the song could not be used (boards Desk-2 / Phone-1): said in a popup, with a way to pick another
function songAgain(file, why, secs = 0){
  const vid = /^video\//.test(file.type || '') || /\.(mov|mp4|m4v|webm)$/i.test(file.name || '');
  // the Reel being matched had no song: Match a Reel's own screens say so and ask for a song (no popup over them)
  if(vid && why !== 'short' && refProfile && !refProfile.learned && refProfile.name === file.name && root.classList.contains('bnew')) return;
  const o = why === 'short'
    ? { title: 'This song is too short', text: 'It is ' + Math.max(1, Math.round(secs)) + ' s long. A Beat Reel needs a song of at least 10 s.', ok: 'Choose another song' }
    : vid ? { title: 'This video has no sound', text: 'Pick a video with music in it, or add a song file.', ok: 'Choose another video' }
    : { title: "We couldn't read this song", text: 'The file may be broken or not a song. Try another MP3, M4A or WAV file.', ok: 'Choose another song' };
  void askCredits({ ...o, bal: null, no: 'Close' }).then(v => { if(v) $('mfile').click(); });
}
async function loadMusic(file, cached = null){
  remakeOk(); wipKeep(file); wipNote({ song: fileFp(file) }); lastSong = file; songCancelled = false;
  const name = file.name, token = ++musicToken;   // a newer song wins over anything still running for an older one
  const songT0 = performance.now(); rlog('song', 'Song added: ' + name, { name, type: file.type, mb: mb2(file.size), fromBefore: !!cached });
  stopAll(); songBusy(true);
  $('s1st').textContent = 'Analysing the song… (you can keep using the page)'; $('mname').textContent = name; $('s1').classList.remove('done');
  const quiet = manual && name === MANUAL_SOUND;   // Manual edit's empty sound: no "Adding your song" for it
  if(!quiet) tasks.start('song', 'music', 'Adding your song', 'Reading the sound of ' + name.replace(/\.[^.]+$/, ''));
  let whole;
  try{ whole = await decodeAnyAudio(file); }
  catch(e){ if(token !== musicToken) return; songBusy(false); console.warn('song not readable', e); rlog('song', 'Song could not be read: ' + String(e && e.message || e), { name }, 'error'); tasks.clear('song'); $('s1st').textContent = 'Could not read the sound of this file. Use MP3, M4A, WAV or a video with sound. (Songs in the Apple Music app are protected and cannot be opened by websites.)'; songAgain(file, 'unread'); return; }
  // a song under 10 s (boards Desk-2 / Phone-1): too short to cut a Beat Reel on
  if(kind !== 'talk' && whole.duration < 10 && !restoring && !keepSaved && !quiet){ songBusy(false); tasks.clear('song'); rlog('song', 'Song too short: ' + whole.duration.toFixed(1) + ' s', { name }, 'warn'); $('s1st').textContent = 'This song is too short.'; songAgain(file, 'short', whole.duration); return; }
  if(token !== musicToken) return;
  // A plain average can cancel the kick/snare almost completely when a stereo file has
  // one channel polarity-inverted (common in phone/edited audio). Pick the strongest
  // channel as the reference, align only clearly anti-correlated channels, then mix.
  let m = new Float32Array(whole.length);
  let phaseAlignedChannels = 0;
  {
    const ch = whole.numberOfChannels, channels = Array.from({ length: ch }, (_, c) => whole.getChannelData(c));
    if(ch === 1) m.set(channels[0]);
    else {
      let ref = 0, refEnergy = -1;
      for(let c=0;c<ch;c++){
        let e=0; const d=channels[c], stride=Math.max(1,Math.floor(d.length/12000));
        for(let i=0;i<d.length;i+=stride) e += d[i]*d[i];
        if(e>refEnergy){ refEnergy=e; ref=c; }
      }
      const base=channels[ref], stride=Math.max(1,Math.floor(base.length/12000));
      const signs = channels.map((d,c)=>{
        if(c===ref) return 1;
        let dot=0, aa=0, bb=0;
        for(let i=0;i<base.length;i+=stride){ dot+=base[i]*d[i]; aa+=base[i]*base[i]; bb+=d[i]*d[i]; }
        const corr=dot/Math.sqrt(Math.max(1e-20,aa*bb));
        if(corr < -0.6) phaseAlignedChannels++;
        return corr < -0.6 ? -1 : 1;
      });
      const scale=1/ch;
      for(let c=0;c<ch;c++){
        const d=channels[c], sign=signs[c];
        for(let i=0;i<m.length;i++) m[i] += sign*d[i]*scale;
      }
    }
  }
  { const cut = noInstaCard(whole, m); if(cut){ whole = cut.buf; m = cut.mono;
    if(cached && cached.r && (cached.r.beats || []).some(b => b > cut.end)) cached = null; } }   // beats kept from before the card was cut off: found again
  song = { buf: whole, mono: m, r: null, name, file, key: name + '|' + whole.duration.toFixed(2), partR: (cached && cached.parts) || {} };
  buf = whole; mono = m; secStart = 0; capWords = null; capLines = null; capAll = null;
  drawMusic();
  let r = cached && cached.r && cached.r.downbeats ? cached.r : null;   // kept before bars were found: read again
  if(!quiet) tasks.update('song', null, r ? 'Using the beats found before' : 'Finding the beats, drops and breaks');
  if(!r){
    try{ r = await analyseInWorker(m, whole.sampleRate); }
    catch(err){ console.warn('song analysis worker unavailable, analysing on the page', err); await new Promise(rr=>setTimeout(rr,30)); r = songAnalysis(m, whole.sampleRate); }
  }
  if(token !== musicToken) return;   // another song was chosen meanwhile
  song.r = r; song.source = r.beatSource || 'own';
  rlog('beats', 'Song analysed · ' + (60/r.period).toFixed(1) + ' BPM · ' + (r.beats || []).length + ' beats · ' + (r.cuts || []).length + ' cut points', {
    seconds: +whole.duration.toFixed(2), sampleRate: whole.sampleRate, channels: whole.numberOfChannels, phaseAlignedChannels, bpm: +(60/r.period).toFixed(2), beatSource: r.beatSource || 'own', reused: r === (cached && cached.r),
    beatIntervalsMs: (r.beats || []).slice(1).map((b, i) => +((b - r.beats[i]) * 1000).toFixed(1)),
    beatAccents: r.beatAccents || [], drumHits: r.drumHits || [],
    downbeats: (r.downbeats || []).length, beatJudge: r.beatJudge || null, parts: r.parts || [], beats: (r.beats || []).map(b => +b.toFixed(3)), cuts: (r.cuts || []).slice(0, 120).map((c, i) => ({ t: +c.toFixed(3), type: r.cutType && r.cutType[i], fx: r.cutFx && r.cutFx[i] })) }, 'info', performance.now() - songT0);
  // a new song in the editor (boards Desk-11 / Phone-7): the cuts move onto its beats, or the shots keep their lengths
  // Manual edit: a song added plays under the clips, as long as they are (its best part); the clips are not cut on it
  if(manual && !quiet && !restoring && !keepSaved){ sec.len = Math.max(1, Math.round(Math.min(MANUAL_MAX, sources.reduce((a, s) => a + (s.removed ? 0 : s.dur || 0), 0)))); sec.auto = true; keepCutsOnce = true; }
  if(edit.length && root.classList.contains('made') && !root.classList.contains('fopen') && !keepSaved && !restoring && kind !== 'talk' && location.pathname !== '/engine' && !manual)
    keepCutsOnce = !(await confirmAction({ title: 'Cut your shots on the new beats?', body: 'Shubix can move every cut onto the beats of the new song. Your text, photos and sounds stay.', ok: 'Cut on the new beats', cancel: 'Keep my cuts' }));
  if(token !== musicToken) return;
  await useSection(token);
  if(token !== musicToken) return;
  songBusy(false); $('s1st').textContent = 'Ready'; $('s1').classList.add('done'); $('s2').classList.remove('locked'); $('lenrow').hidden = kind === 'talk';
  tasks.done('song', 'Song ready' + (sources.length ? '' : ' · now add your clips'));
  if(cached && cached.aiDone && r === cached.r){ $('s1st').textContent = 'Ready · beats as checked before'; rememberSong(file, r, true); }
  // a saved Reel opened again with its own edit (Back from Pricing, My Reels): its cuts are set, no beat check over it.
  // The check's tracker took ~90 s to start, its popup over the editor all that time, and it then moved the saved cuts
  // to its beats (2026-11-28). A new Reel made from this song checks them.
  else if(keepSaved){ rememberSong(file, r, false); beatsLater = token; }
  else { rememberSong(file, r, false); checkBeatsWithAi(token); }
  if(capsOn) loadCaptions();
}

/* ---- how much of the song: the whole song, or a part of 15 s / 30 s / 1 min / any length ----
 * The whole song is analysed once (its beats are judged on all of its music); a part is cut out of it on whole beats,
 * so the cut lands on the grid of the whole song. "Best part" picks the part itself: full and loud, the drop early (a
 * hook in the first seconds), no quiet start; dragging on the waveform picks it by hand (snapped to the nearest beat). */
let song = null, sec = { len: 0, auto: true, start: 0 }, secStart = 0, dragStart = null, secBusy = 0, partSrc = null, partFrom = 0, partT0 = 0, partPos = null, partRaf = 0;   // part*: the song's part heard on the waveform (playPart)
const secLenNow = () => partBeats(sec.len).len;
// whole beats nearest to the length asked (never longer by more than a few hundredths), whole bars when that costs at
// most one beat; no steady beat: the length as asked
function partBeats(L){
  const r = song && song.r, p = r && r.period;
  if(!p || !r.beats || r.beats.length < 8) return { n: 0, len: L };
  let n = Math.floor((L + 0.05)/p); if(n % 4 && (n - n % 4) >= 4 && (n % 4) <= 1) n -= n % 4;
  return { n: Math.max(4, n), len: Math.max(4, n)*p };
}
function bestPart(L){
  const r = song.r, D = song.buf.duration, bt = r.beats || [], hs = r.hopSec, E = r.rmsF;
  if(D <= L + 0.5) return 0;
  const starts = bt.length >= 8 ? bt.filter(t => t + L <= D - 0.05) : Array.from({length: Math.floor((D-L)/0.5)+1}, (_,i)=>i*0.5);
  if(!starts.length) return 0;
  const eAt = (a, b) => { const fa = Math.max(0, Math.floor(a/hs)), fb = Math.min(E.length, Math.ceil(b/hs)); let s2 = 0; for(let f=fa; f<fb; f++) s2 += E[f]; return s2/Math.max(1, fb-fa); };
  let eMax = 1e-9; const ew = starts.map(t => { const v = eAt(t, t+L); if(v > eMax) eMax = v; return v; });
  const pt = partsOfSong(), byParts = pt && pt.length;
  const drops = byParts ? pt.filter(x => x.ty === 'drop').map(x => x.t) : (r.cuts || []).filter((c,k)=>r.cutType[k] === 'drop'),
    brk = byParts ? pt.filter(x => x.ty === 'break').map(x => x.t) : (r.cuts || []).filter((c,k)=>r.cutType[k] === 'break');
  // how hard each beat hits (a bar's first beat usually hits hardest): a part starts best on a strong one
  const hit = t => eAt(t, t + 0.12), hMax = Math.max(1e-9, ...starts.map(hit));
  let best = 0, bs = -Infinity;
  starts.forEach((t, i) => {
    const full = ew[i]/eMax, head = eAt(t, t + Math.min(2, L*0.15));
    let sc = full;
    // a drop on the part's first beat counts (it is found a few ms before or after its beat)
    if(drops.some(d => d >= t - 0.12 && d <= t + 0.4*L)) sc += 0.35; else if(drops.some(d => d > t + 0.4*L && d < t + L)) sc += 0.12;
    if(head < 0.55*ew[i]) sc -= 0.3;                                   // quiet start: no hook
    if(brk.some(b => b > t && b < t + 0.25*L)) sc -= 0.15;              // a break right away
    sc += 0.12*hit(t)/hMax - 0.04*t/D;                                  // a strong first beat; the first chorus over a later one
    if(sc > bs){ bs = sc; best = t; }
  });
  return best;
}
function snapToBeat(t){ const bt = song.r.beats || []; if(bt.length < 8) return Math.max(0, t); let b = bt[0]; for(const x of bt) if(Math.abs(x - t) < Math.abs(b - t)) b = x; return b; }
/* ---- the song's parts, the way an editor hears them: intro, build-up, DROP, break ----
 * Loudness and low end (kick + bass) per beat; a part starts where both change for good (8 beats before vs after),
 * placed on the exact beat and on the bar line. A rise into one of the loudest parts is a drop, a fall is a break.
 * The edit's drops and breaks come only from here, so every Reel cuts where the song changes and nowhere else. */
function songParts(mono, sr, beats){
  if(!beats || beats.length < 16) return [];
  let n = beats.length; const dur = mono.length/sr;
  // Preserve the tracker's local beat spacing. A single song-wide average drifts away from the
  // real grid when tempo changes; only extrapolate the untracked intro/outro from nearby beats.
  const median = xs => { const a=xs.filter(x=>x>0).sort((x,y)=>x-y); return a.length ? a[a.length>>1] : 0.5; };
  const startPeriod = median(beats.slice(1, Math.min(beats.length, 6)).map((t,i)=>t-beats[i]));
  const endPeriod = median(beats.slice(-5).slice(1).map((t,i)=>t-beats[beats.length-5+i]));
  const g = beats.slice();
  if(startPeriod>0) for(let t=g[0]-startPeriod; t>=0; t-=startPeriod) g.unshift(t);
  if(endPeriod>0) for(let t=g[g.length-1]+endPeriod; t<dur-endPeriod; t+=endPeriod) g.push(t);
  beats = g; n = g.length;
  const p = median(beats.slice(1).map((t,i)=>t-beats[i]));
  // per beat: loudness and low end (kick + bass), in dB
  let lp = 0; const a = Math.exp(-2*Math.PI*150/sr), low = new Float32Array(mono.length);
  for(let i=0;i<mono.length;i++){ lp = (1-a)*mono[i] + a*lp; low[i] = lp; }
  const db = (arr, t0, t1) => { const i0 = Math.max(0, Math.round(t0*sr)), i1 = Math.min(arr.length, Math.round(t1*sr)); let s = 0; for(let i=i0;i<i1;i+=2) s += arr[i]*arr[i]; return 10*Math.log10(s/Math.max(1,(i1-i0)/2) + 1e-9); };
  const F = beats.map((b,k) => { const e = k+1<n ? beats[k+1] : b+p; return [db(mono,b,e), db(low,b,e)]; });
  const W = 8, nov = beats.map((_,k) => { if(k < 4 || k > n-4) return 0; const w = Math.min(W, k, n-k);
    let d = 0; for(const j of [0,1]){ let A=0,B=0; for(let q=1;q<=w;q++){ A += F[k-q][j]; B += F[k+q-1][j]; } d += (B-A)/w; } return d/2; });
  // boundaries: strongest changes, at least 8 beats apart
  const cand = nov.map((v,k)=>({k, v})).filter(c => c.v >= 3 || c.v <= -3.5).sort((x,y)=>Math.abs(y.v)-Math.abs(x.v)), keep = [];
  cand.forEach(c => { if(keep.every(o => Math.abs(o.k-c.k) >= 8)) keep.push(c); });
  // a short song (a Reel's audio, under 40 s): 8 beats either side is much of it, and a few bars of bass coming in or going
  // (most of a Reel song's change: its loudness is mastered flat) were averaged away, so its strongest moment had no cut
  // (QA 2026-11-18: bass in at 7.3 s, out at 11.5 s, one soft shot over both). Here the low end alone, about 1.3 s either
  // side, a change of 2.5 dB or more. Changes at an even spacing are the song's loop (tabla, a dhol pattern), not its
  // parts; else the strongest, 2 s apart at least, one for every 4 s of song at most. A change the other way (bass back after
  // a short break, gone after a short drop) may come sooner: about 0.9 s (QA 2026-11-19: bass out at 11.5 s, back at 12.5 s;
  // the return, the moment ChatGPT and an editor cut on, was dropped for being near the break).
  if(dur < 40){
    const Wb = Math.max(4, Math.min(8, Math.round(1.3/p))), bc = [];
    for(let k=Wb; k<=n-Wb; k++){ let A=0,B=0; for(let q=1;q<=Wb;q++){ A += F[k-q][1]; B += F[k+q-1][1]; } const d = (B-A)/Wb;
      if(Math.abs(d) >= 2.5) bc.push({ k, v: Math.sign(d)*(3.5 + Math.abs(d) - 2.5) }); }
    bc.sort((x,y)=>Math.abs(y.v)-Math.abs(x.v)); const bk = [];
    const away = (o, c) => Math.sign(o.v) !== Math.sign(c.v);   // a change the other way
    bc.forEach(c => { if(bk.every(o => Math.abs(o.k-c.k) >= (away(o, c) ? Math.max(2, Math.round(0.9/p)) : Wb))) bk.push(c); });
    const ts = bk.map(c => beats[c.k]).sort((x,y)=>x-y), gaps = ts.slice(1).map((t,i)=>t-ts[i]);
    const gm = gaps.reduce((s,x)=>s+x,0)/Math.max(1,gaps.length), gsd = Math.sqrt(gaps.reduce((s,x)=>s+(x-gm)*(x-gm),0)/Math.max(1,gaps.length));
    if(!(ts.length >= 3 && gsd/Math.max(1e-9,gm) < 0.25)){ let added = 0;
      for(const c of bk){ if(added >= Math.max(1, Math.floor(dur/4))) break;
        if(keep.every(o => Math.abs(beats[o.k]-beats[c.k]) >= (away(o, c) ? 0.9 : 2))){ c.bass = true; keep.push(c); added++; } } }
  }
  // the exact beat: where the sound changes most from one beat to the next (same direction), near the coarse change
  const step = (k, w) => { let A=0,B=0; for(let q=1;q<=w;q++){ A += F[k-q][0]+F[k-q][1]; B += F[k+q-1][0]+F[k+q-1][1]; } return (B-A)/(2*w); };
  // (a change of the bass alone, from the short-song rule: the beat where the low end itself steps most and stays (two beats
  // before against two after, so bass on one beat and off the next is no change); it is on its beat
  // already and is not moved onto a bar line: QA 2026-11-19, the bass goes at 11.52 s and is back at 12.51 s, both one beat
  // off this song's bar lines, and moved onto them they were a beat early)
  keep.forEach(c => { let bk = c.k, bv = 0; for(let k=Math.max(2,c.k-3); k<=Math.min(n-2,c.k+3); k++){ const v = (c.bass ? (F[k][1] + F[Math.min(n-1,k+1)][1] - F[k-1][1] - F[k-2][1])/2 : step(k, 2))*Math.sign(c.v); if(v > bv){ bv = v; bk = k; } } c.k = bk; });
  // bars: the phase most changes agree on; a change one beat off a bar line moves onto it
  const ph = [0,1,2,3].map(r => keep.reduce((s,c)=>s + (c.k%4===r && !c.bass ? Math.abs(c.v) : 0), 0)), P = ph.indexOf(Math.max(...ph));
  // (only where the bar line's own change is nearly as strong: a change clearly a beat off the bar stays on its beat; the bass
  // back one beat after a bar line was put a beat early, before the bass: 2026-11-19)
  keep.forEach(c => { if(c.bass) return; const o = ((c.k - P)%4+4)%4, to = o === 1 ? c.k - 1 : o === 3 ? c.k + 1 : c.k;
    if(to !== c.k && to >= 2 && to <= n-2 && step(to, 2)*Math.sign(c.v) >= 0.8*step(c.k, 2)*Math.sign(c.v)) c.k = to; });
  for(let i=keep.length-1;i>=0;i--) if(beats[n-1] - beats[Math.min(n-1,keep[i].k)] < 4*p || keep[i].k >= n) keep.splice(i,1);
  keep.sort((x,y)=>x.k-y.k);
  const all = F.map(f=>f[0]).sort((x,y)=>x-y), hi = all[Math.floor(all.length*0.55)];
  const segE = (k0,k1) => { const v = F.slice(k0, Math.max(k0+1,k1)).map(f=>f[0]).sort((x,y)=>x-y); return v[v.length>>1]; };   // median: a silent tail does not count
  return keep.map((c,i) => { const nx = i+1<keep.length ? keep[i+1].k : n; const e = segE(c.k, nx);
    return { t: beats[c.k], ty: c.v > 0 && e >= hi ? 'drop' : c.v < 0 ? 'break' : 'up', v: +c.v.toFixed(1) }; });
}
// the analysis' cuts, put on the beat grid and on the song's parts (st, L: the part of the song in use)
function applyParts(r, parts, st, L){
  const p = r.period, bt = r.beats || [];
  if(!p || !r.cuts) return r;
  const cuts = r.cuts.slice(), ty = r.cutType.slice(), fx = r.cutFx.slice();
  // the grid: beats, carried on before the first and after the last one (a quiet intro still has a pulse)
  const grid = [];
  if(bt.length >= 8){ for(let t=bt[0]-p; t>-0.05; t-=p) grid.unshift(t); grid.push(...bt); for(let t=bt[bt.length-1]+p; t<L; t+=p) grid.push(t); }
  const near = (t, step) => { let b = null, bd = Infinity; for(const g of grid) for(let q=0; q<1; q+=step){ const c = g + q*p, d = Math.abs(c - t); if(d < bd){ bd = d; b = c; } } return [b, bd]; };
  const rel = (parts || []).map(x => ({ t: Math.max(0, x.t - st), ty: x.ty })).filter(x => x.t >= 0 && x.t < L - 0.5 && (x.t > 0 || x.ty === 'drop'));
  // on the beat; half beats only in a build-up (its roll speeds up)
  const inBuild = t => { let ty = ''; for(const x of rel){ if(x.t <= t + 0.02) ty = x.ty; else break; } return ty === 'up'; };
  if(grid.length) for(let i=0;i<cuts.length;i++){ if(cuts[i] < 0.05) continue;
    const [b1, d1] = near(cuts[i], 1), [b2] = near(cuts[i], 0.5);
    cuts[i] = d1 <= 0.1 || !inBuild(cuts[i]) ? b1 : b2; }
  const FX = { drop: 'Best shot · flash + zoom-in', break: 'Slow-mo / freeze / text' };
  rel.forEach(x => {
    let j = -1, bd = 0.25; cuts.forEach((c,k) => { const d = Math.abs(c - x.t); if(d < bd){ bd = d; j = k; } });
    const T = x.ty === 'drop' || x.ty === 'break' ? x.ty : (j >= 0 && ty[j] !== 'drop' && ty[j] !== 'break' ? ty[j] : 'cut');
    if(j >= 0){ cuts[j] = x.t; ty[j] = T; fx[j] = FX[T] || fx[j]; }
    else { let k = cuts.findIndex(c => c > x.t); if(k < 0) k = cuts.length; cuts.splice(k, 0, x.t); ty.splice(k, 0, T); fx.splice(k, 0, FX[T] || 'Hard cut'); }
  });
  const isPart = t => rel.some(q => Math.abs(q.t - t) < 0.01);
  // a drop or break anywhere else is only a hit / a cut; a cut right after a part's start goes (the part's shot plays)
  const out = { c: [], t: [], f: [] }, ord = cuts.map((c,k) => k).sort((x,y) => cuts[x] - cuts[y]);
  ord.forEach(k => { const c = cuts[k]; let T = ty[k], F = fx[k];
    if(parts && parts.length && (T === 'drop' || T === 'break') && !isPart(c)){ T = T === 'drop' ? 'hit' : 'cut'; F = T === 'hit' ? 'Zoom punch' : 'Hard cut'; }
    const n = out.c.length - 1;
    if(n >= 0 && c - out.c[n] < 0.3){ if(isPart(c) && !isPart(out.c[n])){ out.c[n] = c; out.t[n] = T; out.f[n] = F; }
      else if(!isPart(out.c[n]) && out.t[n] === 'cut' && T !== 'cut'){ out.t[n] = T; out.f[n] = F; } return; }
    out.c.push(c); out.t.push(T); out.f.push(F); });
  return { ...r, cuts: out.c, cutType: out.t, cutFx: out.f, parts: rel };
}
// which part of the song a moment (in the Reel's time) is in: intro, up (build), drop, break
let songPartsRel = [];
function partAt(t){ let ty = 'intro'; for(const x of songPartsRel){ if(x.t <= t + 0.02) ty = x.ty; else break; } return ty; }
const isPartStart = t => songPartsRel.some(x => Math.abs(x.t - t) < 0.08);
function gridOf(dur){ const g = []; if(beats.length < 8 || !period) return beats.slice();
  for(let t=beats[0]-period; t>0.05; t-=period) g.unshift(t); g.push(...beats); for(let t=beats[beats.length-1]+period; t<dur-0.05; t+=period) g.push(t); return g; }
// the last shot is a whole one (a cut just before the end looks like a mistake)
// a cut wherever a part of the song starts (the AI's pace keeps drops and breaks; a build-up's start too)
function withPartCuts(p){
  songPartsRel.forEach(x => { const t = x.t - 1/30; if(t < 0.3) return;
    if(p.some(s => Math.abs(s.start - t) < 0.1)) return;
    const k = p.findIndex(s => s.start < t && s.end > t); if(k < 0) return;
    const s = p[k], T = x.ty === 'drop' || x.ty === 'break' ? x.ty : 'cut';
    p.splice(k + 1, 0, { ...s, start: t, type: T, fx: T === 'drop' ? 'Best shot · flash + zoom-in' : T === 'break' ? 'Slow-mo / freeze / text' : 'Hard cut' }); s.end = t; });
  return p;
}
function endWell(p){ while(p.length > 1 && p[p.length-1].end - p[p.length-1].start < 1){ const l = p.pop(); p[p.length-1].end = l.end; } return p; }
function partsOfSong(){
  if(song && song.r && song.partsOf !== song.r){ try{ song.parts = songParts(song.mono, song.buf.sampleRate, song.r.beats); }catch(e){ console.warn('song parts', e); song.parts = []; }
    song.partsOf = song.r; }
  return song ? song.parts : [];
}
async function useSection(token = musicToken){
  if(!song || !song.r) return;
  footCheckSoon();   // the Reel's length may change (another song, length, part): enough clips?
  if(kind === 'talk'){ drawMusic(); if(sources.length && !recording && !(talk && talk.songKey === song.key)) buildTalk(); return; }
  const run = ++secBusy, W = song.buf, D = W.duration, sr = W.sampleRate;
  let r;
  const parts = partsOfSong();
  // copying a Reel on its own song (found in it: refAlign): the part the Reel used, as long as the Reel (the whole song
  // too, unless a length was chosen), so each cut is at its own moment
  const ra = sec.auto && mode === 'copy' ? refAlign() : null, refL = ra && refProfile.dur ? Math.min(D, refProfile.dur) : 0;
  const wantL = sec.len || (ra && refL >= 4 && refL < D - 1 ? refL : 0);
  if(!wantL || wantL >= D - 0.3){
    buf = W; mono = song.mono; secStart = 0; r = applyParts(song.r, parts, 0, D);
  } else {
    const pb = partBeats(wantL), L = Math.min(ra && !sec.len ? wantL : pb.len, D);
    let st = ra ? ra.at : sec.auto ? bestPart(L) : snapToBeat(sec.start);
    st = Math.max(0, Math.min(st, D - L)); sec.start = st;
    const a = Math.round(st*sr), n = Math.min(W.length - a, Math.round(L*sr));
    const part = getCtx().createBuffer(W.numberOfChannels, n, sr), fi = Math.round(0.006*sr), fo = Math.round(Math.min(0.35, L*0.05)*sr);
    for(let c=0;c<W.numberOfChannels;c++){ const d = part.getChannelData(c); d.set(W.getChannelData(c).subarray(a, a+n));
      for(let i=0;i<fi;i++) d[i] *= i/fi; for(let i=0;i<fo;i++) d[n-1-i] *= i/fo; }   // no click in, a short fade out
    const m = song.mono.slice(a, a+n);
    const given = (song.r.beats || []).filter(t => t >= st - 0.01 && t < st + L - 0.02).map(t => Math.max(0, t - st));
    const opts = given.length >= 4 ? { forceBeats: given, forceSource: song.source, forceDownbeats: (song.r.downbeats || []).filter(t => t >= st - 0.01 && t < st + L - 0.02).map(t => Math.max(0, t - st)) } : {};
    // the part's reading is kept with the song on this phone (its start, length and the whole song's beats are the key):
    // opening a saved Reel read it again each time, 6 s and more (2026-12-12)
    const pk = st.toFixed(3) + '|' + n + '|' + (song.r.beats || []).length + ':' + (+song.r.period || 0).toFixed(4) + '|' + songAnaVer();
    const kept = song.partR && song.partR[pk];
    if(kept){ try{ r = structuredClone(kept); }catch(e){ r = null; } }
    if(!r){
      try{ r = await analyseInWorker(m, sr, opts); }catch(err){ r = songAnalysis(m, sr, opts); }
      if(run === secBusy && token === musicToken){ try{ song.partR = { ...(song.partR || {}), [pk]: structuredClone(r) }; void keepSongParts(song); }catch(e){} }
    }
    if(run !== secBusy || token !== musicToken) return;
    // drops and breaks are judged on the whole song (a drop needs what came before it, which the part may not have; a
    // part's own edges look like breaks): each cut of the part takes the kind of the whole song's cut at the same
    // moment; one the whole song does not have is a plain cut; a part that starts on a drop starts with one
    { const W2 = (song.r.cuts || []).map((c,k)=>({ t: c - st, ty: song.r.cutType[k], fx: song.r.cutFx[k] })).filter(c => c.t > -0.15 && c.t < L + 0.15);
      const near = t => { let b = null, bd = 0.12; for(const c of W2){ const d = Math.abs(c.t - t); if(d < bd){ bd = d; b = c; } } return b; };
      r = { ...r, cuts: r.cuts.slice(), cutType: r.cutType.slice(), cutFx: r.cutFx.slice() };
      r.cuts.forEach((t,k)=>{ const w = near(t);
        if(w){ r.cutType[k] = w.ty; r.cutFx[k] = w.fx; }
        else if(r.cutType[k] === 'drop' || r.cutType[k] === 'break'){ r.cutType[k] = 'cut'; r.cutFx[k] = 'Hard cut'; } });
      const d0 = W2.find(c => c.ty === 'drop' && Math.abs(c.t) < 0.12);
      if(d0 && !(r.cuts.length && r.cuts[0] < 0.12)){ r.cuts.unshift(0); r.cutType.unshift('drop'); r.cutFx.unshift(d0.fx); } }
    r = applyParts(r, parts, st, L);
    buf = part; mono = m; secStart = st;
  }
  musicKey = song.key + (secStart || buf !== W ? '@' + secStart.toFixed(2) + '+' + buf.duration.toFixed(2) : '');
  applyAnalysis(r);
  { let s=0,n=0; for(let i=0;i<mono.length;i+=64){ const v=mono[i]; if(Math.abs(v)>0.003){ s+=v*v; n++; } }
    const rms = 10*Math.log10(s/Math.max(1,n)+1e-12); normGain = Math.pow(10, Math.max(-6, Math.min(9, -14 - rms))/20); }
  $('mdur').textContent = fmt(buf.duration) + (buf !== W ? ' of ' + fmt(D) : '');
  $('sinfo').textContent = sec.len && buf === W ? 'the song is ' + fmt(D).replace(/\.\d+$/,'') + ' long: all of it is used' : buf !== W ? fmt(secStart).replace(/\.\d+$/,'') + ' – ' + fmt(secStart + buf.duration).replace(/\.\d+$/,'') + (sec.auto ? ' · best part' : ' · your pick') : '';
  pos = 0; baseBuf = buf; baseNorm = normGain; if(vo) applyVo();
  if(capsOn){ if(capAll && (secStart < capAll.from || secStart + buf.duration > capAll.from + 180)) loadCaptions(); else shiftCaptions(); }
  if(sources.length && !recording){ if(keepCutsOnce) keepCutsOnce = false; else makeEdit(); }
}
// resolves once the song's part is cut and the Reel made again at this length
function setLen(L){
  remakeOk();
  if(recording) return Promise.resolve();
  sec.len = L; sec.auto = true;
  [...$('slen').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.l === (L === 0 ? '0' : [15,30,60].includes(L) ? String(L) : 'c'))));
  $('slencw').hidden = $('slen').querySelector('[data-l="c"]').getAttribute('aria-pressed') !== 'true';
  $('sauto').hidden = !L; $('lenhint').hidden = !L; $('mwave').classList.toggle('drag', !!L);
  if(playing) stopAll();
  return useSection();
}
$('slen').addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return;
  setLen(b.dataset.l === 'c' ? Math.max(5, Math.min(180, +$('slenc').value || 45)) : +b.dataset.l); }, SIG);
$('slenc').addEventListener('change', () => setLen(Math.max(5, Math.min(180, +$('slenc').value || 45))), SIG);
$('sauto').addEventListener('click', () => { remakeOk(); sec.auto = true; if(playing) stopAll(); useSection(); }, SIG);
// the song's part, heard on the waveform: let go of the part and it plays from its start; a tap pauses it and a tap
// plays it again from there; a line on the waveform shows where it is. It stops when the Reel plays.
function partNow(){ return partSrc ? partFrom + (getCtx().currentTime - partT0) : partPos; }
function stopPart(keep){
  if(partSrc){ const s = partSrc, at = partNow(); partSrc = null; try{ s.stop(); }catch(e){} partPos = keep ? at : null; }
  else if(!keep) partPos = null;
  cancelAnimationFrame(partRaf); if(song) drawMusic();
}
function playPart(from, base){
  if(!song || !song.buf) return; stopPart();
  const D = song.buf.duration, a = base ?? secStart, end = Math.min(D, a + (sec.len ? secLenNow() : D - a));
  let st = from ?? a; if(st < a || st >= end - 0.15) st = a;
  const len = end - st; if(len < 0.2) return;
  const c = getCtx(); if(c.state === 'suspended') c.resume();
  const s = c.createBufferSource(), g = c.createGain(), t = c.currentTime + 0.02;
  s.buffer = song.buf; s.connect(g); g.connect(c.destination);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + 0.06); g.gain.setValueAtTime(1, Math.max(t + 0.06, t + len - 0.3)); g.gain.linearRampToValueAtTime(0, t + len);
  s.onended = () => { if(partSrc !== s) return; partSrc = null; partPos = null; cancelAnimationFrame(partRaf); drawMusic(); };
  s.start(t, st, len); partSrc = s; partFrom = st; partT0 = t; partPos = null;
  const tick = () => { if(partSrc !== s) return; drawMusic(); partRaf = requestAnimationFrame(tick); };
  partRaf = requestAnimationFrame(tick);
}
// drag on the waveform: the part follows the finger, and is cut (and heard) when let go
{ const cv = $('mwave'); let grab = 0, downX = 0, moved = false, down = false, wasPlaying = false;
  const tAt = ev => { const rc = cv.getBoundingClientRect(); return (ev.clientX - rc.left)/Math.max(1, rc.width)*song.buf.duration; };
  cv.addEventListener('pointerdown', ev => { if(!song || !song.r || recording) return;
    down = true; moved = false; downX = ev.clientX; wasPlaying = !!partSrc;
    if(sec.len){ const t = tAt(ev), L = secLenNow(); grab = (t >= secStart && t <= secStart + L) ? t - secStart : L/2; }
    cv.setPointerCapture(ev.pointerId); ev.preventDefault(); }, SIG);
  cv.addEventListener('pointermove', ev => { if(!down || !sec.len) return;
    if(!moved && Math.abs(ev.clientX - downX) < 6) return;   // a tap, not a drag (yet)
    if(!moved){ moved = true; stopPart(); if(playing) stopAll(); }
    const L = secLenNow(); dragStart = Math.max(0, Math.min(song.buf.duration - L, tAt(ev) - grab)); drawMusic(); }, SIG);
  const end = () => { if(!down) return; down = false;
    if(!moved){ if(wasPlaying) stopPart(true); else { const at = partPos; if(playing) stopAll(); playPart(at); } return; }   // a tap: pause, or play (on from where it was)
    remakeOk(); sec.start = dragStart; sec.auto = false; dragStart = null; const st = sec.start; useSection(); playPart(st, st); };
  cv.addEventListener('pointerup', end, SIG); cv.addEventListener('pointercancel', end, SIG); }
let beatInfo = { source: 'own', note: '' };
function applyAnalysis(r){
  ({ period, phase, hopSec, rmsF, onEnv, onFps, onOff, hitsRaw, hitsStr, pfArr, beats, beatAccents, drumHits, cuts, cutType, cutFx, peaks, peakS, barOff } = r); downbeats = r.downbeats || [];
  songPartsRel = r.parts || [];
  buildPlan(); drawMusic();
  $('mbpm').textContent = (60/period).toFixed(1);
  $('mbeatcount').textContent = beats.length;
  $('mdrumcount').textContent = drumHits.length;
  $('beatdetails').hidden = !beats.length;
  $('beatlist').textContent = (beatAccents.length ? beatAccents.map(b => b.t.toFixed(3) + 's ' + b.level) : beats.map(b => b.toFixed(3) + 's')).join(' · ');
  $('drumcounts').textContent = 'Kick ' + drumHits.filter(h=>h.band==='kick').length + ' · Snare ' + drumHits.filter(h=>h.band==='snare').length + ' · Hi-hat ' + drumHits.filter(h=>h.band==='hihat').length;
  $('drumlist').textContent = drumHits.slice(0,250).map(h => h.band + ' ' + h.t.toFixed(3) + 's (' + h.strength.toFixed(2) + ')').join(' · ') + (drumHits.length > 250 ? ' · …' : '');
  $('mclips').textContent = plan.length; $('mdrop').textContent = plan.filter(s=>s.type==='drop').length; $('mbreak').textContent = plan.filter(s=>s.type==='break').length;
}
// Second opinion on the beats: Beat This! (a neural network trained on thousands of hand-annotated songs) runs on this
// device in the background; the analysis then keeps whichever beats land on stronger hits with a steadier pulse (each
// tracker misses different songs) and the edit follows. The page stays usable; the first edit never waits for it.
let beatsBusy = false, beatsFor = -1, beatsLater = -1;   // beatsLater: the song of a saved Reel, checked when a Reel is made from it again
// An iPhone that reloaded while Shubix checked the beats (out of memory) does not run it again for a week: the page's own
// beats are good, and the person must be able to make the Reel at all
const AI_BEATS_OFF = 'brs-ai-beats-off';
if(IOS && lifeBefore && lifeBefore.stage === 'checking beats' && Date.now() - lifeBefore.at < 10*60e3) try{ localStorage.setItem(AI_BEATS_OFF, String(Date.now())); }catch(e){}
function aiBeatsOff(){ try{ return Date.now() - (+localStorage.getItem(AI_BEATS_OFF) || 0) < 7*864e5; }catch(e){ return false; } }
async function checkBeatsWithAi(token){
  if(!aiBeats || !song) return;
  if(beatsBusy && beatsFor === token) return;   // this song is being checked already (Make Reel asked again): never two at once
  if(IOS && aiBeatsOff()){ beatInfo = { source: 'own', note: 'off on this phone (it ran short of memory before)' }; return; }
  beatsBusy = true; beatsFor = token; life({ stage: 'checking beats' });
  try{ await checkBeatsInner(token); } finally { beatsBusy = false; if(lifeNote.stage === 'checking beats') life({ stage: 'song ready' }); }
}
async function checkBeatsInner(token){
  const base = 'Ready';
  const say = t => { if(token === musicToken) $('s1st').textContent = t; };
  say(base + ' · Shubix is checking the beats on this phone…');
  let beatStage = '';
  // its card (the popup) only while the Reel is being set up or made: over a Reel in the editor it is quiet (the check
  // goes on behind it; it covered the editor for up to 90 s while the tracker started, 2026-11-28)
  const card = () => token === musicToken && !root.classList.contains('made');
  const quiet = () => { if(!card() && tasks.has('beats')) tasks.clear('beats'); };
  if(card()) tasks.start('beats', 'ai', 'Checking the beats', 'Shubix listens to your song on this phone');
  const quietT = setInterval(quiet, 1000);   // (the tracker says nothing while it starts: the Reel made meanwhile, its card goes)
  try{ return await checkBeatsRun(token, say, base, card, quiet, () => beatStage, v => { beatStage = v; }); } finally { clearInterval(quietT); }
}
async function checkBeatsRun(token, say, base, card, quiet, getStage, setStage){
  const sr = song.buf.sampleRate, m = song.mono;
  let bt;
  try{ bt = await aiBeats(m, sr, (stage, p) => { say(base + (stage === 'download' ? ' · getting the Shubix beat tracker (once) ' : ' · Shubix beat check ') + Math.round(p*100) + '%'); if(token !== musicToken) return; if(!card()){ quiet(); return; }
      if(stage !== getStage()){ setStage(stage); tasks.start('beats', 'ai', stage === 'download' ? 'Getting the Shubix beat tracker' : 'Checking the beats', stage === 'download' ? 'Only the first time · kept on this phone' : 'Shubix listens to your song on this phone'); }
      tasks.update('beats', p, stage === 'download' && p >= 1 ? 'Downloaded · starting Shubix' : undefined); }); }
  catch(err){ beatInfo = { source: 'own', note: String(err && err.message || err) }; say(base); tasks.clear('beats'); console.info('on-device beat tracker not used:', beatInfo.note); rlog('beats', 'On-device beat check (Beat This!) not used: ' + beatInfo.note, null, 'warn'); return; }
  if(token !== musicToken) return;
  let r;
  const bo = { beats: bt.beats, downbeats: bt.downbeats || [] };
  try{ r = await analyseInWorker(m, sr, bo); } catch(err){ r = songAnalysis(m, sr, bo); }
  if(token !== musicToken) return;
  beatInfo = { source: r.beatSource, note: '', ms: bt.ms, judge: r.beatJudge, ai: bt };
  rlog('beats', 'Beat check done · kept ' + (r.beatSource === 'ai' ? 'Beat This! beats' : 'own beats') + ' · ' + (60/r.period).toFixed(1) + ' BPM · ' + (r.beats || []).length + ' beats', { kept: r.beatSource, judge: r.beatJudge, trackerBeats: (bt.beats || []).length, trackerDownbeats: (bt.downbeats || []).length, beats: (r.beats || []).slice(0, 200).map(b => +b.toFixed(3)) }, 'info', bt.ms);
  while(exportBusy) await new Promise(rr=>setTimeout(rr, 500));   // the video being made keeps its edit; the better beats come after
  if(token !== musicToken) return;
  song.r = r; song.source = r.beatSource; rememberSong(song.file, r, true);
  const was = playing && !recording;
  await useSection(token);
  if(token !== musicToken) return;
  say(base + (r.beatSource === 'ai' ? ' · beats confirmed by Shubix on this phone (Beat This!)' : ' · beats double-checked: Shubix agrees or fits less well, kept'));
  if(card()) tasks.done('beats', 'Beats checked'); else quiet();
  if(sources.length && was) showMsg('Beats fine-tuned: your edit now follows them. Tap Preview to see it.');
}
$('mpick').onclick = () => $('mfile').click();
$('mfile').addEventListener('change', e=>{ const f=e.target.files[0]; e.target.value=''; if(f) loadMusic(f); });
// "Choose a song for me": a song of Shubix's library (Admin → Songs, each with its licence), by the clips' energy when
// they are read (their movement), the template's kind and never the song chosen last; shown only when the library has songs
(async () => { try{ const r = await fetch('/api/songs', { signal: ac.signal }); const j = r.ok ? await r.json() : null; if(j && j.songs && j.songs.length) $('mauto').hidden = false; }catch(e){} })();
async function songForMe(){
  const btn = $('mauto'); btn.disabled = true;
  try{
    const S = sources.filter(s => s.samples && s.samples.length), gmax = Math.max(1e-6, ...S.flatMap(s => s.samples.map(x => x.m)));
    const energy = S.length ? Math.min(1, S.reduce((a, s) => a + s.samples.reduce((q, x) => q + x.m, 0)/s.samples.length, 0)/S.length/gmax*1.6) : 0.5;
    let last = ''; try{ last = localStorage.getItem('shubix-song-last') || ''; }catch(e){}
    const need = sources.reduce((a, s) => a + (s.dur || 0), 0);
    const r = await apiFetch('/api/songs/pick?' + new URLSearchParams({ energy: energy.toFixed(2), kind: tplKind || '', min: String(Math.min(60, Math.max(8, need*0.6))), last, seed: String(Date.now() % 100000) }), { signal: ac.signal });
    const j = await r.json().catch(() => ({}));
    if(!r.ok || !j.song) throw new Error((j.error && j.error.message) || 'No song in the library yet.');
    const s = j.song, f = await apiFetch(s.url, { signal: ac.signal });
    if(!f.ok) throw new Error('The song could not be downloaded (' + f.status + ').');
    const blob = await f.blob(), name = (s.name + (s.artist ? ' - ' + s.artist : '')).replace(/[\\/:*?"<>|]/g, '') + '.mp3';
    try{ localStorage.setItem('shubix-song-last', s.id); }catch(e){}
    await loadMusic(new File([blob], name, { type: blob.type || 'audio/mpeg' }));
    notify('Song: ' + s.name + (s.artist ? ' · ' + s.artist : '') + ' (' + s.licence + ')');
  }catch(err){ if(!(err && err.name === 'AbortError')) notify((err && err.message) || 'No song could be chosen. Please try again.', 'err'); }
  finally{ btn.disabled = false; }
}
$('mauto').addEventListener('click', () => songForMe(), SIG);
// a song of Shubix's library (Admin → Songs), loaded as if picked from the phone: the Shubix songs list, ?song= links
async function useLibSong(s){
  const f = await apiFetch(s.url, { signal: ac.signal });
  if(!f.ok) throw new Error('The song could not be downloaded. Check your connection and try again.');
  const blob = await f.blob();
  try{ localStorage.setItem('shubix-song-last', s.id); }catch(e){}
  await loadMusic(new File([blob], (s.name + (s.artist ? ' - ' + s.artist : '')).replace(/[\\/:*?"<>|]/g, '') + '.mp3', { type: blob.type || 'audio/mpeg' }));
  notify('Song: ' + s.name + (s.artist ? ' · ' + s.artist : '') + (s.licence ? ' (' + s.licence + ')' : ''));
}
// ?song=<library song id> (Explore: a trending song, the challenge's song): that song, loaded as if picked
{ const sid = new URLSearchParams(location.search).get('song');
  // after the studio has finished setting up (run at once, it used parts declared further down: "Cannot access … before initialization")
  if(sid && /^[0-9a-f]{24}$/.test(sid)) setTimeout(async () => { try{
    const j = await (await apiFetch('/api/songs', { signal: ac.signal })).json().catch(() => ({})), s = (j.songs || []).find(x => x.id === sid); if(!s) return;
    await useLibSong(s);
  }catch(err){ if(!(err && err.name === 'AbortError')) console.warn('song from the link not loaded', err); } }, 600); }
window.addEventListener('resize', ()=>{ drawMusic(); sources.forEach(drawSpark); drawTimeline(); }, SIG);

/* =============== STEP 2: VIDEOS =============== */
const sources = []; // {name,url,dur,w,h,samples:[{t,m,b,cx}], els:[v,v], use:0}
const SW = 48, SH = 27;
function waitEv(el, ev, ms=8000){ return new Promise((res,rej)=>{ const t=setTimeout(()=>{ cleanup(); rej(new Error('timeout '+ev)); }, ms); const ok=()=>{ cleanup(); res(); }; const bad=()=>{ cleanup(); const me = el.error; rej(new Error('error' + (me ? ' ' + me.code + (me.message ? ': ' + me.message : '') : ''))); }; function cleanup(){ clearTimeout(t); el.removeEventListener(ev,ok); el.removeEventListener('error',bad); } el.addEventListener(ev,ok,{once:true}); el.addEventListener('error',bad,{once:true}); }); }
function makeVideo(url){ const v=document.createElement('video'); v.muted=true; v.defaultMuted=true; v.playsInline=true; v.setAttribute('playsinline',''); v.setAttribute('webkit-playsinline',''); v.setAttribute('muted',''); v.preload='auto'; v.crossOrigin='anonymous'; if(url) v.src=url; return v; }
// A video's pictures, ready to draw. iPhone Safari loads only the metadata of a video nobody has played ('preload' is
// ignored there), so a video that never played has no picture to draw or seek to; a muted inline video may play without a
// tap, and a moment of playing brings its pictures in. Other browsers return at once.
async function videoData(v, ms=12000){
  if(v.readyState >= 2) return;
  if(v.readyState < 1) await waitEv(v, 'loadedmetadata', ms);
  if(v.readyState >= 2) return;
  // iPhone (Safari, and Chrome there): a video not on the page is not played, so its pictures never come; it waits in a
  // 2 px spot on screen (all but invisible) while it is nudged; nudged again until its pictures come (once was not enough)
  if(IOS && !v.isConnected) iosHold().appendChild(v);
  const got = waitEv(v, 'loadeddata', ms);
  const poke = () => { if(v.readyState < 2){ const p = v.play(); if(p && p.then) p.then(()=>v.pause(), ()=>{}); } };
  const nudge = setTimeout(poke, 400), again = setInterval(poke, 1500);
  try{ await got; } finally { clearTimeout(nudge); clearInterval(again); if(!v.paused) v.pause(); }
}
let iosBox = null;
function iosHold(){
  if(iosBox && iosBox.isConnected){ [...iosBox.children].forEach(x => { if(!x.getAttribute('src')) x.remove(); }); return iosBox; }   // emptied ones (a clip taken out) go
  iosBox = document.createElement('div'); iosBox.setAttribute('aria-hidden', 'true');
  iosBox.style.cssText = 'position:fixed;left:0;bottom:0;width:2px;height:2px;overflow:hidden;opacity:.01;pointer-events:none;z-index:2147483646';
  document.body.appendChild(iosBox); return iosBox;
}
// Frames of a clip, for reading it (motion, scene changes, faces, the AI's look): decoded with WebCodecs through mediabunny
// where the browser can (the same frames on every phone, as fast as the decoder, whatever the browser does with <video>
// elements), else taken from a video element by seeking. frames(ts) gives one drawable per time (null when there is none),
// to be used before the next one is asked for; at(t) gives one.
// When a clip's picture really ends (from its first frame): its last frame and one ordinary frame's time. A phone or a
// trimmed clip can keep its last frame for half a second, and a shot over that time stood still before its cut.
async function pictureEnd(mb, track, first){
  const end = (await track.computeDuration().catch(() => 0)) - first;
  try{ const p = await new mb.EncodedPacketSink(track).getPacket(Infinity, { metadataOnly: true });
    const st = await track.computePacketStats(90), step = st && st.averagePacketRate > 1 ? 1/st.averagePacketRate : 1/30;
    if(p && p.timestamp - first > 0.3) return Math.min(end > 0 ? end : Infinity, p.timestamp - first + step); }catch(e){}
  return end;
}
// light: the clip's reading (motion, scenes, faces, its card's picture) may come from its light copy (960 on its long side):
// those frames are 48 x 27 to 480 px, the same from the copy as from a 4K file, which a phone decodes many times slower.
// Shubix AI's pictures (768 px) come from it too; the subject pop and the export read the clip itself.
async function clipReader(src, maxSide, light = false){
  try{
    const mb = await loadMediabunny();
    const input = new mb.Input({ source: new mb.BlobSource(light && src.lightFile && maxSide <= 960 ? src.lightFile : decFile(src)), formats: mb.ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack();
    if(!track || !(await track.canDecode())){ try{ input.dispose(); }catch(e){} throw new Error('no WebCodecs decoder'); }
    const first = await track.getFirstTimestamp(), sc = Math.min(1, maxSide/Math.max(src.w, src.h));
    // the clip lasts as long as its picture: a phone clip's sound often runs on after the last frame, and a shot there freezes
    const vEnd = await pictureEnd(mb, track, first); if(vEnd > 0.3 && vEnd < src.dur - 0.04) src.dur = vEnd;
    const sink = smallFrames(mb, track, Math.max(2, Math.round(src.w*sc/2)*2), Math.max(2, Math.round(src.h*sc/2)*2), 2);
    return { fast: true,
      frames: ts => sink.at(ts.map(t=>first + t)),
      at: t => sink.one(first + t),
      close(){ try{ input.dispose(); }catch(e){} } };
  }catch(err){
    const v = makeVideo(src.url); await videoData(v);
    const at = async (t) => { t = Math.min(Math.max(0, t), Math.max(0, v.duration - 0.02)); if(Math.abs(v.currentTime - t) < 1e-3) return v;
      v.currentTime = t; try{ await waitEv(v, 'seeked', 3000); }catch(e){ return null; } return v; };
    return { fast: false, v,
      async *frames(ts){ for(const t of ts) yield await at(t); },
      at,
      close(){ v.removeAttribute('src'); v.load(); } };
  }
}

const STILL = 0.0007;   // the same picture again (a camera's own noise moves a small frame more than this)
async function scanMotion(src, onProgress, faces){
  // read the clip's frames (see clipReader) and compare small frames: how much moves, where it moves, how bright.
  // faces (a faceScanner): its frames come from this same pass, so the clip is decoded once (an iPhone)
  const rd = await clipReader(src, faces ? 480 : 256, true); if(src.readMs) src.readMs.how = rd.fast ? 'webcodecs' : 'seek';
  const c = document.createElement('canvas'); c.width=SW; c.height=SH; const g = c.getContext('2d', {willReadFrequently:true});
  const c2 = document.createElement('canvas'); c2.width=128; c2.height=72; const g2 = c2.getContext('2d', {willReadFrequently:true});
  let prev = null; const out = [], hists = [], lums = [];
  const strip = [], STRIP_H = 72; let stripLast = -9;
  const grab = (v, t) => {
    if(t - stripLast >= Math.max(0.5, src.dur/60)){ stripLast = t;
      try{ const vw = v.videoWidth || v.displayWidth || v.width || 9, vh = v.videoHeight || v.displayHeight || v.height || 16, sc = document.createElement('canvas');
        sc.height = STRIP_H; sc.width = Math.max(24, Math.round(STRIP_H*vw/vh)); sc.getContext('2d').drawImage(v, 0, 0, sc.width, sc.height); strip.push({ t, c: sc }); }catch(e){} }
    g.drawImage(v,0,0,SW,SH); const d = g.getImageData(0,0,SW,SH).data;
    const lum = new Float32Array(SW*SH); let b=0;
    for(let i=0;i<SW*SH;i++){ const y=(d[i*4]*0.3+d[i*4+1]*0.59+d[i*4+2]*0.11)/255; lum[i]=y; b+=y; }
    hists.push(colorHist(d)); lums.push(lum);
    const sal = saliency(d);   // what stands out from the picture (a person in red on a grey street), moving or not
    let m=0, mx=0;
    if(prev){ for(let i=0;i<lum.length;i++){ const df=Math.abs(lum[i]-prev[i]); m+=df; mx+=df*((i%SW)+0.5)/SW; } }
    const sub = prev ? subjectMotion(prev, lum) : null;   // where something moves on its own (camera motion removed)
    // sharpness: how strong the fine edges are (Laplacian variance) - blurry or shaky frames score low
    g2.drawImage(v,0,0,128,72); const d2 = g2.getImageData(0,0,128,72).data, L2 = new Float32Array(128*72);
    for(let i=0;i<L2.length;i++) L2[i] = d2[i*4]*0.3+d2[i*4+1]*0.59+d2[i*4+2]*0.11;
    let sm=0, sq=0, n=0;
    for(let y=1;y<71;y++) for(let x=1;x<127;x++){ const i=y*128+x, lap = 4*L2[i]-L2[i-1]-L2[i+1]-L2[i-128]-L2[i+128]; sm+=lap; sq+=lap*lap; n++; }
    const sh = sq/n - (sm/n)*(sm/n);
    out.push({t, m: prev ? m/lum.length : 0, b:b/lum.length, cx: m>1e-6 ? mx/m : 0.5, sh,
      sx: sub ? sub.x : -1, sy: sub ? sub.y : -1, sw: sub ? sub.w : 0, gx: sub ? sub.gx : 0, gy: sub ? sub.gy : 0, ax: sal.x, ay: sal.y, aw: sal.w, ...frameTone(d, SW*SH)});
    prev = lum;
  };
  // a frame every 1/30 s for short clips, sparser for long ones (at most every 0.2 s): about what playing the clip at 2-12x
  // speed on a 60 Hz screen used to sample, which the thresholds below were tuned on
  // and a budget for very long footage (a vlogger's hour, 100 clips of 3 hours): at most 1500 looks in one clip (over 5 min) and about
  // 12000 in all the clips together (over 40 min: 3 hours read at a look every 0.9 s, not 5 a second: hours on a phone, and the
  // pictures kept while reading ran out of memory). Shots are still chosen from all of it, from fewer looks.
  const step = Math.max(1/10, Math.min(12, Math.max(2, src.dur/6))/60, src.dur/1500, footageGuess(src)/12000);   // 10 looks a second at most (every frame of a short clip was read: 30 clips took minutes)
  const ts = [];
  for(let t=0; t<src.dur-0.02; t+=step) ts.push(+t.toFixed(4));
  try{
    let k = 0;
    let fi = 0; const half = step/2;
    for await (const img of rd.frames(ts)){ const t = ts[k++]; if(img) grab(img, t); if(k % 8 === 0) onProgress(t/src.dur); { const b = breatheSoon(); if(b) await b; }
      // the faces' times this frame stands for (within half a step: at most 0.1 s off)
      if(faces && img) while(fi < faces.ts.length && faces.ts[fi] <= t + half){ if(faces.ts[fi] >= t - half && !(await faces.each(img, faces.ts[fi]))){ faces = null; break; } fi++; }
    }
    if(faces) faces.done();
  }catch(err){ console.warn('reading frames failed', err); }
  if(!out.length) { rd.close(); throw new Error('no frames could be read'); }
  strip.sort((a, b) => a.t - b.t); src.strip = strip;
  // order by time (callbacks can arrive out of order around the end); keep histograms paired with their samples
  const idx = out.map((s,i)=>i).sort((a,b)=>out[a].t-out[b].t);
  const S = idx.map(i=>out[i]), H = idx.map(i=>hists[i]), LM = idx.map(i=>lums[i]);
  if(S.length>1) S[0].m = S[1].m;
  // a clip that ends on one picture repeated (a trimmed phone clip, or its smooth copy, which repeats the last picture up
  // to the end of the sound): a shot there stood still before its cut. Its footage ends where its picture stops moving.
  { let k = S.length; while(k > 1 && S[k-1].m < STILL) k--;
    const end = k < S.length ? S[k-1].t + step : 0, b4 = S.slice(Math.max(0, k - 10), k).map(x => x.m).sort((x, y) => x - y);
    if(end > 0.5 && src.dur - end >= 0.1 && src.dur - end <= 1.5 && b4.length && b4[b4.length >> 1] > 4*STILL){ src.dur = end; S.length = H.length = LM.length = k; } }
  // scene changes inside the clip (hard cuts, fades through black, dissolves): no shot may cross one
  try{ src.scenes = await findScenes(rd, src, S, H, LM); } finally { rd.close(); }
  // a cut inside the clip looks like a burst of "action": the samples at a cut get the motion of their neighbours
  for(const sc of src.scenes){ S.forEach((s,i)=>{ if(s.t >= sc.t0-0.01 && s.t <= sc.t1+0.3){ const a=S[i-2]||S[i+2]||s; s.m = Math.min(s.m, a.m); s.sw = 0; s.cut = true; } }); }
  // smooth motion a little
  src.samples = S.map((s,i)=>({...s, m: (S[Math.max(0,i-1)].m + s.m + S[Math.min(S.length-1,i+1)].m)/3}));
}

/* ---- scene changes inside a clip ---- */
// What a scene looks like, for spotting a change of scene: a 4x4x4 RGB colour histogram (blind to motion, very sensitive
// to new colours), a 16-bin brightness histogram and the brightness of an 8x5 grid of blocks (these two catch the cuts a
// colour histogram cannot see: black and white footage, night scenes, two shots in the same colours). Normalised.
const FEAT = 64 + 16 + 40;
function colorHist(d){
  const h = new Float32Array(FEAT), gs = new Float32Array(40); let n = 0;
  for(let i=0;i<d.length;i+=4){
    h[((d[i]>>6)<<4) | ((d[i+1]>>6)<<2) | (d[i+2]>>6)]++;
    const y = 0.299*d[i]+0.587*d[i+1]+0.114*d[i+2]; h[64 + Math.min(15, y>>4)]++;
    const p = i>>2, x = p % SW, yy = (p / SW) | 0; const gi = Math.min(4, (yy*5/SH)|0)*8 + Math.min(7, (x*8/SW)|0); h[80 + gi] += y/255; gs[gi]++;
    n++; }
  for(let k=0;k<80;k++) h[k] /= n;
  for(let k=0;k<40;k++) h[80+k] /= Math.max(1, gs[k]);
  return h;
}
// Frequency-tuned saliency (Achanta et al. 2009) on the small frame: how far each pixel's colour (in a Lab-like space)
// is from the picture's average colour. Its centre and how concentrated it is say where the eye goes.
function saliency(d){
  const n = SW*SH, L = new Float32Array(n), A = new Float32Array(n), B = new Float32Array(n); let mL=0, mA=0, mB=0;
  for(let i=0;i<n;i++){ const r=d[i*4]/255, g=d[i*4+1]/255, b=d[i*4+2]/255;
    L[i] = 0.3*r+0.59*g+0.11*b; A[i] = r-g; B[i] = 0.5*(r+g)-b; mL+=L[i]; mA+=A[i]; mB+=B[i]; }
  mL/=n; mA/=n; mB/=n;
  const s = new Float32Array(n); let sm=0, sq=0;
  for(let i=0;i<n;i++){ const v = Math.hypot(0.6*(L[i]-mL), 1.6*(A[i]-mA), 1.6*(B[i]-mB)); s[i]=v; sm+=v; sq+=v*v; }
  const mean = sm/n, sd = Math.sqrt(Math.max(0, sq/n-mean*mean)), th = mean + 1.5*sd;
  let w=0, x=0, y=0, xx=0, yy=0;
  for(let i=0;i<n;i++){ const r = s[i]-th; if(r>0){ const px=((i%SW)+0.5)/SW, py=(((i/SW)|0)+0.5)/SH; w+=r; x+=r*px; y+=r*py; xx+=r*px*px; yy+=r*py*py; } }
  if(w < 1e-4 || sd < 0.03) return {x:0.5, y:0.5, w:0};
  x/=w; y/=w; const spread = Math.sqrt(Math.max(0, xx/w-x*x + yy/w-y*y));
  return {x, y, w: Math.min(1, sd/0.12) * Math.max(0, 1 - spread/0.25)};   // strong contrast, in one place
}
// 0 = the same scene, 1 = nothing shared: the strongest of the three views (colours, brightness, layout)
// (brightness: the earth mover's distance between the two histograms, i.e. how far the brightness moved, so a change of
// grain or compression on a flat picture does not count, a jump to a darker or brighter scene does)
const colourD = (a, b) => { let c=0; for(let k=0;k<64;k++) c += Math.abs(a[k]-b[k]); return c/2; };
const histD = (a, b) => { let c=0, l=0, ca=0, cb=0, g=0; for(let k=0;k<64;k++) c += Math.abs(a[k]-b[k]);
  for(let k=64;k<80;k++){ ca += a[k]; cb += b[k]; l += Math.abs(ca-cb); }
  for(let k=80;k<FEAT;k++) g += Math.abs(a[k]-b[k]);
  return Math.max(c/2, Math.min(1, 2.5*l/15), Math.min(1, 2.5*g/40)); };
// camera motion is estimated as one global shift (block matching on the 48x27 frame), what still differs after that
// shift is the subject: its centre, its weight and how concentrated it is
function subjectMotion(prev, cur){
  const R = 3; let best = Infinity, bdx = 0, bdy = 0;
  for(let dy=-R; dy<=R; dy++) for(let dx=-R; dx<=R; dx++){
    let s = 0; for(let y=R; y<SH-R; y++){ const o=y*SW, op=(y-dy)*SW-dx; for(let x=R; x<SW-R; x++) s += Math.abs(cur[o+x]-prev[op+x]); }
    s += 0.002*(dx*dx+dy*dy)*SW*SH;   // prefer "no camera move" when it is a tie
    if(s < best){ best = s; bdx = dx; bdy = dy; }
  }
  let w = 0, x = 0, y = 0, xx = 0, yy = 0, n = 0;
  for(let yy0=R; yy0<SH-R; yy0++) for(let x0=R; x0<SW-R; x0++){
    const r = Math.abs(cur[yy0*SW+x0] - prev[(yy0-bdy)*SW + x0-bdx]) - 0.05; n++;   // 0.05: noise / compression
    if(r > 0){ const px=(x0+0.5)/SW, py=(yy0+0.5)/SH; w+=r; x+=r*px; y+=r*py; xx+=r*px*px; yy+=r*py*py; }
  }
  if(w < 1e-3) return {x:0.5, y:0.5, w:0, gx: bdx, gy: bdy};
  x/=w; y/=w; const spread = Math.sqrt(Math.max(0, xx/w-x*x + yy/w-y*y));
  // weight: enough moving pixels, and in one place (a whole-frame change is lighting or a fast pan, not a subject)
  const conc = Math.max(0, 1 - spread/0.32);
  return {x, y, w: Math.min(1, w/n*25) * conc, gx: bdx, gy: bdy};
}
// Candidates come from the samples (adaptive threshold: a cut is a spike far above the change around it, a fast pan is
// not; a flash returns to the same picture and is not a cut). Hard cuts are then pinned to the frame by bisection.
async function findScenes(rd, src, S, H, LM){
  const n = S.length, out = []; if(n < 3) return out;
  const c = new Float32Array(n); for(let i=1;i<n;i++) c[i] = histD(H[i-1], H[i]);
  const isCut = new Uint8Array(n);
  for(let i=1;i<n;i++){
    let s=0, k=0; for(let j=Math.max(1,i-5); j<=Math.min(n-1,i+5); j++) if(Math.abs(j-i)>1){ s+=c[j]; k++; }
    const local = k ? s/k : 0;
    if(c[i] < 0.28 || c[i] < 2.6*local + 0.08) continue;
    if(c[i] < c[i-1] || (i+1<n && c[i] < c[i+1])) continue;   // the peak of a two-sample change
    // a flash or a passing object: the picture soon returns to what it was
    let back = false; for(let j=i+1; j<n && S[j].t <= S[i].t+0.5; j++) if(histD(H[i-1], H[j]) < 0.45*c[i]){ back = true; break; }
    if(back) continue;
    // and the picture well before must differ from the picture well after (coming back from a flash is not a cut)
    const pre = nearestS(S, S[i-1].t-0.45), post = nearestS(S, S[i].t+0.35);
    if(histD(H[pre], H[post]) < 0.5*c[i]) continue;
    isCut[i] = 1;
  }
  const histOf = v => { const cv = histOf.cv || (histOf.cv = Object.assign(document.createElement('canvas'), {width:SW, height:SH})), g = cv.getContext('2d', {willReadFrequently:true});
    g.drawImage(v,0,0,SW,SH); return colorHist(g.getImageData(0,0,SW,SH).data); };
  // every moment the bisections below may ask for, decoded in one pass (asked one by one, each is decoded from the key
  // frame before it: 57 cuts took 20 s)
  const ahead = new Map();
  if(rd.fast){
    const ts = [], halve = (lo, hi, it) => { if(it >= 4 || hi - lo <= 1/60) return; const mid = (lo+hi)/2; ts.push(mid); halve(lo, mid, it+1); halve(mid, hi, it+1); };
    for(let i=1;i<n;i++) if(isCut[i]) halve(S[i-1].t, S[i].t, 0);
    ts.sort((x, y) => x - y);
    try{ let k = 0; for await (const v of rd.frames(ts)){ const t = ts[k++]; if(v) ahead.set(t, histOf(v)); { const b = breatheSoon(); if(b) await b; } } }catch(e){ /* asked one by one */ }
  }
  const grabH = async (t) => { if(ahead.has(t)) return ahead.get(t); let v; try{ v = await rd.at(t); }catch(e){ return null; } return v ? histOf(v) : null; };
  for(let i=1;i<n;i++) if(isCut[i]){
    // bisection between the last sample of the old scene and the first of the new one, to about one frame
    let lo = S[i-1].t, hi = S[i].t; const hA = H[i-1], hB = H[i];
    for(let it=0; it<8 && hi-lo > 1/60; it++){
      const mid = (lo+hi)/2, h = await grabH(mid); if(!h) break;
      if(histD(h, hA) <= histD(h, hB)) lo = mid; else hi = mid;
    }
    out.push({t0:lo, t1:hi, kind:'cut'});
  }
  // fade through black (or white): the picture goes to one flat level and comes back. The whole fade is covered: from
  // where the brightness starts to slide until it stops. A white flash in one scene is not a fade (same picture after).
  const gap = n > 1 ? (S[n-1].t - S[0].t)/(n-1) : 0.2;
  for(let i=1;i<n-1;i++){
    const dark = S[i].b < 0.05, flat = dark || S[i].b > 0.96; if(!flat) continue;
    const same = j => dark ? S[j].b < 0.05 : S[j].b > 0.96;
    let a=i; while(a>0 && same(a-1)) a--;
    let b=i; while(b<n-1 && same(b+1)) b++;
    if(a>0 && b<n-1){
      const sl = (j, k) => dark ? S[j].b > S[k].b + 0.004 : S[j].b < S[k].b - 0.004;   // still sliding towards the flat level
      let a2 = a-1; while(a2>0 && sl(a2-1, a2) && S[a].t - S[a2-1].t < 2) a2--;
      let b2 = b+1; while(b2<n-1 && sl(b2+1, b2) && S[b2+1].t - S[b].t < 2) b2++;
      // the picture just before the fade against just after it (a flash returns to the same picture)
      const pre = nearestS(S, S[a2].t-0.2), post = nearestS(S, S[b2].t+0.2);
      // through white, the colours must change (a camera pan changes the layout, not the colours: a flash in a pan is no cut)
      const changes = (dark ? histD(H[pre], H[post]) : colourD(H[pre], H[post])) > 0.3, long = dark && S[b].t - S[a].t >= 0.1;
      if(changes || long) out.push({t0:S[a2].t - gap, t1:S[b2].t + gap, kind:'fade', tc:(S[a].t + S[b].t)/2, white: !dark});   // tc: the darkest / brightest moment
    }
    i = b;
  }
  // dissolve: a short stretch (0.25-2.2 s) of steady change between two still stretches, ending on a different picture,
  // where each pixel of the middle frame is a blend of the frames before and after (a camera pan is not a blend)
  const cs = [...c].slice(1).sort((x,y)=>x-y), base = cs[cs.length>>1] || 0, thr = Math.max(0.03, 2.5*base);
  // settled: the picture barely changes in the two samples before a (it is where a transition starts) / after b (ends)
  const calmTh = Math.max(0.06, 1.5*base);
  const settledBefore = a => { const v = [c[a], c[a-1]].filter(x=>x!==undefined); return !v.length || v.reduce((q,x)=>q+x,0)/v.length < calmTh; };
  const settledAfter = b => { const v = [c[b+1], c[b+2]].filter(x=>x!==undefined); return !v.length || v.reduce((q,x)=>q+x,0)/v.length < calmTh; };
  for(let i=1;i<n;i++){
    if(c[i] <= thr) continue;
    let j = i; while(j+1<n && c[j+1] > thr) j++;
    const a = i-1, b = j, dur = S[b].t - S[a].t;
    if(dur >= 0.25 && dur <= 2.2 && histD(H[a], H[b]) >= 0.35){
      const m = (a+b)>>1, A = LM[a], B = LM[b], M = LM[m];
      let dA=0, dB=0; for(let k=0;k<M.length;k++){ dA += Math.abs(M[k]-A[k]); dB += Math.abs(M[k]-B[k]); }
      let be = Infinity; for(let al=0.05; al<0.96; al+=0.05){ let e=0; for(let k=0;k<M.length;k++) e += Math.abs(M[k] - (al*A[k] + (1-al)*B[k])); be = Math.min(be, e); }
      if(be < 0.5*Math.min(dA, dB)) out.push({t0:S[a].t - gap, t1:S[b].t + gap, kind:'dissolve'});   // a full sample of margin: its first / last frames are faint
      else if(dur <= 0.5 && settledBefore(a) && settledAfter(b)) out.push({t0:S[a].t, t1:S[b].t, kind:'cut'});   // a quick slide / whip / zoom into another scene
    } else if(dur > 0.05 && dur < 0.25 && histD(H[a], H[b]) >= 0.35 && settledBefore(a) && settledAfter(b) && !out.some(o=>o.t1 >= S[a].t - 0.05 && o.t0 <= S[b].t + 0.05)){
      out.push({t0:S[a].t, t1:S[b].t, kind:'cut'});
    }
    i = j;
  }
  // merge what overlaps (a cut found inside a fade is the fade)
  out.sort((x,y)=>x.t0-y.t0);
  const merged = [];
  for(const o of out){ const l = merged[merged.length-1]; if(l && o.t0 <= l.t1 + 0.05){ l.t1 = Math.max(l.t1, o.t1); if(l.kind==='cut'){ l.kind = o.kind; if(o.tc !== undefined){ l.tc = o.tc; l.white = o.white; } } } else merged.push({...o}); }
  return merged;
}
function nearestS(S, t){ let lo=0, hi=S.length-1; while(lo<hi){ const m=(lo+hi)>>1; if(S[m].t < t) lo=m+1; else hi=m; } return (lo>0 && Math.abs(S[lo-1].t-t) < Math.abs(S[lo].t-t)) ? lo-1 : lo; }
// does the stretch of footage [a,b] cross a scene change? (a small margin either side)
function crossesScene(src, a, b){
  const sc = src.scenes; if(!sc || !sc.length) return false;
  for(const s of sc){ if(s.t0 > b + 0.06) break; if(s.t1 >= a - 0.03 && s.t0 <= b + 0.06) return true; }
  return false;
}
// faces: up to 2.5 looks a second (at most about 60 per clip), then cleaned up over time (see trackFaces). faceScanner
// gives the times it wants and takes their frames from any reader: its own (scanFaces), or the motion pass on an
// iPhone (one decode of the clip for both)
function faceScanner(src){
  src.faces = [];
  const vj = window.tracking && tracking.ViolaJones && tracking.ViolaJones.classifiers && tracking.ViolaJones.classifiers.face;
  let blaze = !!findFaces; src.faceHow = blaze ? 'blazeface' : 'viola-jones';
  if(!blaze && !vj) return null;
  const w = 240, h = Math.round(240*src.h/src.w), c = document.createElement('canvas'); c.width=w; c.height=h;
  const g = c.getContext('2d', {willReadFrequently:true});
  const step = Math.min(1.5, Math.max(0.4, src.dur/60)), raw = [], ts = [];
  for(let tt=0.1; tt<src.dur; tt+=step) ts.push(tt);
  let off = false;
  return { ts,
    // false: faces cannot be found here any more
    async each(v, tt){
      if(off) return false;
      if(blaze){
        try{ raw.push({t:tt, rects: await blazeFaces(v, src.w, src.h)}); return true; }
        catch(err){ console.info('BlazeFace not used:', err && err.message); blaze = false; src.faceHow = 'viola-jones'; if(!vj){ off = true; return false; } }
      }
      g.drawImage(v,0,0,w,h); const px = g.getImageData(0,0,w,h).data;
      let rects = [];
      try{ rects = tracking.ViolaJones.detect(px, w, h, 1.0, 1.25, 1.5, 0.2, tracking.ViolaJones.classifiers.face) || []; }catch(e){}
      raw.push({t:tt, rects: rects.filter(r=>r.width > w*0.06).map(r=>({x:(r.x+r.width/2)/w, y:(r.y+r.height/2)/h, s:r.width/w}))});
      return true;
    },
    done(){ src.faces = trackFaces(raw); } };
}
async function scanFaces(src, onProgress){
  const fs = faceScanner(src); if(!fs) return;
  const rd = await clipReader(src, 480, true), ts = fs.ts;
  let k = 0;
  try{ for await (const v of rd.frames(ts)){ const tt = ts[k++]; if(!v) continue;
    if(!(await fs.each(v, tt))) break;
    onProgress(tt/src.dur);
    await breathe();
  } }catch(err){ console.warn('reading frames for faces failed', err); } finally { rd.close(); }
  fs.done();
}
// Faces with BlazeFace (MediaPipe, in a worker): the whole frame fitted into a 128x128 square, and squares as wide as
// the frame along its long side (top, middle, bottom of a vertical video), where a face is twice as many pixels; the
// finds of all squares are merged (overlapping boxes: the surer one). Result as {x, y, s}: centre and width, fractions.
const faceSq = Object.assign(document.createElement('canvas'), {width:128, height:128}), faceG = faceSq.getContext('2d', {willReadFrequently:true});
async function blazeFaces(img, W, H){
  const L = Math.max(W, H), S = Math.min(W, H), regions = [[ (W-L)/2, (H-L)/2, L ]];
  if(L/S > 1.3) for(const f of [0, 0.5, 1]){ const o = (L - S)*f; regions.push(W >= H ? [o, 0, S] : [0, o, S]); }
  const squares = regions.map(([rx, ry, rs]) => { const k = 128/rs; faceG.fillStyle = '#000'; faceG.fillRect(0,0,128,128);
    faceG.drawImage(img, -rx*k, -ry*k, W*k, H*k); return faceG.getImageData(0,0,128,128).data; });
  const found = await findFaces(squares), all = [];
  found.forEach((list, i) => { const [rx, ry, rs] = regions[i]; for(const [sc, cx, cy, fw] of list) all.push({ sc, x: (rx + cx*rs)/W, y: (ry + cy*rs)/H, s: fw*rs/W }); });
  all.sort((a,b) => b.sc - a.sc);
  const keep = [];
  for(const f of all){ if(f.s < 0.03 || f.x < 0 || f.x > 1 || f.y < 0 || f.y > 1) continue;
    if(keep.some(k => Math.hypot((k.x - f.x)*W, (k.y - f.y)*H) < 0.5*Math.max(k.s, f.s)*W)) continue; keep.push(f); }
  return keep.slice(0, 4).map(({x, y, s}) => ({x, y, s}));
}
// One face is followed through the clip: a detection is kept only when a face is seen at about the same place in a
// neighbouring look (a lone hit is usually a false face in a pattern), and when there are several faces the one the
// track already follows wins over a bigger one that would make the crop jump.
function trackFaces(raw){
  const near = (a, b) => Math.hypot(a.x-b.x, a.y-b.y) < Math.max(0.12, 1.2*Math.max(a.s, b.s)) && Math.max(a.s,b.s)/Math.min(a.s,b.s) < 1.8;
  const ok = raw.map((f,i)=>f.rects.filter(r=>{
    if(r.s > 0.22) return true;   // a big face is reliable on its own
    for(const j of [i-2,i-1,i+1,i+2]) if(raw[j] && raw[j].rects.some(q=>near(r,q))) return true;
    return false; }));
  const out = []; let cur = null;
  raw.forEach((f,i)=>{
    const rs = ok[i];
    if(!rs.length){ out.push({t:f.t, n:0}); if(cur && out.length>2 && !out[out.length-2].n) cur = null; return; }
    let pick = rs.reduce((a,b)=>a.s>b.s?a:b);
    if(cur){ const cont = rs.filter(r=>near(r,cur)); if(cont.length) pick = cont.reduce((a,b)=>Math.hypot(a.x-cur.x,a.y-cur.y) < Math.hypot(b.x-cur.x,b.y-cur.y) ? a : b); }
    cur = pick; out.push({t:f.t, n:rs.length, fx:pick.x, fy:pick.y, fs:pick.s});
  });
  return out;
}
function drawSpark(src){
  const cv = src.spark; if(!cv || !src.samples) return;
  const dpr = window.devicePixelRatio||1, w = Math.max(1,Math.round(cv.clientWidth*dpr)), h = Math.round(22*dpr);
  cv.width=w; cv.height=h; const g=cv.getContext('2d'); g.clearRect(0,0,w,h);
  const mx = Math.max(1e-6, ...src.samples.map(s=>s.m));
  g.fillStyle = css('--drop'); g.globalAlpha=.8;
  src.samples.forEach(s=>{ const x=Math.round(s.t/src.dur*w), bh=Math.max(1,s.m/mx*h); g.fillRect(x,h-bh,Math.max(1,dpr),bh); });
}
// uploads go into a queue: you can add more videos any time, even while others are still being read
let addQueue = Promise.resolve(), pending = 0, batchN = 0, batchDone = 0;
// the clips the popup's Cancel left unread: their cards stay, and only they are read again
const unreadClips = () => [...$('clips').children].map(c => c.__src).filter(s => s && s.unread && !s.removed);
function queueClips(jobs){
  clipsStopped = false; jobs.forEach(s => { s.unread = false; });
  if(!pending){ batchN = 0; batchDone = 0; }
  batchN += jobs.length; pending += jobs.length; updateQ();
  tasks.start('clips', 'clips', 'Reading your clips', 'Finding the best moments in ' + batchN + ' clip' + (batchN > 1 ? 's' : ''));
  // read a few at once (2 on a phone, 3 on a computer): 30 clips one after another took 5-10 minutes. Each clip still takes
  // its place in the order it was added (In my order), whichever is read first.
  if(!readIdle) addQueue = new Promise(r => { readIdle = r; });
  jobs.forEach(job => { job.seqNo = commitSeq++; readWait.push(job); });
  pumpReads();
}
// all the clips' footage (seconds), the clips not read yet guessed as long as this one
const footageGuess = src => sources.reduce((t, s) => t + (s === src ? 0 : s.dur || 0), 0) + (src.dur || 0) * (1 + readWait.length + Math.max(0, reading - 1));
const READ_AT_ONCE = IOS || /Android/i.test(typeof navigator !== 'undefined' ? navigator.userAgent : '') ? 2 : 3;
let readWait = [], reading = 0, readIdle = null, commitSeq = 0, commitNext = 0;
const commitWait = new Map();
// a big clip (over 1 GB: long 4K / HDR footage) is read alone on a phone: each makes its copy first, and two 4K HDR decodes
// and encodes at once are more than an iPhone's memory and hardware take (the clips still all get read, one by one)
const bigClip = j => !!(j && j.file && j.file.size > 1e9);
let readingBig = 0;
function pumpReads(){
  while(readWait.length && reading < (phoneLike() && (readingBig || bigClip(readWait[0])) ? 1 : READ_AT_ONCE)){
    const job = readWait.shift(); reading++; if(bigClip(job)) readingBig++;
    // the screen kept on while clips are read (a locked phone stops the page: an hour of footage would stop at each lock)
    if(!wakeLock) holdScreen();
    Promise.resolve().then(() => {
      if(!clipsStopped) return readVideo(job);
      job.unread = true; const dd = job.card && job.card.querySelector('.dd'); if(dd) dd.textContent = 'Not analysed yet';
    }).catch(()=>{}).then(() => { commitSkip(job); reading--; if(bigClip(job)) readingBig--; pending--; batchDone++; updateQ(); pumpReads(); });
  }
  if(!reading && !readWait.length && wakeLock && !exportBusy){ const w = wakeLock; wakeLock = null; w.release().catch(() => {}); }
  if(!reading && !readWait.length && readIdle){ const r = readIdle; readIdle = null; if(!pending) finishAdding(); r(); }
}
// a read clip joins the Reel's clips in the order it was added (its place waits for the clips before it)
function commitSource(src){ if(src.seqNo == null){ sources.push(src); drawSpark(src); return; } commitWait.set(src.seqNo, src); flushCommits(); }
function commitSkip(src){ if(src.seqNo == null || src.seqNo < commitNext || commitWait.has(src.seqNo)) return; commitWait.set(src.seqNo, null); flushCommits(); }
function flushCommits(){
  while(commitWait.has(commitNext)){ const x = commitWait.get(commitNext); commitWait.delete(commitNext); commitNext++; if(x && !x.removed){ sources.push(x); drawSpark(x); } }
}
function addVideos(files, restored = false){
  const list = [...files].filter(f=>f.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|3gp|mkv)$/i.test(f.name));
  if(!list.length){ $('s2st').textContent = 'That is not a video. Choose MP4, MOV or WEBM.'; return; }
  if(playing){ pos = curTime(); stopAll(); }   // free the computer so reading is fast
  // the very same file twice: out at once, before any work on it
  const fileKey = f => [f.name, f.size, f.lastModified].join('|'), seen = new Set([...$('clips').children].map(c => c.dataset.fp));
  const fresh = list.filter(f => { const k = fileKey(f); if(seen.has(k)) return false; seen.add(k); return true; });
  if(fresh.length < list.length && !restored) notify('Same clip already added, removed');
  if(!fresh.length) return;
  // a lot of video at once (over 1.5 GB, about five minutes of 4K): said once, nothing held back. Every clip is read in
  // full, so the Reel stays as accurate; it only takes longer
  { const gb = fresh.reduce((t, f) => t + (f.size || 0), 0) / 1024 ** 3;
    if(gb > 1.5 && !restored) notify('Big clips (' + gb.toFixed(1) + ' GB): reading them ' + (gb > 20 ? 'can take an hour or more on a phone' : gb > 5 ? 'can take many minutes' : 'takes a few minutes') + '. Keep this page open and the screen on; nothing is lost if it takes long.'); }
  // room on the device (lib/spaceLeft.ts): the clips up to 1.5 GB are kept with the Reel's draft and heavy ones get
  // copies; clearly too little room is said now, not when a copy or the export stops halfway. Only warned: nothing held back
  // (a kept clip and its copy; a big one only its copies: ~1.2 GB at most)
  if(!restored){ const need = fresh.reduce((t, f) => t + (keepable(f) ? (f.size || 0) * 1.2 : 1.4e9), 0); spaceLeft().then(left => { const w = shortOfRoom(need, left); if(w){ notify(w); rlog('clips', 'Low storage at add', { needMb: Math.round(need/1e6), leftMb: Math.round((left || 0)/1e6) }, 'warn'); } }); }
  const jobs = fresh.map(f=>{ const j = makeCard(f); j.card.dataset.fp = fileKey(f); return j; });
  queueClips([...unreadClips(), ...jobs]);
  fresh.forEach(wipKeep);
  if(jobs.length > 1 && !restored && location.pathname !== '/engine') askOrder(jobs.map(j => j.card));   // (the phone app sends its clips in the order tapped)
}
/* ---- the clips' order: browsers give the chosen files in their own order (phones often newest first, a computer often
 * the last clicked first), so each card shows its number and goes where it is dragged.
 * "In my order" plays them in this order (sources); the Reel is made again. */
function renumber(){
  const cards = [...$('clips').children];
  wipNote();
  if(ordering) return;   // the numbers are the taps meanwhile
  cards.forEach((c, i) => { const n = c.querySelector('.cnum'); if(n){ n.textContent = String(i + 1); n.classList.remove('bg-neutral-900', 'ring-2', 'ring-white'); n.classList.add('bg-accent'); } });
  $('crev').hidden = cards.length < 2;
}
// The clips just added, each with an empty circle: a tap numbers it (1, 2, 3…, a second tap takes the number back);
// when every one has its number they go in that order (after the clips already there). Skip keeps the browser's order.
let ordering = null;
function askOrder(cards){
  ordering = { cards, taps: [] }; $('corder').hidden = false; $('crev').hidden = true;
  cards.forEach(c => { c.classList.add('cursor-pointer'); const n = c.querySelector('.cnum'); n.textContent = ''; n.classList.remove('bg-accent'); n.classList.add('bg-neutral-900', 'ring-2', 'ring-white'); });
}
function endOrder(apply){
  const o = ordering; if(!o) return; ordering = null; $('corder').hidden = true;
  o.cards.forEach(c => c.classList.remove('cursor-pointer'));
  if(apply){ const box = $('clips'), rest = o.cards.filter(c => !o.taps.includes(c)); [...o.taps, ...rest].forEach(c => c.isConnected && box.appendChild(c)); }
  footCheckSoon();
  if(pending) renumber(); else reorderClips();   // still reading: the clips are read in turn and keep this order (finishAdding makes the Reel)
}
$('clips').addEventListener('click', ev => {
  const o = ordering, card = ev.target.closest('.clip'); if(!o || !card || !o.cards.includes(card) || ev.target.closest('.del')) return;
  ev.preventDefault(); ev.stopPropagation();
  const k = o.taps.indexOf(card); if(k >= 0) o.taps.splice(k, 1); else o.taps.push(card);
  o.cards.forEach(c => { const n = c.querySelector('.cnum'), i = o.taps.indexOf(c); n.textContent = i >= 0 ? String(i + 1) : ''; n.classList.toggle('bg-accent', i >= 0); n.classList.toggle('bg-neutral-900', i < 0); });
  const live = o.cards.filter(c => c.isConnected); if(live.every(c => o.taps.includes(c))) endOrder(true);
}, true);
$('corderskip').addEventListener('click', () => endOrder(false));
function reorderClips(){
  if(ordering) return;
  const order = [...$('clips').children].map(c => c.__src).filter(s => sources.includes(s));
  sources.splice(0, sources.length, ...order); renumber();
  remakeOk(); if(buf && sources.length && kind !== 'talk') makeEdit();
}
/* ---- a clip goes where it is dragged: at once with a mouse, after holding it a moment on a phone (a quick swipe still scrolls) ---- */
{
  const box = $('clips'); let drag = null;
  const place = () => {
    const { card, x, y } = drag;
    card.style.transform = ''; let r = card.getBoundingClientRect();
    const over = document.elementsFromPoint(x, y).map(el => el.closest && el.closest('.clip')).find(c => c && c !== card && c.parentElement === box);
    if(over){ const all = [...box.children]; if(all.indexOf(card) < all.indexOf(over)) over.after(card); else over.before(card); r = card.getBoundingClientRect(); }
    card.style.transform = 'translate(' + (x - r.left - drag.gx) + 'px,' + (y - r.top - drag.gy) + 'px) scale(1.05)';
    if(y < 90) window.scrollBy(0, -12); else if(y > innerHeight - 90) window.scrollBy(0, 12);
  };
  const begin = () => { if(ordering) endOrder(false); drag.on = true; drag.was = [...box.children]; drag.card.classList.add('dragging'); if(drag.touch) navigator.vibrate?.(12); place(); };
  const end = () => {
    if(!drag) return; const d = drag; drag = null; clearTimeout(d.timer); if(!d.on) return;
    d.card.classList.remove('dragging'); d.card.style.transform = '';
    if([...box.children].some((c, i) => c !== d.was[i])) reorderClips();
  };
  box.addEventListener('pointerdown', e => {
    if(e.button || pending || recording || e.target.closest('button,a,input')) return;
    const card = e.target.closest('.clip'); if(!card) return;
    const r = card.getBoundingClientRect(), touch = e.pointerType !== 'mouse';
    drag = { card, id: e.pointerId, touch, gx: e.clientX - r.left, gy: e.clientY - r.top, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, on: false, timer: touch ? setTimeout(() => { if(drag && !drag.on) begin(); }, 220) : 0 };
  }, SIG);
  addEventListener('pointermove', e => {
    if(!drag || e.pointerId !== drag.id) return; drag.x = e.clientX; drag.y = e.clientY;
    if(drag.on) return void place();
    const far = Math.hypot(drag.x - drag.sx, drag.y - drag.sy);
    if(!drag.touch && far > 6) begin(); else if(drag.touch && far > 10){ clearTimeout(drag.timer); drag = null; }   // a swipe: the page scrolls
  }, SIG);
  // a finger: the browser cancels its pointer when it takes the move for a scroll, so the drag follows the touch itself
  addEventListener('pointerup', end, SIG); addEventListener('pointercancel', () => { if(!drag || !drag.on || !drag.touch) end(); }, SIG);
  addEventListener('touchmove', e => { if(!drag || !drag.on) return; e.preventDefault(); const t = e.touches[0]; if(t){ drag.x = t.clientX; drag.y = t.clientY; place(); } }, { passive: false, ...SIG });
  addEventListener('touchend', end, SIG); addEventListener('touchcancel', end, SIG);
  box.addEventListener('contextmenu', e => { if(drag) e.preventDefault(); }, SIG);
}
function updateQ(){ clipWantPaint(); const off = clipsStopped;   // cancelled in the popup: nothing is being read, whatever is still finishing
  $('qinfo').textContent = pending && !off ? pending + ' clips left to read…' : ''; $('s2st').textContent = off ? 'Clips not analysed yet' : pending ? 'Reading clips…' : (sources.length + ' clips ready'); }
function setClipStatus(src, status, detail){
  if(!src || !src.card) return;
  src.status=status;
  const el=src.card.querySelector('.clip-status');
  if(!el) return;
  const ready=status==='ready', failed=status==='failed';
  el.classList.toggle('is-ready',ready);
  el.classList.toggle('is-failed',failed);
  el.classList.toggle('is-reading',!ready&&!failed);
  el.querySelector('.clip-status-mark').textContent=ready?'✓':failed?'!':'…';
  el.title=(detail && safeMessage(detail, '')) || (ready?'Video analysed and ready':failed?'Could not read this video':'Analysing video');
  el.setAttribute('aria-label',el.title);
}
/* ---- on the Create page each clip plays itself in its card (muted, looping), once the work is over. Only the cards on the
 * screen, and only a few at once: each playing video holds a decoder and its frames, and many would run a phone out of memory
 * (the rest show their picture until they are scrolled to). A heavy clip with no light copy keeps its picture on phones. ---- */
let cardsFreeAt = 0;
const CARD_PLAYERS = IOS ? 2 : matchMedia('(max-width:1023px)').matches ? 4 : 8, cardsOnScreen = new Set(), cardsPlaying = new Set();
const cardSight = new IntersectionObserver(list => { list.forEach(e => { if(e.isIntersecting) cardsOnScreen.add(e.target); else cardsOnScreen.delete(e.target); }); cardsPlay(); }, { threshold: 0.25 });
function cardStop(card){ const v = card.querySelector('.cv'); cardsPlaying.delete(card); if(v){ v.classList.remove('on'); v.pause(); v.removeAttribute('src'); v.load(); } }
function cardsPlay(){
  const free = root.classList.contains('fopen') && !document.hidden && !pending && !aiBusy && !paceBusy && !dirBusy && !recording && !playing && !exportBusy && $('cconf').hidden && root.querySelector('[data-tasks]')?.hidden !== false;
  const light = s => !matchMedia('(max-width:1023px)').matches || s.previewProxy || (s.w || 0) * (s.h || 0) <= 2400000;
  // free for 2 s in a row before a card starts again: while a Reel is made the flags flip all the time, and each restart set the
  // video's src again (a new request for its blob every 700 ms, without end)
  if(!free) cardsFreeAt = 0; else if(!cardsFreeAt) cardsFreeAt = Date.now();
  const settled = free && Date.now() - cardsFreeAt >= 2000;
  const want = settled ? [...$('clips').children].filter(c => cardsOnScreen.has(c) && c.__src && !c.__src.removed && sources.includes(c.__src) && light(c.__src)).slice(0, CARD_PLAYERS) : [];
  [...cardsPlaying].forEach(c => { if(!want.includes(c)) cardStop(c); });
  want.forEach(c => { if(cardsPlaying.has(c)) return; cardsPlaying.add(c); const v = c.querySelector('.cv'); v.muted = true; v.src = c.__src.url; v.onplaying = () => v.classList.add('on'); v.play().catch(() => {}); });
}
{ const t = setInterval(() => { cardsPlay(); changeNote(); }, 700); ac.signal.addEventListener('abort', () => { clearInterval(t); cardSight.disconnect(); [...cardsPlaying].forEach(cardStop); }); }
function makeCard(f){
  const url = URL.createObjectURL(f);
  const card = document.createElement('div'); card.className='clip';
  card.innerHTML = `<canvas class="th"></canvas><video class="cv" muted loop playsinline preload="none" aria-hidden="true"></video><span class="cnum absolute left-2 top-2 z-3 grid h-7 min-w-7 place-items-center rounded-full bg-accent px-2 text-[11px] font-bold text-black"></span><span class="clip-status is-reading" role="status" aria-label="Video is being analysed" title="Analysing video"><span class="clip-status-mark">…</span></span><button class="del" title="Remove video" aria-label="Remove video">×</button><div class="meta"><div class="nm"></div><div class="dd">Waiting to analyse…</div><canvas></canvas></div>`;
  card.querySelector('.nm').textContent = f.name; $('clips').appendChild(card); renumber();
  const src = {name:f.name, file:f, url, card, spark: card.querySelector('.meta canvas'), removed:false};
  card.__src = src; cardSight.observe(card); setClipStatus(src,'reading'); card.querySelector('.del').addEventListener('click', ()=>removeVideo(src));
  return src;
}
/* ---- what was found in a clip, kept on this phone next to the clip's file ----
 * Reading a clip (action, scene changes, faces; where people speak) takes the longest part of making a Reel, and gives the
 * same answer for the same file every time. So it is kept in the saved Reels' file store ("a:"/"v:" + the file's
 * fingerprint): opening a draft again, or adding the same clip again, uses it at once. SCAN_V: raise it when the reading
 * changes so old results are read again. They go with their clip's file (lib/drafts.ts deleteDraft; keptSweep for leftovers). */
const SCAN_V = 3;
// the saved edit copies' version: 3 since 2026-12-01, when Android stopped refusing the copy's bitrate (until then the copy
// was recorded live from the player and missed pictures: a Reel froze 4-5 frames and jumped); older ones are made again
const EDIT_COPY_V = 3, LIGHT_COPY_V = 2;   // light (preview-only) copies come from the same maker: 2 since then too
// A copy written onto the device's disk (lib/disk/diskTarget.ts) is kept by its name, not put into IndexedDB as well (that
// wrote every copy a second time: ten 1 GB copies were 10 GB more on a phone); read back from the disk when wanted.
async function keptGet(pre, f){ if(typeof indexedDB === 'undefined' || !f) return null;
  try{ const r = await idb('files', 'readonly', s => s.get(pre + fileFp(f))) || null;
    if(r && r.disk && !r.blob) r.blob = await diskFile(r.disk, r.mime || 'video/mp4');
    return r; }catch(e){ return null; } }
function keptPut(pre, f, val){ if(typeof indexedDB === 'undefined' || !f) return Promise.resolve();
  const disk = val && diskNameOf(val.blob); if(disk) val = { ...val, blob: null, disk };
  return idb('files', 'readwrite', s => s.put(val, pre + fileFp(f))).catch(e => { console.info('clip reading not kept:', e && e.message); }); }
async function scanGet(src){
  const k = await keptGet('a:', src.file);
  if(!(k && k.v === SCAN_V && Math.abs((k.dur || 0) - (src.fullDur || src.dur)) < 0.05 && k.w === src.w && Array.isArray(k.samples) && k.samples.length)) return null;
  if(k.end > 0.3 && k.end < src.dur) src.dur = k.end;   // where its picture ends
  return k;
}
function scanPut(src){ keptPut('a:', src.file, { v: SCAN_V, dur: src.fullDur || src.dur, end: src.dur, w: src.w, scenes: src.scenes || [], samples: src.samples, faces: src.faces || [], faceHow: src.faceHow, reacts: src.reacts }); }
// results whose file is gone (its Reels deleted from Fast Studio or from My Reels): removed now and then
async function keptSweep(){
  try{ const keys = await idb('files', 'readonly', s => s.getAllKeys()) || [], have = new Set(keys.filter(k => String(k).startsWith('f:')).map(k => String(k).slice(2)));
    const old = keys.filter(k => /^[avp]:/.test(String(k)) && !have.has(String(k).slice(2)));
    if(old.length) await idb('files', 'readwrite', s => { old.forEach(k => s.delete(k)); });
    // the copies on the disk no draft keeps any more (a day old at least: one being made now is never taken)
    const kept = new Set(); for(const k of keys.filter(k => /^p:/.test(String(k)) && !old.includes(k))){ const r = await idb('files', 'readonly', s => s.get(k)).catch(() => null); if(r && r.disk) kept.add(r.disk); }
    await sweepDisk(kept);
  }catch(e){}
}
let previewBatchUi = null, previewBatchCompressed = 0, previewBatchDetected = 0;
// heavy clips being compressed: in the one popup, on the clips' own card (never a second window; a clip cancelled meanwhile says nothing)
function previewBatchShow(src, message, progress){
  if(clipsStopped || (src && src.removed)) return;
  // a smooth copy made behind (bgCopy) says nothing in the popup: once the clips were read, it started "Reading your
  // clips" again and the popup waited for it for ever ("Smooth copy ready (1/0)", stuck)
  if(src && src.copyQuiet) return;
  if(!tasks.has('clips') && !pending) return;   // the clips were all read: a late message never opens "Reading your clips" again
  previewBatchUi = true;
  if(!tasks.has('clips')) tasks.start('clips', 'clips', 'Reading your clips', message);
  tasks.update('clips', progress === undefined ? null : progress, message, 'Preparing your videos for smooth editing');
}
function previewBatchClose(){
  previewBatchUi = null;
  previewBatchCompressed=0; previewBatchDetected=0;
}
function clipBytes(bytes){
  if(!Number.isFinite(bytes)) return '—';
  if(bytes < 1024*1024) return (bytes/1024).toFixed(0)+' KB';
  return (bytes/1024/1024).toFixed(2)+' MB';
}
function updateClipHoverInfo(src){
  if(!src || !src.card || !src.file) return;
  // only what helps: its length and size, and whether its light copy is ready (no file name, format, bitrate, copy
  // details or errors: those are the app's insides; they go to the logs)
  const lines=[
    'Length: '+(Number.isFinite(src.dur)&&src.dur>0 ? fmt(src.dur) : '—'),
    'Size: '+clipBytes(src.file.size)+(src.w&&src.h ? ' · '+src.w+' × '+src.h : ''),
    src.previewProxy ? 'Light copy ready: smooth to edit, exported in full quality' : 'Exported in full quality',
  ];
  src.card.title=lines.join('\n');
  src.card.setAttribute('aria-label',lines.join('. '));
}
/* ---- clips from any camera: an edit copy for what plays badly or not at all here (lib/previewProxy.ts) ----
 * iPhone 4K HDR / Cinematic / slo-mo, Android 60 fps / 8K / HDR10+, GoPro, drones, mirrorless 10-bit 4:2:2, screen
 * recordings (a varying frame rate): an H.264 1080p 30 fps SDR copy, made on this device, read by the preview, the
 * clip reading and the export. What this browser cannot decode at all (ProRes, 4:2:2, old codecs) is converted by
 * Shubix (signed in, up to 95 MB). Kept with the draft on this device (v2), so a reopened Reel does not convert again. */
function whatClip(f){
  const k = [];
  if(f){ const ls = Math.max(f.width||0, f.height||0); if(ls >= 7000) k.push('8K'); else if(ls >= 3800) k.push('4K'); else if(ls > 2600) k.push(Math.round(ls/1000*10)/10 + 'K');
    if(f.hdr) k.push('HDR'); if(f.tenBit && !f.hdr) k.push('10-bit'); if(f.chroma422) k.push('camera 4:2:2');
    if(f.fps > 31) k.push(Math.round(f.fps) + ' fps'); if(f.vfr) k.push('changing frame rate'); }
  return k.length ? k.join(' · ') : 'this format';
}
// smooth copies made behind the reading (bgCopy), one at a time; the export waits for them (copiesReady)
const copyJobs = new Set(); let copyChain = Promise.resolve();
function bgCopy(src, job){
  const p = copyChain = copyChain.then(() => { if(src.removed) return null; src.copyQuiet = true; return job(); })
    .catch(err => console.info('copy not made', err)).then(() => { src.copyQuiet = false; copyJobs.delete(p); });
  copyJobs.add(p);
}
async function copiesReady(){ while(copyJobs.size) await Promise.all([...copyJobs]); }
// the clip's players move to its new file (a smooth copy made after they were given the original), where they were
function swapSrc(src){
  for(const el of src.els || []){
    el._url = src.url;
    if(!el.getAttribute('src')) continue;
    const t = el.currentTime, was = !el.paused, rate = el.playbackRate;
    const back = () => { el.removeEventListener('loadedmetadata', back); try{ el.currentTime = t; }catch(e){} el.playbackRate = rate; if(was) el.play().catch(()=>{}); };
    el.addEventListener('loadedmetadata', back); el.src = src.url;
  }
}
function setEditCopy(src, blob, w, h, how){
  src.edFile = blob; src.edW = w; src.edH = h; src.edAudio = how === 'server' || !/webm/.test(blob.type) || how === 'decoder';
  const old = src.url; src.url = URL.createObjectURL(blob); swapSrc(src); try{ if(old && old !== src.url && src.previewProxy) URL.revokeObjectURL(old); }catch(e){}
  src.previewProxy = true; src.proxySize = blob.size; src.proxyW = w; src.proxyH = h; src.proxyMime = blob.type;
  src.proxyStatus = how === 'server' ? 'Converted by Shubix' : 'Success';
  src.proxyReason = 'Smooth copy for the preview and the export (' + w + ' × ' + h + ', 30 fps, normal colours).';
  updateClipHoverInfo(src);
}
async function makeEditCopy(src, dd, facts, plan, playable){
  const label = whatClip(facts), copyT0 = performance.now();
  rlog('compress', 'Making a smooth copy of ' + src.name + ' (' + label + ')', { mb: mb2(src.file.size), w: facts && facts.width, h: facts && facts.height, fps: facts && facts.fps, codec: facts && facts.codec, plan });
  previewBatchDetected++;
  previewBatchShow(src, label[0].toUpperCase() + label.slice(1) + ' video found. Making a smooth copy so it plays without lag…', 0);
  life({ stage: 'making an edit copy', size: Math.round(src.file.size/1e6) + ' MB', res: (facts && facts.width) + 'x' + (facts && facts.height), what: label });
  src.proxyStatus = 'Making a smooth copy…'; updateClipHoverInfo(src);
  const show = (p, word) => { const n = Math.max(0, Math.min(100, Math.round(p*100))); dd.textContent = word + ' ' + n + '%'; titleProgress('copy', 'Preparing your clips', p); previewBatchShow(src, word[0].toUpperCase() + word.slice(1) + ' ' + src.name + '…', p); };
  // 1. on this device: WebCodecs, else the browser's own player feeding an encoder
  let r = null;
  if(plan && (playable || (facts && facts.decodes))){
    // tried twice when the page went to the background meanwhile (the browser may take the decoder back there)
    for(let k = 0; k < 2 && !r && !src.removed; k++){
      const seq = bgSeq;
      try{ r = await createPreviewProxy(src.file, p => show(p, 'making a smooth copy…'), plan); }catch(e){ r = null; console.info('edit copy on this device failed', e); }
      if(r || (bgSeq === seq && !isHidden())) break;
      dd.textContent = 'waiting for you to come back…'; await whenVisible();
    }
  }
  if(src.removed) return false;
  if(r && r.blob && r.blob.size){
    setEditCopy(src, r.blob, r.plan.width, r.plan.height, facts && facts.decodes ? 'decoder' : 'player'); src.edFps = r.plan.fps || 30;
  } else {
    // 2. Shubix converts it (what this browser cannot decode)
    if(src.file.size > SERVER_CONVERT_MAX_BYTES){ src.proxyStatus = 'Could not convert here'; src.edFail = 'big'; updateClipHoverInfo(src); titleDone('copy'); return false; }
    try{
      let blob = null;
      for(let k = 0; ; k++){   // the phone cut the network in the background: sent again when the page is back
        const seq = bgSeq;
        try{ blob = await convertOnServer(src.file, p => show(p, p < 0.5 ? 'sending to Shubix to convert…' : 'converting…')); break; }
        catch(e){ if(k || !(e && e.code === 'OFFLINE') || (bgSeq === seq && !isHidden())) throw e; dd.textContent = 'waiting for you to come back…'; await whenVisible(); }
      }
      if(src.removed) return false;
      if(!(await hasPicture(blob))){ const err = new Error('The converted copy has no picture'); err.code = 'CONVERT_NO_VIDEO'; throw err; }   // the original is kept
      const sc = Math.min(1, 1920/Math.max(src.w || (facts && facts.width) || 1920, src.h || (facts && facts.height) || 1080));
      const w = Math.round(((src.w || (facts && facts.width) || 1080)*sc)/2)*2, h = Math.round(((src.h || (facts && facts.height) || 1920)*sc)/2)*2;
      setEditCopy(src, blob, w, h, 'server');
    }catch(e){
      src.proxyStatus = 'Could not convert'; src.edFail = e && e.code === 'UNAUTHORIZED' || (e && e.status === 401) ? 'signin' : e && e.code === 'OFFLINE' ? 'offline' : e && (e.code === 'CORRUPTED_MEDIA' || e.code === 'CONVERT_NO_VIDEO') ? 'broken' : e && (e.code === 'CONVERT_TOO_BIG' || e.code === 'CONVERT_TOO_LONG') ? 'big' : e && (e.code === 'RATE_LIMITED' || e.code === 'CONVERT_BUSY') ? 'limit' : 'server'; src.edErr = e && e.message;
      updateClipHoverInfo(src); console.info('edit copy by Shubix failed', e); titleDone('copy'); rlog('compress', 'Smooth copy failed: ' + src.name + ' · ' + String(e && e.message || e), { code: e && e.code, why: src.edFail }, 'warn');
      return false;
    }
  }
  titleDone('copy');
  { const was = src.file.size, now = src.edFile ? src.edFile.size : 0;
    rlog('compress', 'Smooth copy ready: ' + src.name + ' · ' + mb2(was) + ' MB → ' + mb2(now) + ' MB' + (was ? ' (' + Math.round((1 - now/was)*100) + '% smaller)' : ''), { beforeMb: mb2(was), afterMb: mb2(now), w: src.edW, h: src.edH, how: src.edHow || (r ? 'this device' : 'server') }, 'info', performance.now() - copyT0); }
  previewBatchCompressed++;
  previewBatchShow(src, 'Smooth copy ready (' + previewBatchCompressed + '/' + previewBatchDetected + '). Reading your videos…', 1);
  try{ await keptPut('p:', src.file, { v: EDIT_COPY_V, edit: true, audio: !!src.edAudio, blob: src.edFile, width: src.edW, height: src.edH, mime: src.edFile.type || '', fps: r && r.plan && r.plan.fps || 30 }); }catch(e){}
  return true;
}
// what the person sees when a heavy clip could not get its copy (it is kept, but may lag)
function editCopyFailNote(src, facts){
  const why = whatClip(facts);
  const tip = src.edFail === 'limit' && src.edErr ? ' ' + src.edErr : src.edFail === 'broken' ? ' The file looks damaged or incomplete: copy it again from your phone and add it.' : src.edFail === 'signin' ? ' Sign in and add it again: Shubix converts it for you.'
    : src.edFail === 'offline' ? ' Connect to the internet and add it again: Shubix converts it for you.'
    : src.edFail === 'big' ? ' It is too big to convert online: save it as MP4 (H.264, 1080p, 30 fps) from your camera or phone and add it again.'
    : ' Save it as MP4 (H.264, 1080p, 30 fps) and add it again. On an iPhone: Settings → Camera → Formats → Most Compatible.';
  notify(src.name + ' (' + why + ') could not be made smooth on this device, so it may lag.' + tip, 'err');
}
async function compressHighResolutionPreview(src, dd){
  if(src.edFile){ if(src.proxyStatus === 'Checking preview…') src.proxyStatus = 'Smooth copy ready'; updateClipHoverInfo(src); return; }   // made already (a format the player could not open)
  const probe = await probeVideo(src.file).catch(() => null);
  const facts = { size: src.file.size, width: src.w, height: src.h, duration: src.dur, fps: probe ? probe.fps : 0, hdr: !!(probe && probe.hdr), tenBit: !!(probe && probe.tenBit), chroma422: !!(probe && probe.chroma422), vfr: !!(probe && probe.vfr) };
  src.facts = { ...facts, decodes: !!(probe && probe.decodes) };
  const isMov = /\.mov$/i.test(src.name || src.file.name || '') || /quicktime/i.test(src.file.type || '');
  const plan=previewProxyPlan(facts, isMov);
  const heavy = !!(plan && plan.forExport);
  // Reuse the copy made for this original file when a saved draft is reopened.
  const cached = await keptGet('p:', src.file);
  // (a copy kept without its picture, made before previewProxy.ts checked for one, is not used: it is made again)
  // (a copy kept at 30 fps of footage filmed at 60, made before 2026-11-30, is made again at 60: its slowed shots went in jerks)
  // (a copy kept before 2026-12-01 (v 2) may have been recorded live from the player on Android, missing pictures: made again)
  const pictured = cached && cached.blob instanceof Blob && (heavy ? cached.v === EDIT_COPY_V && cached.edit && (cached.fps || 30) >= (plan.fps || 30) : cached.v === LIGHT_COPY_V && !cached.edit && cached.blob.size < src.file.size) && await hasPicture(cached.blob);
  if(pictured){
    if(cached.edit){ src.edFile = cached.blob; src.edW = cached.width || 0; src.edH = cached.height || 0; src.edAudio = !!cached.audio; src.edFps = cached.fps || 30; }
    else src.lightFile = cached.blob;
    src.url = URL.createObjectURL(cached.blob);
    src.previewProxy = true; src.proxySize = cached.blob.size;
    src.proxyW = cached.width || 0; src.proxyH = cached.height || 0;
    src.proxyMime = cached.blob.type || cached.mime || '';
    src.proxyStatus = 'Reused saved preview'; src.proxyReason = 'Restored from this device draft cache.';
    updateClipHoverInfo(src);
    return;
  }
  if(heavy){
    // this browser decodes the original: the clip is read and the Reel made from it now, its smooth copy is made behind
    // (one at a time) and the players move to it when it is there. Else the copy first: nothing can read the clip without it.
    // On a phone the copy comes first here too: reading the 4K original, copying it behind and the preview playing the
    // originals meanwhile were three 4K HDR decodes at once, and 28 iPhone clips (4K HDR 60 fps) froze the preview of a
    // 12 GB Android phone for 10 minutes (prod, 2026-11-30). The clip is then read and played from its 960p copy.
    const job = async () => { if(!(await makeEditCopy(src, dd, src.facts, plan, true)) && !src.removed) editCopyFailNote(src, src.facts); };
    if(src.facts.decodes && !phoneLike()) bgCopy(src, job); else await job();
    return;
  }
  if(!plan){
    const longSide=Math.max(src.w||0,src.h||0), avg=src.dur>0 ? src.file.size*8/src.dur : 0;
    src.proxyStatus='Not compressed';
    src.proxyReason=longSide>960 || avg>2500000 || isMov ? 'Skipped: below minimum size, proxy estimate not smaller, or metadata outside supported limits.' : 'Not needed: resolution and bitrate are already within preview limits.';
    updateClipHoverInfo(src); return;
  }
  src.proxyStatus='Compressing…'; src.proxyReason='Target preview: '+plan.width+' × '+plan.height+' · '+(plan.bitrate/1e6).toFixed(2)+' Mbps';
  updateClipHoverInfo(src);
  // on a phone the copy comes first and the clip is read from it (clipReader's light): one decode of the big file, not
  // a copy and a reading of it at once (ten 30 s 4K clips hung phones, 2026-11-27). A computer reads now, the copy behind
  // (only with a fast encoder: a browser without H.264 in WebCodecs records the copy in real time, as long as the clip)
  if(phoneLike() && await fastEncoder(plan)) await lightCopy(src, dd, plan);
  else bgCopy(src, () => lightCopy(src, dd, plan));
}
async function lightCopy(src, dd, plan){
  previewBatchDetected++;
  previewBatchShow(src,'High-resolution video detected. Creating a lightweight editing copy…',0);
  try{
    life({stage:'compressing preview',size:Math.round(src.file.size/1e6)+' MB',res:src.w+'x'+src.h});
    const result=await createPreviewProxy(src.file,p=>{
      previewBatchShow(src,'Compressing '+src.name+' for smooth editing…',p);
      const n=Math.max(0,Math.min(100,Math.round(p*100))); dd.textContent='compressing for editing… '+n+'%';
    }, plan);
    if(src.removed) return;
    if(result && result.blob && result.blob.size<src.file.size){
      const oldUrl=src.url; src.url=URL.createObjectURL(result.blob); swapSrc(src); src.lightFile=result.blob; src.previewProxy=true; src.proxySize=result.blob.size; src.proxyW=result.plan.width; src.proxyH=result.plan.height; src.proxyMime=result.blob.type; src.proxyStatus='Success'; src.proxyReason='Downscaled preview generated successfully.';
      // Persist the compressed preview separately; export always keeps using the original File.
      await keptPut('p:', src.file, { v: LIGHT_COPY_V, blob: result.blob, width: result.plan.width, height: result.plan.height, mime: result.blob.type || '' });
      try{URL.revokeObjectURL(oldUrl);}catch(e){}
      updateClipHoverInfo(src);
      previewBatchCompressed++;
      dd.textContent='editing copy ready · analysing…';
      previewBatchShow(src,'Editing copy ready ('+previewBatchCompressed+'/'+previewBatchDetected+'). Analysing all selected videos…',1);
    }else{
      src.proxyStatus='Failed — original kept'; src.proxyReason='Browser could not create a preview smaller than 90% of the original.'; updateClipHoverInfo(src);
      previewBatchShow(src,'Could not make a smaller copy for '+src.name+'. Keeping the original and continuing analysis…',1);
    }
  }catch(error){
    src.proxyStatus='Failed — original kept'; src.proxyReason=error instanceof Error ? error.message : String(error); updateClipHoverInfo(src);
    console.info('Preview compression skipped:',error);
    previewBatchShow(src,'Compression unavailable for '+src.name+'. Keeping the original and continuing analysis…',1);
  }
}
// The browser's player cannot open this clip (ProRes, 4:2:2, HEVC on a browser without it, an unusual container):
// an edit copy from WebCodecs or from Shubix, then the clip is read from the copy. false: nothing could open it.
async function rescueClip(src, dd){
  if(src.edFile || src.rescueTried) return false;
  src.rescueTried = true;
  const cached = await keptGet('p:', src.file).catch(() => null);
  if(cached && cached.v === EDIT_COPY_V && cached.edit && cached.blob instanceof Blob && await hasPicture(cached.blob)){ setEditCopy(src, cached.blob, cached.width || 0, cached.height || 0, cached.audio ? 'server' : 'player'); return true; }
  const probe = await probeVideo(src.file).catch(() => null);
  const facts = probe ? { size: src.file.size, width: probe.width, height: probe.height, duration: probe.duration, fps: probe.fps, hdr: probe.hdr, tenBit: probe.tenBit, chroma422: probe.chroma422, vfr: probe.vfr, decodes: probe.decodes } : null;
  src.facts = facts;
  const plan = facts ? editCopyPlan(facts) : null;
  if(facts && facts.width){ src.w = src.w || facts.width; src.h = src.h || facts.height; }
  return makeEditCopy(src, dd, facts, plan, false);
}

async function readVideo(src){
  if(src.removed) return;
  const card = src.card, dd = card.querySelector('.dd');
  if(refReading){ dd.textContent = 'waiting for the Reel to match…'; dd.dataset.st = 'read'; dd.dataset.p = '0'; await refDone(); if(src.removed) return; }
  let stage = 'metadata', v = null;   // where reading stopped, for the report below
  // still reading after 2 minutes: reported too (a phone where it hangs instead of failing)
  const slow = setTimeout(() => { try{ window.__shubixReport && window.__shubixReport('clip', 'Clip still reading after 2 min at "' + stage + '" · ' + ((src.file && src.file.type) || 'no type') + ' · ' + dd.textContent, JSON.stringify({ size: src.file && src.file.size, dur: src.dur, w: src.w, h: src.h, webcodecs: typeof VideoDecoder !== 'undefined' })); }catch(x){} }, 120000);
  try{
    dd.textContent = 'Finding the best moments…'; dd.dataset.st = 'read'; dd.dataset.p = '0'; setClipStatus(src,'reading');
    // a format the browser's player cannot open: an edit copy (this device or Shubix), then the clip is read from it
    const reopen = async () => { stage = 'converting the format'; if(!(await rescueClip(src, dd))) return false; if(v){ v.removeAttribute('src'); v.load(); } v = makeVideo(src.url); stage = 'metadata'; await waitEv(v,'loadedmetadata', 15000); if(src.edFile && v.videoWidth){ src.edW = v.videoWidth; src.edH = v.videoHeight; } return true; };
    // the page is hidden: its <video> may not open before the person is back, so the clip is read by the decoder alone
    // force: the page is in view but its player gave no picture (an iPhone MOV, 'timeout loadeddata', 2026-12-10): the decoder reads it
    let facts = null; const unseen = async (force = false) => { if((!force && !isHidden()) || !src.file) return false; facts = await probeVideo(decFile(src)).catch(() => null); if(facts && !(facts.decodes && facts.duration > 0 && facts.width)) facts = null; return !!facts; };
    if(!(await unseen())){
      v = makeVideo(src.url);
      try{ await waitEv(v,'loadedmetadata', 15000); if(!isFinite(v.duration) || v.duration<=0 || !v.videoWidth) throw new Error('bad'); }
      catch(err){ if(src.removed) return; if(!(await unseen()) && !(await reopen()) && !(await unseen(true))) throw err; }
    }
    if(facts){ src.dur = facts.duration; src.w = facts.width; src.h = facts.height; } else { src.dur = v.duration; src.w = v.videoWidth; src.h = v.videoHeight; }
    if(!isFinite(src.dur) || src.dur<=0 || !src.w) throw new Error('bad');
    src.fullDur = src.dur;
    src.proxyStatus='Checking preview…'; updateClipHoverInfo(src);
    stage = 'preview compression'; await compressHighResolutionPreview(src, dd);
    if(src.removed) return;
    if(!facts && src.previewProxy){ v.removeAttribute('src'); v.load(); v=makeVideo(src.url); await waitEv(v,'loadedmetadata',15000); }
    stage = 'first picture';
    if(!facts) try{ await videoData(v); }
    catch(err){ if(src.removed) return; if(await unseen(true)){ src.dur = facts.duration; src.w = facts.width; src.h = facts.height; }
      else { if(!(await reopen())) throw err; src.dur = v.duration; src.w = v.videoWidth; src.h = v.videoHeight; stage = 'first picture'; await videoData(v); } }
    // The first decoded frame is enough for the clip's small queue thumbnail. Avoid a second iPhone seek here;
    // thumbnail choice has no effect on the Reel analysis or export. Keep the existing Android thumbnail unchanged.
    if(!facts && !IOS){ stage = 'seek'; v.currentTime = Math.min(src.dur*0.3, 2); await waitEv(v,'seeked'); }
    stage = 'thumbnail';
    const th = card.querySelector('.th'); th.width=320; th.height=180; const tg=th.getContext('2d');
    const r = Math.max(320/src.w, 180/src.h); let pic = v;
    if(facts){ const rd = await clipReader(src, 640, true); try{ pic = await rd.at(Math.min(src.dur*0.3, 2)); } finally { rd.close(); } }
    if(pic) tg.drawImage(pic,(320-src.w*r)/2,(180-src.h*r)/2,src.w*r,src.h*r);
    if(v){ v.removeAttribute('src'); v.load(); }
    if(src.removed) return;
    // action + scene changes and faces are read at the same time (two decoders): about 40% faster per clip
    const tq = performance.now(); let pm = 0, pf = 0;
    const show = () => { const f = pm*0.6 + pf*0.4; dd.textContent = 'Finding the best moments ' + Math.round(f*100) + '%'; dd.dataset.p = String(Math.round(f*100)); if(previewBatchUi) previewBatchShow(src, 'Analysing selected videos… '+Math.round((batchDone+f)/Math.max(1,batchN)*100)+'%', (batchDone+f)/Math.max(1,batchN));
      tasks.update('clips', (batchDone + f) / Math.max(1, batchN), 'Clip ' + Math.min(batchN, batchDone + 1) + ' of ' + batchN); };   // (no file names on screen)
    src.readMs = {};
    const kept = await scanGet(src);   // read before (a saved Reel opened again, or the same clip added again): used as it is
    if(kept){
      src.scenes = Array.isArray(kept.scenes) ? kept.scenes : [];
      // Older saved scan records can lack face or per-sample fields. Keep the clip usable and let its saved edit restore.
      src.samples = kept.samples.map((s, i) => ({ ...s, t: Number.isFinite(s.t) ? s.t : i * src.dur / kept.samples.length, m: Number.isFinite(s.m) ? s.m : 0, sh: Number.isFinite(s.sh) ? s.sh : 1 }));
      src.faces = Array.isArray(kept.faces) ? kept.faces : []; src.faceHow = kept.faceHow; src.readMs.kept = true; pm = pf = 1; show();
    }
    else {
      stage = 'motion and faces'; life({ stage: 'reading clips', clips: sources.length + pending, size: Math.round((src.file && src.file.size || 0) / 1e6) + ' MB', res: src.w + 'x' + src.h });
      const doMotion = () => scanMotion(src, p=>{ pm = p; show(); }).then(()=>{ src.readMs.motion = Math.round(performance.now()-tq); });
      const doFaces = () => scanFaces(src, p=>{ pf = p; show(); }).then(()=>{ src.readMs.faces = Math.round(performance.now()-tq); });
      // two decoders at once is ~40% faster, but on an iPhone it doubles the memory of a 4K video: one after the other there
      // one decode of the clip for motion and faces: half the work and the memory of two decoders. On every phone and for
      // any 4K clip (an Android phone read a 1.8 s 4K clip in 7.8 s with two 4K decoders at once)
      if(IOS || /Android/i.test(navigator.userAgent) || src.w*src.h > 4e6){
        const fsc = faceScanner(src);
        await scanMotion(src, p=>{ pm = pf = p; show(); }, fsc); src.readMs.motion = src.readMs.faces = Math.round(performance.now()-tq);
        if(!fsc) src.faces = src.faces || [];
      } else await Promise.all([doMotion(), doFaces()]);
      if(!src.removed) scanPut(src);
      // how long reading took against the clip's length, by phone and way of decoding (Admin → Errors, "Clip reading
      // speed"): iPhones always (to compare with Android), others only when slower than the clip itself
      try{ const ms = Math.round(performance.now() - tq), x = ms / 1000 / Math.max(1, src.dur), b = x < 0.5 ? '<0.5' : x < 1 ? '0.5-1' : x < 2 ? '1-2' : x < 4 ? '2-4' : '4+';
        if(IOS || x >= 1) window.__shubixReport && window.__shubixReport('perf', 'Clip reading ' + b + '× its length · ' + (IOS ? 'iPhone' : 'other') + ' · ' + (src.readMs.how || '?') + (src.h > 1920 || src.w > 1920 ? ' · 4K' : ''),
          JSON.stringify({ ms, dur: +src.dur.toFixed(1), w: src.w, h: src.h, type: src.file && src.file.type, mb: Math.round((src.file && src.file.size || 0) / 1e6), parts: src.readMs })); }catch(e){}
    }
    if(src.removed) return;
    // reactions in the clip's own sound (video-engine reactions.ts): read once, kept with the clip's scan
    if(kept && Array.isArray(kept.reacts)) src.reacts = kept.reacts;
    else { src.reacts = await clipReacts(src); if(!src.removed) scanPut(src); }
    if(src.removed) return;
    const nf = src.faces.filter(f=>f.n>0).length, shs = src.samples.map(s=>s.sh).sort((a,b)=>a-b);
    src.shMed = shs[Math.floor(shs.length/2)] || 1;
    src.bestAt = bestMoment(src.samples, src.dur, src.faces);   // its card: "Best moment 0:04" (Shared/video-engine bestMoment.ts)
    // (the new Beat Sync screens, root.bnew, write it short as their design does: "Ready · best 0:04")
    dd.textContent = root.classList.contains('bnew') ? ['Ready', (bestMomentWords(src.bestAt) || '').replace(/^Best moment/i, 'best')].filter(Boolean).join(' · ')
      : fmt(src.dur).replace(/\.\d+$/, '') + ' · ' + (src.w >= src.h ? 'Landscape' : 'Portrait') + ' · ' + (bestMomentWords(src.bestAt) || 'Ready');
    dd.dataset.st = 'ok'; dd.dataset.len = fmt(src.dur).replace(/\.\d+$/, ''); setClipStatus(src,'ready','Video analysed · '+src.w+' × '+src.h+' · '+fmt(src.dur));
    src.els = [lazyPlayer(src.url), lazyPlayer(src.url), lazyPlayer(src.url)];
    commitSource(src);
    rlog('clip', 'Clip read: ' + src.name + ' · ' + src.w + '×' + src.h + ' · ' + (+src.dur).toFixed(1) + ' s', { name: src.name, type: src.file && src.file.type, mb: mb2(src.file && src.file.size), w: src.w, h: src.h, seconds: +(+src.dur).toFixed(2),
      scenes: (src.scenes || []).length, faces: nf, samples: (src.samples || []).length, sharpness: +(+src.shMed).toFixed(3), readMs: src.readMs }, 'info', performance.now() - tq);
  }catch(e){
    if(src.removed) return;
    rlog('clip', 'Clip could not be read: ' + src.name + ' · ' + String(e && e.message || e), { stage, type: src.file && src.file.type, mb: mb2(src.file && src.file.size) }, 'error');
    setClipStatus(src,'failed','Could not read this video. Try another clip or export it again from your gallery.');
    console.warn('clip not readable:', src.name, e && e.message || e);
    // Reopening a saved edit should not fail just because optional motion/face analysis could not run again.
    // The saved edit already contains its shot choices; keep the decoded source and use neutral scan data.
    if(restoring && stage === 'motion and faces' && src.dur > 0 && src.w > 0 && src.h > 0){
      if(!Array.isArray(src.scenes)) src.scenes = [];
      if(!Array.isArray(src.samples) || !src.samples.length){
        const count = Math.max(2, Math.ceil(src.dur * 2));
        src.samples = Array.from({ length: count }, (_, i) => ({ t: Math.min(src.dur - 0.01, i * src.dur / count), m: 0, sh: 1 }));
      } else src.samples = src.samples.map((s, i) => ({ ...s, t: Number.isFinite(s.t) ? s.t : i * src.dur / src.samples.length, m: Number.isFinite(s.m) ? s.m : 0, sh: Number.isFinite(s.sh) ? s.sh : 1 }));
      if(!Array.isArray(src.faces)) src.faces = [];
      src.shMed = 1; src.els = [lazyPlayer(src.url), lazyPlayer(src.url), lazyPlayer(src.url)]; commitSource(src);
      dd.textContent = src.dur.toFixed(1) + ' s · ' + src.w + '×' + src.h; dd.dataset.st = 'ok'; dd.dataset.len = fmt(src.dur).replace(/\.\d+$/, '');
      return;
    }
    // to Admin → Errors: what the phone could not do with which kind of file, so it can be fixed for that phone
    try{ const f = src.file || {}, me = v && v.error;
      window.__shubixReport && window.__shubixReport('clip', 'Clip not readable at "' + stage + '": ' + String(e && e.message || e).slice(0, 160) + ' · ' + (f.type || 'no type') + ' · .' + String(src.name || '').split('.').pop().toLowerCase(),
        JSON.stringify({ size: f.size, dur: src.dur, w: src.w, h: src.h, ready: v && v.readyState, net: v && v.networkState, mediaError: me ? me.code + ' ' + (me.message || '') : null, webcodecs: typeof VideoDecoder !== 'undefined' })); }catch(x){}
    dd.textContent = src.edFail === 'limit' && src.edErr ? src.edErr : src.edFail === 'broken' ? 'This file looks damaged or incomplete (a copy that did not finish?). Copy it again from your phone and add it.' : src.edFail === 'signin' ? 'This camera format needs converting: sign in and add it again.' : src.edFail === 'offline' ? 'This format needs converting: connect to the internet and add it again.' : src.edFail === 'big' ? 'This camera format is too big to convert online: save it as MP4 (H.264) and add it again.' : 'This video\'s format cannot be opened here. Save it as MP4 (H.264) and add it again, or remove it with ×.'; dd.dataset.st = 'bad';
    { const t = document.createElement('b'); t.className = 'block text-danger'; t.textContent = "Couldn't read this video"; dd.prepend(t); }   // (board Desk-3: the card says so first)
    card.style.borderColor = 'var(--drop)'; card.dataset.bad = '1';
  }finally{ clearTimeout(slow); }
}
// Do the clips have a sound of their own? Then the person chooses what the Reel keeps (Mute it is the default).
let clipSoundTold = false;
async function clipSoundCheck(){
  const box = $('clipsnd'); if(!box) return;
  if(kind === 'talk' || !sources.length){ box.hidden = true; return; }
  let any = false;
  for(let i=0;i<sources.length && !any;i++){ const P = await clipPcm(i); if(!P) continue; let q = 0, n = 0; for(let k=0;k<P.x.length;k+=64){ q += P.x[k]*P.x[k]; n++; } if(Math.sqrt(q/Math.max(1,n)) > 0.004) any = true; }
  const was = !box.hidden;
  box.hidden = !any || kind === 'talk';
  // said once: what happens to it, and where to change it
  if(!box.hidden && !was && !clipSoundTold){ clipSoundTold = true; notify((au.clip || 'mute') === 'mute' ? "Your clips' own sound is muted under the song. Change it in Music." : "Your clips' own sound: change it in Music."); }
  [...$('csnd').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.c === (au.clip || 'mute'))));
}
$('csnd').addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return;
  au = { ...au, clip: b.dataset.c }; [...$('csnd').children].forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  if(au.clip === 'voices') speechScan();
  autoTools(); applyVo(); clipMixKey = ''; if(!playing) redrawFrame();
  notify(au.clip === 'mute' ? "The clips' own sound is muted." : au.clip === 'voices' ? 'Only the voices in your clips are kept.' : "All of your clips' sound is kept, under the song.");
}, SIG);
function finishAdding(){
  if(clipsStopped){ if(unreadClips().length){ tasks.clear('clips'); return; } clipsStopped = false; }   // cancelled: nothing to say (all were read by then: as usual)
  previewBatchClose();
  remakeOk();
  { const order = [...$('clips').children].map(c => c.__src).filter(s => sources.includes(s)); if(order.length === sources.length) sources.splice(0, sources.length, ...order); }   // read in turn: the cards' order (askOrder)
  updateQ(); $('clearv').hidden = !$('clips').children.length; clipSoundCheck();
  // Clips is done before its task says so: Make Reel pressed while they were read waits on that "done" (flow.ts), and
  // seeing no clips read at that moment it gave up, closed the popup and Make Reel had to be pressed again
  if(sources.length) $('s2').classList.add('done');
  if(sources.length) tasks.done('clips', sources.length + ' clip' + (sources.length > 1 ? 's' : '') + ' ready' + (buf || kind === 'talk' ? ' · making your Reel' : ' · now choose a song'));
  else tasks.fail('clips', 'These videos do not play here. Try MP4 or MOV.');
  if(sources.length){ if(buf || kind === 'talk') makeEdit(); if(kind !== 'talk' && !aiHeld) aiRun(); footCheckSoon(); }
  if(tplWaiting){ tplNeed = false; tplApplySoon(); }
}
/* =============== TALKING VIDEOS (talking head, vlog, tutorial) ===============
 * The clips' own voice is the sound of the Reel. Where people speak is found on the phone (Silero VAD; loudness when it
 * cannot run); the silences between sentences are cut (tight / natural / relaxed pauses, or none), each take keeps its
 * order, and a jump cut inside one take is framed closer (a punch-in) so it reads as intended. The voice is brought to
 * one loudness; the song, if there is one, plays under it and steps back further while someone speaks. That one sound
 * track becomes the edit's audio, so preview, captions (the voice is what is transcribed) and export work as usual. */
/* ---- voice noise cleanup: RNNoise (Xiph, BSD; WebAssembly build Apache-2.0) over the voice, 10 ms frames at 48 kHz ----
 * Traffic, fans, crowd and hiss come down, the voice stays. Run once per clip (and on a voiceover), before speech is looked
 * for, so finding the pauses works better in noise too. Its 10 ms delay is taken out. */
let denoiseOn = true, rnP = null;
async function resampleTo(x, from, to){
  if(from === to) return x;
  const n = Math.ceil(x.length*to/from), oc = new OfflineAudioContext(1, n, to), b = oc.createBuffer(1, x.length, from); b.copyToChannel(x, 0);
  const s = oc.createBufferSource(); s.buffer = b; s.connect(oc.destination); s.start(); return (await oc.startRendering()).getChannelData(0).slice();
}
async function denoise(pcm, sr){
  if(!loadRnnoise) throw new Error('not built in');
  const R = await (rnP ??= loadRnnoise().then(m => m.Rnnoise.load()).catch(e => { rnP = null; throw e; }));
  const x = await resampleTo(pcm, sr, 48000), F = R.frameSize, st = R.createDenoiseState(), y = new Float32Array(x.length), fr = new Float32Array(F), D = F;   // RNNoise's delay: one frame
  try{
    for(let i=0;i<x.length;i+=F){
      for(let k=0;k<F;k++) fr[k] = (x[i+k] || 0)*32768;
      st.processFrame(fr);
      for(let k=0;k<F;k++){ const o = i + k - D; if(o >= 0 && o < y.length) y[o] = fr[k]/32768; }
      { const b = breatheSoon(); if(b) await b; }   // a pause every 30 ms of work: the page answers taps
    }
  } finally { st.destroy(); }
  return resampleTo(y, 48000, sr);
}
let kind = 'music', talkPace = 'natural', talkMusic = 0.09, talk = null, talkToken = 0;
// what was done to the talk (Ready's "What Shubix did", the Vlog / Talking video design 2026-12-14): its length before and
// after, the parts kept (seconds of all the clips end to end), the retakes left out
let talkStat = null;
// AI dub (components/studio/dub.ts): the talk's voice in another language, made once per talk + language + voice
let dub = null, dubLang = '', dubVoice = '', dubToken = 0;
const PACE = { tight: { pre: 0.08, post: 0.12, merge: 0.22 }, natural: { pre: 0.12, post: 0.2, merge: 0.42 }, relaxed: { pre: 0.18, post: 0.3, merge: 0.8 } };
const VOICE_RMS = 0.12;   // about -18 dBFS of speech: room for the music and the limiter
async function voiceOf(src){
  if(src.voice) return src.voice;
  // each step's time goes to the Reel's log (Admin → Errors): where a phone stalls on a Talking Reel (an iPhone hung, 2026-12-07)
  const vt0 = performance.now(), vt = { mb: mb2(src.file ? src.file.size : 0) }, lap = (k) => { vt[k] = Math.round(performance.now() - vt0); };
  let ab = null;   // the clip's sound in one mono line, read piece by piece (clipMono: a long talk never whole in stereo)
  try{ ab = await clipMono(src.file); }catch(e){ ab = null; if(src.edFile && src.edAudio){ try{ ab = await clipMono(new File([src.edFile], 'copy.' + (/webm/.test(src.edFile.type) ? 'webm' : 'mp4'), { type: src.edFile.type })); }catch(e2){ ab = null; } } }
  if(!ab || ab.x.length / ab.sr < 0.3){ src.voice = { has: false }; return src.voice; }
  const sr = ab.sr, pcm = ab.x; lap('soundMs'); vt.sec = Math.round(pcm.length / sr);
  let pk = 0; for(let i=0;i<pcm.length;i+=8) pk = Math.max(pk, Math.abs(pcm[i]));
  if(pk < 0.003){ src.voice = { has: false }; return src.voice; }   // a silent track
  let clean = null;
  try{ clean = await denoise(pcm, sr); }catch(e){ console.info('noise cleanup not used:', e && e.message); }
  lap('cleanMs');
  let probs = null, hop = 512/16000, how = 'ai';
  const keptV = await keptGet('v:', src.file);   // where people speak, found before for this clip
  if(keptV && keptV.v === SCAN_V && keptV.probs){ probs = keptV.probs; hop = keptV.hop; }
  else if(speechProbs){ try{ probs = await speechProbs(clean || pcm, sr); if(probs) keptPut('v:', src.file, { v: SCAN_V, probs, hop }); }catch(e){ console.info('speech model not used:', e && e.message); } }
  if(!probs){   // loudness: 10 dB over the quiet floor of the clip counts as speech
    how = 'level'; const n = Math.floor(pcm.length/(hop*sr)), db = new Float32Array(n), w = Math.round(hop*sr);
    for(let k=0;k<n;k++){ let s2 = 0; for(let i=k*w;i<(k+1)*w;i+=2) s2 += pcm[i]*pcm[i]; db[k] = 10*Math.log10(s2/(w/2) + 1e-10); }
    const floor = Float32Array.from(db).sort()[Math.floor(n*0.1)] || -60; probs = db.map(v => v > floor + 10 ? 0.9 : v > floor + 6 ? 0.4 : 0.1);
  }
  lap('speechMs'); rlog('talk', 'Voice found in ' + src.name + ' (' + how + ')', vt, 'info', vt.speechMs);
  src.voice = { has: true, raw: pcm, clean, get pcm(){ return denoiseOn && this.clean ? this.clean : this.raw; }, sr, probs, hop, how };
  return src.voice;
}
// speech parts of a clip in seconds: in above 0.5, out after 0.2 s below 0.35, then padded and short pauses kept
function speechParts(v, dur, pace){
  if(pace === 'off') return [[0, dur]];
  const P = PACE[pace] || PACE.natural, out = [], h = v.hop; let on = -1, low = 0;
  v.probs.forEach((p, k) => { if(on < 0){ if(p > 0.5) on = k; } else if(p < 0.35){ if(++low*h >= 0.2){ out.push([on*h, (k-low+1)*h]); on = -1; low = 0; } } else low = 0; });
  if(on >= 0) out.push([on*h, v.probs.length*h]);
  const pad = out.filter(([a,b]) => b - a >= 0.12).map(([a,b]) => [Math.max(0, a - P.pre), Math.min(dur, b + P.post)]), merged = [];
  for(const s of pad){ const L = merged[merged.length-1]; if(L && s[0] - L[1] < P.merge) L[1] = Math.max(L[1], s[1]); else merged.push(s.slice()); }
  return merged.filter(([a,b]) => b - a >= 0.25);
}
// where to split a long take: the quietest moment (lowest speech probability) 2.5-4.5 s in
function splitPoint(v, a, b){
  const h = v.hop; let best = Math.min(b, a + 3.2), bp = Infinity;
  for(let t = a + 2.5; t <= Math.min(b - 1, a + 4.5); t += h){ const p = v.probs[Math.round(t/h)] ?? 1; if(p < bp){ bp = p; best = t; } }
  return best;
}
function rmsOf(x, gate = 0.01){ let s2 = 0, n = 0; for(let i=0;i<x.length;i+=4){ const v = x[i]; if(Math.abs(v) > gate){ s2 += v*v; n++; } } return Math.sqrt(s2/Math.max(1, n)); }
// Retakes (Shared/video-engine retakes.ts): a line the creator stopped and said again soon after is left out, the last
// take kept, as an editor does. Found from the captions' words once they are heard (no second transcription: the words
// move with their parts), for the clips, pace and cleanup they were heard with; not for a dubbed talk or a saved Reel.
let talkDrop = { base: '', keys: new Set() };
const talkBase0 = () => sources.map(s => fpOf(s)).join(',') + '|' + talkPace + '|' + (denoiseOn ? 'clean' : 'raw');
const partKey = p => p.si + ':' + p.a.toFixed(2);
function dropRetakes(lang){
  if(kind !== 'talk' || !talk || keepSaved || dub || !capAll || capAll.from) return false;
  const base0 = talkBase0(); if(talkDrop.base === base0) return false;   // these clips' words were looked at already
  talkDrop = { base: base0, keys: new Set() };
  const parts = talk.parts, { drop } = findRetakes(parts, capAll.words);
  if(!drop.length) return false;
  drop.forEach(i => talkDrop.keys.add(partKey(parts[i])));
  const T = parts.reduce((q, p, i) => drop.includes(i) ? q : q + p.b - p.a, 0);
  capCache.set('talk|' + base0 + '|' + T.toFixed(2) + '|' + (0).toFixed(2) + '|' + lang, { from: 0, words: wordsWithout(parts, capAll.words, drop) });
  notify(drop.length + (drop.length > 1 ? ' retakes' : ' retake') + ' left out: the line you said again is kept');
  buildTalk(); return true;
}
async function buildTalk(){
  delete root.dataset.nomake;   // set again below when these clips have no voice (flow.ts shows it on Next)
  const token = ++talkToken;
  if(!sources.length) return;
  stopAll();
  $('s3st').textContent = 'Finding where you speak…';
  for(const src of sources){ await voiceOf(src); if(token !== talkToken) return; }
  const parts = [];
  sources.forEach((src, si) => { if(!src.voice.has) return; for(const [a,b] of speechParts(src.voice, src.dur, talkPace)) parts.push({ si, a, b }); });
  // the retakes found in these clips' words (dropRetakes) stay out
  let retakes = 0;
  if(talkDrop.base === talkBase0() && talkDrop.keys.size) for(let k = parts.length - 1; k >= 0; k--) if(talkDrop.keys.has(partKey(parts[k]))){ parts.splice(k, 1); retakes++; }
  const mute = sources.filter(s => !s.voice.has).length;
  if(!parts.length){ root.dataset.nomake = 'No voice found: add a clip where you talk'; $('s3st').textContent = 'No voice found in these clips'; showMsg('We could not hear anyone talking in these clips. For a Beat Reel, choose "Beat Reel" at the top.', true); return; }
  const sr = getCtx().sampleRate, T = parts.reduce((q,p)=>q + p.b - p.a, 0), N = Math.round(T*sr); let voice = new Float32Array(N), act = new Float32Array(N);
  // the voice: the parts end to end, 8 ms fades at every join (no clicks), one loudness for every clip
  const fade = Math.round(0.008*sr); let o = 0;
  for(const p of parts){
    const v = sources[p.si].voice, g = VOICE_RMS/Math.max(0.005, rmsOf(v.pcm)), a = Math.round(p.a*v.sr), n = Math.min(N - o, Math.round((p.b - p.a)*sr));
    p.t0 = o/sr;
    for(let i=0;i<n;i++){ const j = a + Math.round(i*v.sr/sr); let x = (v.pcm[j] || 0)*g; if(i < fade) x *= i/fade; else if(i > n - fade) x *= (n - i)/fade; voice[o+i] = x;
      act[o+i] = (v.probs[Math.floor((p.a + i/sr)/v.hop)] || 0) > 0.5 ? 1 : 0; }
    o += n; p.t1 = o/sr;
  }
  // AI dub: the dubbed voice in place of the person's own (same length: each sentence starts where it was said)
  const orig = voice, base = sources.map(s=>fpOf(s)).join(',') + '|' + talkPace + '|' + (denoiseOn ? 'clean' : 'raw') + '|' + T.toFixed(2);
  const dubbed = !!(dub && dub.base === base && dub.sr === sr && dub.pcm.length === N);
  if(dubbed){ voice = dub.pcm; act = activity(dub.pcm, sr); }
  // the music under it: the song's best part as long as the talk (repeated if the talk is longer), at one loudness,
  // stepping back while someone speaks (80 ms down, 400 ms back up)
  const mix = getCtx().createBuffer(2, N, sr);
  for(let c=0;c<2;c++) mix.getChannelData(c).set(voice);
  if(song && talkMusic > 0){
    const W = song.buf, st = W.duration > T + 0.5 ? bestPart(T) : 0, gm = talkMusic*VOICE_RMS/Math.max(0.005, rmsOf(song.mono)), ws = W.sampleRate;
    const dn = Math.exp(-1/(0.08*sr)), up = Math.exp(-1/(0.4*sr)); let env = 1;
    const chans = [W.getChannelData(0), W.getChannelData(Math.min(1, W.numberOfChannels-1))];
    for(let i=0;i<N;i++){
      const target = act[i] ? 1 : 2.2; env = target < env ? target + (env - target)*dn : target + (env - target)*up;
      let ts = st + i/sr; if(ts >= W.duration) ts = ts % W.duration;
      const j = Math.floor(ts*ws), edge = Math.min(1, i/(0.3*sr), (N - i)/(0.6*sr));
      for(let c=0;c<2;c++) mix.getChannelData(c)[i] += chans[c][j]*gm*env*edge;
    }
  }
  if(token !== talkToken) return;
  buf = mix; mono = new Float32Array(N); { const L = mix.getChannelData(0), R = mix.getChannelData(1); for(let i=0;i<N;i++) mono[i] = (L[i] + R[i])/2; }
  normGain = 1; secStart = 0; beats = []; period = 0.5; peaks = []; peakS = [];
  talk = { voice, orig, base, sr, parts, songKey: song && talkMusic > 0 ? song.key : '', sig: base + (dubbed ? '|dub:' + dub.lang + ':' + dub.voice : '') };
  // the shots: one per part; a long one is split at its quietest moment; a jump cut inside one take is a punch-in
  const shots = [];
  for(const p of parts){
    const v = sources[p.si].voice; let a = p.a, t0 = p.t0;
    while(p.b - a > 5){ const m = splitPoint(v, a, p.b); shots.push({ si: p.si, in: a, start: t0, end: t0 + (m - a) }); t0 += m - a; a = m; }
    shots.push({ si: p.si, in: a, start: t0, end: p.t1 });
  }
  const useCount = sources.map(()=>0);
  const keptUk = ukKeep();
  // the talking video is shown as it was filmed (2026-11-27, the creator's ask): no punch-in on a jump cut, and a video
  // wider than the Reel is fitted whole over its own blurred copy, not cut down at its sides
  const [cW, cH] = SIZES[aspect];
  edit = shots.map((sh) => {
    const src = sources[sh.si], e = { start: sh.start, end: sh.end, type: 'cut', fx: 'Hard cut', tr: 'hard', efx: 'none', sp: SPEED.normal,
      src: sh.si, in: sh.in, scaleR: 1, cx: 0.5, cy: 0.45, face: 0, fs: 0, mot: 0, ov: 0, el: src.els[(useCount[sh.si]++)%3], dirWhy: '', why: '' };
    if(src.w && src.h && src.w/src.h > (cW/cH)*1.15) e.cs = { fit: true, bg: 'blur' };
    const fz = (src.faces || []).filter(f => f.n > 0 && f.t >= sh.in && f.t <= sh.in + (sh.end - sh.start));
    if(fz.length){ e.face = fz.length/Math.max(1, (src.faces || []).filter(f => f.t >= sh.in && f.t <= sh.in + (sh.end - sh.start)).length);
      e.cx = fz.reduce((q,f)=>q + f.fx, 0)/fz.length; e.cy = fz.reduce((q,f)=>q + f.fy, 0)/fz.length; e.fs = fz.reduce((q,f)=>q + (f.fs || 0), 0)/fz.length; }
    e.kf = keyframesFor(e); e.beatsIn = [];
    return e;
  });
  plan = edit.map(e => ({ start: e.start, end: e.end, type: e.type, fx: e.fx, sp: e.sp, tr: e.tr, efx: e.efx, acc: e.acc, ak: e.ak, ref: e.ref, flick: e.flick, trd: e.trd, trRev: e.trRev, black: e.black }));
  setCanvas(); edit.forEach(e=>camAt(e, 0)); renderEDL(); drawMusic();
  $('s3').classList.remove('locked'); $('s3').classList.add('done');
  const total = sources.reduce((q,s)=>q + s.dur, 0), how = sources.some(s => s.voice.how === 'level') ? ' (by loudness)' : '';
  { const at = []; let off = 0; sources.forEach(s => { at.push(off); off += s.dur; });
    talkStat = { total, talk: T, cut: talkPace !== 'off' ? Math.max(0, total - T) : 0, retakes, kept: parts.map(p => [+(at[p.si] + p.a).toFixed(2), +(at[p.si] + p.b).toFixed(2)]) }; }
  $('s3st').textContent = edit.length + ' shots · ' + fmt(T) + ' of talk from ' + fmt(total) + ' of clips' + (talkPace !== 'off' ? ' · ' + fmt(total - T) + ' of pauses cut' + how : '') + (retakes ? ' · ' + retakes + ' retake' + (retakes > 1 ? 's' : '') + ' left out' : '');
  $('mdur').textContent = fmt(T);
  $('tinfo').textContent = mute ? mute + ' clip' + (mute > 1 ? 's' : '') + ' without a voice left out' : '';
  $('xmsg').hidden = true;
  ['play','remix','export','cover'].forEach(id=>$(id).disabled=false);
  if(capsOn) loadCaptions();
  ukRestore(keptUk);
  if(talkKfs && talkKfs.length === edit.length){ edit.forEach((e, k) => { if(talkKfs[k]) e.uk = talkKfs[k].map(q => ({ ...q })); }); }
  talkKfs = null;
  captureLoop(); editGen++;
  if(dubLang && tts && !dubbed) makeDub();   // the clips or the pauses changed: the dub follows (speech already made is kept in the browser)
  autoCaptions();
}
// AI dub: the words of the talk (its own voice), in sentences, translated, each spoken by an AI voice where it was said
async function makeDub(){
  const token = ++dubToken;
  if(!dubLang){ tasks.clear('dub'); if(dub){ dub = null; await buildTalk(); saveNow(); } return; }
  if(kind !== 'talk' || !talk || !tts || !tts.voices.length) return;
  const voiceKey = dubVoice || tts.voices[0].key, base = talk.base, sr = talk.sr, src = talk.orig || talk.voice, lang = dubLang;
  if(dub && dub.base === base && dub.lang === lang && dub.voice === voiceKey && talk.voice === dub.pcm) return;
  const name = (DUB_LANGS.find(l => l[0] === lang) || [lang, lang])[1];
  if(src.length/sr > DUB_MAX_SECONDS){ tasks.fail('dub', 'AI dub works on talks up to 3 minutes. Cut the clips shorter, then try again.'); return; }
  tasks.start('dub', 'voice', 'AI dub: ' + name, 'Listening to the words…');
  try{
    let r = await apiFetch('/api/studio/transcribe?lang=' + encodeURIComponent($('caplang').value), { method:'POST', headers:{'Content-Type':'audio/wav'}, body: await songWav(src, sr, 0), signal: ac.signal });
    let j = await r.json().catch(()=>({}));
    if(!r.ok) throw new Error((j.error && j.error.message) || ('The words could not be heard (' + r.status + ').'));
    const segs = dubSegments(Array.isArray(j.words) ? j.words : []).slice(0, 120);
    if(!segs.length) throw new Error('No words were heard in this video, so there is nothing to dub.');
    if(token !== dubToken) return;
    tasks.update('dub', 0.15, 'Translating into ' + name + '…');
    r = await apiFetch('/api/studio/translate', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ to: lang, lines: segs.map(s => ({ i: s.i, text: s.text.slice(0, 160) })) }), signal: ac.signal });
    j = await r.json().catch(()=>({}));
    if(!r.ok) throw new Error((j.error && j.error.message) || ('The translation failed (' + r.status + ').'));
    const tr = new Map((j.lines || []).map(l => [l.i, l.text])), spoken = [];
    for(const [k, s] of segs.entries()){
      if(token !== dubToken) return;
      tasks.update('dub', 0.2 + 0.75*k/segs.length, 'Speaking ' + (k + 1) + ' of ' + segs.length + '…');
      spoken.push(await tts.speak(tr.get(s.i) || s.text, voiceKey));
    }
    if(token !== dubToken || !talk || talk.base !== base) return;
    const placed = placeDub(segs, spoken, src.length, sr, VOICE_RMS);
    dub = { base, sr, lang, voice: voiceKey, pcm: placed.pcm };
    await buildTalk();
    tasks.done('dub', 'Dubbed into ' + name + (placed.stretched ? ' · ' + placed.stretched + ' sentence' + (placed.stretched > 1 ? 's' : '') + ' spoken a little faster to fit' : ''));
    saveNow();
  }catch(err){ if(err && err.name === 'AbortError') return; console.warn('dub', err); if(token === dubToken) tasks.fail('dub', (err && err.message) || 'The dub could not be made. Please try again.'); }
}
function setKind(k){
  remakeOk();
  if(recording || k === kind) return;
  delete root.dataset.nomake;
  kind = k; if(playing) stopAll();
  [...$('kind').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.k === k)));
  root.classList.toggle('talkmode', k === 'talk');
  $('s1').querySelector('h2').textContent = k === 'talk' ? 'Music (optional)' : 'Music';
  $('s2').querySelector('h2').textContent = k === 'talk' ? 'Your talking clips' : 'Clips';
  $('talkrow').hidden = k !== 'talk'; $('lenrow').hidden = k === 'talk' || !song;
  if(k === 'talk'){ $('s2').classList.remove('locked'); $('s1st').textContent = song ? 'Plays quietly under the voice' : 'Optional: a song to play quietly under the voice'; }
  else if(!song) $('s2').classList.add('locked');
  capAll = null; capWords = null; capLines = null;
  clipSoundCheck();   // a talking Reel's sound is its clips' own: no choice to make
  if(k === 'talk'){ if(sources.length) buildTalk(); }
  else if(song){ useSection(); } else { edit = []; renderEDL(); drawFrame(0); }
}
$('kind').addEventListener('click', e => { const b = e.target.closest('button'); if(b) setKind(b.dataset.k); }, SIG);
// /create/talking (or music, photo): Home's "Talking Reel" / "Music Reel" / "Photo Reel" open the studio on that kind
// (after the whole studio is set up: setKind uses state declared further down, e.g. the captions)
/* ---- "Try it with our sample clips": someone with no clips at hand sees what the app does in a minute. The sample
 * (a song and a few clips, public/samples/manifest.json: { song, songName?, clips: [...], credit? }) is loaded like the
 * person's own files. No manifest: the button stays hidden. /create/music?sample=1 starts it straight away. ---- */
let sampleInfo = null;
async function sampleRun(){
  const b = $('fsample'); if(!sampleInfo || (b && b.disabled)) return;
  if(b){ b.disabled = true; b.textContent = 'Loading the sample…'; }
  try{
    const get = async (name, type) => { const r = await fetch('/samples/' + encodeURIComponent(name)); if(!r.ok) throw new Error(name); const bl = await r.blob(); return new File([bl], name, { type: bl.type || type, lastModified: 1 }); };
    const [songF, ...clipsF] = await Promise.all([get(sampleInfo.song, 'audio/mpeg'), ...sampleInfo.clips.map(c => get(c, 'video/mp4'))]);
    const go = root.querySelector('[data-fnext]'); if(go && root.dataset.fstep === 'intro') go.click();
    loadMusic(songF); addVideos(clipsF);
    if(sampleInfo.credit) notify(sampleInfo.credit);
  }catch(err){ console.warn('sample not loaded:', err); notify('The sample could not be loaded. Please try your own clips.', 'err'); }
  finally{ if(b){ b.disabled = false; b.textContent = 'No clips with you? Try it with our sample clips'; } }
}
$('fsample').addEventListener('click', sampleRun, SIG);
fetch('/samples/manifest.json').then(r => r.ok ? r.json() : null).then(m => {
  if(!m || !m.song || !Array.isArray(m.clips) || !m.clips.length) return; sampleInfo = m;
  const b = $('fsample'); if(b && (root.dataset.fkind || 'music') === 'music') b.hidden = false;
  if(new URLSearchParams(location.search).get('sample') === '1') sampleRun();
}).catch(() => {});
queueMicrotask(() => { if(ac.signal.aborted) return; const q = new URLSearchParams(location.search), t0 = q.get('tpl');
  // the kind: /create/music|talking|photo (the Create flow's addresses)
  const k0 = ({ music: 'music', talking: 'talk', photo: 'photo' })[location.pathname.split('/')[2]];
  // a template from Home or Templates: /create/edit?tpl=<template> (picked as if tapped)
  const pick = () => { const b = TEMPLATES[t0] && root.querySelector('#tpl [data-t="' + CSS.escape(t0) + '"]'); if(b){ b.click(); return true; } return false; };
  if(t0 && pick()) return;
  // one the administrator added since the last visit: wait for the server's list
  if(t0){ tplReady.then(() => { if(!ac.signal.aborted && !pick()) kindFromPath(); }); return; }
  kindFromPath();
  function kindFromPath(){
  if(k0 === 'photo'){ const b = $('photokind'); if(b){ b.click(); return; } }
  if(k0 === 'talk' || k0 === 'music'){ const b = root.querySelector('#kind [data-k="' + k0 + '"]'); if(b) b.click(); else setKind(k0); } } });
function setDenoise(on){ denoiseOn = on; $('dn1').checked = on; $('dn2').checked = on; capAll = null; if(kind === 'talk'){ if(sources.length) buildTalk(); } else if(vo){ applyVo(); afterVo(); } }
$('dn1').addEventListener('change', e => setDenoise(e.target.checked), SIG); $('dn2').addEventListener('change', e => setDenoise(e.target.checked), SIG);
$('tpace').addEventListener('click', e => { const b = e.target.closest('button'); if(!b || recording) return; talkPace = b.dataset.p;
  [...$('tpace').children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); buildTalk(); }, SIG);
$('tmusic').addEventListener('click', e => { const b = e.target.closest('button'); if(!b || recording) return; talkMusic = +b.dataset.v;
  [...$('tmusic').children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); buildTalk(); }, SIG);

function removeVideo(src){
  if(recording) return;
  remakeOk();
  if(playing){ pos = curTime(); stopAll(); }
  src.removed = true;
  const k = sources.indexOf(src); if(k>=0) sources.splice(k,1);
  (src.els||[]).forEach(v=>{ v.pause(); v.removeAttribute('src'); v.load(); });
  setTimeout(()=>URL.revokeObjectURL(src.url), 1000);
  src.card.remove(); renumber();
  $('clearv').hidden = !$('clips').children.length;
  if(sources.length){ makeEdit(); }
  else { edit = []; renderEDL(); drawFrame(0); $('s2').classList.remove('done'); $('s3').classList.add('locked'); $('s3').classList.remove('done');
    $('s3st').textContent = 'The edit appears once there are clips'; ['play','remix','export','cover'].forEach(id=>$(id).disabled=true); $('xmsg').hidden = true; }
  updateQ();
}
$('clearv').onclick = () => { if(recording) return; if(playing) stopAll();
  [...$('clips').children].map(c=>c.__src).filter(Boolean).forEach(s=>{ s.removed = true; (s.els||[]).forEach(v=>{ v.pause(); v.removeAttribute('src'); v.load(); }); setTimeout(()=>URL.revokeObjectURL(s.url), 1000); s.card.remove(); });
  sources.length = 0; pos = 0; removeVideoCleanup(); };
function removeVideoCleanup(){ $('clearv').hidden = true; edit = []; renderEDL(); drawFrame(0); $('s2').classList.remove('done'); $('s3').classList.add('locked'); $('s3').classList.remove('done');
  $('s3st').textContent = 'The edit appears once there are clips'; ['play','remix','export','cover'].forEach(id=>$(id).disabled=true); updateQ(); }
$('addv').onclick = () => $('vfile').click();
$('vfile').addEventListener('change', e=>{ const fl = [...e.target.files]; e.target.value=''; addVideos(fl); });
const dz = $('dropzone');
dz.addEventListener('click', ()=>$('vfile').click());
dz.addEventListener('keydown', e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); $('vfile').click(); } });
['dragenter','dragover'].forEach(ev=>dz.addEventListener(ev, e=>{ e.preventDefault(); dz.classList.add('over'); }));
['dragleave','drop'].forEach(ev=>dz.addEventListener(ev, e=>{ e.preventDefault(); dz.classList.remove('over'); }));
dz.addEventListener('drop', e=>addVideos(e.dataTransfer.files));

let aspect = '1:1';   // a new Reel is edited square; Export's Format gives it the shape it is posted in (a saved Reel keeps its own)
const SIZES = {'9:16':[1080,1920], '4:5':[1080,1350], '1:1':[1080,1080], '16:9':[1920,1080], '3:4':[1080,1440], '4:3':[1440,1080], '2:1':[1920,960], '2.35:1':[1920,816]};   // + CapCut's other formats   // Instagram / YouTube full HD
$('aspect').addEventListener('click', e=>{ const b=e.target.closest('button'); if(!b) return; aspect=b.dataset.a; root.dataset.asp = aspect; // the preview card takes this shape too
  [...$('aspect').children].forEach(x=>x.setAttribute('aria-pressed', x===b)); setCanvas(); if(edit.length && !playing && !recording) captureLoop();
  if(!$('xsheet').hidden) sheetPaint(); }); // Export's Format: its size line follows

/* =============== STEP 3: AUTO-EDIT =============== */
let edit = [], seed = 1, autoHookUsed = false, autoHookOff = false;   // autoFinish: the opening words
// Opening text: None unless the person chose Auto (2026-11-28, the owner: no words over a Reel by default)
let hookNone = true; try{ hookNone = localStorage.getItem('shubix.openText') !== 'auto'; }catch(e){}
function rng(){ seed = (seed*16807) % 2147483647; return (seed-1)/2147483646; }
// Window statistics in O(log n): prefix sums over the clip's samples and faces (built once per clip). The edit scores
// thousands of windows, so a plain loop here froze the page on long videos.
function statsIndex(src){
  if(src._st && src._st.cd) return src._st;   // (an index kept from before `cd` was in it is made again)
  const S = src.samples, n = S.length, T = new Float64Array(n), cm = new Float64Array(n+1), cb = new Float64Array(n+1), cc = new Float64Array(n+1), cs = new Float64Array(n+1), cd = new Float64Array(n+1);
  // cd: how many readings so far are black (brightness under 0.08), so a window knows how much of it is
  for(let i=0;i<n;i++){ T[i]=S[i].t; cm[i+1]=cm[i]+S[i].m; cb[i+1]=cb[i]+S[i].b; cc[i+1]=cc[i]+S[i].cx*S[i].m; cs[i+1]=cs[i]+S[i].sh; cd[i+1]=cd[i]+(S[i].b < 0.08 ? 1 : 0); }
  const F = src.faces || [], k = F.length, FT = new Float64Array(k), cn = new Float64Array(k+1), cfx = new Float64Array(k+1), cfy = new Float64Array(k+1), cfs = new Float64Array(k+1);
  for(let i=0;i<k;i++){ const f=F[i], on=f.n?1:0; FT[i]=f.t; cn[i+1]=cn[i]+on; cfx[i+1]=cfx[i]+(on?f.fx:0); cfy[i+1]=cfy[i]+(on?f.fy:0); cfs[i+1]=cfs[i]+(on?f.fs:0); }
  return (src._st = {T, cm, cb, cc, cs, cd, FT, cn, cfx, cfy, cfs});
}
const lowerB = (A, x) => { let lo=0, hi=A.length; while(lo<hi){ const m=(lo+hi)>>1; if(A[m]<x) lo=m+1; else hi=m; } return lo; };
const upperB = (A, x) => { let lo=0, hi=A.length; while(lo<hi){ const m=(lo+hi)>>1; if(A[m]<=x) lo=m+1; else hi=m; } return lo; };
// the part of a clip that is footage (video-engine clipUse.ts), read again when its readings change
function useOf(src){ const k = src._use;
  if(k && k.s === src.samples && k.r === src.reacts && k.a === src.ai && k.d === src.dur) return k.u;
  const u = clipUse(src); src._use = { s: src.samples, r: src.reacts, a: src.ai, d: src.dur, u }; return u; }
const TAIL = 0.15;   // seconds of clip kept free after a shot's window
// A clip's black part that is a fault in it: some of it black (brightness under 0.08), but under four fifths, so it is
// not a dark clip (night, a stage: that is the clip as filmed).
function blackPart(src){ if(src._bp === undefined){ const S = src.samples || [], d = S.filter(x => x.b < 0.08).length; src._bp = S.length > 0 && d > 0 && d < S.length*0.8; } return src._bp; }
// How long such a clip is black at its start and at its end (a fade in, the lens covered, a cut to black), in seconds:
// [0, 0] for a clip with no such fault, for under 0.2 s of it, and when less than half a second of picture would be left.
function blackEnds(src){
  if(src._be) return src._be;
  const S = src.samples || []; let lead = 0, trail = 0;
  if(blackPart(src)){
    const a = S.findIndex(x => x.b >= 0.08); let b = S.length - 1; while(b >= 0 && S[b].b < 0.08) b--;
    if(a > 0) lead = S[a].t; if(b >= 0 && b < S.length - 1) trail = Math.max(0, (src.dur || 0) - S[b + 1].t);
    if(lead < 0.2) lead = 0; if(trail < 0.2) trail = 0;
    if((src.dur || 0) - lead - trail < 0.5 + TAIL) lead = trail = 0;
  }
  return (src._be = [lead, trail]);
}
// The footage of a clip that In my order walks through at its own speed: from its first picture to its last (not a black
// start or end, not what clipUse.ts leaves out), less TAIL. What a clip is given of the song is never more than this: the
// code never slows a clip down to fill time (slow motion is only where the beat style or Shubix AI chose it for a shot).
// a clip other than si that holds a shot of this much footage at its own speed (mix: it is taken instead of slowing one)
const longEnough = (need, si) => sources.some((o, k) => k !== si && !o.removed && o.dur - TAIL >= need);
function seqFoot(src){ const [lead, black] = blackEnds(src), part = useOf(src), from = Math.max(lead, part.from), trail = Math.max(black, src.dur - part.to); return { from, foot: Math.max(0.05, src.dur - TAIL - trail - from) }; }
function windowStats(src, a, b){
  const X = statsIndex(src);
  let i0 = lowerB(X.T, a), i1 = upperB(X.T, b), n = i1 - i0, m, br, cx, sh, dk;
  if(n > 0){ m = X.cm[i1]-X.cm[i0]; br = X.cb[i1]-X.cb[i0]; cx = X.cc[i1]-X.cc[i0]; sh = X.cs[i1]-X.cs[i0]; dk = X.cd[i1]-X.cd[i0]; }
  else { const k = Math.min(Math.max(i0,0), src.samples.length-1), k2 = Math.max(0, k-1), s = Math.abs(src.samples[k2].t-a) < Math.abs(src.samples[k].t-a) ? src.samples[k2] : src.samples[k];
    m = s.m; br = s.b; cx = s.cx*s.m; sh = s.sh; dk = s.b < 0.08 ? 1 : 0; n = 1; }
  const f0 = lowerB(X.FT, a-0.5), f1 = upperB(X.FT, b+0.5), fT = f1-f0, fN = X.cn[f1]-X.cn[f0];
  return { m: m/n, b: br/n, dark: dk/n, cx: m>1e-6 ? cx/m : 0.5, sh: sh/n, face: fT ? fN/fT : 0,
    fx: fN ? (X.cfx[f1]-X.cfx[f0])/fN : 0.5, fy: fN ? (X.cfy[f1]-X.cfy[f0])/fN : 0.5, fs: fN ? (X.cfs[f1]-X.cfs[f0])/fN : 0 };
}
/* ---- editing style: transition in, effect during, speed ---- */
const SPEED = {
  normal: {label:'1×', at:()=>1, pos:l=>l},
  slow:   {label:'Slow 0.5×', at:()=>0.5, pos:l=>0.5*l},
  fast:   {label:'Fast 1.6×', at:()=>1.6, pos:l=>1.6*l},
};
// velocity edit: slow-mo after each beat, fast whoosh into the next one
function velocitySpeed(len, bl){
  const pts = [0, ...bl.filter(b=>b>0.15 && b<len-0.1), len], segs = [];
  let acc = 0;
  for(let k=0;k<pts.length-1;k++){ const a=pts[k], b=pts[k+1], T=b-a, m=a+0.6*T;
    segs.push([a,m,0.45,acc]); acc += 0.45*(m-a); segs.push([m,b,2.2,acc]); acc += 2.2*(b-m); }
  const find = l => segs.find(s=>l<=s[1]) || segs[segs.length-1];
  return {label:'Velocity (beat)', at:l=>find(l)[2], pos:l=>{ const s=find(l); return s[3] + s[2]*(l-s[0]); }};
}
// photo snap: freeze 0.32 s like a camera shot, then play
const SNAP_T = 0.32;
const snapSpeed = {label:'Freeze → 1×', at:l=> l<SNAP_T ? 0 : 1, pos:l=> l<SNAP_T ? 0 : l-SNAP_T};
// the same speed on a shot that now starts L s earlier (landTransitions): the lead plays at the speed it opens with, then
// the curve stays on its beats. Without it the curve ran out L s before the cut and the picture stood still there.
function leadSpeed(sp, L){ if(!/^(Velocity|Ramp|Custom)/.test(sp.label)) return sp;
  const r = sp.at(0); return { label: sp.label, at: l => l < L ? r : sp.at(l - L), pos: l => l < L ? r*l : r*L + sp.pos(l - L) }; }
function rampSpeed(len){ const sp = 0.45*len;   // fast, then slow into the next beat
  return {label:'Ramp 1.8×→0.6×', at:l=> l<sp ? 1.8 : 0.6, pos:l=> l<sp ? 1.8*l : 1.8*sp + 0.6*(l-sp)}; }
function styleEdit(){
  // pros mostly hard-cut; special transitions go on hits, drops and section changes, never twice in a row
  // every Reel (and New mix) its own order of transitions and effects; the same Reel edited again keeps its order
  let h = mixNo + 1; for(const c of reelIdNow()) h = (h*31 + c.charCodeAt(0)) >>> 0;
  const pick = () => { h = (h*16807 + 1) % 2147483647; return h / 2147483647; };
  const mixed = a => { const o = [...a]; for(let i = o.length-1; i > 0; i--){ const j = Math.floor(pick()*(i+1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
  const HIT_TR = mixed(['whip','iris','zoom','glitch','swipeup','spin','dropin','bars','pixelate','cube','flip3d','cubeup'].filter(k => !isLocked('tr', k)));   // only what the plan opens (the 3D ones: Pro)
  const CUT_TR = mixed(['hard','wipe','hard','iris','slideleft','hard','bars','blur','hard','luma','doors'].filter(k => k === 'hard' || !isLocked('tr', k)));
  const HIT_FX = mixed(['punch','tilt','punch','shake']);
  let lastTr = '', lastFx = '', hk = 0, ck = 0, fk = 0, dk = 0;
  const beatsRel = (s) => beats.filter(b=>b>s.start+0.15 && b<s.end-0.1).map(b=>b-s.start);
  // restraint: fancy transitions are rationed (whip pans 1-2 per reel), the rest are clean hard cuts
  const per = Math.max(1, buf.duration/30), budget = {snap:Math.round(2*per), whip:Math.round(2*per), spin:Math.round(1*per), glitch:Math.round(2*per), bars:Math.round(2*per), iris:Math.round(3*per), zoom:Math.round(3*per), wipe:Math.round(2*per), dissolve:Math.round(2*per), cube:Math.round(1*per), flip3d:Math.round(1*per), cubeup:Math.round(1*per)};
  const take = k => { if(budget[k]===undefined) return k; if(budget[k]>0){ budget[k]--; return k; } return 'hard'; };
  // beat shapes on a few longer shots and some drops: a different set and order with each seed / mix, never one twice in a row
  const SH_ROT = ['boxgrow','frame','grid','circle','strips','triple','heartbeat','starbeat'].filter(k => !isLocked('fx', k)), SH_DROP = ['kaleido','strobe','triple','rgbpulse','mirror','vhs'].filter(k => !isLocked('fx', k));
  const shOff = Math.floor(pick()*SH_ROT.length); let shLeft = Math.max(1, Math.round(2*per)), shK = 0, lastSh = '';
  plan.forEach((s,i)=>{
    const len = s.end - s.start, next = plan[i+1], prev = plan[i-1];
    let tr='hard', fx='none', sp=SPEED.normal;
    if(i===0){ tr='hard'; fx='hook'; }   // hook: no soft fade, start mid-action with a sharp zoom
    else if(s.type==='drop'){
      tr='flash';
      if((dk++ % 2)===1 && len>0.7 && take('snap')==='snap'){ fx='snap'; sp=snapSpeed; }   // photographer signature, rationed
      else { fx='zoomburst'; const bl=beatsRel(s); if(len>0.9) sp = bl.length ? velocitySpeed(len, bl) : rampSpeed(len); }
    }
    else if(s.type==='break'){ tr='dip'; fx='drift'; sp=SPEED.slow; }
    else if(s.type==='hit'){
      let k = HIT_TR[hk++ % HIT_TR.length]; if(k===lastTr) k = HIT_TR[hk++ % HIT_TR.length]; tr = take(k);
      fx = len<0.3 ? 'shake' : HIT_FX[fk++ % HIT_FX.length];
      if(len<0.5) sp = SPEED.fast;
    } else {
      if(len<0.3){ tr='hard'; fx='shake'; sp=SPEED.fast; }
      else if(len>1.6 && (!prev || prev.type!=='drop')){ tr = take((i%2) ? 'dissolve' : 'wipe'); fx='pan'; }
      else if(len>1.0 && next && (next.type==='drop'||next.type==='hit')){ tr='hard'; fx='pan'; const bl=beatsRel(s); sp = bl.length ? velocitySpeed(len, bl) : rampSpeed(len); }
      else { let k = CUT_TR[ck++ % CUT_TR.length]; if(k===lastTr && k!=='hard') k='hard'; tr=take(k); fx = ['bounce','pan','shake'].includes(lastFx) ? 'none' : 'bounce'; }   // a pulse every other cut, not on all
    }
    if(prev && prev.type==='break' && s.type!=='break') tr = 'flash';
    if(mode==='smooth'){   // soft camera moves only: no punches, flashes or speed tricks
      tr = i===0 ? 'fadein' : s.type==='break' ? 'dip' : (s.type==='drop' || (prev && prev.type==='break')) ? 'dissolve' : 'hard';
      fx = len>1.2 ? 'pan-soft' : 'none'; sp = s.type==='break' ? SPEED.slow : SPEED.normal;
    } else if(mode==='fast'){   // every cut moves: a transition on each, punches on the hits, speed on the long ones
      if(i>0 && tr==='hard'){ let k = HIT_TR[hk++ % HIT_TR.length]; if(k===lastTr) k = HIT_TR[hk++ % HIT_TR.length]; tr = k; }
      if(fx==='none' || fx==='bounce' || fx==='punch-soft') fx = len<0.3 ? 'shake' : HIT_FX[fk++ % HIT_FX.length];
      if(sp===SPEED.normal){ const bl = beatsRel(s); if(len>0.9) sp = bl.length ? velocitySpeed(len, bl) : rampSpeed(len); else if(len<0.45) sp = SPEED.fast; }
    }
    if(i > 0 && shLeft > 0 && SH_ROT.length && len >= (mode==='smooth' ? 1.8 : 1.2) && beatsRel(s).length >= 2 && s.type !== 'drop' && ['pan','bounce','none','pan-soft'].includes(fx)){
      let k = mode==='smooth' ? ['frame','circle'][shK++ % 2] : SH_ROT[(shOff + shK++) % SH_ROT.length]; if(k === lastSh) k = SH_ROT[(shOff + shK++) % SH_ROT.length];
      fx = k; shLeft--; lastSh = k; }
    else if(s.type === 'drop' && SH_DROP.length && mode !== 'smooth' && dk % 3 === 0 && fx === 'zoomburst' && len >= 0.8){ fx = SH_DROP[(shOff + dk) % SH_DROP.length]; lastSh = fx; }
    // a shake is an accent: never two shots in a row (a run of fast cuts is clean hard cuts; the cuts are the energy)
    if(fx === 'shake' && lastFx === 'shake') fx = 'none';
    s.tr = tr; s.efx = fx; s.sp = sp; lastTr = tr; lastFx = fx;
  });
  if(mode==='copy' && refProfile) copyStyle();
}
const TR_NAME = {hard:'Hard cut', fadein:'Fade-in', flash:'Exposure flash', whip:'Whip pan (blur)', zoom:'Zoom-through', glitch:'Glitch RGB', dip:'Dip to black', dissolve:'Dissolve',
  iris:'Mask: iris', wipe:'Mask: soft wipe', bars:'Mask: bars', spin:'Spin + blur', diamond:'Mask: diamond', heart:'Mask: heart', star:'Mask: star',
  slideleft:'Push left', slideright:'Push right', slideup:'Push up', slidedown:'Push down', swipeup:'Swipe up (feed scroll)', zoomout:'Zoom out', blur:'Blur through', flip:'Card flip',
  luma:'Light fade (by brightness)', pixelate:'Pixelate', clock:'Clock wipe', doors:'Doors open', ripple:'Ripple', burn:'Film burn', dropin:'Drop in (bounce)',
  stripes:'Stripes', blinds:'Blinds', checker:'Checkerboard', dots:'Dots', noise:'Noise dissolve', splith:'Split open', wave:'Wave wipe', dipwhite:'Dip to white', chroma:'Colour split', tiles:'Random tiles', panels:'Panels build', hpanels:'Row panels', vpanels:'Column panels', window:'Sliding window',
  zoomblur:'Zoom blur', flashblur:'Flash blur', stretch:'Stretch smear', shake:'Shake', squeeze:'Squeeze', rotatein:'Rotate in',
  cube:'3D cube', cubeup:'3D cube (up)', flip3d:'3D card flip', swing:'3D door swing'};
const FX_NAME = {jump:'Punch-in (jump cut)', 'punch-soft':'Soft zoom', 'pan-soft':'Ken Burns (soft)', snap:'Photo snap (freeze + flash)', hook:'Hook zoom + RGB', none:'—', pan:'Ken Burns + beat bounce', zoomburst:'Zoom burst + RGB', drift:'Slow drift + vignette', punch:'Zoom punch', tilt:'Tilt punch', shake:'Shake', bounce:'Beat bounce',
  boxgrow:'Shape: box grows on the beat', grid:'Shape: grid opens on the beat', strips:'Shape: strips on the beat', circle:'Shape: circle pulse', heartbeat:'Shape: heart pulse', starbeat:'Shape: star pulse',
  frame:'Frame in frame', mirror:'Mirror', kaleido:'Kaleidoscope', triple:'Triple split', vhs:'VHS retro', strobe:'Strobe on the beat', rgbpulse:'RGB split on the beat', blurpulse:'Blur pulse on the beat',
  grain:'Film grain', leak:'Light leak', rainbow:'Rainbow', negative:'Negative', halftone:'Halftone', pixel8:'8-bit pixels', crt:'CRT screen', fisheye:'Fisheye', swirl:'Swirl', sketch:'Sketch', duotone:'Duotone', zoom3d:'3D zoom',
  glow:'Soft glow', shine:'Light sweep', chromatic:'Chromatic', glitchfx:'Digital glitch', sparkle:'Sparkles', bokeh:'Bokeh lights', snow:'Snow', rain:'Rain', tiltshift:'Tilt-shift', thermal:'Thermal', xray:'X-ray', comic:'Comic', radialblur:'Radial blur', quad:'Four split'};
const trDur = e => e.trd ?? (TR_DUR[e.tr] || 0);   // a shot's own (shorter) transition, else the transition's usual length


/* ---- keyframes: [time, value, ease] per property, local to the shot ---- */
const EASE = {
  lin: x=>x, outCubic: x=>1-Math.pow(1-x,3), outExpo: x=> x>=1 ? 1 : 1-Math.pow(2,-10*x),
  outBack: x=>{ const c1=1.70158, c3=c1+1; return 1 + c3*Math.pow(x-1,3) + c1*Math.pow(x-1,2); },
  inOut: x=> -(Math.cos(Math.PI*x)-1)/2, inQuad: x=>x*x,
  bezier: x=>cubicBezierProgress(x, [0.25, 0.1, 0.25, 1]),
};
function kf(track, l){
  if(!track) return undefined;
  if(l <= track[0][0]) return track[0][1];
  for(let k=1;k<track.length;k++){ const [t1,v1,ez]=track[k], [t0,v0]=track[k-1];
    if(l <= t1){ const p=(l-t0)/Math.max(1e-6,t1-t0); return v0 + (v1-v0)*(EASE[ez||'lin'])(p); } }
  return track[track.length-1][1];
}
/* ---- the creator's own keyframes (◆): position, zoom, rotation, opacity of a shot or a text, at times local to it.
   Each keyframe holds all five; the ease of a keyframe shapes the move INTO it. One keyframe = a fixed setting. ---- */
EASE.hold = x => x < 1 ? 0 : 1;
const UK0 = {x:0, y:0, s:1, r:0, o:1}, UK_PROPS = ['x','y','s','r','o'];
function uAt(list, l){
  if(!list || !list.length) return null;
  if(l <= list[0].t) return list[0];
  for(let k=1;k<list.length;k++){ const b = list[k]; if(l <= b.t){ const a = list[k-1], p = (EASE[b.ez||'inOut'] || EASE.inOut)((l-a.t)/Math.max(1e-6, b.t-a.t)), u = {};
    for(const n of UK_PROPS) u[n] = a[n] + (b[n]-a[n])*p; return u; } }
  return list[list.length-1];
}
// a shot that is moved, made smaller or turned shows black around it (not stretched edge pixels)
function panClamp(p, W, dw){ return dw <= W + 0.5 ? (W - dw)/2 : Math.min(0, Math.max(W - dw, p)); }
// The AI director's keyframes on the hits inside a shot, on top of the shot's own effect: a punch (quick zoom), a shake,
// a flash of light or a small pulse, each starting exactly on its hit and gone within 0.4 s.
const ACCENTS = ['punch','shake','flash','pulse'], ACC_T = 0.4;
function accentAt(e, local){
  const A = e.acc; if(!A || !A.length) return null;
  let s = 1, sh = 0, ex = 0, rgb = 0, any = false;
  for(const a of A){ const d = local - a.at; if(d < 0 || d > ACC_T) continue; any = true;
    if(a.do==='punch'){ s *= 1 + 0.13*Math.exp(-d/0.1); rgb += 6*Math.exp(-d/0.08); }
    else if(a.do==='pulse') s *= 1 + 0.05*Math.exp(-d/0.1);
    else if(a.do==='shake'){ sh += Math.exp(-d/0.12); s *= 1.04; }
    else if(a.do==='flash') ex += 0.85*Math.exp(-d/0.08); }
  return any ? {s, sh, ex, rgb} : null;
}
function keyframesFor(e){
  const L = e.end - e.start;
  switch(e.efx){
    case 'snap': return {expo:[[0,1.1],[0.14,0,'outCubic']]};
    case 'hook': return {scale:[[0,1.4],[0.55,1,'outExpo']], zblur:[[0,1],[0.35,0,'outCubic']], rgb:[[0,12],[0.3,0,'outCubic']], bounce:[[0,1]]};
    case 'zoomburst': return {scale:[[0,1.32],[0.45,1,'outExpo']], zblur:[[0,1],[0.3,0,'outCubic']], expo:[[0,0.9],[0.28,0,'outCubic']], rgb:[[0,16],[0.3,0,'outCubic']], vig:[[0,0.35]]};
    case 'punch': return {scale:[[0,1.16],[0.32,1,'outBack']], rgb:[[0,7],[0.16,0,'outCubic']]};
    case 'tilt': return {scale:[[0,1.18],[0.3,1.02,'outBack']], rot:[[0,-4],[0.3,0,'outBack']]};
    case 'shake': return {scale:[[0,1.08]], shake:[[0,1],[0.3,0,'outCubic']], rgb:[[0,5],[0.12,0]]};
    case 'pan': return {scale:[[0,1.04],[L,1.14,'inOut']], x:[[0,-0.02],[L,0.02,'inOut']], bounce:[[0,1]]};
    case 'pan-soft': return {scale:[[0,1.02],[L,1.09,'inOut']], x:[[0,-0.015],[L,0.015,'inOut']]};
    case 'drift': return {scale:[[0,1],[L,1.07,'inOut']], bright:[[0,0.86]], vig:[[0,0.6]]};
    case 'bounce': return {scale:[[0,1.06],[0.25,1,'outCubic']], bounce:[[0,1]]};
    case 'punch-soft': return {scale:[[0,1.07],[0.3,1,'outCubic']]};
    case 'jump': return {scale:[[0,1.14]]};   // a jump cut inside one take: framed closer, so the cut reads as intended
    default: return {};
  }
}

let dupCount = 0;
// how many takes the last edit had, and which one was kept (1 = the first: nothing in it another take could better)
let editTakes = { tried: 1, kept: 1 };
/* ---- optional AI: which moment goes where ----
   The phone sends a few small frames per clip; a vision model scores each moment like a pro editor (strength, what it
   suits, what is wrong, where the subject is). Timing stays with the music analysis; the AI only steers the choice of
   moment and the framing. Scores are cached per clip (also across visits), so re-edits cost nothing. */
let aiOn = false, aiBusy = false, aiInfo = null, aiLocked = false;
/* ---- credits: Shubix AI is paid per Reel (once, however many clips come later) and per chat change; the person is asked
 * each time, with what it costs and what they have. Free plans (no AI) edit on the phone. ---- */
/* ---- a Reel made by Shubix AI costs credits each time. aiDoneSig: the song and clips of the Reel that was made. While they
 * differ (and the person has not said yes, regenOk), Shubix AI does not run by itself and nothing is saved over that Reel ---- */
let aiDoneSig = null, regenOk = false, leavingOk = false;
// what the person chose (the song, the Reel's length, a start they dragged to, the clips), not what the studio worked out from
// it: the better beats came after Shubix AI made the Reel and moved the best part's start, and the Reel said "You changed
// your Reel" and Ask Shubix refused every ask (QA 2026-11-28)
const inputSig = () => [song && song.file ? fileFp(song.file) : '', (+sec.len || 0).toFixed(2), sec.auto ? 'auto' : (+sec.start || 0).toFixed(2), ...[...$('clips').children].map(c => c.__src && !c.__src.removed ? fileFp(c.__src.file) : '').filter(Boolean)].join(';');
const aiHeldBack = () => !!aiDoneSig && !regenOk && inputSig() !== aiDoneSig;
// a Reel has its plan: the AI plans again only when it is asked (Make new Reel, or the chat, which have their charges), never by itself
const planIsFinal = () => !!aiDoneSig && !regenOk && !chatWaiting;
// Next on the steps: 'same' (nothing changed: the same Reel), 'new' (a new Reel, its credits are asked next), 'old' (keep the old Reel), 'stay' (closed)
async function changeGate(){
  if(!aiDoneSig) return 'go';
  if(inputSig() === aiDoneSig) return 'same';
  if(!aiOn) return 'go';   // no Shubix AI in this plan: the phone's own edit, no credits
  const v = await askCredits({ title: 'You changed your Reel', text: 'Your song or clips are different now. Make a new Reel with these changes? Keeping the old Reel changes nothing and uses no credits.', bal: null, ok: 'Make new Reel', no: 'Keep old Reel' });
  if(v === null) return 'stay';
  if(v === false) return 'old';
  newReelNow();
  return 'new';
}
/** the changed Reel is a new Reel (its own credits when Shubix AI makes it) */
function newReelNow(){ regenOk = true; reelId = newId(); aiReel = ''; gateNo = ''; chatUsed = 0; director = null; dirCache.clear(); aiMixes.clear(); dirPlannedReel = ''; aiGaveUp = ''; dirFailedKey = ''; paceFailedKey = ''; }
// a change made inside the editor (clips added or removed, another song, the Reel's length): no popup while the person
// works; a note on the Reel says it changed, and Shubix AI makes it again only when they press its Make Reel
function changeNote(){
  const on = !root.classList.contains('fopen') && !restoring && !pending && !recording && aiOn && aiHeldBack(), shown = !!$('aiaskgo').dataset.change;
  if(on === shown) return;
  if(!on){ delete $('aiaskgo').dataset.change; root.classList.remove('aineed'); return; }
  const cost = aiCostOf('reel');
  $('aiaskgo').dataset.change = '1'; $('aiaskgo').dataset.low = ''; root.classList.add('aineed');
  $('aiaskt').textContent = 'You changed your Reel';
  $('aiaskp').textContent = 'Shubix AI edits it again when you press Make Reel' + (cost ? ' · ' + creditWord(cost) : '') + '.';
  $('aiaskgo').textContent = 'Make Reel';
}
async function makeChangedReel(){
  delete $('aiaskgo').dataset.change; root.classList.remove('aineed');
  newReelNow();
  if(await upsell() !== 'close' && buf && sources.length) makeEdit();
}
// the old Reel, exactly as it was saved
function keepOldReel(){ if(proj){ leavingOk = true; location.assign('/editor?p=' + encodeURIComponent(proj.id)); } }
let reelId = '', aiReel = '', gateP = null, chatUsed = 0;   // aiReel: the Reel the person said yes to ('no:' + id: said no); chatUsed: Ask Shubix changes on it (the plan's first few are free)
const newId = () => { try{ return crypto.randomUUID().replace(/-/g, '').slice(0, 20); }catch(e){ return Math.random().toString(36).slice(2, 12) + Date.now().toString(36); } };
function reelIdNow(){ if(!reelId) reelId = newId(); return reelId; }
const aiCostOf = k => (aiInfo && aiInfo.costs && Number(aiInfo.costs[k])) || 0;
const aiBal = () => aiInfo && typeof aiInfo.balance === 'number' ? aiInfo.balance : null;
const creditWord = n => n + ' credit' + (n === 1 ? '' : 's');
const aiFreeChats = () => (aiInfo && Number(aiInfo.freeChats)) || 0;
const chatSync = res => { if(res && res.chat && typeof res.chat.used === 'number') chatUsed = res.chat.used; };
// one question at a time: a second one asked while one is open waits for it (it took the first one's buttons, and the
// first never answered: Generate's popup stood on "Getting your Reel ready" for ever, QA 2026-11-18)
let askChain = Promise.resolve();
function askCredits(o){
  const p = askChain.then(() => askOne(o));
  askChain = p.then(() => {}, () => {});
  return p;
}
function askOne(o){
  return new Promise(res => {
    // o.skip: no longer to be asked ("Pick up where you left off?" waited behind another question, then stood over the new
    // Reel made meanwhile, its editor too, QA 2026-11-28): checked when it would show, and while it is open
    if(o.skip && o.skip()){ res(undefined); return; }
    $('cconft').textContent = o.title; $('cconfp').textContent = o.text;
    const L = $('cconfl'); L.hidden = !(o.list && o.list.length); L.textContent = ''; (o.list || []).forEach(t => { const li = document.createElement('li'); li.textContent = t; L.appendChild(li); });
    $('cconf').classList.toggle('upsell', !!o.upsell);
    $('cconfbal').textContent = o.bal == null ? '' : 'You have ' + creditWord(o.bal) + (o.after != null ? ' · ' + creditWord(Math.max(0, o.after)) + ' left after this' : '');
    // no second choice (o.no empty): just the button and ✕
    $('cconfok').textContent = o.ok; $('cconfno').textContent = o.no || ''; $('cconfno').hidden = !o.no;
    $('cconf').dataset.q = String((+($('cconf').dataset.q || 0)) + 1);   // each question its number (the phone app is asked each one)
    $('cconf').hidden = false; $('cconfok').focus({ preventScroll: true });
    $('cconfex').textContent = o.extra || ''; $('cconfex').hidden = !o.extra;
    let skipT = 0;
    const done = v => { clearInterval(skipT); $('cconf').hidden = true; $('cconfok').onclick = $('cconfno').onclick = $('cconfx').onclick = $('cconfex').onclick = null; res(v); };
    if(o.skip) skipT = setInterval(() => { if(o.skip()) done(undefined); }, 400);
    $('cconfok').onclick = () => done(true); $('cconfno').onclick = () => done(false);
    $('cconfx').onclick = () => done(null);   // ✕: closed, nothing chosen (only its buttons close it)
    $('cconfex').onclick = () => done('extra');
  });
}
function aiOff(msg){ aiOn = false; aiStat(msg); const pr = [...$('mode').children].find(x => x.getAttribute('aria-pressed') === 'true'); modeWords(pr ? pr.dataset.m : mode); if(buf && sources.length && !recording) makeEdit(); }
// asked once per Reel: Shubix AI for this Reel (its credits), or the phone's own edit (free)
// The Reel's gate: asked before ANY Shubix AI work on a Reel (reading the clips, the pace, the shots), for every plan and every
// Reel: Use = its credits and the AI starts; ✕ = nothing runs and nothing is taken (asked again on Generate, `again`).
// the phone app's hidden studio (/engine): no prices, plans or top-ups there (the app sells nothing: Google Play rules)
const IN_APP = location.pathname === '/engine';
let generatePressed = false;
let gateNo = '', lowAsked = '';   // lowAsked: the Reel whose too-few-credits question was shown
// A plan with Shubix AI makes every Reel with it: when the creator closes the credits question (or has too few credits)
// the Reel is not shown, played or exported; the preview says so and its button asks again (or opens the top-ups)
/* To the plans or a top-up from the studio: the Reel is saved on this device first, and the pricing page offers "Back to
 * your Reel" (?back=), which opens it again where it was (a Reel still in the Create steps: its clips step). */
// Shubix AI asked for in the chat without the plan (Free) or the credits for it: one popup that says the AI is ready and
// waiting, and opens the plans (or the credits) on the website
async function aiSell(low, cost, bal){
  if(IN_APP) return;
  const v = await askCredits({ upsell: true, title: low ? 'Shubix AI is ready, add credits' : 'Shubix AI is ready to make a professional Reel',
    text: low ? 'This change needs ' + creditWord(cost) + ' and you have ' + creditWord(bal) + '. Add credits or move to a bigger plan, and Shubix AI makes it right away. It is waiting for you.'
      : 'Shubix AI edits your Reel from your own words, like a pro editor. It needs the Editor or Pro plan (or credits). Get one now and it starts right away. It is waiting for you.',
    list: ['Changes anything you ask, in your own words', 'Picks the best moments of every clip', 'Trendy transitions and effects, right on the beat', 'Captions and pro colour, automatically'],
    bal: null, ok: low ? 'Add credits' : 'Get a plan', no: 'Not now' });
  if(v === true) void toPricing(low ? '?feature=credits#credits' : '?feature=chat');
}
async function toPricing(where){
  if(IN_APP) return;
  let id = ''; try{ id = await saveNow(); }catch(e){}
  // (the steps on screen, not only their address: a phone shows the editor at /create/music too, and Back from Pricing
  // went to the clips instead of the editor, 2026-11-28)
  const inSteps = location.pathname.startsWith('/create') && location.pathname !== '/create/edit' && root.classList.contains('fopen');
  // back in the steps: the Reel's clips again and its Make Reel popup (ask=1), as it was left
  const back = id ? (inSteps ? location.pathname : '/editor') + '?p=' + encodeURIComponent(id) + (inSteps ? '&step=clips&ask=1' : '') : location.pathname + location.search;
  const u = new URL('/pricing' + where, location.origin); u.searchParams.set('back', back);
  // the browser's own Back comes here too: this page's address is the saved Reel's (it was the empty steps, so Back lost
  // the Reel and offered an old draft, 2026-11-28); a page kept in the browser's memory is loaded again from it
  root.dataset.leaving = '1';   // the steps do not write their own address over it any more (flow.ts setAddress)
  try{ history.replaceState(history.state, '', back); }catch(e){}
  try{ sessionStorage.setItem('brs-to-pricing', '1'); }catch(e){}
  // left on purpose: not a page the phone reloaded (it said "ran short of memory" on Back from Pricing, 2026-11-28)
  lifeEnd();
  leavingOk = true; location.assign(u.pathname + u.search + u.hash);
}
const pricingLink = label => { const a = document.createElement('a'); a.href = '/pricing'; a.className = `${Button.primary} up`; a.textContent = label; a.addEventListener('click', e => { e.preventDefault(); void toPricing(''); }, SIG); return a; };
function aiNeed(on, low){
  if(manual) on = false;   // (Manual edit: nothing waits for Shubix AI)
  root.classList.toggle('aineed', !!on); if(!on) return;
  const cost = aiCostOf('reel');
  $('aiaskt').textContent = low ? 'Top up to make this Reel' : 'Your Reel is waiting for Shubix AI';
  $('aiaskp').textContent = low ? 'Shubix AI uses ' + creditWord(cost) + ' for this Reel.' : 'It picks the best moments and edits them on the beat' + (cost ? ' · ' + creditWord(cost) + ' for this Reel' : '') + '.';
  $('aiaskgo').textContent = low ? 'Top up' : 'Make it with Shubix AI'; $('aiaskgo').dataset.low = low ? '1' : '';
}
$('aiaskgo').addEventListener('click', async () => {
  if($('aiaskgo').dataset.down){ aiRetry(); return; }   // Try again (aiDown)
  if($('aiaskgo').dataset.change){ void makeChangedReel(); return; }
  if($('aiaskgo').dataset.low){ void toPricing('#topup'); return; }
  if(await aiGate(true)) aiRun();
}, SIG);
function aiGate(again = false){
  if(!aiOn) return Promise.resolve(false);
  // the new Beat Sync screens ask "How to make it" before Make (components/beat): the Free edit chosen there is the answer
  if(root.dataset.how === 'free') return Promise.resolve(false);
  if(manual) return Promise.resolve(false);   // Manual edit: the creator's own Reel, Shubix AI never asks for it
  const id = reelIdNow(); if(aiReel === id) return Promise.resolve(true);
  if(!again && (aiReel === 'no:' + id || gateNo === id)) return Promise.resolve(false);
  if(gateP) return gateP;
  gateP = (async () => {
    const cost = aiCostOf('reel'), bal = aiBal();
    if(cost && bal !== null && bal < cost){
      // too few credits, on a plan: only a top-up; the Reel waits for it (no free edit), Generate asks again
      if(!IN_APP && planNow !== 'free'){ aiNeed(true, true); gateNo = id; aiStat('Your Reel waits for credits · Shubix AI needs ' + creditWord(cost) + ' (you have ' + creditWord(bal) + ')');
        if(await askCredits({ title: 'Not enough credits', text: 'Shubix AI needs ' + creditWord(cost) + ' for this Reel and you have ' + creditWord(bal) + '. Your plan stays on.', bal, ok: 'Get more credits' }) === true) void toPricing('#topup');
        return false; }
      // without a plan: the Reel is still made, by the phone's own smart edit, never held back; the plans are offered once per Reel (not again on every Next)
      aiNeed(false); gateNo = id;
      aiStat('Free edit · Shubix AI needs ' + creditWord(cost) + ' (you have ' + creditWord(bal) + ')');
      aiLog('Edited on your phone: Shubix AI needs ' + creditWord(cost) + ' and you have ' + creditWord(bal) + '.');
      if(lowAsked !== id){ lowAsked = id;
        if(IN_APP) await askCredits({ title: 'Not enough credits for Shubix AI', text: 'Shubix AI needs ' + creditWord(cost) + ' for this Reel and you have ' + creditWord(bal) + '. Your Reel is made now with the Free edit: no credits used.', bal, ok: 'OK' });
        else { const go = await askCredits({ title: bal ? 'Not enough credits' : 'Your Shubix AI credits are used up', text: 'Shubix AI needs ' + creditWord(cost) + ' for this Reel and you have ' + creditWord(bal) + '. Make it now with the Free edit (no credits), or get credits for Shubix AI.', bal, ok: 'Get credits', no: 'Free edit' });
          if(go === true) void toPricing('?feature=ai');
          // See plans or the popup closed: nothing is made; Generate asks again
          if(go !== false){ lowAsked = ''; gateNo = ''; } } }
      return false; }
    // what Shubix AI does and what it costs, then Use (✕: nothing runs, nothing is taken; no "free" choice)
    // Generate was pressed with the price on the screen: that is the answer (flow.ts)
    // the welcome credits (Free, exactly one Shubix AI Reel's worth): the first Reel says so, it is not a warning
    const first = planNow === 'free' && cost && bal === cost;
    const ok = generatePressed || await askCredits({ title: first ? 'Your first Shubix AI Reel is on us 🎉' : 'Shubix AI will edit this Reel',
      text: first ? 'You have ' + creditWord(bal) + ': enough for one Shubix AI Reel. It finds your best moments, puts the transitions on the beat and adds pro colour.'
        : cost ? 'It uses ' + creditWord(cost) + ' for this Reel. A new Reel after changing it uses credits again.' : 'Included in your plan for this Reel.',
      list: ['The best moments of every clip', 'Trendy transitions and effects on the beat', 'Pro colour and framing'],
      bal, after: bal !== null && cost ? bal - cost : null, ok: cost ? 'Use ' + creditWord(cost) : 'Use Shubix AI' });
    if(ok){ aiReel = id; gateNo = ''; aiNeed(false); return true; }
    gateNo = id; aiNeed(true); aiStat('Your Reel waits for Shubix AI · tap "Make it with Shubix AI"');
    return false;
  })().finally(() => { gateP = null; });
  return gateP;
}
const aiReelOk = () => aiOn && !!reelId && aiReel === reelId;
// Free (no Shubix AI in the plan): on Generate, once per Reel, what Shubix AI would do and the way to it.
// 'upgrade' (to Plans), 'basic' (the phone's own edit), 'close' (✕: nothing) or 'skip' (a plan with Shubix AI, or already asked)
let upsold = '';
// ---- the popup's Cancel (Create flow): what is running stops and nothing more is charged; Next offers it again
let aiStopper = new AbortController();
ac.signal.addEventListener('abort', () => aiStopper.abort());
function cancelNow(){
  if(aiBusy || paceBusy || dirBusy || tasks.has('ai')){
    aiStopper.abort(); aiStopper = new AbortController(); aiBusy = paceBusy = dirBusy = false; aiStat('');
    aiReel = ''; gateNo = ''; root.dispatchEvent(new Event('studio-ai-cancel'));
  }
  if(pending || tasks.has('clips')){
    clipsStopped = true; previewBatchClose(); tasks.clear('clips'); updateQ();
  }
  if(tasks.has('song') || tasks.has('beats')){
    musicToken++; songCancelled = !!lastSong; songBusy(false);
    // the beat check stopped: the song is read, its section stays as it is. Stopped while it was read: back to choosing, with its name
    if($('s1').classList.contains('done')) $('s1st').textContent = 'Beat check not finished';
    else $('s1st').textContent = 'Song not analysed yet';
    tasks.clear('song'); tasks.clear('beats');
  }
  root.dispatchEvent(new Event('studio-cancelled'));
}
// Discard Reel: nothing of it stays, back to Home
async function cancelReel(){
  const v = await askCredits({ title: 'Discard this Reel?', text: 'Your song, clips and progress for this Reel will be removed.', bal: null, ok: 'Discard Reel', no: 'Keep working' });
  if(v !== true) return;
  aiStopper.abort();
  try{ life({ wip: null }); if(proj) await idb('meta', 'readwrite', s => s.delete(proj.id)); sessionStorage.removeItem('brs-resume:' + location.pathname); }catch(e){}
  leavingOk = true; location.assign('/');
}
const flowGuard = { onCancel: cancelNow, onCancelReel: () => void cancelReel() };
// Proceed goes on from where the song stopped: read and analysed, only the beat check is left; analysed, it is not done again
function resumeSong(){
  songCancelled = false;
  if($('s1').classList.contains('done') && song && song.r) return void checkBeatsWithAi(musicToken);
  void loadMusic(lastSong, song && song.file === lastSong && song.r ? { r: song.r } : null);
}
// Next after a Cancel: the work again (true: Next waits for it), or not
// '' nothing was stopped; 'go' Continue (reading again: Generate goes on by itself when it is done); 'stay' Not now / ✕ / Discard
async function askNotDone(){
  if(!songCancelled && !clipsStopped) return '';
  const v = await askCredits({ title: 'Analysis not done', text: songCancelled ? "Your song's beat check did not finish." : "Your clips' analysis did not finish.", bal: null, ok: 'Continue', no: 'Not now', extra: 'Discard Reel' });
  if(v === 'extra') void cancelReel();
  else if(v === true){ if(songCancelled) resumeSong(); if(clipsStopped) queueClips(unreadClips()); return 'go'; }
  return 'stay';
}
async function upsell(){
  keepSaved = false;   // a Reel opened from its draft is being made now (back from Pricing): Shubix AI may edit it
  if(beatsLater === musicToken && song && song.r){ beatsLater = -1; void checkBeatsWithAi(musicToken); }
  aiHeld = false; tasks.unlock(); dirFailedKey = ''; paceFailedKey = '';
  // the plan not known yet (nobody was signed in when the studio opened, or its answer is still coming): asked now,
  // so a Free account always gets its choice
  if(!aiInfo) await aiCheck();
  const id = reelIdNow(), free = !IN_APP && (aiLocked || (aiOn && planNow === 'free'));
  // the Beat Sync screens ask "How to make it" before Make (components/beat): the Free edit chosen there is made now, on
  // any plan (it went to aiGate, which says no for it, read as ✕: Make did nothing until Shubix AI was tried, 2026-12-11)
  if(root.dataset.how === 'free'){ aiReel = 'no:' + id; gateNo = id; upsold = id; aiNeed(false); aiStat('Free edit · no credits used'); return 'basic'; }
  // Shubix AI chosen there, with the credits for it: it starts, no second question (too few: the popup below says so)
  if(root.dataset.how === 'ai' && free && !aiLocked && aiOn){ const c = aiCostOf('reel'), b = aiBal(); if(!c || (b !== null && b >= c)){ aiReel = id; upsold = id; gateNo = ''; aiNeed(false); aiRun(); return 'skip'; } }
  // a plan (Editor, Pro): Make Reel makes it with Shubix AI straight away, no question (too few credits: the top-up, aiGate)
  if(!free){
    if(aiLocked || !aiOn) return 'skip';
    if(aiReelOk()){ aiRun(); return 'skip'; }   // already agreed for this Reel: the AI starts (it was held)
    generatePressed = true; const go = await aiGate(true).finally(() => { generatePressed = false; });
    if(go){ aiRun(); return 'skip'; }   // Use: the AI starts on this Reel
    return 'close';                      // ✕ (or too few credits on a plan): back, nothing generated
  }
  // Free, Make Reel (2026-11-26, the owner's rule): one popup, two ways: Shubix AI (its credits, the welcome ones first;
  // too few: the plans or a top-up) or the Free edit (the phone's own smart edit, no credits). Asked once per Reel.
  if(aiReelOk()){ aiRun(); return 'skip'; }
  if(upsold === id) return aiReel === 'no:' + id || aiLocked ? 'basic' : 'skip';
  const cost = aiCostOf('reel'), bal = aiBal(), enough = !aiLocked && aiOn && (!cost || (bal !== null && bal >= cost)), first = enough && cost && bal === cost;
  const v = await askCredits({ upsell: true, title: first ? 'Your first Shubix AI Reel is on us 🎉' : 'How should we make your Reel?',
    text: (first ? 'You have ' + creditWord(bal) + ': enough for one Shubix AI Reel.'
      : enough ? 'Shubix AI uses ' + creditWord(cost) + ' for this Reel (you have ' + creditWord(bal) + ').'
      : 'Shubix AI needs ' + creditWord(cost) + ' a Reel' + (bal !== null ? ' and you have ' + creditWord(bal) : '') + ': on the Editor and Pro plans' + (aiInfo && aiInfo.creditsOpen ? ', or with credits' : '') + '.')
      + ' The Free edit makes it now on your phone, with no credits.',
    list: ['Shubix AI picks the best moments of every clip', 'Trendy transitions and effects, right on the beat', 'Ask Shubix: change anything in your own words', 'Captions and pro colour, automatically'],
    bal: enough ? bal : null, after: enough && bal !== null && cost ? bal - cost : null,
    ok: enough ? (cost ? 'Shubix AI · ' + creditWord(cost) : 'Shubix AI') : 'Get Shubix AI', no: 'Free edit', extra: !enough && aiInfo && aiInfo.creditsOpen ? 'Top up credits' : '' });
  if(v !== null) upsold = id;
  if(v === true && enough){ aiReel = id; gateNo = ''; aiNeed(false); aiRun(); return 'skip'; }   // Shubix AI: it starts on this Reel
  if(v === 'extra'){ void toPricing('#topup'); return 'upgrade'; }
  if(v === true){ void toPricing('?feature=ai'); return 'upgrade'; }
  if(v === false){ aiReel = 'no:' + id; gateNo = id; aiNeed(false); aiStat('Free edit · no credits used'); return 'basic'; }
  return 'close';
}
const aiCache = new Map();
const fpOf = src => [src.name, src.file ? src.file.size : 0, src.file ? src.file.lastModified : 0].join('|');
function aiStat(t, err){ if(err && t) t = safeMessage(t); const el = $('aistat'); el.hidden = !t; el.textContent = t || '';
  if(!t) tasks.clear('ai'); else if(/…$/.test(t)){ tasks.start('ai', 'ai', 'Shubix at work', t.replace(/…$/, '')); tasks.units('ai', sources.filter(x => !x.removed).length); } else if(err) tasks.fail('ai', t); else if(tasks.has('ai')) tasks.done('ai', t); el.style.color = err ? 'var(--drop)' : ''; }
// The AI's view of footage [a,b]: frames nearby (same scene only), weighted by distance
// what a clip is about: the vision AI's subjects seen in at least a third of its frames (one stray frame says little)
function aiTags(src){
  const F = aiOn && src.ai ? src.ai.frames : [], n = {};
  F.forEach(f=>(f.tags||[]).forEach(t=>{ n[t] = (n[t]||0) + 1; }));
  return Object.keys(n).filter(t=>n[t]*3 >= F.length);
}
function aiAt(src, a, b){
  if(!aiOn || !src.ai || !src.ai.frames.length) return null;
  const F = src.ai.frames, sg = Math.max(0.6, 0.45*src.dur/F.length);
  let w = 0, s = 0, bw = 0, best = null, cw = 0, op = 0, ps = 0; const R = {};
  for(const f of F){
    const d = f.t < a ? a-f.t : f.t > b ? f.t-b : 0;
    if(d > 0 && crossesScene(src, Math.min(f.t,a), Math.max(f.t,b))) continue;   // another scene says nothing about this one
    const k = Math.exp(-0.5*(d/sg)**2); if(k < 0.02) continue;
    w += k; s += k*f.score; f.roles.forEach(r=>{ R[r] = (R[r]||0) + k; }); if(k > bw){ bw = k; best = f; }
    if(f.open != null){ cw += k; op += k*f.open; ps += k*f.pos; }   // compared with the Reel's other moments (compare-shots)
  }
  if(w < 0.05) return null;
  const roles = {}; for(const r in R) roles[r] = R[r]/w;
  return { score: s/w, conf: Math.min(1, w), roles, note: best ? best.note : '', ...(cw >= 0.05 ? { open: op/cw, pos: ps/cw } : {}) };
}
// how much the AI's opinion adds to a candidate moment for this slot. Measured on 17 human-edited Reels (the rebuild
// test, FE/mobile-app/tests/human-rebuild.test.ts, with GPT-5.6 Luna's answers): editors open on a reveal (the subject
// coming into view) far more than on action, ease in with reveals and details, and end on a shot the AI scores low (a
// logo, a fade, a quiet look). So the hook goes by reveal, the setup by reveal and detail, and the last shot by the AI's
// "ending" alone, without its quality score (with it, editors' last shots ranked 26%; without, 41%).
function aiBonus(ai, slot, last, part, at){
  const role = slot==='hook' ? 'hook' : (slot==='drop' || slot==='hit') ? 'action' : slot==='break' ? 'calm' : null;
  let fit = 0;
  if(slot==='hook') fit = 0.6*(ai.roles.reveal || 0) + 0.3*(ai.roles.hook || 0);
  else if(last) fit = 0.6*(ai.roles.ending || 0);
  else if(part==='setup') fit = 0.4*((ai.roles.reveal || 0) + (ai.roles.detail || 0));
  else if(role) fit = 0.6*(ai.roles[role] || 0);
  // the Reel's moments seen side by side (compare-shots): what opens best among them, and where each belongs
  if(ai.open != null && slot==='hook') fit = 1.6*(ai.open - 0.5);
  else if(ai.pos != null && !last && part !== 'setup' && at != null) fit += 1.2*(0.35 - Math.abs(ai.pos - at));
  return ai.conf * ((last || (slot==='hook' && ai.open != null) ? 0 : 2.2*(ai.score - 0.5)) + fit);
}
// which moments to show: evenly over the clip, the sharpest well-lit moment of each part, never on a scene change
function aiTimes(src){
  const n = Math.max(3, Math.min(5, Math.round(src.dur/3))), out = [];
  for(let k=0;k<n;k++){
    const a = src.dur*k/n, b = src.dur*(k+1)/n, c0 = a+(b-a)*0.2, c1 = a+(b-a)*0.8;
    let best = null, bs = -1;
    for(const s of src.samples){ if(s.t < c0 || s.t > c1 || s.cut || crossesScene(src, s.t-0.2, s.t+0.2)) continue;
      const v = s.sh * (s.b > 0.08 ? 1 : 0.2); if(v > bs){ bs = v; best = s.t; } }
    out.push(Math.min(src.dur-0.05, best ?? (a+b)/2));
  }
  return out;
}
async function aiFrames(src){
  // from the light copy when there is one (960: the same 768 px pictures, decoded far faster on a phone)
  const rd = await clipReader(src, 768, true);
  const sc = Math.min(1, 384/Math.max(src.w, src.h)), w = Math.max(2, Math.round(src.w*sc)), h = Math.max(2, Math.round(src.h*sc));
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
  const out = [], ts = aiTimes(src).slice().sort((a,b)=>a-b);
  let k = 0;
  try{ for await (const v of rd.frames(ts)){ const t = ts[k++]; if(!v) continue;
    g.drawImage(v, 0, 0, w, h); const url = c.toDataURL('image/jpeg', 0.72);
    out.push({ t: +t.toFixed(2), image: url.slice(url.indexOf(',')+1) });
  } } finally { rd.close(); }
  return out;
}
function aiRestore(src){
  const fp = fpOf(src); let c = aiCache.get(fp);
  if(!c){ try{ const j = localStorage.getItem('brs-ai:'+fp); if(j) c = JSON.parse(j); }catch(e){} }
  if(c && Array.isArray(c.frames)) src.ai = c;
}
// Create (/create/*): Shubix AI waits for Generate Reel (computers) or Next on the clips (phones), so the clips can be
// put in order first and nothing is asked while they are chosen; upsell() lets it go. (The phone app's /engine page and
// an opened Reel: as before.)
let aiHeld = location.pathname.startsWith('/create');
// …and the API (asleep after a quiet while: 20-30 s to wake) is woken now, so Generate does not wait for it
if(aiHeld) fetch('/api/health').catch(() => {});
// the Reel's moments side by side (compare-shots): asked once the clips are seen, so Shubix knows which one opens best and
// what belongs where. Only a help: when it fails or takes too long the Reel is made as before.
const aiPics = new WeakMap();
async function aiCompare(stop){
  const list = sources.filter(s=>!s.removed), want = compareMoments(list); if(want.length < 3) return;
  const cut = new AbortController(), end = () => cut.abort(), timer = setTimeout(end, 30000); stop.addEventListener('abort', end);
  try{
    aiStat('Shubix is comparing your best moments…');
    for(const s of list) if(s.ai && !aiPics.has(s)){ if(cut.signal.aborted) return; aiPics.set(s, await aiFrames(s)); }   // (seen in an earlier Reel)
    const moments = want.map(([i, k]) => ({ id: i + '_' + k, image: (aiPics.get(list[i]).find(f => Math.abs(f.t - list[i].ai.frames[k].t) < 0.02) || {}).image })).filter(m => m.image);
    if(cut.signal.aborted || moments.length < 3) return;
    const r = await apiFetch('/api/studio/compare-shots', { method:'POST', headers:{'Content-Type':'application/json'}, signal: cut.signal, body: JSON.stringify({ moments }) });
    if(!r.ok) return;
    const res = await r.json(); if(cut.signal.aborted) return;
    if(applyCompared(list, res.moments)) for(const s of list) if(s.ai){ const fp = fpOf(s); aiCache.set(fp, s.ai); try{ localStorage.setItem('brs-ai:'+fp, JSON.stringify(s.ai)); }catch(e){} }
  }catch(e){ console.info('moments not compared:', e && e.message); }
  finally{ clearTimeout(timer); stop.removeEventListener('abort', end); list.forEach(s => aiPics.delete(s)); keepOneComparison(list); }
}
async function aiRun(){
  // keepSaved: a Reel opened with its own edit is not looked at again by itself (a change, Make new Reel or the chat does)
  if(!aiOn || aiBusy || !sources.length || aiHeldBack() || keepSaved || manual) return;
  if(!aiReelOk()){ aiBusy = true; const go = await aiGate(); aiBusy = false; if(!go) return; }
  refLookLater();   // Match a Reel: its texts, once Shubix AI is agreed
  sources.forEach(s=>{ if(!s.ai) aiRestore(s); });
  keepOneComparison(sources.filter(s=>!s.removed));
  const need = sources.filter(s=>!s.ai && !s.aiFailed && !s.removed);
  if(!need.length){ aiDone(); return; }
  aiBusy = true; aiStat('Shubix is looking at ' + need.length + (need.length>1 ? ' clips…' : ' clip…'));
  let charged = 0, failed = 0; const found = [];   // (the moments found, said while the person waits)
  const stop = aiStopper.signal;   // this run's Stop (Cancel puts a new aiStopper in place: a run reading it again went on)
  try{
    if(!(await serverUp())) throw new Error(TEAM_MSG);   // a down server: said at once (aiDown), never waited for
    // the song is heard meanwhile (it waited for the clips' answer before: one step after the other)
    void hearSong();
    // the clips' pictures for Shubix, a few at once (the same limit as reading them), in the clips' order; each group goes
    // to Shubix as soon as its pictures are ready, while the next ones are made (it waited for every clip's before)
    const jobs = [];
    let next = 0, made = 0, sent = 0, framed = false, broke = false, waiters = [];
    const nudge = () => { const w = waiters; waiters = []; w.forEach(ok => ok()); };
    const worker = async () => { for(let i = next++; i < need.length; i = next++){ if(stop.aborted || broke) return; const s = need[i];
      const frames = s.aiFramesMade || (s.aiFramesMade = await aiFrames(s));
      // a clip with no pictures is skipped (aiFailed): the pace and the plan wait for every clip, so one left neither
      // seen nor failed held the Reel for ever after Shubix had answered (aiRun went round again and again)
      if(frames.length) jobs.push({ id: 'c'+i, src: s, frames }); else { s.aiFailed = true; failed++; }
      aiStat('Shubix is looking at your clips: ' + (++made) + ' of ' + need.length + '…'); nudge(); } };
    const framing = Promise.all(Array.from({ length: Math.min(READ_AT_ONCE, need.length) }, worker)).finally(() => {
      framed = true; if(!stop.aborted && !broke) aiStat('Shubix is choosing the best moments of your clips…'); nudge(); });
    // a group: 3 to 12 clips (fewer only for the last), up to 3 groups asked at once; the AI is asked 40 times a minute at most
    const askPart = async () => { for(;;){
      if(stop.aborted || broke) return;
      const ready = jobs.length - sent;
      if(!(ready >= 3 || (framed && ready > 0))){ if(framed) return; await new Promise(ok => waiters.push(ok)); continue; }
      const part = jobs.slice(sent, sent + 12); sent += part.length;
      const r = await apiFetch('/api/studio/rank-shots', { method:'POST', headers:{'Content-Type':'application/json'}, signal: stop,
        body: JSON.stringify({ reelId: reelIdNow(), clips: part.map(j=>({ id:j.id, name:j.src.name, frames:j.frames })) }) });
      const res = await r.json().catch(()=>({}));
      if(!r.ok) throw Object.assign(new Error((res.error && res.error.message) || ('Shubix could not do this step (' + r.status + ').')), { status: r.status });
      tasks.lock();
      charged += res.charged || 0; if(typeof res.balance === 'number' && aiInfo){ aiInfo.balance = res.balance; window.dispatchEvent(new Event('brs-credits')); }
      for(const c of res.clips || []){ const j = part.find(x=>x.id===c.id); if(!j) continue;
        aiPics.set(j.src, j.frames); delete j.src.aiFramesMade;   // answered: its pictures are not needed again, only the labels stay
        j.src.ai = { frames: c.frames, about: c.about, summary: c.summary, mood: c.mood }; const fp = fpOf(j.src); aiCache.set(fp, j.src.ai);
        try{ localStorage.setItem('brs-ai:'+fp, JSON.stringify(j.src.ai)); }catch(e){}
        found.push({ clip: sources.indexOf(j.src) + 1, what: c.summary }); }
      // what it found, while the person waits (only real moments, the newest first: the flow review with ChatGPT)
      { const line = momentsFound(found); if(line) aiStat(line + '…'); }
      for(const f of res.failed || []){ const j = part.find(x=>x.id===f.id); if(j){ j.src.aiFailed = true; delete j.src.aiFramesMade; failed++; } }
      // a clip the answer left out: skipped too, never asked again and again (each ask is a new call)
      for(const j of part) if(!j.src.ai && !j.src.aiFailed){ j.src.aiFailed = true; delete j.src.aiFramesMade; failed++; }
    } };
    try{ await Promise.all([framing, ...Array.from({ length: 3 }, askPart)]); }
    catch(e){ broke = true; nudge(); throw e; }   // the pictures still being made stop too
    if(stop.aborted) return;
    if(!sources.some(s=>!s.ai && !s.aiFailed && !s.removed)) await aiCompare(stop);
    if(stop.aborted) return;
    aiBusy = false;
    if(sources.some(s=>!s.ai && !s.aiFailed && !s.removed) && !pending) return aiRun();   // clips added meanwhile
    aiDone(charged, failed);
  }catch(e){
    aiBusy = false;
    if(e && e.name === 'AbortError') return;
    need.forEach(s => { delete s.aiFramesMade; });
    if(aiOn && e && (e.status === 402 || e.status === 403)){ aiGaveUp = reelIdNow(); aiStat(String(e.message)); chatFail(String(e.message)); aiNeed(true, e.status === 402); return; }   // credits or plan: said as it is
    if(aiOn){ console.warn('AI picks failed:', e); aiDown(); return; }   // no Reel from the phone's own edit (aiDown)
    aiGaveUp = reelIdNow();
    console.warn('AI picks not used:', e); aiStat('Shubix could not look at your clips right now. Your Reel uses the best moments picked on your phone' + (aiCostOf('reel') && dirPlannedReel !== reelIdNow() ? ' · any credits taken for it come back within the hour.' : '.'));
  }
}
function aiDone(charged, failed){
  const withAi = sources.filter(s=>s.ai), n = withAi.reduce((q,s)=>q+s.ai.frames.length, 0);
  if(charged !== undefined) aiLog('Shubix AI looked at your ' + withAi.length + ' clip' + (withAi.length>1?'s':'') + ' and scored ' + n + ' moments' + (failed ? ' (' + failed + ' could not be read)' : '') + '.');
  aiStat('Shubix scored ' + n + ' moments in ' + withAi.length + ' clip' + (withAi.length>1?'s':'') + (failed ? ' (' + failed + ' skipped)' : '') + (charged ? ' · ' + charged + ' credit' + (charged>1?'s':'') : ''));
  if(buf && sources.length && !recording) makeEdit();
}
/* ---- Ask Shubix: the creator says in their own words how the Reel should be ("faster", "zoom on the drop", "start
 * with my face"), and the AI edits it that way. Everything they said (newest last) goes with the AI's pace and plan as
 * the creator's wish, which wins over the style and over the house taste (tastePlan / tasteFx step aside for the AI's
 * choices then). A few plain words also work without the AI: faster / calmer switch the style, "new version" remixes. */
let wish = '', chatMsgs = [], chatWaiting = false, chatAsk = null, chatN = 0;
const CHAT_KEEP = 40;   // the chat and Shubix AI's history kept with the Reel (the newest)
// asked for anything in the chat: the AI's choices stand (the house taste steps aside)
// the AI's plan is applied as it is: its transitions, keyframes and effects are not cut back by the rules' taste (that is
// for a Reel made without the AI); what the creator asks for in Ask Shubix comes first
const aiTrusted = () => aiOn && !!director && director.key === dirKey();
function chatSay(who, text, wait, at){
  const p = document.createElement('p'); p.className = who + (wait ? ' wait' : ''); p.textContent = text;
  if(!wait) p.appendChild(chatTime(at));
  $('chatlog').appendChild(p); $('chatlog').scrollTop = $('chatlog').scrollHeight; return p;
}
// when it was said or done: the time today, the date and time before today
function chatTime(at){
  const d = new Date(at || Date.now()), t = document.createElement('time');
  t.dateTime = d.toISOString(); t.className = 'block mt-1 text-[10.5px] opacity-60';
  t.textContent = (d.toDateString() === new Date().toDateString() ? '' : d.toLocaleDateString([], { day: 'numeric', month: 'short' }) + ', ') + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return t;
}
function chatClearWait(){ $('chatlog').querySelectorAll('.wait').forEach(x => x.remove()); }
function chatAnswer(text){ chatClearWait(); chatSay('ai', text); chatMsgs.push({ at: Date.now(), who: 'ai', text }); chatWaiting = false; $('chatsend').disabled = false; }
// chatLocalDone: the last chatSend changed the Reel itself, with no Shubix AI plan (slow motion, a change to every clip, the
// Free plan's style words); chatApp then hands the phone the new shots, or its "Done ✓" changed nothing there
let chatPending = null, chatReported = '', chatLocalDone = false;
// the AI's plan arrived: asked for in the chat, it is shown as a report and waits for Generate; otherwise it is used
function dirArrived(key, d){
  if(chatWaiting && chatSame){ chatSame = false; chatAnswer(CHAT_SAME); return false; }
  if(chatWaiting){ const ask = chatMsgs.filter(m => m.who === 'me').slice(-1)[0]?.text || ''; chatPending = { key, slots: d.slots, story: d.story || '', texts: d.texts, actions: d.actions, cost: chatCost, intent: parseDirectorVisualIntent(ask) }; chatProposal(chatPending); return false; }
  aiDoneSig = inputSig(); regenOk = false;
  director = { key, slots: d.slots, story: d.story || '', texts: d.texts, actions: d.actions }; dirCache.set(key, director); if(d.texts || d.actions) queueMicrotask(() => void aiApply(d)); return true;   // (after the shots are made: makeEdit)
}
// the plan, shot by shot, in words: which clip and what is in it, the transition into it, its effect, speed and keyframes.
// As data (planData), so the chat's history keeps it with the Reel and shows it again when the Reel is opened again.
function planReport(slots, story, changed){ return reportBox(planData(slots, story, changed)); }
function reportBox(r, at){
  const box = document.createElement('div'); box.className = 'ai rep';
  const head = document.createElement('b'); head.textContent = r.head; box.appendChild(head); box.appendChild(chatTime(at));
  if(r.story){ const p = document.createElement('span'); p.className = 'repstory'; p.textContent = r.story; box.appendChild(p); }
  const det = document.createElement('details'), sum = document.createElement('summary'), ol = document.createElement('ol');
  sum.textContent = r.chg ? 'See the change' : 'See every shot'; det.appendChild(sum); if(r.chg) det.open = true;
  for(const it of r.items || []){ const li = document.createElement('li'); li.textContent = it.t; if(it.c) li.className = 'chg';
    // the shot's clip, as its card shows it (a picture beside the line in plain words)
    const pic = Number.isInteger(it.s) ? clipPic(it.s) : ''; if(pic){ const im = document.createElement('img'); im.src = pic; im.alt = ''; im.className = 'repth'; li.prepend(im); li.classList.add('hasth'); }
    ol.appendChild(li); }
  det.appendChild(ol); box.appendChild(det);
  return box;
}
const clipPics = new Map();
function clipPic(si){
  const c = sources[si] && sources[si].card && sources[si].card.querySelector('canvas.th'); if(!c || !c.width) return '';
  let u = clipPics.get(c); if(!u){ try{ u = c.toDataURL('image/jpeg', 0.6); }catch(e){ u = ''; } if(u) clipPics.set(c, u); }
  return u || '';
}
function planData(slots, story, changed, real){
  const n = plan.length, tr = slots.filter((d,i) => i && d && d.tr && d.tr !== 'hard').length, fx = slots.filter((d,i) => d && d.fx && d.fx !== 'none' && !(i === 0 && d.fx === 'hook')).length,
    keys = slots.reduce((a,d) => a + (d && d.keys ? d.keys.length : 0) + (d && d.move && d.move.length ? 1 : 0), 0);
  const chg = !!(changed && changed.size), items = [];
  const head = chg ? 'Shubix changes ' + (changed.size === 1 ? 'shot ' : 'shots ') + [...changed].sort((a, b) => a - b).map(i => i + 1).join(', ') + ' (the rest stays as it is)'
    : 'Shubix\'s plan: ' + [[n, 'shot'], [tr, 'transition'], [fx, 'effect'], [keys, 'keyframe']].map(([k, w]) => k + ' ' + w + (k === 1 ? '' : 's')).join(' · ');   // ("1 shot", not "1 shots")
  // the Reel as made (real): the shots it really shows, in plain words (shotLines); a proposal: the plan asked for
  if(real && !chg && edit.length === plan.length){ shotLines().forEach((t, i) => items.push({ c: 0, t, s: edit[i].src })); return { head, story: story || '', chg, items }; }
  plan.forEach((s, i) => {
    if(chg && !changed.has(i)) return;
    const d = slots[i] || {}, c = d.cand, src = c ? sources[c.src] : null;
    const cand = c && dirCands && (dirCands[i] || []).find(x => x.si === c.src && Math.abs(x.a - c.in) < 0.05);
    const what = (cand && cand.note) || (src && src.ai && src.ai.summary) || '';
    const bits = [];
    if(i && d.tr && d.tr !== 'hard') bits.push('↪ ' + (TR_NAME[d.tr] || d.tr));
    if(d.fx && d.fx !== 'none') bits.push('✦ ' + (d.fx === 'hook' ? 'Hook' : FX_NAME[d.fx] || d.fx));
    if(d.sp && d.sp !== 'normal') bits.push('⏱ ' + d.sp);
    if(d.keys && d.keys.length) bits.push('◆ ' + d.keys.map(k => k.do).join(', '));
    if(d.move && d.move.length) bits.push('◆ camera move');
    items.push({ c: chg ? 1 : 0, t: fmt(s.start).replace(/\.\d+$/, '') + ' · ' + (src ? src.name.replace(/\.[^.]+$/, '') + (c ? ' @' + c.in.toFixed(1) + 's' : '') : 'best moment') + (what ? ' — ' + what : '') + (s.type === 'drop' ? ' · DROP' : s.type === 'break' ? ' · break' : '') + '\n' + (bits.length ? bits.join('  ') : 'clean cut, no effect') + (d.why ? ' · ' + d.why : '') });
  });
  return { head, story: story || '', chg, items };
}
/* Shubix AI's history: everything it did to this Reel (looked at the clips, chose the pace, planned the shots, could
 * not and left the phone's edit) goes into the chat, kept with the Reel and shown again when it is opened again. */
function aiLog(text, rep){
  const last = chatMsgs[chatMsgs.length - 1]; if(last && last.who === 'ai' && last.text === text) return;
  chatMsgs.push({ at: Date.now(), who: 'ai', text, ...(rep ? { rep } : {}) });
  if(rep) $('chatlog').appendChild(reportBox(rep)); else chatSay('ai', text);
  $('chatlog').scrollTop = $('chatlog').scrollHeight; $('chatfab').classList.add('news'); $('tbchat').classList.add('news');
}
function chatProposal(pd){
  chatClearWait();
  const rep = planData(pd.slots, pd.story, pd.changed), box = reportBox(rep), go = document.createElement('button');
  go.type = 'button'; go.className = `${Button.primary} repgo`; go.textContent = edit.length ? 'Change my Reel' : 'Generate Reel';   // (board 36: a Reel made already is changed)
  go.addEventListener('click', () => chatGenerate(go), SIG);
  box.appendChild(go); $('chatlog').appendChild(box); $('chatlog').scrollTop = $('chatlog').scrollHeight;
  chatMsgs.push({ at: Date.now(), who: 'ai', text: 'Plan ready: ' + (pd.story || plan.length + ' shots'), rep });
  chatWaiting = false; $('chatsend').disabled = false;
}
function applyChatVisualIntent(intent, slots = []){
  if(!intent || (!intent.openingText && !intent.squareFrameAll && !intent.transitionAll && !intent.effectsAll)) return '';
  if(!buf || !edit.length) throw new Error('The Reel is not ready for visual edits.');
  const D = reelLen();
  const next = overlays
    .filter(ov => !(intent.squareFrameAll && ov.kind === 'squareFrame') && !(intent.openingText && ov.aiIntent === 'openingText'))
    .map(ov => ({ ...ov, start: ov.t0, end: ov.t1, size: ov.size * 36 }));
  if(intent.openingText){
    next.push({ id: ++ovSeq, aiIntent: 'openingText', start: 0, end: Math.min(D, 2.8), text: intent.openingText,
      style: 'bold', color: '#FFFFFF', anim: 'pop', x: 0.5, y: 0.3, size: 48,
      uk: [
        { t: 0, x: 0, y: 0, s: 0.55, r: 0, o: 0, ez: 'outBack' },
        { t: 0.18, x: 0, y: 0, s: 1.12, r: 0, o: 1, ez: 'outBack' },
        { t: 0.42, x: 0, y: 0, s: 1, r: 0, o: 1, ez: 'inOut' }
      ] });
  }
  let frameCount = 0;
  if(intent.squareFrameAll){
    edit.forEach(shot => {
      const start = Math.max(0, Number(shot.start) || 0), end = Math.min(D, Number(shot.end) || D);
      if(end <= start) return;
      next.push({ id: ++ovSeq, kind: 'squareFrame', start, end, frameColor: '#FFFFFF', frameWidth: 0.008 });
      frameCount++;
    });
  }
  let transitionCount = 0, effectCount = 0;
  let plannedTransitions = null, plannedEffects = null;
  if(intent.transitionAll){
    const valid = key => Object.prototype.hasOwnProperty.call(TR_DUR, key) && !isLocked('tr', key);
    const available = Object.keys(TR_DUR).filter(key => key !== 'hard' && valid(key));
    if(!available.length) throw new Error('No unlocked transition is available for every clip.');
    const counts = new Map();
    slots.forEach((slot, i) => {
      const key = slot && slot.tr;
      if(i > 0 && key && key !== 'hard' && valid(key)) counts.set(key, (counts.get(key) || 0) + 1);
    });
    const preferred = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
      || (valid('dissolve') ? 'dissolve' : available[0]);
    plannedTransitions = edit.map((shot, i) => {
      const modelChoice = slots[i] && slots[i].tr;
      const requested = intent.transitionType;
      if(requested && !valid(requested)) throw new Error('That transition is locked or unavailable on your plan.');
      let transition = requested || (modelChoice && valid(modelChoice) && modelChoice !== 'hard' ? modelChoice : (i === 0 ? 'fadein' : preferred));
      if(!valid(transition)) transition = i === 0 && valid('fadein') ? 'fadein' : preferred;
      if(!valid(transition)) transition = available[0];
      return transition;
    });
    transitionCount = plannedTransitions.length;
  }
  // one effect named (an Ask Shubix "/effect" choice): that one on every clip, as asked
  if(intent.effectsAll && intent.effectType){
    const fx = intent.effectType;
    if(!Object.prototype.hasOwnProperty.call(FX_NAME, fx) || isLocked('fx', fx)) throw new Error('That effect is locked or unavailable on your plan.');
    plannedEffects = edit.map(() => fx); effectCount = plannedEffects.length;
  }
  else if(intent.effectsAll){
    const allowed = FX_OK[mode] || FX_OK.auto;
    const canUse = (fx, i) => !!fx && fx !== 'none' && Object.prototype.hasOwnProperty.call(FX_NAME, fx)
      && (fx === 'hook' ? i === 0 : allowed.includes(fx))
      && !isLocked('fx', fx);
    let previousEffect = '';
    plannedEffects = edit.map((shot, i) => {
      const proposed = slots[i] && (slots[i].fx || slots[i].effect);
      const roleChoices = shot.type === 'drop' ? ['zoomburst', 'punch', 'shake', 'punch-soft']
        : shot.type === 'hit' ? ['punch', 'tilt', 'bounce', 'shake', 'punch-soft']
        : shot.type === 'break' ? ['drift', 'pan-soft', 'punch-soft']
        : ['punch-soft', 'pan-soft', 'drift', 'bounce', 'tilt'];
      const choices = mode === 'smooth' ? ['pan-soft', 'drift'] : roleChoices;
      if(i === 0) choices.unshift('hook');
      let chosen = canUse(proposed, i) && (proposed !== previousEffect || i === 0) ? proposed : null;
      if(!chosen) chosen = choices.find(fx => fx !== previousEffect && canUse(fx, i)) || choices.find(fx => canUse(fx, i));
      if(!chosen) throw new Error('A suitable unlocked effect was not available for every clip. No partial visual edits were applied.');
      previousEffect = chosen;
      return chosen;
    });
    effectCount = plannedEffects.length;
  }
  // Commit only after every requested change has a valid choice for every clip.
  if(plannedTransitions){
    edit.forEach((shot, i) => {
      shot.tr = plannedTransitions[i];
      shot.trd = undefined;
      shot.trByDir = true;
    });
  }
  if(plannedEffects){
    edit.forEach((shot, i) => {
      shot.efx = plannedEffects[i];
      shot.fxByDir = true;
      shot.kf = keyframesFor(shot);
    });
  }
  if(plannedTransitions || plannedEffects){
    renderEDL(true);
    redrawFrame();
  }
  setOverlaysFromNative(next);
  const textApplied = !intent.openingText || overlays.some(ov => ov.text === intent.openingText && ov.aiIntent === 'openingText');
  const framesApplied = !intent.squareFrameAll || overlays.filter(ov => ov.kind === 'squareFrame').length >= frameCount;
  const transitionsApplied = !intent.transitionAll || (transitionCount === edit.length
    && edit.every(shot => shot.tr && Object.prototype.hasOwnProperty.call(TR_DUR, shot.tr)));
  const effectsApplied = !intent.effectsAll || (effectCount === edit.length && edit.every(shot => shot.efx && shot.efx !== 'none' && Object.prototype.hasOwnProperty.call(FX_NAME, shot.efx)));
  if(!textApplied || !framesApplied || !transitionsApplied || !effectsApplied || (intent.squareFrameAll && frameCount !== edit.length)){
    throw new Error('The requested visual edit could not be verified in the Reel.');
  }
  redrawFrame();
  const applied = [];
  if(intent.openingText) applied.push('opening text “' + intent.openingText + '”');
  if(intent.squareFrameAll) applied.push('square frame on all ' + frameCount + ' clips');
  if(intent.transitionAll) applied.push('transitions on all ' + transitionCount + ' clips');
  if(intent.effectsAll) applied.push('effects on all ' + effectCount + ' clips');
  return applied.join(' and ');
}
async function chatGenerate(btn){
  remakeOk();
  const pd = chatPending; btn.disabled = true;
  if(!pd || pd.key !== dirKey()){ chatAnswer('The Reel changed since this plan. Tell me again what you want and I\'ll plan it anew.'); return; }
  // phones: the chat covers the whole screen; it closes, so the Reel being made and then playing is seen (an error opens it again)
  const small = !!(window.matchMedia && matchMedia('(max-width: 1023px)').matches) && location.pathname !== '/engine', wasOpen = !$('chatbox').hidden;
  if(small){ if(document.activeElement) document.activeElement.blur(); if(wasOpen) chatOpen(false); else askBar(false); }
  chatPending = null; chatReported = pd.key; director = { key: pd.key, slots: pd.slots, story: pd.story }; dirCache.set(pd.key, director);
  let applied = '';
  const before = edit.length || overlays.length ? histSnap() : null, ask = chatMsgs.filter(m => m.who === 'me').slice(-1)[0]?.text || '';
  try {
    makeEdit(); await aiApply(pd);
    applied = applyChatVisualIntent(pd.intent, pd.slots);
    if(!edit.length) throw new Error('The Reel timeline could not be verified after applying the plan.');
  } catch(error) {
    btn.textContent = 'Not applied'; if(small && wasOpen) chatOpen(true);
    chatAnswer('I could not verify that every requested change was applied. ' + safeMessage(String(error && error.message || error), '') + ' The Reel was not marked as generated; please try the instruction again.');
    return;
  }
  if(!playing && !recording && buf && edit.length) startPlayback(0);
  btn.textContent = 'Generated ✓';
  if(before){ keepVer('Before “' + ask.slice(0, 40) + '”', before); reviewOffer(before); }
  saveNow();
  const bal = aiBal();
  chatAnswer('Your new Reel is ready ✓' + (applied ? ' Applied: ' + applied + '.' : '') + (!pd.cost && aiFreeChats() ? ' Free change · ' + (Math.max(0, aiFreeChats() - chatUsed) ? Math.max(0, aiFreeChats() - chatUsed) + ' free left for this Reel.' : 'next changes use credits.') : '') + (pd.cost ? ' ' + creditWord(pd.cost) + ' used' + (bal != null ? ' · ' + creditWord(bal) + ' left' : '') + '.' : '') + ' Not quite right? Tell me what to change and I\'ll check it again.');
}
// a plan the AI made by itself (no chat): its report goes into the chat too, and the button shows there is one
function chatReportAuto(){
  if(chatWaiting || chatPending || !aiOn || !director || director.key !== dirKey() || chatReported === director.key) return;
  chatReported = director.key; const rep = planData(director.slots, director.story, null, true); aiLog(rep.head + (rep.story ? ' — ' + rep.story : ''), rep);
}
// the phone app's Ask Shubix: the website's own chat (the same AI, its credit questions asked on the phone); the plan it
// makes is applied at once (the phone has no Generate button of the studio's), and the answer goes back to the phone
async function chatApp(text){
  const before = chatMsgs.length;
  chatLocalDone = false;
  await chatSend(text);
  const t0 = Date.now(), wait = ms => new Promise(r => setTimeout(r, ms));
  while((chatWaiting || dirBusy || paceBusy) && Date.now() - t0 < 240000) await wait(300);
  let applied = false;
  if(chatPending && chatPending.key === dirKey()){
    const pd = chatPending; chatPending = null; chatReported = pd.key;
    director = { key: pd.key, slots: pd.slots, story: pd.story }; dirCache.set(pd.key, director);
    makeEdit(); await aiApply(pd); try{ applyChatVisualIntent(pd.intent, pd.slots); }catch(e){}
    applied = !!edit.length; if(applied){ chatMsgs.push({ at: Date.now(), who: 'ai', text: 'Done ✓' }); saveNow(); }
  }
  const said = chatMsgs.slice(before).filter(m => m.who === 'ai').map(m => m.text).filter(t => t !== 'Done ✓').pop() || '';
  if(!applied && chatLocalDone && edit.length) return { applied: true, answer: said || 'Done ✓' };
  return { applied, answer: applied ? 'Done ✓ Your Reel is edited the way you asked' + (director && director.story ? ': ' + director.story : '.') : said || (chatWaiting ? 'Shubix is still working on it. Ask again in a moment.' : 'OK') };
}
function chatDone(story){ if(!chatWaiting) return; chatAnswer('Done ✓ Your Reel is edited the way you asked' + (story ? ': ' + story : '.') + ' Tell me if you want anything else.'); }
function chatFail(msg){ if(chatWaiting) chatAnswer(safeMessage(msg, 'Shubix could not do this now. Please try again.')); }
function chatRestore(list){
  if(!Array.isArray(list)) return; chatMsgs = list.filter(m => m && typeof m.text === 'string').slice(-CHAT_KEEP);
  $('chatlog').innerHTML = ''; chatMsgs.forEach(m => { if(m.rep && Array.isArray(m.rep.items)) $('chatlog').appendChild(reportBox(m.rep, m.at)); else chatSay(m.who === 'me' ? 'me' : 'ai', m.text, false, m.at); });
  wish = chatMsgs.filter(m => m.who === 'me').map(m => m.text).join(' · ').slice(-800);
}
/* Earlier versions (as on Android): the Reel as it was before an Ask Shubix change or another mix, the last 5, kept with
 * the Reel (settings.vers) so they are there when it is opened again. Only a version made with these clips and this song
 * is offered (base). Going back is a step Undo takes back. Keep / Undo under a change stay until one is chosen. */
const VERS_MAX = 5;
let chatVers = [], versOpen = false, chatReview = null;
function keepVer(label, snap){
  snap = snap || (edit.length || overlays.length ? histSnap() : null); if(!snap) return;
  chatVers.push({ at: Date.now(), label: String(label).slice(0, 60), base: histBase(), snap: { ed: snap.ed, ov: snap.ov, ly: snap.ly } }); chatVers = chatVers.slice(-VERS_MAX); versUI();
}
function versUI(){
  const box = $('chatvers'); if(!box) return;
  const base = histBase(), list = chatVers.map((v, i) => ({ v, i })).filter(x => x.v.base === base);
  box.hidden = !list.length; box.innerHTML = ''; if(!list.length) return;
  const t = document.createElement('button'); t.type = 'button'; t.className = 'verst'; t.setAttribute('aria-expanded', String(versOpen));
  t.textContent = (versOpen ? 'Hide earlier versions' : 'Earlier versions') + ' (' + list.length + ')';
  t.addEventListener('click', () => { versOpen = !versOpen; versUI(); }, SIG); box.appendChild(t);
  if(!versOpen) return;
  [...list].reverse().forEach(({ v, i }) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'versb';
    const tm = new Date(v.at); b.textContent = v.label + ' · ' + tm.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    b.addEventListener('click', () => versGo(i), SIG); box.appendChild(b);
  });
}
function versGo(i){
  const v = chatVers[i]; if(!v || chatWaiting || exporting || recording) return;
  if(v.base !== histBase()){ notify('This version was made with other clips or another song.', 'info'); return; }
  reviewDone(); if(playing) stopAll();
  const before = histSnap();
  if(!snapRestore(v.snap)) return;
  keepVer('Before going back', before); saveNow();
  notify('Your Reel is back to this version. Undo brings the last one back.');
}
// the change just made by Ask Shubix: [Keep] [Undo] under it, kept until one is chosen (or another change starts)
function reviewOffer(before){
  reviewDone();
  const row = document.createElement('div'); row.className = 'ai repkeep';
  const keep = document.createElement('button'); keep.type = 'button'; keep.className = `${Button.primary}`; keep.textContent = 'Keep';
  const undo = document.createElement('button'); undo.type = 'button'; undo.className = `${Button.secondary}`; undo.textContent = 'Undo';
  keep.addEventListener('click', () => reviewDone(), SIG);
  undo.addEventListener('click', () => {
    if(chatWaiting || exporting || recording) return;
    reviewDone(); if(playing) stopAll();
    if(before && snapRestore(before)){ saveNow(); aiLog('Undone: your Reel is back as it was before this change.'); }
  }, SIG);
  row.append(keep, undo); $('chatlog').appendChild(row); $('chatlog').scrollTop = $('chatlog').scrollHeight;
  chatReview = row;
}
function reviewDone(){ if(chatReview){ chatReview.remove(); chatReview = null; } }
// "slow it down", "slow motion", "clip slow kar", "हळू कर": slow motion asked for (true), "normal speed", "slow nako": taken
// back (false); anything else: null. It is done here at once, for everyone, with no Shubix AI and no credits (before,
// "slow" only switched to the Smooth style: longer shots, no slow motion, and the answer still said Done).
function slowWish(t){
  const x = ' ' + String(t || '').toLowerCase().replace(/[.,!?]/g, ' ') + ' ';
  if(/normal speed|original speed|no slow|not slow|slow (motion )?(off|nako|mat|nahi|nko)|slow kadh|speed normal|नॉर्मल स्पीड|स्लो नको/.test(x)) return false;
  if(/slow[\s-]?mo|slowmo|slow (it )?down|slow (kar|kara|kr|karo|kelas|pahije|hava|havi)|(clip|clips|video|videos|reel|shot|shots|it|everything|all) (ko |la |ch |cha |)?slow|make (it|them|the \w+) slow|slower|स्लो|हळू कर|halu kar|dhima|धीमा|dheere|धीरे/.test(x)) return true;
  return null;
}
// plain words the phone understands by itself (with or without the AI)
function chatLocal(t){
  const x = t.toLowerCase(), did = [];
  const has = (...w) => w.some(k => x.includes(k));
  if(!aiOn && has('new version', 'different version', 'another version', 'dusra', 'navin', 'नवीन')){ seed = (seed*7919 + 13) % 2147483647 || 7; mixNo++; did.push('a new version'); }
  if(has('faster', 'fast', 'energetic', 'energy', 'jalad', 'जलद', 'speed up', 'quick')){ if(mode !== 'fast'){ setModeQuiet('fast'); did.push('the Fast style'); } }
  else if(has('calm', 'smooth', 'cinematic', 'shant', 'शांत')){ if(mode !== 'smooth'){ setModeQuiet('smooth'); did.push('the Smooth style'); } }
  { const slow = slowWish(t); if(slow !== null && slow !== slowAll){ slowAll = slow; did.push(slow ? 'slow motion on every shot' : 'normal speed'); } }   // (the Reel is not made yet, or Shubix AI plans it: kept for when it is made)
  return did;
}
function setModeQuiet(m){ mode = m; [...$('mode').children].forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); modeWords(m); if(buf) plan = adaptPlan(); }
let chatCost = 0;
// a small change: only the shots it is about come back from the AI; every other shot stays exactly as it is
// the Reel as it is now, cut by cut, sent with a chat change: the server gives the credits back when its answer changes
// nothing (chat.unchanged), and the chat says so instead of offering a plan that is the Reel as it is
const chatCurrent = () => edit.slice(0, 150).map((e, i) => ({ i, clip: 'c' + (e.src + 1), at: +e.in.toFixed(2), transition: e.tr || 'hard', effect: e.efx || 'none', speed: speedKey(e.sp) }));
const CHAT_SAME = 'Sorry, I didn\'t get that, or your Reel is already that way. Tell me how it should feel, for example "faster cuts" or "more of the beach". No credit was used for this.';   // (boards Desk-3 / Phone-2: the server gave the credit back: nothing changed)
let chatSame = false;
async function chatPatch(text, n, id){
  chatWaiting = true; chatPending = null; $('chatsend').disabled = true; chatSay('ai', 'Changing just that part', true);
  const tm = timeoutSignal(45000);
  try{
    const cands = directorCandidates(); dirCands = cands;
    const { req } = dirRequest(cands), key = dirKey(), len = i => edit[i].end - edit[i].start;
    req.patch = { ask: text, current: chatCurrent() };
    req.chat = { n, id, text };
    const r = await apiFetch('/api/studio/direct', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req), signal: tm.signal });
    const res = await r.json().catch(() => ({}));
    if(!r.ok) throw new Error((res.error && res.error.message) || ('Shubix could not change it (' + r.status + ').'));
    chatSync(res); if(typeof res.balance === 'number' && aiInfo){ aiInfo.balance = res.balance; window.dispatchEvent(new Event('brs-credits')); }
    if(res.chat && res.chat.unchanged){ chatAnswer(CHAT_SAME); return; }
    const base = director && director.key === key ? director.slots.slice() : edit.map((e, i) => ({ cand: { src: e.src, in: e.in }, tr: e.tr, fx: e.efx, sp: speedKey(e.sp),
      keys: (e.acc || []).map(q => ({ at: q.at, do: q.do })), move: (e.ak || []).map(q => ({ at: q.t / Math.max(0.05, len(i)), s: q.s, x: q.x, y: q.y, r: q.r, ez: q.ez })), cs: e.cs || null, why: '' }));
    const got = toSlots(res.slots, cands), changed = new Set();
    got.forEach((x, i) => { if(x && base[i] !== undefined){ base[i] = { ...x, cand: x.cand || base[i].cand }; changed.add(i); } });
    const intent = parseDirectorVisualIntent(text);
    if(intent.transitionAll || intent.effectsAll) edit.forEach((_, i) => changed.add(i));
    if(!changed.size && !intent.openingText && !intent.squareFrameAll && !intent.transitionAll && !intent.effectsAll){ chatAnswer('I could not tell which shot to change. Name it, e.g. "shot 3: slow-mo" or "the first clip: the dance".'); return; }
    chatPending = { key, slots: base, story: res.story || '', texts: res.texts, actions: res.actions, changed, cost: chatCost, intent };
    chatProposal(chatPending);
  }catch(e){ chatFail(tm.timedOut() ? 'Shubix took too long this time. Try again in a moment.' : String(e && e.message || 'Shubix could not change it right now.')); }
  finally{ tm.done(); }
}
async function chatSend(text){
  remakeOk();
  text = String(text || '').trim().slice(0, 300); if(!text || chatWaiting) return;
  if(/^\/\S*$/.test(text)) return;   // a command not chosen yet (its list is open)
  reviewDone();
  if(aiHeldBack()){ chatSay('me', text); chatMsgs.push({ at: Date.now(), who: 'me', text }); $('chatin').value = ''; chatAnswer('Your song or clips changed. Go on with Next to make a new Reel first.'); return; }
  chatSay('me', text); chatMsgs.push({ at: Date.now(), who: 'me', text });
  $('chatin').value = ''; chatFit();
  // Free (no Shubix AI in the plan), on the website: whatever is typed, Shubix AI says it is ready and waits for a plan
  // (2026-11-13: the chat sells the plans; nothing is changed for free from it). The app sells nothing: as before.
  if(aiLocked && !IN_APP){ chatAnswer("I'm ready to make this a professional Reel, the way you asked. Get a plan or add credits and I'll start right away. I'm waiting!"); void aiSell(false); return; }
  const ready = buf && sources.length && edit.length && !recording;
  // Explicit, deterministic visual edits are applied locally on every plan. They do not need
  // a model round-trip, a credit check or a server upload; verify the full scope before replying.
  const slow = slowWish(text);
  if(ready && kind !== 'talk' && mode !== 'copy' && slow !== null){
    if(slow === slowAll){ chatAnswer(slow ? 'Your Reel is already in slow motion. Say "normal speed" to take it back.' : 'Your Reel already plays at normal speed.'); return; }
    if(playing) stopAll();
    const was = reelLen(); slowAll = slow; makeEditNow();
    // slow motion needs half the video, so the Reel can be longer ("as long as my clips"); taken back, it is shorter again
    const have = goodHave(), full = songLen();
    if(fitOn() && full && have >= 5){ const target = reach(have) < full * 0.95 ? reach(have) : 0; if(target ? Math.abs((sec.len || full) - target) >= 1 : sec.len) await setLen(target); }
    const now2 = reelLen(), n = edit.filter(e => e.sp === SPEED.slow).length;
    if(slow && !n){ slowAll = false; chatAnswer('I could not put this Reel in slow motion.'); return; }
    saveNow(); chatLocalDone = true;
    chatAnswer(slow ? 'Done ✓ ' + (n === edit.length ? 'Every shot' : n + ' of ' + edit.length + ' shots') + ' now plays in slow motion (half speed). ' + (now2 > was + 0.5 ? 'Your Reel is now ' + fmtS(now2) + ' (it was ' + fmtS(was) + ').' : 'Your Reel stays ' + fmtS(now2) + ' long: ' + (fitOn() ? 'your song part is not longer.' : 'that is the length you chose. Tick "Match the Reel to my clips" for a longer Reel.')) + ' No Shubix AI credits used. Say "normal speed" to take it back.'
      : 'Done ✓ Your Reel plays at normal speed again' + (now2 < was - 0.5 ? ' and is ' + fmtS(now2) + ' long.' : '.') + ' No Shubix AI credits used.');
    return;
  }
  const localVisualIntent = parseDirectorVisualIntent(text);
  const hasLocalVisualIntent = !!(localVisualIntent.openingText || localVisualIntent.squareFrameAll
    || localVisualIntent.transitionAll || localVisualIntent.effectsAll);
  if(ready && localVisualIntent.photoBoxes && kind !== 'talk'){
    const before = histSnap(), r = await photoBoxes();
    if(r && r.shots.length){ hist.u.push(before); if(hist.u.length > HIST_MAX) hist.u.shift(); hist.r = []; hist.cur = histSnap(); hist.cand = ''; histUI(); chatLocalDone = true;
      chatAnswer('Done ✓ Photo boxes on shot' + (r.shots.length > 1 ? 's ' : ' ') + r.shots.map(i => i + 1).join(', ') + ': five boxes with pictures from your other clips pop in on the beat. No Shubix AI credits used.'); }
    else chatAnswer(r ? 'This Reel has no shot long enough for photo boxes (about 1.2 s). A longer song part or longer clips help.' : 'I could not make the photo boxes this time. Please try again.');
    return;
  }
  if(ready && hasLocalVisualIntent){
    try{
      const before = histSnap();
      const localSlots = edit.map(shot => ({ tr: shot.tr || 'hard', fx: shot.efx || 'none', effect: shot.efx || 'none' }));
      if(playing) stopAll();
      const applied = applyChatVisualIntent(localVisualIntent, localSlots);
      if(!applied) throw new Error('No supported visual change was detected.');
      hist.u.push(before); if(hist.u.length > HIST_MAX) hist.u.shift();
      hist.r = []; hist.cur = histSnap(); hist.cand = ''; histUI();
      saveNow();
      chatLocalDone = true;
      chatAnswer('Done ✓ Applied ' + applied + ' to the current Reel on this device. No Shubix AI credits used.');
    }catch(error){
      chatAnswer('I could not verify that every requested change was applied. ' + safeMessage(String(error && error.message || error), ''));
    }
    return;
  }
  // no Shubix AI in this plan (Free): the phone's own changes, and the way to get the AI
  if(!aiOn){
    const did = chatLocal(text);
    if(ready && did.length){ makeEdit(); chatLocalDone = true; }
    chatAnswer((did.length ? 'Done ✓ I used ' + did.join(' and ') + ' (on your phone). ' : '') + (aiLocked && IN_APP ? 'Changing the Reel from your words is Shubix AI, which is not on your plan.' : aiLocked ? 'Changing the Reel from your words is Shubix AI: it is in the Editor and Pro plans.' : 'Shubix AI is off for this Reel, so I can only switch the style (say "faster" or "calmer") or make a new version.'));
    if(aiLocked && !IN_APP) $('chatlog').appendChild(pricingLink('See Editor & Pro'));
    return;
  }
  if(!ready){ wish = chatMsgs.filter(m => m.who === 'me').map(m => m.text).join(' · ').slice(-800); chatAnswer('Got it! I\'ll edit your Reel this way as soon as it is made.'); return; }
  // Shubix AI's question for this Reel answered ✕ (or too few credits): said plainly, and how to go on (2026-11-26)
  if(!aiReelOk() && !(await aiGate(root.classList.contains('aineed')))){
    const cost = aiCostOf('reel'), bal = aiBal();
    if(cost && bal !== null && bal < cost){ chatAnswer('Shubix AI needs ' + creditWord(cost) + ' for this Reel and you have ' + creditWord(bal) + '. Your Reel stays as your phone made it: I can still switch its style (say "faster" or "calmer").'); return; }
    chatAnswer('Paused, as you asked: Shubix AI has not changed this Reel and no credits were used. To let Shubix AI do it, tap Use Shubix AI.');
    const b = document.createElement('button'); b.type = 'button'; b.className = `${Button.primary} up`; b.textContent = 'Use Shubix AI';
    b.addEventListener('click', async () => { b.disabled = true; if(await aiGate(true)){ b.remove(); chatSend(text); } else b.disabled = false; }, SIG);
    $('chatlog').appendChild(b); return;
  }
  // the Reel has no Shubix AI plan yet: this message is how Shubix AI makes it (the Reel's credits, agreed just above), not a
  // change of it: no second question, no second charge (the server: direct route), the whole Reel planned with it
  const firstPlan = dirPlannedReel !== reelIdNow() && !dirBusy;   // a plan on its way: that one pays the Reel, this message is a change
  // what this change costs, asked first: a few named shots or the whole Reel
  const size = firstPlan ? 'big' : chatSize(text), freeN = aiFreeChats(), free = bal0 => bal0 !== null && chatUsed < freeN, bal = aiBal();
  const cost = firstPlan || free(bal) ? 0 : aiCostOf(size === 'small' ? 'small' : 'big');
  if(firstPlan){ /* part of the Reel's own plan */ }
  else if(free(bal)){
    const left = freeN - chatUsed - 1;
    const ok = await askCredits({ title: size === 'small' ? 'A small change · free' : 'Change the whole Reel · free', text: (size === 'small' ? 'Shubix changes only the shots you named; the rest stays as it is. ' : 'Shubix plans the whole Reel again with what you asked. ') + 'Your plan has ' + freeN + ' free changes per Reel: this one is free, ' + (left ? left + ' more free after it.' : 'after it each change uses credits.'), bal, ok: 'Make the change', no: 'Cancel' });
    if(!ok){ chatAnswer('OK, nothing changed.'); return; }
  } else if(!cost || bal === null){
    const ok = await askCredits({ title: size === 'small' ? 'A small change' : 'Change the whole Reel', text: (size === 'small' ? 'Shubix changes only the shots you named; the rest stays as it is. ' : 'Shubix plans the whole Reel again with what you asked. ') + (cost ? 'It uses ' + creditWord(cost) + '.' : 'Included in your plan.'), bal, ok: 'Make the change', no: 'Cancel' });
    if(!ok){ chatAnswer('OK, nothing changed.'); return; }
  } else if(cost && bal !== null){
    if(bal < cost){ chatAnswer('This change needs ' + creditWord(cost) + ' and you have ' + creditWord(bal) + ". Add credits and I'll do it right away."); if(!IN_APP){ $('chatlog').appendChild(pricingLink('Top up')); void aiSell(true, cost, bal); } return; }
    const ok = await askCredits({ title: size === 'small' ? 'A small change' : 'Change the whole Reel', text: (size === 'small' ? 'Shubix changes only the shots you named; the rest stays as it is. ' : 'Shubix plans the whole Reel again with what you asked. ') + (freeN ? 'The ' + freeN + ' free changes for this Reel are used, so this' : 'It') + ' uses ' + creditWord(cost) + '. If it fails, no credits are used; Undo is free but does not give them back.', bal, after: bal - cost, ok: 'Use ' + creditWord(cost), no: 'Cancel' });
    if(!ok){ chatAnswer('OK, nothing changed and no credits used.'); return; }
  }
  chatCost = cost; const n = ++chatN, id = newId();
  if(size === 'small') return chatPatch(text, n, id);
  chatLocal(text);
  wish = chatMsgs.filter(m => m.who === 'me').map(m => m.text).join(' · ').slice(-800);
  chatAsk = { n, id, text, current: ready ? chatCurrent() : null };
  chatWaiting = true; chatPending = null; $('chatsend').disabled = true; chatSay('ai', 'Planning your Reel: checking every clip', true);
  dirFailedKey = ''; paceFailedKey = '';
  const asked = chatMsgs.length;
  makeEdit();
  // the plan comes after the AI has looked at the clips: if it has not yet (it was only agreed to just now), it looks now
  if(sources.some(s => !s.ai && !s.aiFailed && !s.removed)) aiRun();
  // an answer that never comes: not a spinner for ever. While the clips are still being looked at, nothing else can start: wait for them
  const noAnswer = () => { if(!chatWaiting || chatMsgs.length !== asked) return; if(aiBusy) return void setTimeout(noAnswer, 15000);
    chatFail(dirBusy || paceBusy ? 'Still working on it… it is taking longer than usual. I\'ll keep going; you can ask again in a moment.' : director && director.key === dirKey() ? 'Your Reel is updated.' : 'Shubix could not change the Reel right now. Try again in a moment.'); };
  setTimeout(noAnswer, 120000);
}
// the chat's messages live where it is used: in the Ask Shubix bar under the title (the Create steps), or in the chat panel
function chatInline(on){
  const log = $('chatlog'), home = on ? $('askbody') : $('chatbox');
  if(log.parentElement === home) return;
  if(on) home.insertBefore(log, home.firstChild); else home.insertBefore(log, $('chatbox').querySelector('.chatideas'));
  $('askbar').classList.toggle('talking', on && !!log.children.length);
}
function chatOpen(on){ if(on) chatInline(false); $('chatfab').classList.remove('news'); $('tbchat').classList.remove('news'); $('chatbox').hidden = !on; $('chatfab').setAttribute('aria-expanded', String(on)); $('chatfab').hidden = on;
  if(on){ if(!chatMsgs.length && !$('chatlog').children.length) chatSay('ai', 'Hi! Tell me how you want this Reel: the mood, the pace, which moments, zooms, transitions, slow-mo… I\'ll edit it that way.'); $('chatin').focus(); } }
// the Ask Shubix bar under the page title (the Create steps): opens on a tap, ready to type; the talk stays in it (no panel)
const inSteps = () => root.classList.contains('fopen') && getComputedStyle($('askbar')).display !== 'none';
function askBar(on, focus = true){
  $('askbar').classList.toggle('open', on); $('asktoggle').setAttribute('aria-expanded', String(on));
  if(on){ chatOpen(false); chatInline(true); if(focus) setTimeout(() => { $('askbar').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); $('askin').focus(); }, 60); }
}
const askFromBar = (text) => { text = String(text || '').trim(); if(!text){ $('askin').focus(); return; } if(chatWaiting) return; $('askin').value = ''; askBar(true, false); chatSend(text); $('askbar').classList.add('talking'); };
$('asktoggle').addEventListener('click', () => askBar(!$('askbar').classList.contains('open')), SIG);
// the button and the card take people to the bar while it is on screen; the chat panel otherwise (the editor)
$('chatfab').addEventListener('click', () => inSteps() ? askBar(true) : chatOpen(true), SIG);
$('chatcard').addEventListener('click', () => inSteps() ? askBar(true) : chatOpen(true), SIG); // computers: the card under the Reel Preview
$('askbar').addEventListener('submit', e => { e.preventDefault(); askFromBar($('askin').value); }, SIG);
// the mic in the Ask Shubix bar: the chat's own voice typing (below), heard words go to Shubix as if typed in the bar
{ const am = $('askmic'), cm = $('chatmic');
  if(am && cm){
    const sync = () => { const on = cm.getAttribute('aria-pressed') === 'true'; am.hidden = cm.hidden; am.setAttribute('aria-pressed', String(on)); am.classList.toggle('on', on); $('askin').placeholder = on ? 'Listening… speak now' : 'e.g. Fast cuts, or type / for commands'; };
    new MutationObserver(sync).observe(cm, { attributes: true, attributeFilter: ['hidden', 'aria-pressed'] });
    am.addEventListener('click', () => { if(chatWaiting) return; askBar(true, false); $('askbar').classList.add('talking'); cm.click(); }, SIG);
    sync();
  } }
$('askchips').addEventListener('click', e => { const b = e.target.closest('button'); if(b) askFromBar(b.dataset.say); }, SIG);
$('chatclose').addEventListener('click', () => chatOpen(false), SIG);
$('chatform').addEventListener('submit', e => { e.preventDefault(); chatSend($('chatin').value); }, SIG);
$('chatin').addEventListener('keydown', e => { if(e.key === 'Enter' && !e.shiftKey){ e.preventDefault(); chatSend($('chatin').value); } }, SIG);
// the message box grows with what is written (up to a few lines)
const chatFit = () => { const t = $('chatin'); t.style.height = 'auto'; t.style.height = Math.min(120, t.scrollHeight) + 'px'; };
// Ask Shubix by voice (the 🎤 beside the box): the browser hears it (Chrome sends the sound to its speech service; a
// browser without one shows no mic) and the words go in as if typed. The chip beside it: Hindi, Marathi or English.
const VOICE_LANGS = [['hi-IN', 'हिं'], ['mr-IN', 'मरा'], ['en-IN', 'EN']];
{ const SR = window.SpeechRecognition || window.webkitSpeechRecognition, mic = $('chatmic'), lb = $('chatlang');
  if(SR && mic && lb){
    let lang = 'hi-IN', rec = null;
    try{ const v = localStorage.getItem('shubix-voice-lang'); if(VOICE_LANGS.some(([k]) => k === v)) lang = v; }catch(e){}
    const show = () => { lb.textContent = (VOICE_LANGS.find(([k]) => k === lang) || VOICE_LANGS[0])[1]; };
    mic.hidden = false; lb.hidden = false; show();
    lb.addEventListener('click', () => { if(rec) return; const i = VOICE_LANGS.findIndex(([k]) => k === lang); lang = VOICE_LANGS[(i + 1) % VOICE_LANGS.length][0];
      try{ localStorage.setItem('shubix-voice-lang', lang); }catch(e){} show(); }, SIG);
    mic.addEventListener('click', () => {
      if(rec){ rec.stop(); return; }   // tapped again: done speaking
      if(chatWaiting) return;
      const r = new SR(), box = $('chatin'), before = box.placeholder; rec = r;
      r.lang = lang; r.interimResults = true; r.maxAlternatives = 1; r.continuous = false;
      let heard = '', failed = '';
      mic.setAttribute('aria-pressed', 'true'); mic.classList.add('bg-red-500', 'text-white'); box.placeholder = 'Listening… speak now';
      r.onresult = e => { let t = ''; for(const x of e.results) t += x[0].transcript; box.value = t; chatFit(); heard = t; };
      r.onerror = e => { failed = e.error || 'error'; };
      r.onend = () => {
        rec = null; mic.setAttribute('aria-pressed', 'false'); mic.classList.remove('bg-red-500', 'text-white'); box.placeholder = before;
        const t = (heard || '').trim();
        if(failed === 'not-allowed' || failed === 'service-not-allowed'){ chatSay('ai', 'Shubix needs the microphone to hear you. Allow it for this site in the browser (the icon left of the address).'); return; }
        if(!t){ chatSay('ai', failed && failed !== 'no-speech' && failed !== 'aborted' ? (failed === 'network' ? 'Voice typing needs the internet. Please try again.' : 'Voice typing did not work. Please try again.') : "I didn't hear anything. Tap the mic and speak."); return; }
        chatSend(t);
      };
      try{ r.start(); }catch(e){ failed = 'error'; r.onend(); }
    }, SIG);
  }
}
$('chatin').addEventListener('input', chatFit, SIG);
$('chatchips').addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return; if(b.dataset.slash){ const t = $('chatin'); t.value = '/'; t.focus(); t.dispatchEvent(new Event('input')); return; } chatSend(b.dataset.say); }, SIG);
// Ask Shubix's commands (Shared/core chatCommands.ts): "/" lists them, a command its choices, a choice writes its sentence
// in the box (to add to, then send). Arrow keys and Enter pick, Esc closes. The same in the app (AskShubix.tsx).
function slashMenu(input, down){
  const menu = document.createElement('div'); menu.className = 'slashmenu' + (down ? ' down' : ''); menu.setAttribute('role', 'listbox'); menu.hidden = true;
  input.parentElement.appendChild(menu);
  let items = [], at = 0;
  const pick = (it) => {
    if(it.cmd){ input.value = it.cmd + ' '; show(); input.focus(); return; }
    input.value = it.say; menu.hidden = true; input.focus();
    const k = input.value.indexOf('YOUR TEXT'); if(k >= 0 && input.setSelectionRange) input.setSelectionRange(k, k + 9);
    input.dispatchEvent(new Event('input'));
  };
  const show = () => {
    const v = input.value, r = commandsFor(v);
    items = r.cmd ? choicesFor(r.cmd, v).map(c => ({ ...c })) : r.list.map(c => ({ cmd: c.cmd, label: c.cmd, hint: c.title + ' · ' + c.hint }));
    if(!v.startsWith('/') || !items.length){ menu.hidden = true; return; }
    at = Math.min(at, items.length - 1);
    menu.replaceChildren(...(r.cmd ? [Object.assign(document.createElement('small'), { className: 'slashhd', textContent: r.cmd.title + ': pick one' })] : []),
      ...items.map((it, i) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'option'); b.className = i === at ? 'on' : '';
        const t = document.createElement('b'); t.textContent = it.label; b.appendChild(t);
        if(it.hint){ const h = document.createElement('small'); h.textContent = it.hint; b.appendChild(h); }
        b.addEventListener('mousedown', e => { e.preventDefault(); pick(it); }); return b; }));
    menu.hidden = false;
  };
  input.addEventListener('input', () => { at = 0; show(); }, SIG);
  input.addEventListener('focus', show, SIG);
  input.addEventListener('blur', () => setTimeout(() => { menu.hidden = true; }, 120), SIG);
  // before the box's own Enter (send): Enter picks, arrows move, Esc closes
  input.addEventListener('keydown', e => {
    if(menu.hidden || !items.length) return;
    if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){ e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : items.length - 1)) % items.length; show(); menu.children[at + (menu.firstChild && menu.firstChild.tagName === 'SMALL' ? 1 : 0)]?.scrollIntoView({ block: 'nearest' }); }
    else if(e.key === 'Enter'){ e.preventDefault(); e.stopImmediatePropagation(); pick(items[at]); }
    else if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); menu.hidden = true; }
  }, { capture: true, signal: SIG.signal });
}
slashMenu($('chatin'), false); slashMenu($('askin'), true);
/* ---- AI director: one text call plans the Reel as a story ----
   The cut times are fixed by the music. For every cut the phone offers its 3 best different moments (rules + AI scores);
   the director picks one per cut plus its transition, effect and speed. Every choice is then checked here: the moment
   must still be free (no footage twice, no scene crossing, not the same clip as a neighbour), the transition must fit
   the shot and the style and stay within its ration, effects and speeds must suit the cut. Whatever fails keeps the
   rule choice. One plan per edit (style, mix and clips); a new mix or style asks again. */
let director = null, dirBusy = false, dirFailedKey = '', dirCands = null, dirPlannedReel = '', aiGaveUp = '';   // dirPlannedReel: this Reel got a plan (its credits are spent)
const dirKey = () => [wish, tplKind, mode, mode === 'copy' && refProfile ? refProfile.name + '|' + refProfile.dur : '', mixNo, plan.length, plan.map(s=>s.start.toFixed(2)).join(','), sources.map(fpOf).join(';')].join('#');
let slowAll = false;   // slow motion on every shot, asked for in words (slowWish): kept while this Reel is made again
let mixNo = 0;   // which mix: 0 = the AI's plan, 1-4 = its other mixes (one call), then the phone's own mixes in its style
const dirSlotOf = i => { const d = (aiOn && director && director.key===dirKey() && director.slots[i]) || null; return d && !d.auto ? d : null; };   // an auto cut: the phone picks its moment too
const dirShot = i => { const d = dirSlotOf(i); return d && d.cand ? d.cand : null; };
// the beat shapes and beat effects (drawn in drawFrameGL; see shapeAt)
const BEAT_FX = ['boxgrow','grid','strips','circle','heartbeat','starbeat','frame','mirror','kaleido','triple','vhs','strobe','rgbpulse','blurpulse'];
const FX_OK = { smooth: ['none','pan-soft','drift'], auto: ['none','zoomburst','punch','punch-soft','tilt','shake','bounce','pan','pan-soft','drift','snap'], fast: ['none','zoomburst','punch','punch-soft','tilt','shake','bounce','pan','pan-soft','drift','snap'] };
FX_OK.auto.push(...BEAT_FX); FX_OK.fast.push(...BEAT_FX); FX_OK.smooth.push('frame', 'circle');
FX_OK.copy = FX_OK.auto;
// the director's transitions / effects / speeds, each checked; returns how many were used and how many were corrected
function applyDirectorStyle(){
  if(!aiOn || !director || director.key !== dirKey()) return null;
  let used = 0, fixed = 0, asked = 0;
  const exact = copyExact();
  plan.forEach((s,i)=>{
    const d = director.slots[i], len = s.end - s.start;
    if(exact && !wish && !chatN) return;   // copying a Reel exactly: its own transitions, effects and moves (copyShots), the AI picks the moments; what the creator asks in the chat changes them
    // The AI decides the whole Reel: the rules' own choices (styleEdit: a bounce, a shake, a hook, a speed) go, and what
    // the AI leaves out of a shot stays plain (its answer's own defaults: a hard cut, no effect, normal speed)
    // a cut the AI gave no usable answer for (or left out) keeps the phone's own choices, never a bare hard cut
    if(!d || d.auto) return;
    s.tr = 'hard'; s.efx = 'none'; s.sp = SPEED.normal; s.trByDir = false; s.fxByDir = false; s.ak = []; s.acc = [];
    // The AI's transition and effect are used as it chose them, every one (no style filter, no count limit): only a tool
    // the plan does not include, or one the studio does not know, is left out (finishTransitions only shortens one to fit)
    if(d.tr){ asked++; const tr = d.tr;
      const ok = i===0 ? (tr==='hard' || tr==='fadein') : tr in TR_DUR && !isLocked('tr', tr);
      if(ok){ s.tr = tr; s.trByDir = true; used++; } else fixed++;
    }
    if(d.fx){ asked++; const fx = d.fx;
      if(fx in FX_NAME && !isLocked('fx', fx)){ s.efx = fx; s.fxByDir = true; used++; } else fixed++;
    }
    // speed: the AI's, in any style (a velocity on a shot without a beat inside rides a ramp instead)
    if(d.sp){ asked++; const bl = beats.filter(b=>b>s.start+0.15 && b<s.end-0.1).map(b=>b-s.start);
      const sp = d.sp==='velocity' ? (bl.length ? velocitySpeed(len, bl) : rampSpeed(len)) : d.sp==='ramp' ? rampSpeed(len) : d.sp==='freeze' ? snapSpeed : d.sp==='hold' ? holdSpeed : SPEED[d.sp];
      if(sp){ s.sp = sp; used++; } else fixed++;
    }
    if(s.efx==='snap' && s.sp!==snapSpeed) s.sp = snapSpeed;   // the photo snap is a freeze by definition
    // the camera moves inside the shot: the AI's keyframes (at = fraction of the shot), on top of the shot's framing;
    // its effect steps aside (a zoom effect and a zoom keyframe would fight)
    s.ak = [];
    if(d.move && d.move.length >= 2){ asked++;
      s.ak = d.move.map(k=>({ t: +(k.at*len).toFixed(3), s: k.s, x: k.x, y: k.y, r: k.r, o: 1, ez: k.ez || 'inOut' }));
      if(!['snap','hook'].includes(s.efx) && !(d.fx && d.fx !== 'none')) s.efx = 'none';
      used++; }
    // keyframes on the hits: every one the AI placed (a time outside the shot is brought just inside it)
    s.acc = [];
    if(d.keys && d.keys.length){ asked += d.keys.length;
      for(const k of d.keys){ if(ACCENTS.includes(k.do)){ s.acc.push({at: Math.min(Math.max(0.04, k.at), Math.max(0.04, len-0.05)), do:k.do}); used++; } else fixed++; } }
  });
  aiBudget();
  finishTransitions();
  return {used, fixed, asked};
}
// The effect budget (Shared/video-engine budget.ts, agreed with ChatGPT 2026-11-20): Shubix AI's plan kept within it, as
// the rules' own edit is (tastePlan). It put a flash, a shake or an RGB split on 5 shots of 6 of a Reel it called
// devotional: a normal shot now gets a transition or one thing inside it, a hero shot three, 30% of the shots stay plain,
// and a calm Reel has no loud tools on its quiet parts. What the creator asked for in their own words is kept.
// The AI's flags stay on (trByDir / fxByDir): nothing of the rules' own is added back where the budget took one away.
let lastBudget = null, budgetTold = '';
// 2026-12-01, the creator: Shubix AI decides, the code does not cut its plan back. The budget is now advice in Shubix
// AI's guide (direct.ts TASTE), never applied to its answer: every transition, effect, key and move it chose stays.
function aiBudget(){
  lastBudget = null; return;
  if(!plan.length || (copyExact() && !wish && !chatN)) return;
  let music = []; try{ music = cutMusic(); }catch(e){ music = []; }
  const words = [wish, ...chatMsgs.filter(m => m.who === 'me').map(m => m.text)].join(' ');
  const shots = plan.map((s, i) => ({ start: s.start, end: s.end, type: s.type, tr: s.tr, fx: s.efx, keys: (s.acc || []).map(k => ({ at: k.at, do: k.do })),
    move: !!(s.ak && s.ak.length), loud: music[i] && typeof music[i].loud === 'number' ? music[i].loud : null }));
  const r = budgetEffects(shots, { mood: [director && director.story, tplKind].filter(Boolean).join(' '), lift: budgetLiftFrom(words) });
  r.shots.forEach((b, i) => { const s = plan[i];
    if(b.tr !== s.tr) s.tr = b.tr;
    if(b.fx !== s.efx) s.efx = b.fx;
    if((b.keys || []).length !== (s.acc || []).length) s.acc = (b.keys || []).map(k => ({ at: k.at, do: k.do }));
    if(!b.move && s.ak && s.ak.length) s.ak = []; });
  if(r.changes.length) lastBudget = r;
}
// One last pass over every cut: the AI's transitions all stay (shortened to fit a short shot); the rules' own special
// transitions stay within their ration, finish well inside both shots, and the same one never runs twice in a row.
/* ---- a human editor's taste: what makes a Reel look made by a good editor, not by a random generator ----
 * Trending Reels are mostly plain cuts on the beat; a special transition only where the song changes (a drop, a break),
 * in one style for the whole Reel; a zoom only on a drop, never on shot after shot; most shots clean; shape effects
 * (heart, star, split, kaleidoscope) at most once, on a fast Reel's drop. Applied to the rules' and the AI's choices
 * alike; a copied Reel keeps its reference's own edit, and the person can still pick anything by hand afterwards. */
const TR_CLASSY = new Set(['dissolve','fadein','dip','flash','whip','zoom','glitch','slideleft','slideright','swipeup','burn','luma','blur','zoomout']);
const TR_STYLE = { smooth: ['dissolve', 'dip'], fast: ['whip', 'flash'], auto: ['flash', 'dissolve'] };
const ZOOM_FX = new Set(['bounce','zoomburst','punch','tilt','shake','jump']);
const MOVE_FX = new Set(['pan','pan-soft','drift','punch-soft']);
// an editor's recipes: each Reel gets one (by its song, and the next one with each Remix), all of them clean. What
// changes is how the drop lands (its transition and its zoom) and how a break opens; the rules around them stay.
const RECIPES = [
  { name: 'Clean cut', drop: 'flash', zoom: 'punch', brk: 'dip' },
  { name: 'Drop punch', drop: 'whip', zoom: 'zoomburst', brk: 'dissolve' },
  { name: 'Zoom in', drop: 'zoom', zoom: 'punch', brk: 'blur' },
  { name: 'Cinematic', drop: 'dissolve', zoom: 'zoomburst', brk: 'dip' },
  { name: 'Flash beat', drop: 'flash', zoom: 'zoomburst', brk: 'luma' },
];
function recipeNow(){
  let h = 0; for(const c of String(musicKey || '')) h = (h*31 + c.charCodeAt(0)) >>> 0;
  const r = RECIPES[(h + mixNo) % RECIPES.length];
  // Smooth keeps soft transitions; Fast keeps quick ones
  if(mode === 'smooth') return { ...r, drop: r.drop === 'dissolve' || r.drop === 'flash' ? r.drop : 'dissolve', brk: r.brk === 'blur' ? 'blur' : 'dip' };
  if(mode === 'fast') return { ...r, drop: r.drop === 'dissolve' ? 'whip' : r.drop };
  return r;
}
function tastePlan(){
  if(mode === 'copy' || !plan.length || !buf || aiTrusted()) return;
  const L = buf.duration, style = TR_STYLE[mode] || TR_STYLE.auto;
  // (agreed with ChatGPT for Shubix, 2026-11-19: transitions that stand out, a flash, a whip, a glitch, a zoom, together at
  // most 2 for every 10 s of Reel and 2.5 s apart at least; any other cut is a plain cut on its beat)
  const most = Math.max(1, Math.round(L / 5)), apart = Math.max(4, L / 6);
  let drops = 0, brokeAt = -99, lastDropAt = -99;
  let used = 0, last = -99, lastAcc = -99;
  // a song without a drop or a break (found): its hits, or else its long shots, are where it changes
  const marked = plan.some(s => s.type === 'drop' || s.type === 'break'), hits = plan.some(s => s.type === 'hit');
  plan.forEach((s, i) => {
    const len = s.end - s.start, prev = plan[i - 1];
    if(s.type === 'drop'){ drops++; } else if(s.type === 'break') brokeAt = s.start;
    const lastDrop = lastDropAt; if(s.type === 'drop') lastDropAt = s.start;   // (the drop before this one)
    // transitions: only where the song changes, room on both sides, spaced, one style
    // (a drop marked after the style chose its cut, a part of the song found later: weighed too, so it gets the drop's own)
    if(i > 0 && (s.tr !== 'hard' || (s.type === 'drop' && !s.trByDir && !s.trByRef))){
      const at = s.type === 'drop' || s.type === 'break' || (songPartsRel.length ? isPartStart(s.start) : s.type === 'hit' && (!marked || s.start - last >= 2 * apart))
        || (!marked && !hits && len >= 1.5);
      // (a drop, the bass back included: its flash is a moment of light over the cut, not a blend of two shots, so a short
      // shot on each side takes it; a fast song's drop shot is under a second, and every drop was a plain cut: QA 2026-11-19)
      const room = s.type === 'drop' ? len >= 0.25 && prev && prev.end - prev.start >= 0.25 : len >= 1 && prev && prev.end - prev.start >= 1;
      // (a drop may follow the transition before it sooner: 2.5 s, a break and then the drop are one move of the song)
      // a drop's flash only where the song really starts again: its first drop, or the bass back after a break. The bass
      // back after a short dip (no break between, QA song 15.09 s) is a plain cut with its zoom punch, not one flash more
      const major = s.type !== 'drop' || drops === 1 || brokeAt > lastDrop;
      if(!at || !room || !major || used >= most || s.start - last < (s.type === 'drop' ? 2.5 : apart)) s.tr = 'hard';
      else {
        const rc = recipeNow();
        // a drop is the song's hit: a flash, a whip or a zoom lands on it; a dissolve or a dip there (some recipes) is soft where
        // the song is hardest, so outside Smooth it is a flash (as every editor asked does it: one flash on the drop, one on the return)
        if(s.type === 'drop') s.tr = mode !== 'smooth' && ['dissolve', 'dip', 'blur', 'luma'].includes(rc.drop) ? 'flash' : rc.drop; else if(s.type === 'break') s.tr = mode === 'smooth' ? rc.brk : 'hard'; else if(!TR_CLASSY.has(s.tr)) s.tr = style[1];
        // a drop shot too short for its whip or zoom (0.29 s in the plan ChatGPT gave): a flash, light over the cut, fits it
        if(s.type === 'drop' && s.tr !== 'flash' && (TR_DUR[s.tr] || 0) > 0.6 * len) s.tr = 'flash';
        if((TR_DUR[s.tr] || 0) > (s.tr === 'flash' || s.tr === 'glitch' ? 0.9 : 0.6) * len) s.tr = 'hard'; else if(s.tr !== 'hard'){ used++; last = s.start; }   // (a plain cut is not counted)
      }
    }
    // the AI's keyframe kicks: on a drop or a hit only, one per shot, spaced
    if(s.acc && s.acc.length){
      if((s.type === 'drop' || s.type === 'hit') && s.start - lastAcc >= 3){ s.acc = s.acc.slice(0, 1); lastAcc = s.start; }
      else s.acc = [];
    }
  });
}
// per shot, once its footage is chosen (before its keyframes are made): zooms on drops only and never two in a row, gentle
// moves on long shots, at most a third of the shots moving; photos always move gently (a still photo looks stopped)
// Colour match (Shared/video-engine colorMatch.ts): each shot pulled part of the way to the Reel's middle look (light,
// contrast, colour, warmth) through its Adjust (cs), as an editor evens clips from different phones and rooms. Not for a
// copied Reel (its own look) or Shubix AI's plan; a shot the creator adjusted is left as it is.
function colourMatch(){
  if(mode === 'copy' || aiTrusted()) return;
  const tones = edit.map(e => { const s = sources[e.src]; if(!s || !s.samples || (e.cs && (e.cs.bri || e.cs.con || e.cs.sat || e.cs.warm))) return null;
    const need = e.sp.pos(e.end - e.start)*(e.scaleR || 1), t = toneOf(s.samples, e.in, e.in + Math.max(need, 0.05)); return t ? { ...t, secs: e.end - e.start } : null; });
  matchTones(tones).forEach((f, i) => { if(f){ edit[i].cs = { ...(edit[i].cs || {}), ...f }; edit[i].cm = true; } });
}
function tasteFx(e, i, t){
  if(mode === 'copy' || aiTrusted()) return;
  const len = e.end - e.start, photo = root.classList.contains('photomode');
  if(BEAT_FX.includes(e.efx)){ if(mode === 'fast' && e.type === 'drop' && !t.shape) t.shape = true; else e.efx = 'none'; }
  if(e.efx === 'hook' && i > 0) e.efx = 'none';
  if(e.type === 'drop' && i > 0 && len >= 0.4 && e.efx !== 'snap' && !BEAT_FX.includes(e.efx)) e.efx = mode === 'smooth' ? 'zoomburst' : recipeNow().zoom;
  if(ZOOM_FX.has(e.efx)){
    const ok = e.type === 'drop' || (mode === 'fast' && e.type === 'hit' && !t.prevZoom && e.start - t.lastZoom >= 3 && !(t.drops || []).some(d => d > e.start && d - e.start < 3));
    if(!ok) e.efx = photo || len >= 2.5 ? 'pan-soft' : 'none';
  }
  if(e.efx === 'pan') e.efx = photo || len >= 2.5 ? 'pan-soft' : 'none';   // Ken Burns, without the bounce on every beat
  if(MOVE_FX.has(e.efx) && !photo){
    if(len < 2.5 || t.moves >= Math.ceil(t.n / 3)) e.efx = 'none'; else t.moves++;
  }
  if(photo && e.efx === 'none') e.efx = 'pan-soft';   // a photo always moves a little (Ken Burns); a still one looks stuck
  t.prevZoom = ZOOM_FX.has(e.efx) || e.efx === 'hook';
  if(t.prevZoom) t.lastZoom = e.start;
}
// Motion-matched cuts, as an editor makes them: where the camera pans the same way at the end of one shot and the start of
// the next, the cut becomes a whip in that direction (the movement carries on through the cut); a whip or push the rules
// chose goes the way the camera moves, not against it. The AI's and the copied Reel's own transitions are kept.
function motionMatch(){
  if(mode === 'smooth' || edit.length < 2 || copyExact()) return;   // a copied Reel: its own cuts, hard ones too
  const gxIn = (src, a, b) => { const S = (src.samples || []).filter(x => x.t >= a && x.t <= b && x.gx !== undefined); return S.length ? S.reduce((q, x) => q + x.gx, 0)/S.length : 0; };
  const span = e => { const used = e.sp.pos(e.end - e.start)*(e.scaleR || 1); return [e.in, e.in + used]; };
  let whips = Math.max(1, Math.round(2*Math.max(1, buf.duration/30))) - edit.filter(e => e.tr === 'whip').length, lastWhip = -9;
  edit.forEach((e, i) => {
    if(!i || e.trByDir || e.trByRef) return;
    const pe = edit[i-1], src = sources[e.src], psrc = sources[pe.src]; if(!src || !psrc) return;
    const [, pb] = span(pe), [ea] = span(e);
    const out = gxIn(psrc, pb - 0.45, pb), inn = gxIn(src, ea, ea + 0.45), len = e.end - e.start, plen = pe.end - pe.start;
    const sameWay = Math.abs(out) >= 0.5 && Math.abs(inn) >= 0.5 && Math.sign(out) === Math.sign(inn);
    const dir = Math.abs(inn) >= 0.35 ? inn : Math.abs(out) >= 0.5 ? out : 0;
    if(e.tr === 'whip'){ if(dir) e.trRev = dir > 0; lastWhip = i; return; }
    if(e.tr === 'slideleft' || e.tr === 'slideright'){ if(dir) e.tr = dir > 0 ? 'slideright' : 'slideleft'; return; }
    // a pan carried through the cut: only on a plain cut or a rotating mask/push, never on the song's flashes and dips
    if(sameWay && whips > 0 && i - lastWhip >= 3 && len >= 0.35 && plen >= 0.35 && !['flash','dip','dissolve','fadein','dipwhite'].includes(e.tr)){
      e.tr = 'whip'; e.trRev = out > 0; e.trd = undefined; e.why = (e.why ? e.why + ' · ' : '') + 'whip with the camera move'; whips--; lastWhip = i;
    }
  });
}
function finishTransitions(){
  const per = Math.max(1, buf.duration/30), left = {snap:Math.round(2*per), whip:Math.round(2*per), spin:Math.round(1*per), glitch:Math.round(2*per), bars:Math.round(2*per), iris:Math.round(3*per), zoom:Math.round(3*per), wipe:Math.round(2*per), dissolve:Math.round(2*per) + (mode==='smooth' ? 99 : 0), flash:Math.round(6*per) + (mode==='fast' ? 99 : 0)};
  if(mode==='copy' && copyBudget){ Object.keys(left).forEach(k=>{ left[k] = copyBudget[k] || 0; }); }   // copying a Reel: its own counts are the ration
  plan.forEach((s,i)=>{
    if(i===0 || s.tr==='hard') return;
    const len = s.end - s.start, prev = plan[i-1];
    const fit = (s.tr==='flash' || s.tr==='glitch') ? 0.9 : 0.6;   // a flash / glitch is an overlay: it needs less room than a dissolve
    let ok = TR_DUR[s.tr] <= fit*len && TR_DUR[s.tr] <= 0.8*(prev.end-prev.start);
    // a copied Reel's transition on a short shot is as quick as the Reel's own (a whip of 3 frames between shots of 0.2 s)
    s.trd = undefined;
    // the AI's own transition is never taken out: on a short shot it is just quicker (as short as the two shots allow)
    if(s.trByDir){ if(!ok) s.trd = +Math.max(1/30, Math.min(TR_DUR[s.tr] || 0, fit*len, 0.8*(prev.end-prev.start))).toFixed(3); return; }
    if(!ok && s.trByRef && copyTimed()){ const d = Math.min(TR_DUR[s.tr] || 0, 0.6*len, 0.8*(prev.end-prev.start)); if(d >= 2/30){ s.trd = +d.toFixed(3); ok = true; } }
    // the rules' choices are rationed and never repeat
    if(ok && s.tr===prev.tr && !(s.type==='break' && prev.type==='break') && mode !== 'copy') ok = false;   // (a copied Reel may repeat its transition)
    if(ok && left[s.tr]!==undefined && s.trByRef) left[s.tr]--;
    else if(ok && left[s.tr]!==undefined){ ok = left[s.tr] > 0; if(ok) left[s.tr]--; }
    if(!ok) s.tr = 'hard';
  });
}
// For each cut: the moment it has now, plus up to 2 alternatives from footage that no other cut has or is offered, so
// any combination the director chooses fits together (cuts that matter most get their alternatives first).
function directorCandidates(){
  const gmax = Math.max(1e-6, ...sources.flatMap(s=>s.samples.map(x=>x.m)));
  const reserved = sources.map(()=>[]);
  edit.forEach(e=>reserved[e.src].push([e.in, e.in + e.sp.pos(e.end-e.start)*e.scaleR]));
  const free = (si, a, b) => !reserved[si].some(([u,v])=>Math.min(v,b+0.05)-Math.max(u,a-0.05) > 0);
  const order = plan.map((s,i)=>i).sort((a,b)=>{ const pr={drop:0,hit:1,break:2,cut:3}; return (a===0?-1:pr[plan[a].type]) - (b===0?-1:pr[plan[b].type]) || a-b; });
  const out = plan.map(()=>[]);
  const describe = (i, k, si, a, need, w) => { const src = sources[si], S = src.samples.filter(x=>x.t>=a && x.t<=a+need);
    const gx = S.length ? S.reduce((q,x)=>q+(x.gx||0),0)/S.length : 0, m = w.m;
    return { id: i + 'abc'[k], si, a, clip: 'c'+(si+1), at: +a.toFixed(2), score: +w.sc.toFixed(2), note: w.ai ? w.ai.note : '',
      roles: w.ai ? Object.keys(w.ai.roles).filter(r=>w.ai.roles[r] > 0.4) : [], motion: m < 0.08 ? 'still' : m < 0.3 ? 'low' : m < 0.6 ? 'medium' : 'high', people: w.st.face > 0.3,
      camera: Math.abs(gx) < 0.35 ? 'still' : gx > 0 ? 'pans left' : 'pans right', ...shotPicWords(src, a, a + need, w.st) }; };
  order.forEach(i=>{
    const s = plan[i], e = edit[i], len = s.end - s.start, nb = [edit[i-1], edit[i+1]].filter(Boolean).map(x=>x.src);
    const cur = e.sp.pos(len)*e.scaleR;
    out[i].push(describe(i, 0, e.src, e.in, cur, scoreWindow(i, sources[e.src], e.in, cur, gmax)));
    const all = [];
    sources.forEach((src,si)=>{
      if(sources.length > 1 && nb.includes(si)) return;   // not the clip of a neighbour
      let need = s.sp.pos(len); if(need > src.dur-TAIL) need *= Math.max(0.05, (src.dur-TAIL)/need*0.98);
      const stepT = Math.max(0.2, Math.min(0.5, src.dur/60));
      for(let a=0; a<=src.dur-need-TAIL+1e-6; a+=stepT){ if(crossesScene(src, a, a+need) || !free(si, a, a+need)) continue; all.push({si, a, need, w: scoreWindow(i, src, a, need, gmax)}); }
    });
    all.sort((x,y)=>y.w.sc-x.w.sc);
    for(const c of all){
      if(out[i].length === 3) break;
      if(!free(c.si, c.a, c.a+c.need)) continue;
      if(out[i].length === 1 && c.si === e.src && all.some(o=>o.si!==e.src && free(o.si,o.a,o.a+o.need) && o.w.sc > c.w.sc-0.6)) continue;   // prefer another clip
      out[i].push(describe(i, out[i].length, c.si, c.a, c.need, c.w)); reserved[c.si].push([c.a, c.a+c.need]);
    }
  });
  return out;
}
// The AI's plans, kept per song, clips and style (not per part of the song): moving the song's part fits them to the
// new cuts on this phone (by what the music does under each cut), and New mix uses the AI's other mixes, asked once.
// The AI is asked again only for a new song, other clips or another style.
const VARIANTS = 4;
const aiMixes = new Map();   // dirBase -> { plans: [{ slots, ctx, sig, story }] by mix, asked, busy }
const dirBase = () => [wish, mode, mode === 'copy' && refProfile ? refProfile.name + '|' + refProfile.dur : '', sources.map(fpOf).join(';'), song ? song.key : ''].join('#');
const planSig = () => plan.length + ':' + plan.map(s=>s.start.toFixed(2)).join(',');
function mixStore(){ const b = dirBase(); if(!aiMixes.has(b)) aiMixes.set(b, { plans: [], asked: false, busy: false }); return aiMixes.get(b); }
// what the music does under every cut (the AI reads it; a fitted plan matches on it)
function cutMusic(){
  const sm = getSoundMap(), cx = { hits: hitsRaw || [], hitStr: hitsStr || [], drops: plan.filter(s=>s.type==='drop').map(s=>s.start), beats, downbeats };
  return plan.map(s => sm ? describeCut(sm, s.start, s.end, cx) : null);
}
/* ---- every Reel feels new: the tools each finished Reel used are kept on the phone (last 6 Reels) and the AI is told
 * which ones this creator used lately, most used first, so it makes other choices ---- */
const RECENT_KEY = 'brs-recent-tools';
function recentTools(){ let L = []; try{ L = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); }catch(e){}
  const n = new Map(); for(const r of Array.isArray(L) ? L : []) for(const k of r) n.set(k, (n.get(k) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k]) => k); }
function rememberTools(){ if(!edit.length) return; const used = new Set();
  for(const e of edit){ if(e.tr && e.tr !== 'hard') used.add(e.tr); if(e.efx && e.efx !== 'none') used.add(e.efx); if(e.sp && e.sp.label && e.sp.label !== '1×') used.add('speed ' + e.sp.label); }
  try{ const L = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); L.push([...used].slice(0, 30)); localStorage.setItem(RECENT_KEY, JSON.stringify(L.slice(-6))); }catch(e){} }
function dirRequest(cands){
  const per = Math.max(1, buf.duration/30), music = cutMusic(), pc = paceNow();
  const req = { mode, reelId: reelIdNow(), ...(tplKind ? { reelKind: tplKind } : {}), ...(chatAsk ? { chat: { n: chatAsk.n, id: chatAsk.id, text: chatAsk.text }, ...(chatAsk.current && chatAsk.current.length ? { current: chatAsk.current } : {}) } : {}), wish: wish.slice(-800), duration: +buf.duration.toFixed(2), bpm: +(60/period).toFixed(1), hook: hookText.slice(0,60), story: (pc && pc.story || '').slice(0,160), reference: refContext(),
    clips: sources.map((s,k)=>({ alias:'c'+(k+1), about: (s.ai && s.ai.about) || '', summary: (s.ai && s.ai.summary) || '', mood: (s.ai && s.ai.mood) || '' })), ...(songFeel ? { song: songFeel } : {}),
    recent: recentTools(),
    allowed: { fx: Object.keys(FX_NAME).filter(k => !isLocked('fx', k)), tr: Object.keys(TR_DUR).filter(k => !isLocked('tr', k)) },
    budget: mode === 'copy' && copyBudget ? copyBudget : {whip:Math.round(2*per), spin:Math.round(per), glitch:Math.round(2*per), zoom:Math.round(3*per), iris:Math.round(3*per), dissolve:Math.round(2*per), snap:Math.round(2*per)},
    slots: plan.map((s,i)=>({ i, t:+s.start.toFixed(2), len:+(s.end-s.start).toFixed(2), type:s.type, beats: beats.filter(b=>b>s.start+0.1 && b<s.end-0.05).length,
      ...(music[i] ? { music: music[i] } : {}),
      candidates: cands[i].map(({si,a,...c})=>c) })).filter(x=>x.candidates.length) };
  const ctx = plan.map((s,i)=>({ i, len: s.end - s.start, type: s.type, music: music[i] }));
  return { req, ctx };
}
// the AI's answer -> one entry per cut (its shot as a moment of a clip)
function toSlots(list, cands){
  const slots = [];
  // an answer that is not a list of cuts (a broken reply) gives no slots: the phone's own edit stays
  for(const d of Array.isArray(list) ? list : []){ if(!d || typeof d !== 'object' || !Number.isInteger(d.i) || d.i < 0 || d.i > 999) continue; const c = (cands[d.i]||[]).find(x=>x.id===d.shot);
    slots[d.i] = { cand: c ? {src:c.si, in:c.a} : null, tr: d.transition, fx: d.effect, sp: d.speed, keys: Array.isArray(d.keys) ? d.keys : [], move: Array.isArray(d.move) ? d.move : [], cs: d.clip && typeof d.clip === 'object' ? d.clip : null, why: d.why || '', ...(d.auto ? { auto: true } : {}) }; }
  return slots;
}
// An AI plan made for other cuts (the song's part moved), fitted to these: every cut takes the choices of the AI's cut
// whose music is most alike (a drop's transition goes to the new drop, the hook stays the hook), its keyframes land on
// this cut's own hits, and its moments of the clips are kept where this cut can use them. withShots false: the phone
// picks the moments (its own mix), the style stays the AI's. Every choice is still checked (applyDirectorStyle).
function refitDirector(src, withShots){
  const old = src.ctx.filter(c => src.slots[c.i]).map(c => ({ ...c, d: src.slots[c.i] }));
  if(!old.length || !plan.length) return null;
  const music = cutMusic(), cands = withShots ? directorCandidates() : null;
  const pool = withShots ? src.slots.filter(d => d && d.cand).map(d => ({ ...d.cand })) : [];
  const near = (c) => pool.findIndex(p => p.src === c.si && Math.abs(p.in - c.a) < 0.6);
  const slots = []; let prev = null;
  plan.forEach((s,i)=>{
    const m = music[i], len = s.end - s.start;
    let best = null, bs = -Infinity;
    for(const o of old){
      if(old.length > 1 && (i === 0) !== (o.i === 0)) continue;   // the hook from the hook
      let sc = (o.type === s.type ? 3 : 0) - Math.abs(Math.log(Math.max(0.05, len) / Math.max(0.05, o.len)));
      if(m && o.music) sc -= 2*(Math.abs(m.loud - o.music.loud) + Math.abs(m.drums - o.music.drums) + Math.abs(m.bass - o.music.bass)) - (m.trend === o.music.trend ? 0.5 : 0);
      if(o === prev) sc -= 1.5;   // not the same choices twice in a row
      if(sc > bs){ bs = sc; best = o; }
    }
    if(!best) best = old[0];
    prev = best;
    const d = best.d, hits = m && m.hits ? m.hits.slice().sort((a,b)=>b.p-a.p) : [];
    const keys = (d.keys || []).map((k,n) => ({ at: hits[n] ? hits[n].at : +(k.at / Math.max(0.05, best.len) * len).toFixed(2), do: k.do }));
    let cand = null;
    if(cands){ const c = (cands[i] || []).find(c => near(c) >= 0); if(c){ pool.splice(near(c), 1); cand = { src: c.si, in: c.a }; } }
    slots[i] = { cand, tr: d.tr, fx: d.fx, sp: d.sp, keys, move: (d.move || []).slice(), cs: d.cs || null, why: d.why || '' };
  });
  return slots;
}
function directorMaybe(){
  if(keepSaved || manual || aiHeldBack()) return;   // (Manual edit: Shubix plans nothing)
  if(!aiOn || dirBusy || !edit.length || recording || !aiReelOk() || refReading) return;
  if(!sources.length || sources.some(s=>!s.ai && !s.aiFailed && !s.removed)) return;   // after the AI has looked at the clips (or could not)
  if(paceBusy || paceWanted()) return;   // the pace first: it decides where the cuts are
  const key = dirKey(); if((director && director.key===key && !director.interim) || dirFailedKey===key) return;
  if(chatPending && chatPending.key === key) return;   // the creator's asked-for plan waits for Generate
  if(dirCache.has(key)){ if(dirArrived(key, dirCache.get(key))) makeEdit(); return; }
  const st = mixStore();
  if(mixNo > 0 && !st.asked && st.plans[0]) variantsRun(st);   // the first New mix: the AI's other mixes, in one call
  const own = st.plans[mixNo];
  if(own){   // the AI's plan for this mix: as it is on the same cuts, else fitted to these (the song's part moved)
    const slots = own.sig === planSig() ? own.slots : refitDirector(own, true);
    if(slots){ director = { key, slots, story: own.story }; dirCache.set(key, director); makeEdit(); return; }
  }
  if(mixNo > 0 && st.plans.length){   // past the AI's mixes, or while they come: the phone's own mix in the AI's style
    if(director && director.key===key && director.interim) return;   // waiting for the AI's mixes
    const from = st.plans.filter(Boolean), src = from[mixNo % from.length], slots = refitDirector(src, false);
    if(slots){ director = { key, slots, story: src.story, interim: st.busy }; if(!st.busy) dirCache.set(key, director); makeEdit(); return; }
  }
  if(planIsFinal()) return;
  directorRun(key);
}
// New mix: the AI's other plans for these cuts, all in one call (the input is sent once)
async function variantsRun(st){
  st.asked = true; st.busy = true;
  aiStat('Shubix is making ' + VARIANTS + ' more versions for Change Reel…');
  const tm = timeoutSignal(90000);
  let n = 0;
  try{
    const cands = directorCandidates(), { req, ctx } = dirRequest(cands), sig = planSig();
    const r = await apiFetch('/api/studio/direct', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ ...req, variants: VARIANTS }), signal: tm.signal });
    const res = await r.json().catch(()=>({}));
    if(!r.ok) throw new Error((res.error && res.error.message) || ('Shubix could not make the mixes (' + r.status + ').'));
    let k = 1;
    for(const pl of res.plans || []){ while(st.plans[k]) k++; st.plans[k] = { slots: toSlots(pl.slots, cands), ctx, sig, story: pl.story || '' }; n++; }
    aiStat('Shubix made ' + n + ' more version' + (n === 1 ? '' : 's') + ' · press Change Reel to see each.');
    if(n) aiLog('Shubix AI made ' + n + ' more version' + (n === 1 ? '' : 's') + ' of your Reel (Change Reel shows each).');
  }catch(e){
    if(!(e && e.name==='AbortError') || tm.timedOut()) console.warn('AI mixes not used:', e);
    aiStat('Change Reel uses the phone\'s own versions in Shubix\'s style.');
  }finally{ st.busy = false; tm.done(); }
  if(mixNo > 0 && buf && sources.length && !recording) makeEdit();
}
const dirCache = new Map();
// a request that gives up after ms (the phone's own edit is already on screen, so nobody waits for a slow AI)
/* Every call to Shubix's server is tried 3 times by itself when the server could not answer (no answer, 408, 429, 5xx),
 * 1 s then 2 s apart; after the third it fails and the person gets the popup (Retry / Close). A real "no" (no credits, not
 * allowed, a bad request) is answered at once. Shubix AI never falls back to the phone's own edit: aiDown. */
const TEAM_MSG = 'Our team is working on it. Please try again in a little while. No credits were used.';
// is the server there? (8 s at most: a down or sleeping server is not waited for minutes)
// is the server there? A sleeping server takes 20-60 s to wake (its first answer is slow, or a 502/503 meanwhile): that is
// waited for, saying so. Down = no answer for 75 s, or no network at all (then at once). 8 s was too short: a waking
// server was called "not available", the popup closed, and the Reel then wanted Shubix AI again at Save.
async function serverUp(){
  const until = Date.now() + 75000;
  for(let n = 0; Date.now() < until; n++){
    if(typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    const t = timeoutSignal(20000);
    try{ const r = await fetch('/api/health', { cache: 'no-store', signal: t.signal }); if(r.ok) return true; }
    catch(e){ /* not answered yet */ }
    finally{ t.done(); }
    if(ac.signal.aborted || aiStopper.signal.aborted) return false;
    if(n === 0) aiStat('Waking Shubix up · it takes up to a minute…');
    await new Promise(ok => setTimeout(ok, 2000));
  }
  return false;
}
async function apiFetch(url, opts = {}){
  for(let n = 1; ; n++){
    let r = null;
    try{ r = await fetch(url, opts); if(r.ok || !(r.status === 408 || r.status === 429 || r.status >= 500)) return r; }
    catch(e){ if(e && e.name === 'AbortError') throw e; }
    if(n >= 3){ if(r) return r; throw new Error(TEAM_MSG); }
    await new Promise(ok => setTimeout(ok, 1000*n));
    if(opts.signal && opts.signal.aborted) throw Object.assign(new Error('Stopped'), { name: 'AbortError' });
  }
}
// Shubix AI could not do this Reel after that minute: the Reel waits (not shown, played or exported), a popup says so,
// and its button asks Shubix again. The server gives back any credits taken for it.
let aiDownAt = '', aiRetries = 0, aiRetryReel = '';
function aiDown(){
  if(!aiOn) return;
  const id = reelIdNow(), go = $('aiaskgo'); aiGaveUp = id; aiStat(TEAM_MSG); chatFail(TEAM_MSG);   // (nothing is waited for any more)
  root.classList.add('aineed'); go.dataset.down = '1'; go.dataset.low = ''; delete go.dataset.change;
  $('aiaskt').textContent = 'Shubix AI is not available right now'; $('aiaskp').textContent = TEAM_MSG; go.textContent = 'Try again';
  root.dispatchEvent(new Event('studio-ai-down'));   // the steps stop waiting: the loader closes, Make Reel is on again
  // (asked again after at most 3 Retries for one Reel: never a loop when the server stays down)
  if(aiDownAt !== id){ aiDownAt = id; aiLog('Shubix AI was not available. ' + TEAM_MSG); if(aiRetryReel === id && aiRetries >= 3) return; void askCredits({ title: 'Shubix AI is not available right now', text: TEAM_MSG, bal: null, ok: 'Retry', no: 'Close' }).then(v => { if(v === true && root.dispatchEvent(new Event('studio-ai-retry', { cancelable: true }))) aiRetry(); }); }   // (the Create flow takes it as Make Reel again: on to the editor)
}
// Try again, or Make Reel pressed again after aiDown: Shubix AI is asked again for this Reel (true when it was down)
function aiRetry(){
  const go = $('aiaskgo'); if(!go.dataset.down) return false;
  delete go.dataset.down; const id = reelIdNow(); aiRetries = aiRetryReel === id ? aiRetries + 1 : 1; aiRetryReel = id; aiDownAt = ''; root.classList.remove('aineed'); aiGaveUp = ''; dirFailedKey = ''; paceFailedKey = ''; aiRun(); return true;
}
function timeoutSignal(ms){
  const c = new AbortController(); let late = false;
  const t = setTimeout(()=>{ late = true; c.abort(); }, ms), stop = () => c.abort();
  ac.signal.addEventListener('abort', stop); aiStopper.signal.addEventListener('abort', stop);
  return { signal: c.signal, timedOut: () => late, done: () => { clearTimeout(t); ac.signal.removeEventListener('abort', stop); } };
}
/* ---- the sound map: what the AI hears (components/studio/soundmap.ts), measured once per song part ---- */
let smapKey = '', smapVal = null;
function getSoundMap(){
  if(!mono || !buf) return null;
  if(smapKey !== musicKey){ try{ smapVal = soundMap(mono, buf.sampleRate); }catch(e){ console.warn('sound map:', e); smapVal = null; } smapKey = musicKey; }
  return smapVal;
}
/* ---- the AI's first decision: how fast to cut in each section of the song ----
   The phone splits the song into sections (at drops, breaks and big changes) and describes each; the AI chooses a cut
   every 1, 2, 4 or 8 beats per section; the cuts then land on the real beats (repace). The edit on screen does not wait:
   the phone's own pace shows first and the AI's replaces it when it arrives. */
let pacing = null, paceBusy = false, paceFailedKey = '';
const paceCache = new Map();
const paceKey = () => [wish, tplKind, musicKey, mode, mode === 'copy' && refProfile ? refProfile.name + '|' + refProfile.dur : '', root.classList.contains('photomode') ? 'p' : 'v', sources.length, Math.round(sources.reduce((a,s)=>a+(s.removed?0:s.dur||0),0))].join('#');
const paceUsable = () => aiOn && kind !== 'talk' && buf && beats.length >= 8 && sources.length && !recording && !(mode === 'copy' && refProfile);   // a copied Reel keeps its own rhythm
const paceNow = () => (paceUsable() && pacing && pacing.key === paceKey()) ? pacing : null;
const paceWanted = () => paceUsable() && !paceNow() && paceFailedKey !== paceKey();
// a reference's shots, kept inside what the server accepts (numbers in range, known words only)
function cleanMoments(list, max = 40){   // max: 40 for the AI's request, 200 in a fingerprint (the style library)
  const c = (v, a, b) => Math.min(b, Math.max(a, Number.isFinite(+v) ? +v : 0)), KINDS = ['start', ...Object.keys(REF_KINDS)];
  return (list || []).slice(0, max).map(m => { const o = { beats: c(m.beats, 0, 64), sec: c(m.sec, 0, 60), tr: KINDS.includes(m.tr) ? m.tr : 'hard', zoom: ['in','out','none'].includes(m.zoom) ? m.zoom : 'none' };
    for(const k of ['loud','drums','bass','voice']) if(m[k] !== undefined) o[k] = c(m[k], 0, 1);
    if(['rising','falling','steady'].includes(m.trend)) o.trend = m.trend;
    if(['kick','dhol','snare','hat'].includes(m.hit)) o.hit = m.hit;
    if(REF_TRX.includes(m.trx)) o.trx = m.trx; if(REF_FX.includes(m.fx)) o.fx = m.fx;
    if(m.drop) o.drop = true; if(m.shake) o.shake = true; if(m.flick) o.flick = true; if(m.black) o.black = true; if(Number.isFinite(+m.at)) o.at = c(m.at, 0, 600); if(m.freeze !== undefined && m.freeze !== null) o.freeze = c(m.freeze, 0, 1);
    if(Array.isArray(m.spd) && m.spd.length === 5) o.spd = m.spd.map(v => c(v, 0.2, 4)); if(m.frz !== undefined) o.frz = c(m.frz, 0, 1); if(m.mono) o.mono = true; if(Number.isFinite(+m.tilt) && m.tilt !== null) o.tilt = c(+m.tilt, -45, 45);
    if(Array.isArray(m.move) && m.move.length >= 2){ o.move = m.move.slice(0, 5).map(k => ({ f: c(k.f, 0, 1), s: c(k.s, 0.4, 2.5), x: c(k.x, -0.6, 0.6), y: c(k.y, -0.6, 0.6), r: c(k.r, -60, 60) }));
      if(['lin','inOut','outCubic','outExpo','outBack'].includes(m.ease)) o.ease = m.ease; }
    return o; });
}
// "Copy a Reel" / a saved or learned style, for the AI: its numbers and, shot by shot, what it does on which music
function refContext(){
  if(mode !== 'copy' || !refProfile) return undefined;
  const R = refProfile, c01 = v => Math.min(1, Math.max(0, +v || 0));
  const trans = {}; for(const [k, v] of Object.entries(R.trans || {})) trans[k] = +c01(v).toFixed(3);
  return { name: String(R.name || '').slice(0, 80), medianBeats: Math.min(64, +R.medianBeats || 0), hookBeats: Math.min(64, +R.hookBeats || 0), onBeat: c01(R.onBeat),
    energy: ['rising','falling','steady'].includes(R.energy) ? R.energy : 'steady', zoomShare: c01(R.zoomShare), trans, moments: cleanMoments(R.moments) };
}
// The pace is asked for every section of the whole song (when a part of it is used), so moving the part needs no new
// question: each of the part's sections takes the pace of the song's section it lies in.
const songPace = new Map();   // paceSongKey -> { secs: [{ t, len, every }] in the song's time, story }
const paceSongKey = () => song ? [song.key, mode, mode === 'copy' && refProfile ? refProfile.name + '|' + refProfile.dur : '', root.classList.contains('photomode') ? 'p' : 'v', sources.length, Math.round(sources.reduce((a,s)=>a+(s.removed?0:s.dur||0),0))].join('#') : '';
const partOn = () => !!song && buf !== song.buf;
let wholeMapKey = '', wholeMap = null;
// the whole song in sections (null: no part is used, or the song is too long or has too many sections to ask at once)
function wholeSections(){
  if(!partOn() || !song.r || !song.mono) return null;
  const D = song.buf.duration, r = song.r; if(D > 600 || !(r.cuts || []).length || (r.beats || []).length < 8) return null;
  if(wholeMapKey !== song.key){ try{ wholeMap = soundMap(song.mono, song.buf.sampleRate); }catch(e){ wholeMap = null; } wholeMapKey = song.key; }
  if(!wholeMap) return null;
  const cs = r.cuts, wp = cs.map((t,k)=>({ start: t, end: k+1 < cs.length ? cs[k+1] : D, type: r.cutType[k], fx: r.cutFx[k] }));
  const ws = sectionsOf(wholeMap, wp, r.beats, r.period, D);
  return ws.length && ws.length <= 24 ? ws : null;
}
function paceFromSong(sp){
  const sm = getSoundMap(); if(!sm) return null;
  const secs = sectionsOf(sm, basePlan, beats, period, buf.duration).slice(0, 24); if(!secs.length) return null;
  return { story: sp.story, why: [], secs: secs.map(x => { const a = x.t + secStart, b = a + x.len; let best = null, bo = 0;
    for(const w of sp.secs){ const o = Math.min(b, w.t + w.len) - Math.max(a, w.t); if(o > bo){ bo = o; best = w; } }
    return { t: x.t, len: x.len, every: best ? best.every : x.now }; }) };
}
function paceMaybe(){
  if(keepSaved || manual || aiHeldBack()) return;   // (Manual edit: Shubix plans nothing)
  if(paceBusy || !paceWanted() || !aiReelOk() || refReading) return;
  if(sources.some(s=>!s.ai && !s.aiFailed && !s.removed)) return;   // after the AI has seen what the clips are about
  const key = paceKey();
  if(paceCache.has(key)){ pacing = paceCache.get(key); makeEdit(); return; }
  const sp = songPace.get(paceSongKey()), p = sp && paceFromSong(sp);
  if(p){ pacing = { key, ...p }; paceCache.set(key, pacing); makeEdit(); return; }
  paceRun(key);
}
/* a part of the song as a 16 kHz mono WAV: what Shubix AI hears */
function songSample(M, sr, from, secs){
  const a = Math.max(0, Math.round(from*sr)), n = Math.min(Math.round(secs*16000), Math.floor((M.length - a)*16000/sr)); if(n < 16000) return null;
  let pk = 0; const y = new Float32Array(n); for(let i=0;i<n;i++){ const p = a + i*sr/16000, k = Math.floor(p), f = p - k, v = (M[k] || 0)*(1 - f) + (M[k+1] || 0)*f; y[i] = v; if(Math.abs(v) > pk) pk = Math.abs(v); }
  const dv = new DataView(new ArrayBuffer(44 + n*2)), str = (o, x) => { for(let i=0;i<x.length;i++) dv.setUint8(o+i, x.charCodeAt(i)); }, gain = pk > 0 ? 0.9/pk : 1;
  str(0,'RIFF'); dv.setUint32(4, 36 + n*2, true); str(8,'WAVE'); str(12,'fmt '); dv.setUint32(16,16,true); dv.setUint16(20,1,true); dv.setUint16(22,1,true); dv.setUint32(24,16000,true); dv.setUint32(28,32000,true); dv.setUint16(32,2,true); dv.setUint16(34,16,true); str(36,'data'); dv.setUint32(40,n*2,true);
  for(let i=0;i<n;i++) dv.setInt16(44 + i*2, Math.max(-1, Math.min(1, y[i]*gain))*32767, true);
  return new Uint8Array(dv.buffer);
}
// Shubix AI hears 30 s of the part the Reel uses, once per song and part; a failure never stands in the way of the Reel
// (started with the clips' look, aiRun: the pace and the plan wait for that same hearing, never ask it twice)
let songHeard = '', songFeel = null, songHearing = Promise.resolve();
function hearSong(){
  if(!song || !song.mono || kind === 'talk') return Promise.resolve();
  const key = song.key + '|' + Math.round(secStart || 0); if(songHeard === key) return songHearing;
  const body = songSample(song.mono, song.buf.sampleRate, secStart || 0, 30); if(!body) return Promise.resolve();
  songHeard = key; songFeel = null;
  return songHearing = (async () => {
    const tm = timeoutSignal(45000);   // the AI hears the song with retries on the server (20 s was cut short on QA, 2026-11-18)
    try{ const r = await apiFetch('/api/studio/song?reel=' + encodeURIComponent(reelIdNow()), { method:'POST', headers:{'Content-Type':'audio/wav'}, body, signal: tm.signal });
      if(!r.ok) throw new Error('song ' + r.status); const feel = await r.json(); if(songHeard === key) songFeel = feel; }
    catch(e){ if(songHeard === key) songHeard = ''; console.warn('The song was not heard:', e); }
    finally{ tm.done(); }
  })();
}
async function paceRun(key){
  const sm = getSoundMap(); if(!sm){ paceFailedKey = key; return; }
  const whole = wholeSections(), songKey = paceSongKey();
  const secs = whole || sectionsOf(sm, basePlan, beats, period, buf.duration).slice(0, 24);
  if(!secs.length){ paceFailedKey = key; return; }
  paceBusy = true; aiStat('Shubix is listening to the song and choosing the pace…');
  await hearSong();
  const tm = timeoutSignal(25000);
  try{
    const req = { mode, reelId: reelIdNow(), ...(tplKind ? { reelKind: tplKind } : {}), wish: wish.slice(-800), duration: +(whole ? song.buf.duration : buf.duration).toFixed(2), bpm: +(60/(whole ? song.r.period : period)).toFixed(1), clips: sources.filter(s=>!s.removed).length,
      footage: +sources.reduce((a,s)=>a+(s.removed?0:s.dur||0),0).toFixed(1), kind: root.classList.contains('photomode') ? 'photo' : 'music', sections: secs, reference: refContext(), ...(songFeel ? { song: songFeel } : {}), about: sources.map(s=>!s.removed && s.ai && s.ai.about).filter(Boolean).join('; ').slice(0, 400),
      ...(whole ? { reel: +buf.duration.toFixed(2) } : {}) };
    const r = await apiFetch('/api/studio/pace', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(req), signal: tm.signal });
    const res = await r.json().catch(()=>({}));
    if(!r.ok) throw new Error((res.error && res.error.message) || ('Shubix could not choose the pace (' + r.status + ').'));
    tasks.lock();
    const every = new Map((res.sections || []).map(x=>[x.i, x.every]));
    const answer = secs.map(s=>({ t: s.t, len: s.len, every: every.get(s.i) || s.now }));
    if(whole) songPace.set(songKey, { secs: answer, story: res.story || '' });   // kept even if the part moved meanwhile
    if(paceKey() !== key){ paceBusy = false; if(buf && sources.length && !recording) paceMaybe(); return; }
    if(whole){ const p = paceFromSong(songPace.get(songKey)); pacing = p ? { key, ...p, why: res.sections || [] } : null; }
    else pacing = { key, story: res.story || '', secs: answer, why: res.sections || [] };
    if(!pacing){ paceFailedKey = key; paceBusy = false; return; }
    paceCache.set(key, pacing);
    aiStat('Shubix chose the pace' + (pacing.story ? ': ' + pacing.story : '') + '. Now planning the shots…');
    aiLog('Shubix AI chose the pace' + (pacing.story ? ': ' + pacing.story : '.'));
    paceBusy = false; makeEdit();
  }catch(e){
    paceFailedKey = key;
    if(!(e && e.name==='AbortError') || tm.timedOut()) console.warn('AI pace not used:', e);
    paceBusy = false; if(buf && sources.length && !recording) directorMaybe();
    // the director did not start (already planned, or no edit yet): the line must not stay on "choosing the pace…"
    if(!dirBusy && /…$/.test($('aistat').textContent || '')) aiStat('Your Reel keeps the song\'s own pace.');
  }finally{ paceBusy = false; tm.done(); aiSettle(); }
}
// no Shubix AI work running any more, but its line still ends "…" ("…Now planning the shots…" when no plan was needed or
// asked: a saved Reel opened again, the plan already made): closed, so the "Shubix at work" popup never stays on
function aiSettle(){
  setTimeout(() => {
    if(aiBusy || paceBusy || dirBusy) return;
    const t = $('aistat').textContent || ''; if(!/…$/.test(t)) return;
    aiStat(director && director.key === dirKey() ? 'Shubix planned your Reel' + (director.story ? ': ' + director.story : '.') : /^Shubix chose the pace/.test(t) ? t.replace(/\s*Now planning the shots…$/, '') : '');
  }, 1500);
}
async function directorRun(key){
  dirBusy = true; aiStat('Shubix is choosing every shot, transition and effect…');
  // the loader stays until Shubix answers; 130 s: given up (the server's AI gives up before that, 2 tries of 60 s, and the
  // credits come back). A server that does not answer at all is known in seconds: the popup says so at once (aiDown).
  const tm = timeoutSignal(130000);
  let late = false;
  const soft = setTimeout(() => aiStat('Shubix is still working on your Reel…'), 75000);   // no phone's edit meanwhile: the loader stays
  try{
    if(!(await serverUp())){ dirFailedKey = key; aiDown(); return; }
    await hearSong();
    const cands = directorCandidates(); dirCands = cands;
    const { req, ctx } = dirRequest(cands), sig = planSig(), mix = mixNo, st = mixStore();
    const r = await apiFetch('/api/studio/direct', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(req), signal: tm.signal });
    const res = await r.json().catch(()=>({}));
    if(!r.ok) throw Object.assign(new Error((res.error && res.error.message) || ('Shubix could not plan the Reel (' + r.status + ').')), { status: r.status });
    const slots = toSlots(res.slots, cands);
    if(!slots.some(x => x && !x.auto)) throw new Error('Shubix returned no usable plan.');
    chatSync(res); if(typeof res.balance === 'number' && aiInfo){ aiInfo.balance = res.balance; window.dispatchEvent(new Event('brs-credits')); }
    if(chatAsk && req.chat){ chatAsk = null; chatSame = !!(res.chat && res.chat.unchanged); }   // that chat message is answered (and charged once)
    if(!st.plans[mix]) st.plans[mix] = { slots, ctx, sig, story: res.story || '' };   // kept for the song's other parts
    if(late){
      // it came after the phone's edit was shown: offered, never swapped in under the person (or during an export)
      clearTimeout(soft);
      dirPlannedReel = reelIdNow();
      const use = () => { if(recording || exportBusy) return; dirFailedKey = ''; if(dirKey() === key){ if(dirArrived(key, { slots, story: res.story || '', texts: res.texts, actions: res.actions })) makeEdit(); } else if(buf && sources.length) directorMaybe(); };
      aiStat('Shubix\'s plan for your Reel is ready.');
      notifyAct('Shubix\'s plan for your Reel is ready.', 'Use it', use, 60000);
      return;
    }
    // the edit changed meanwhile (the song's part moved): the plan is fitted to it, or a new one asked (other clips)
    if(dirKey() !== key){ dirBusy = false; if(buf && sources.length && !recording) directorMaybe(); return; }
    dirBusy = false; dirPlannedReel = reelIdNow();
    if(dirArrived(key, { slots, story: res.story || '', texts: res.texts, actions: res.actions })) makeEdit();
  }catch(e){
    dirFailedKey = key;
    const back = aiCostOf('reel') && dirPlannedReel !== reelIdNow() ? ', and the credits for it come back.' : '.';
    // not enough credits (402) or not on the plan (403): said as it is, never "Shubix AI is not available"
    if(e && (e.status === 402 || e.status === 403)){ chatFail(String(e.message)); aiStat(String(e.message)); if(aiOn) aiNeed(true, e.status === 402); }
    else if(late){ aiDown(); }
    else {
      chatFail(tm.timedOut() ? 'Shubix took too long this time. Try again in a moment.' : 'Shubix could not change the Reel right now. Try again in a moment.');
      if(tm.timedOut()) aiStat('Shubix took too long this time. Your Reel uses the phone\'s own smart edit' + back);
      else if(!(e && e.name==='AbortError')){ console.warn('AI director not used:', e); aiStat('Shubix is busy right now. Your Reel uses the phone\'s own smart edit' + back); }
      if(!(e && e.name==='AbortError') || tm.timedOut()) aiDown();
    }
  }finally{
    clearTimeout(soft); if(!late) dirBusy = false; tm.done();
    // the answer came but the Reel was not remade with it here (it was being exported, the clips changed and nothing
    // new was asked, a chat plan waits for Generate): the "Shubix at work" popup must not stay on for ever
    if(!dirBusy && /choosing every shot|still working on your Reel/.test($('aistat').textContent || '')) aiStat(dirPlannedReel === reelIdNow() ? 'Shubix planned your Reel.' : '');
  }
}
// is the studio's AI on? The administrator decides (Administration -> Features -> AI director) and the server has an AI
// provider; people never choose: when it is on, every Reel is edited by the AI. Asked at the start, and again when the
// person's account becomes known (the phone app signs the hidden studio in after it has started: account())
async function aiCheck(){
  try{
    const r = await fetch('/api/studio/rank-shots', ac ? { signal: ac.signal } : undefined); if(!r.ok) return;
    aiInfo = await r.json(); aiLocked = false;
    // a plan without Shubix AI (Free) is known first, also when the AI itself is off (local, or down for a moment): Make Reel
    // still asks Shubix AI or the Free edit (it went straight to the Free edit with no popup, 2026-11-28)
    if(aiInfo && aiInfo.planAi === false){ aiOn = false; aiLocked = true; aiStat(IN_APP ? 'Edited on your phone' : 'Edited on your phone · Shubix AI is in the Editor and Pro plans'); return; }
    if(!aiInfo || !aiInfo.available){ aiOn = false; return; }
    // a plan without Shubix AI (Free): the phone edits; the chat and the plans say how to get it
    if(aiInfo.planAi === false){ aiOn = false; aiLocked = true; aiStat(IN_APP ? 'Edited on your phone' : 'Edited on your phone · Shubix AI is in the Editor and Pro plans'); return; }
    if(aiOn) return;
    aiOn = true;
    // a template's learned style was put on before the AI was known: the AI combines it now (its trend, this song)
    if(refProfile && refProfile.learned && refProfile.byTpl){ const sh = refProfile.shown || 'auto'; refProfile = null; learnedKind = ''; if(mode === 'copy') setMode(sh); }
    const pressed = [...$('mode').children].find(x => x.getAttribute('aria-pressed') === 'true');
    modeWords(pressed ? pressed.dataset.m : mode);
    if(sources.length && !aiHeld) aiRun();
  }catch(e){}
}
aiCheck();
// the person is known now (the phone app's sign-in reached the hidden studio): their plan, credits and Shubix AI
async function account(){ planLoad(); await aiCheck(); if(!IN_APP) void toolsAgain(); }
// signed in over the page: the AI voices and pictures, asked for while nobody was signed in, were refused and stayed hidden
async function toolsAgain(){
  await Promise.all([
    (async () => { if(!tts && loadVoices){ tts = await loadVoices().catch(() => null); if(tts){ voicesPaint();
      // a Talking Reel opened with its AI dub: made once the voices are here (they come after the studio is open)
      if(dubLang && kind === 'talk' && talk && !dub){ if(dubVoice) $('dubvoice').value = dubVoice; makeDub(); } } } })(),
    (async () => { if(!aiPicture && loadPictures){ aiPicture = await loadPictures().catch(() => null); picturesPaint(); } })(),
  ]);
}
// the AI voices and pictures are asked for once the studio is open, never before it: a server waking up (5-15 s) kept a
// saved Reel from opening that long (2026-12-12)
if(!IN_APP && (!tts || !aiPicture)) void toolsAgain();
/* ---- virtual camera: the crop follows the subject smoothly ----
   Like a camera operator: hold still while the subject stays near the middle (a locked-off shot looks professional),
   pan smoothly when it moves away, never twitch. Positions come from the tracked face, else from what moves on its own
   (camera motion removed). The path is smoothed in both directions in time (no lag), so it leads the subject a little
   instead of chasing it. Paths are in footage time, so slow motion and speed ramps follow the same subject. */
function camPath(src, a, b, cw, ch){
  const DT = 0.05, n = Math.max(2, Math.ceil((b-a)/DT)+1);
  const st = windowStats(src, a, Math.max(b, a+0.05));
  const still = (x, y, mode) => ({a, dt:DT, x:new Float32Array(n).fill(x), y:new Float32Array(n).fill(y), mode});
  const clampX = x => cw >= 0.999 ? 0.5 : Math.min(1-cw/2, Math.max(cw/2, x));
  const clampY = y => ch >= 0.999 ? 0.5 : Math.min(1-ch/2, Math.max(ch/2, y));
  // observations
  const F = (src.faces||[]).filter(f=>f.t>=a-0.6 && f.t<=b+0.6), Fon = F.filter(f=>f.n>0);
  let obs = [], mode = 'none', sigma;
  if(Fon.length && Fon.length >= 0.3*F.length){
    // a face sits a little above the middle (40% from the top), like a portrait framing
    obs = Fon.map(f=>({t:f.t, x:f.fx, y:f.fy + 0.1*ch, w:1})); mode = 'face'; sigma = 0.35;
  } else {
    // what moves on its own, and what stands out in the picture (it may stand still)
    const M = (src.samples||[]).filter(s=>s.t>=a-0.3 && s.t<=b+0.3 && !s.cut);
    const O = []; M.forEach(s=>{ if(s.sw > 0.12) O.push({t:s.t, x:s.sx, y:s.sy, w:s.sw}); if(s.aw > 0.15) O.push({t:s.t, x:s.ax, y:s.ay, w:0.8*s.aw}); });
    // the AI's subject box (when AI picks are on): it knows WHAT the subject is, so it weighs the most
    if(aiOn && src.ai) src.ai.frames.forEach(f=>{ if(f.subject && f.t>=a-0.8 && f.t<=b+0.8 && !crossesScene(src, Math.min(f.t,a), Math.max(f.t,a)))
      O.push({t:f.t, x:f.subject.x+f.subject.w/2, y:f.subject.y+f.subject.h*(f.person?0.35:0.5), w:1.5, ai:true}); });
    const wsum = O.reduce((q,o)=>q+o.w, 0);
    if((O.length >= 3 && wsum > 0.8) || O.some(o=>o.ai)){ obs = O; mode = 'subject'; sigma = 0.3; }
  }
  if(!obs.length) return still(clampX(st.face>0.3 ? st.fx : 0.5+(st.cx-0.5)*0.8), clampY(st.face>0.3 ? st.fy + 0.1*ch : 0.45), 'none');
  // outliers: far from the median of their neighbours (a false face, a bird crossing the frame)
  const med = arr => { const q=[...arr].sort((x,y)=>x-y); return q[q.length>>1]; };
  obs = obs.filter(o=>{ const nb = obs.filter(p=>Math.abs(p.t-o.t) <= 0.7); if(nb.length < 3) return true;
    return Math.abs(o.x - med(nb.map(p=>p.x))) < 0.2 && Math.abs(o.y - med(nb.map(p=>p.y))) < 0.2; });
  if(!obs.length) return still(clampX(0.5+(st.cx-0.5)*0.8), clampY(0.45), 'none');
  const smoothAt = (t, sg) => { let sw=0, sx=0, sy=0, nearest=obs[0];
    for(const o of obs){ const k = o.w*Math.exp(-0.5*((t-o.t)/sg)**2); sw+=k; sx+=k*o.x; sy+=k*o.y; if(Math.abs(o.t-t) < Math.abs(nearest.t-t)) nearest=o; }
    return sw > 1e-6 ? [sx/sw, sy/sw] : [nearest.x, nearest.y]; };
  const X = new Float32Array(n), Y = new Float32Array(n), Xs = new Float32Array(n), Ys = new Float32Array(n);
  for(let k=0;k<n;k++){ const t = a + k*DT, [x,y] = smoothAt(t, sigma), [x2,y2] = smoothAt(t, sigma*2.2);
    X[k]=clampX(x); Y[k]=clampY(y); Xs[k]=clampX(x2); Ys[k]=clampY(y2); }
  // 1) locked: one position keeps the subject in the middle 40% of the frame for the whole shot
  const rng2 = A => { let lo=Infinity, hi=-Infinity; for(const v of A){ if(v<lo) lo=v; if(v>hi) hi=v; } return [lo,hi]; };
  const [x0,x1] = rng2(X), [y0,y1] = rng2(Y);
  if(x1-x0 <= 0.4*cw && y1-y0 <= 0.4*ch) return still(clampX((x0+x1)/2), clampY((y0+y1)/2), 'still');
  // 2) a slow, smooth pan if it keeps the subject within the middle 60%; 3) otherwise the closer follow
  let dev = 0; for(let k=0;k<n;k++) dev = Math.max(dev, Math.abs(Xs[k]-X[k])/cw, Math.abs(Ys[k]-Y[k])/ch);
  const useX = dev <= 0.3 ? Xs : X, useY = dev <= 0.3 ? Ys : Y;
  // a still axis stays still (no drifting up and down while the subject walks sideways)
  const [ax0,ax1] = rng2(useX), [ay0,ay1] = rng2(useY);
  if(ax1-ax0 <= 0.4*cw) useX.fill(clampX((ax0+ax1)/2));
  if(ay1-ay0 <= 0.4*ch) useY.fill(clampY((ay0+ay1)/2));
  return {a, dt:DT, x:useX, y:useY, mode};
}
// where the camera looks at this moment of the shot (fraction of the source frame); built once per shot and format
function camAt(e, local){
  const src = sources[e.src]; if(!src) return [0.5, 0.5];
  const L = e.end - e.start, key = aspect+'|'+e.src+'|'+e.in+'|'+e.scaleR+'|'+e.sp.label+'|'+L+'|'+(aiOn && src.ai ? 1 : 0);
  if(!e.cam || e.cam.key !== key){
    const [W,H] = SIZES[aspect], base = Math.max(W/src.w, H/src.h);
    e.cam = camPath(src, e.in, srcPosF(e, L), Math.min(1, W/(src.w*base)), Math.min(1, H/(src.h*base))); e.cam.key = key;
  }
  const c = e.cam, u = Math.max(0, Math.min(c.x.length-1.0001, (srcPos(e, Math.max(0, Math.min(L, local))) - c.a)/c.dt)), k = Math.floor(u), f = u-k;
  return [c.x[k] + (c.x[k+1]-c.x[k])*f, c.y[k] + (c.y[k+1]-c.y[k])*f];
}
// Should this shot get a zoom effect at all? A punch on a big face or on footage that already moves a lot looks messy,
// and a punch in the middle of a long calm shot is out of place: those get a softer move instead.
function suitFx(e){
  e.why = '';
  if(!['punch','tilt','zoomburst','hook','bounce'].includes(e.efx)) return;
  const len = e.end - e.start;
  if((e.face||0) > 0.3 && (e.fs||0) > 0.28){ e.efx = (e.efx==='zoomburst' || e.efx==='hook') ? 'punch-soft' : 'none'; e.why = 'close-up: kept gentle'; }
  else if((e.mot||0) > 0.75 && e.efx!=='hook'){ e.efx = 'punch-soft'; e.why = 'busy shot: softer zoom'; }
  else if(len > 2.2 && (e.efx==='punch' || e.efx==='tilt')){ e.efx = 'pan'; e.why = 'long shot: slow move instead'; }
}
// how good footage [a, a+need] of src is for cut i (the rules, plus the AI's opinion of the moment when it is on)
// a clip that is bad all through (shaky handheld, out of focus) looks fine next to itself: judged against the other
// clips. Shaky = the camera's own movement jumps around from frame to frame; soft = far fewer fine edges than the rest.
/* ---- Enough clips for the Reel? (Create) Once the clips are read, and again when the Reel's length or part changes:
 * the good footage (sharp, lit moments: the clip's own reading) against the Reel's length. Enough: said once, OK. Not
 * enough: said plainly, with the way out (a shorter Reel on the music page, or more clips), so the Reel is never filled
 * by repeating moments.
 * Very little video (2 to 5 s: one short clip): no question and no "add more clips". The song decides
 * (video-engine short.ts): slow motion under a slow song, as filmed under a fast one. Under 2 s: more clips. ---- */
const fmtS = s => s >= 60 ? Math.floor(s/60) + ':' + String(Math.round(s % 60)).padStart(2, '0') + ' min' : Math.round(s) + ' s';
function goodSecs(src){
  const S = src.samples || [], med = src.shMed || 1, usable = Math.max(0, (src.dur || 0) - TAIL);
  if(!S.length) return usable;
  const u = useOf(src);   // (the part of it that is footage: clipUse.ts)
  return usable * S.filter(x => x.t >= u.from && x.t <= u.to && (x.sh || 0) / med >= 0.45 && (x.b ?? 1) >= 0.08).length / S.length;
}
// "Make the Reel as long as my clips" (on by default): the Reel's length follows the good footage, the rest of the song
// is left out, quietly. Off: a line under it says so; nothing pops up while the person works (Make Reel asks: askShort).
let footTimer = 0;
const fitOn = () => $('fitclips').checked;
function footCheckSoon(){ if(kind === 'talk') return;   // in Create and in the editor (clips added or removed there)
  clearTimeout(footTimer); footTimer = setTimeout(footCheck, 900); }
/* "Make the Reel as long as my clips" ticked: the length buttons are off (the clips decide). Good video shorter than the song:
 * the Reel is that long (the song's best part of it); as long as the song or longer: the whole song (Make Reel asks what to
 * do when the clips are much longer: askShort). Unticked: the length is the person's, as before. */
const songLen = () => song && song.buf ? song.buf.duration : 0;
const goodExact = () => sources.reduce((t, s) => t + goodSecs(s), 0);
// several clips: a little is left over, so there is something to choose and no moment is needed twice
// In my order: never more than the clips' own footage as the Reel walks it (seqFoot), so the Reel is never longer than
// the clips and no clip is slowed down to fill it (good footage counted past a clip's black end gave a 71 s Reel from
// clips that showed less, and 46 s of it in slow motion, 2026-12-01)
const goodHave = () => { const g = goodExact(); return Math.floor(sources.length > 1 && !seqOn && g >= 10 ? g*0.85 : seqOn && sources.length > 1 ? Math.min(g, sources.reduce((t, s) => t + seqFoot(s).foot, 0)) : g); };   // whole seconds, said the same way everywhere
// the Reel of very little video, by the song (null: enough video for the usual way, or too little for any Reel)
const shortReel = () => { const g = goodExact(); return g < SHORT_REEL.enough && songLen() ? shortReelFor(g, (song.r && song.r.period) || 0, songLen()) : null; };
// one clip is one take (seqPick), as long as the clip: slow only where the beat style or Shubix AI chose it
const reach = have => slowAll ? Math.max(have, Math.floor(goodExact()/SPEED.slow.at())) : have;   // (slow motion asked for: twice the video)
const shortNote = sr => 'Your Reel: ' + fmtS(sr.len) + (sr.speed < 0.9 ? ', your video in slow motion to suit the song.' : ', as long as your good video.');
function lenLock(){
  const on = fitOn() && kind !== 'talk';
  [...$('slen').children].forEach(b => { b.disabled = on; }); $('slenc').disabled = on;
  $('slen').title = on ? 'Set by your clips (Match the Reel to my clips)' : '';
}
function footCheck(){
  if(ordering || pending || !buf || !sources.length || !$('cconf').hidden) { if(ordering || pending) footCheckSoon(); return; }
  const have = goodHave(), full = songLen(), sr = have < 5 ? shortReel() : null;
  if(fitOn() && full){
    if(have >= 5){ const target = reach(have) < full * 0.95 ? reach(have) : 0;   // 0: the whole song
      if(target ? Math.abs((sec.len || full) - target) >= 1 : sec.len) setLen(target); }
    else if(sr){ const target = sr.len < full * 0.95 ? sr.len : 0;
      if(target ? Math.abs((sec.len || full) - target) >= 0.2 : sec.len) setLen(target); }
    $('fitnote').hidden = false;
    $('fitnote').textContent = sr ? shortNote(sr) : have < 5 ? 'Add more clips: your clips have ' + fmtS(have) + ' of good video.'
      : slowAll && have <= full * 1.1 ? 'Your Reel: ' + fmtS(Math.min(reach(have), full)) + ', your clips in slow motion, as you asked.'
      : have < full * 0.95 ? 'Your Reel: ' + fmtS(have) + ', as long as your good video (the best part of the song).'
      : have > full * 1.1 ? 'Your clips have ' + fmtS(have) + ' of good video, longer than your song (' + fmtS(full) + '): Shubix picks the best moments for it.'
      : 'Your Reel: the whole song (' + fmtS(full) + ').';
    return;
  }
  const need = buf.duration, short = have < need * 0.95;
  $('fitnote').hidden = !short;
  if(short) $('fitnote').textContent = 'Your clips have ' + fmtS(have) + ' of good video and the Reel is ' + fmtS(need) + ': tick the box above, shorten the music or add clips.';
}
$('fitclips').addEventListener('change', () => { lenLock(); footCheckSoon(); }, SIG);
lenLock();
/* Generate, before Shubix AI and before any credits: a clip that could not be read, too little good video. 'go', 'stop', or
 * 'again' (the Reel is now as long as the clips: Generate goes on once it is made). */
// longOk: 'Shubix picks the best' was chosen for these clips and this song; shortOk: 'Make a 7s Reel' was chosen for them
let badTold = 0, longOk = '', shortOk = '';
async function askShort(){
  const bad = [...$('clips').children].filter(c => c.dataset.bad).length;
  if(bad && badTold !== bad){
    const v = await askCredits({ title: bad > 1 ? bad + ' clips could not be read' : 'A clip could not be read', text: (bad > 1 ? 'They are' : 'It is') + ' left out of your Reel. No credits were used.', ok: bad > 1 ? 'Continue without them' : 'Continue without it', no: 'Go back' });
    if(v !== true) return 'stop';
    badTold = bad;
  }
  if(!buf || !sources.length || kind === 'talk') return 'go';
  const need = buf.duration, have = goodHave(), full = songLen(), sr = have < 5 ? shortReel() : null;
  // very little video: its Reel is made, as the song asks (slow motion under a slow song), with no question
  if(fitOn() && full && sr){
    const target = sr.len < full * 0.95 ? sr.len : 0;
    if(target ? Math.abs((sec.len || full) - target) >= 0.2 : sec.len){ await setLen(target); return 'again'; }
    return 'go';
  }
  if(fitOn() && full && have >= 5){
    // much more good video than song is the usual Beat Reel (the flow review with ChatGPT, 2026-11-20): no question,
    // Shubix picks the best moments for the song, and says so
    const key = have + ':' + Math.round(full);
    if(have > full * 1.1 && longOk !== key){ aiStat('Your song is ' + fmtS(full) + ' and your clips have ' + fmtS(have) + ' of good video: Shubix picks the best moments for it.'); longOk = key; }
    const target = reach(have) < full * 0.95 ? reach(have) : 0;
    // as long as the clips: no question. Make Reel goes on once the shorter Reel is made (it went on at once, found the old
    // length still there and asked again)
    if(target ? Math.abs((sec.len || full) - target) >= 1 : sec.len){ await setLen(target); return 'again'; }
    return 'go';
  }
  if(have >= need * 0.95) return 'go';
  // 'Make a 7s Reel' already chosen for these clips and this song: asked once, not at every Make Reel (2026-11-12)
  const sk = Math.round(have*10) + ':' + (song ? song.key : '');
  const mine = sr ? sr.len : Math.max(5, Math.floor(have));   // the Reel these clips make
  if(shortOk === sk && sec.len && Math.abs(sec.len - mine) < 0.01) return 'go';
  const pics = root.classList.contains('photomode');   // (photos are not "video": QA 2026-12-14)
  const v = await askCredits({ title: pics ? 'Not enough photos' : 'Not enough clips', text: (pics ? 'Your photos fill ' + fmtS(have) : 'Your clips have ' + fmtS(have) + ' of good video') + '. Your Reel is ' + fmtS(need) + '. No credits were used.', ok: pics ? 'Add photos' : 'Add clips', ...(have >= 5 || sr ? { no: 'Make a ' + fmtS(mine) + ' Reel' } : {}) });
  if(v === true){ $('vfile').click(); return 'stop'; }
  if(v === false){ shortOk = sk; await setLen(mine); return 'again'; }
  return 'stop';
}
function clipFlaw(src){
  const key = sources.length; if(src._flaw && src._flaw.key === key) return src._flaw.v;
  const med = a => { const x = a.filter(v => isFinite(v)).sort((p,q)=>p-q); return x.length ? x[x.length>>1] : 0; };
  const S = src.samples || [];
  const jit = med(S.slice(1).map((x,i) => Math.abs((x.gx||0) - (S[i].gx||0)) + Math.abs((x.gy||0) - (S[i].gy||0))));
  const shAll = med(sources.filter(o => !o.removed && o.samples && o.samples.length).map(o => med(o.samples.map(x => x.sh))));
  const soft = shAll > 0 && sources.length > 1 ? med(S.map(x => x.sh))/shAll : 1;
  const v = (jit >= 1.5 ? 3 : 0) + (soft < 0.15 ? 3 : 0);
  src._flaw = { key, v }; return v;
}
// each shot's part in the story, worked out once for the plan as it is (it changes when the cuts change)
let storyMemo = { p: null, sig: '', r: [] };
function storyRole(i){
  const sig = plan.length + ':' + (plan.length ? plan[0].start.toFixed(2) + ':' + plan[plan.length-1].end.toFixed(2) : '');
  if(storyMemo.p !== plan || storyMemo.sig !== sig) storyMemo = { p: plan, sig, r: storyRoles(plan.map(s => ({ kind: s.type, start: s.start, end: s.end }))) };
  return storyMemo.r[i];
}
// shot flow (Shared/video-engine shotFlow.ts): a moment's look (movement, light, warmth), and the looks of the shots
// already placed beside shot i, which a moment is drawn to
function flowLook(src, a, b, st, m){ const t = toneOf(src.samples || [], a, b); return { m, b: st.b, warm: t ? t.warm : undefined }; }
function flowNear(i, res, gmax){
  return [i - 1, i + 1].map(j => { const r = res[j], s = plan[j], src = r && sources[r.src]; if(!src || !s || !src.samples || !src.samples.length) return null;
    const b = r.in + s.sp.pos(s.end - s.start)*(r.scaleR || 1), st = windowStats(src, r.in, Math.max(b, r.in + 0.05));
    return flowLook(src, r.in, b, st, st.m/gmax); });
}
// a shot in slow motion (half speed or slower over most of it, as the style or Shubix AI chose for a break or a calm
// moment): editors give slow motion a moment with smooth movement in it (a walk, an entrance, hair or a dupatta in the wind,
// water), not a still picture (slowed, nothing changes) nor a frantic one. Not "every walk is slowed": the music decides
// where the slow part is, this decides which footage plays in it (2026-11-19).
const slowMo = (sp, len) => !!sp && len > 0 && sp.pos(len) < 0.8*len;
// any part of the shot slower than its footage (a velocity's slow part, a shot stretched over the beat): its frames repeat
const slowFit = m => 1 - Math.abs(m - 0.4)*1.6 - (m < 0.1 ? 0.5 : 0);
function scoreWindow(i, src, a, need, gmax, near){
  const s = plan[i], st = windowStats(src, a, a+need), m = st.m/gmax;
  let sc;
  if(s.type==='drop') sc = 2.2*m;
  else if(s.type==='hit') sc = 1.5*m;
  else if(s.type==='break') sc = 1 - Math.abs(m-0.18)*2;
  else sc = 1 - Math.abs(m-0.55);
  if(s.type!=='drop' && slowMo(s.sp, s.end - s.start)) sc = slowFit(m);
  if(i===0) sc = 2.4*m;   // hook: the most action-packed moment opens the reel
  // too dark: the whole moment (as before), or a part of it (a clip that opens on black, a fade in): half of it
  // black costs as much as all of it did, and more black costs more, so the moment with the least black is taken
  sc -= Math.max(st.b < 0.08 ? 1 : 0, 2*(st.dark || 0));
  const sharp = st.sh / (src.shMed||1);
  if(sharp < 0.45) sc -= 0.9; else sc += 0.25*Math.min(1.5, sharp); sc -= clipFlaw(src);   // blurry / shaky footage is avoided
  sc += st.face * ((s.type==='drop'||s.type==='hit'||i===0) ? 0.8 : 0.45);   // people make shots stronger
  const ai = aiAt(src, a, a+need); if(ai) sc += aiBonus(ai, i===0 ? 'hook' : s.type, i===plan.length-1, storyRole(i), i/Math.max(1, plan.length-1));
  // the shot's part in the story (Shared/video-engine story.ts): wide and steady to set the scene, people close up at
  // the peak, a calm or strong last shot (a copied Reel follows its reference instead)
  if(mode !== 'copy') sc += storyBonus(storyRole(i), { motion: m, face: st.face, faceSize: st.fs, kind: s.type });
  // Copy a Reel: the moment most like the reference's shot here (a calm shot for a calm one, action for action, as bright)
  const rm = mode === 'copy' && refProfile && !refProfile.learned && refProfile.moments ? refProfile.moments[s.ref ?? i] : null;
  if(rm && rm.mo !== undefined){ sc += 1.4*(1 - Math.min(1, 1.6*Math.abs(m - rm.mo))) - 0.7;
    if(rm.br !== undefined) sc += 0.5*(1 - Math.min(1, 3*Math.abs(st.b - rm.br))) - 0.25; }
  // drawn to the look of the shots already beside it (a copied Reel follows its reference instead)
  if(near && mode !== 'copy') sc += flowBonus(flowLook(src, a, a+need, st, m), near);
  // a moment people reacted to in the clip's own sound: a cheer, a laugh (video-engine reactions.ts)
  // (what is not footage, before and after the clip's own moment, is taken last: clipUse.ts)
  const waste = mode === 'copy' ? 0 : wasteShare(useOf(src), a, a+need); sc -= 2.5*waste;
  if(src.reacts && mode !== 'copy') sc += (1 - waste)*reactionBonus(src.reacts, a, a+need);
  return {sc, st, m, ai};
}
// the creator's keyframes stay on their shots when the edit is made again (the AI's scores or the director arriving,
// New mix): the shots at the same time as before (the music fixes the times) get them back
// (their clip settings too: on the same shot, or else on the shot playing at the old shot's middle)
function ukKeep(){ return edit.filter(e => (e.uk && e.uk.length) || e.cs).map(e => { let cs = e.cs;
  if(cs && cs.auto){ cs = { ...cs }; for(const k of cs.auto) delete cs[k]; delete cs.auto; if(!Object.keys(cs).length) cs = undefined; }
  return { s: e.start, e: e.end, uk: e.uk, cs }; }); }
function ukRestore(kept){ for(const k of kept){ const e = edit.find(x => Math.abs(x.start - k.s) < 0.02 && Math.abs(x.end - k.e) < 0.02);
  if(e && k.uk && k.uk.length) e.uk = k.uk;
  if(k.cs){ const m = (k.s + k.e)/2, c = e || edit.find(x => x.start <= m && x.end > m); if(c && !c.cs) c.cs = k.cs; } } }
let remakeAfterExport = false;
/* ---- Clip order: "Mix all clips" (the best moments of every clip, anywhere in the Reel) or "In my order" (the clips one
 * after another, as they were added: each gets a share of the shots by its length, and its moments go in time order) ---- */
let seqOn = true; root.classList.add('seqon');   // In my order by default, as on the phone
// In my order's cuts from its shots' lengths: each cut one frame before the beat nearest to where it falls (counted from
// the Reel's start, so a cut moved does not push the ones after it), among the beats its clip reaches at its own speed.
// A clip that runs out before the next beat is cut on the beat before it (a few of its last frames left out), not
// between two beats (2026-12-01: 5 of 26 cuts 95-613 ms off the beat). A clip shorter than one beat ends with its footage.
function seqBeatCuts(start, L, cap, beats, keep = []){
  const lead = 1/30, gaps = beats.slice(1).map((b, k) => b - beats[k]).filter(g => g > 0.2).sort((a, b) => a - b), per = gaps.length ? gaps[gaps.length >> 1] : 0.5;
  const cuts = []; let t = start, want = start;
  for(let i = 0; i < L.length - 1; i++){
    want += L[i];
    let c = Math.min(want, t + cap(i)), best = null;
    for(const b0 of beats){
      const b = b0 - lead;
      if(b - t < 0.35 || b - t > cap(i) + 1e-6 || Math.abs(b - want) > Math.max(0.3, per*1.05)) continue;
      if(best == null || Math.abs(b - want) < Math.abs(best - want)) best = b;
    }
    if(best != null) c = best;
    // the song's drop (keep[i]: the cut that starts the drop's shot) stays where the song has it, when the clip reaches it
    // and it is no more than two beats from where the cut falls: In my order moved it a beat early (13.46 s for a drop at
    // 14 s), and the drop's flash and punch went off before the song's drop (2026-12-17)
    const d = keep[i]; if(d != null && d - t >= 0.35 && d - t <= cap(i) + 1e-6 && Math.abs(d - want) <= Math.max(1, per*2.1)) c = d;
    c = Math.max(c, t + 0.05); cuts.push(c); t = c;
  }
  return cuts;
}
function seqSlots(n){
  // each clip's share of the Reel's time is its own footage (as filmed: a 0.8 s clip a little, an 8 s clip a lot)
  const S = sources, w = S.map(s => seqFoot(s).foot), tot = w.reduce((a,b)=>a+b,0);
  const sum = c => c.reduce((a,b)=>a+b,0);
  // how many shots each clip's footage fills: a short clip given more shows the same moment twice
  const shot = plan.length ? plan.reduce((a,s)=>a+s.end-s.start,0)/plan.length : 1, room = S.map(s => Math.max(1, Math.floor((s.dur - TAIL)/Math.max(0.2, shot))));
  // Shots enough for every clip: each clip gets its share of the Reel's TIME, as an editor lays clips out (its share
  // of the NUMBER of shots gave the first clip 7 s of a calm intro and a later one 0.6 s where the song cuts fast).
  // The clips' shots stay one after another, so this is where each clip ends among the song's cuts: the ends that
  // leave every clip nearest its share (its own footage at its own speed is the most it fills: a short clip given more
  // time was played at 0.4x, every picture held two or three frames, 2026-12-01), a drop's cut kept as an end unless
  // that leaves a clip far from its share (an editor does not miss the drop).
  if(S.length > 1 && n >= S.length && plan.length === n){
    const pre = [0]; plan.forEach(s => pre.push(pre[pre.length-1] + s.end - s.start));
    const T = pre[n], K = S.length, want = w.map(x => T*x/tot), capT = w.map(x => Math.max(0.3, x));
    const cost = (j, a, b) => { const t = pre[b] - pre[a], d = t - want[j], over = Math.max(0, t - capT[j]), more = Math.max(0, b - a - room[j]);
      return d*d/want[j] + over*over*4 + more*0.2 - (b < n && plan[b].type === 'drop' ? 1.5 : 0); };
    const best = Array.from({ length: K + 1 }, () => new Array(n + 1).fill(Infinity)), from = Array.from({ length: K + 1 }, () => new Array(n + 1).fill(0));
    best[0][0] = 0;
    for(let j = 1; j <= K; j++) for(let b = j; b <= n - (K - j); b++) for(let a = j - 1; a < b; a++){
      if(best[j-1][a] === Infinity) continue;
      const c = best[j-1][a] + cost(j - 1, a, b); if(c < best[j][b]){ best[j][b] = c; from[j][b] = a; }
    }
    const out = new Array(n); let b = n;
    for(let j = K; j >= 1; j--){ const a = from[j][b]; for(let i = a; i < b; i++) out[i] = j - 1; b = a; }
    return out;   // shot i -> its clip
  }
  const cnt = w.map((x, j) => Math.min(room[j], Math.max(n >= S.length ? 1 : 0, Math.round(n*x/tot))));   // every clip once while there are shots enough
  while(sum(cnt) > n){ const k = cnt.lastIndexOf(Math.max(...cnt)); cnt[k]--; }   // (fewer shots than clips: the last clips wait)
  while(sum(cnt) < n){ const free = cnt.some((c,j) => c < room[j]); let k = 0, b = -Infinity; cnt.forEach((c,j)=>{ const r = n*w[j]/tot - c; if(r > b && (!free || c < room[j])){ b = r; k = j; } }); cnt[k]++; }
  // strictly the person's order: a clip's shots one after another (it plays on forward across them), then the next
  // clip; never back to a clip already left (moving a shot to avoid a repeat sent the Reel back to the clip before)
  return cnt.flatMap((c, si) => Array(c).fill(si));   // shot i -> its clip
}
// In my order, the moments: each clip is walked forward only (a shot starts where the one before it in that clip ended, so
// no moment is ever used twice, and a clip once left is never come back to); a normal shot takes its clip's best moment
// within its share of what is left. In a fast part of the song (4 or more cuts in a row, each 0.5 s or less) the shots
// run on through the clip sped up (up to 40x, like a video app; the export takes the exact frame for every moment, the
// preview steps through the frames above 16x: rawRate), back to normal after it.
// A clip is never slowed down to fill the song: slow motion only where the style or Shubix AI chose it for a shot; too
// little good video makes the Reel shorter (Make the Reel as long as my clips), the rest of the song is left out.
// One clip is one take, as a creator edits it: the clip plays on without a jump, as filmed up to the song's moment
// (its drop; else its break; else where a new part of the song begins) and in slow motion (half speed) from there. Where
// in the clip the take begins is chosen as any moment is: the stretch that scores best over all its shots. A song part
// with no such moment (after 1.5 s, with 2 s left): the walk below, as before.
const SEQ_FAST = 0.5, SEQ_MAX = 40;
let seqFloor = 0.4;   // the slowest a clip plays "In my order" (lower only when the clips are far shorter than the song)
// "In my order" (agreed with ChatGPT, 2026-11-20): the clips keep the person's order and each clip's moments go forward
// in time, but a clip with footage for them keeps the song's cuts inside its share, so a Beat Reel still cuts on the
// beat (each clip one shot gave 6 shots of 3.7 s on a fast 22 s song whose cuts were 15). A cut inside a clip is let go
// (the shots beside it become one) when a shot would be shorter than the song's pace allows (fast 0.8 s, normal 1 s,
// slow 1.5 s) or the clip has not footage enough for its shots and a jump forward between them (SEQ_JUMP: a cut to the
// very next frame of the same clip looks like a glitch); the cut least worth keeping goes first (a plain cut before a
// hit, a break, a drop).
const SEQ_JUMP = 0.6;
function seqMinShot(){ const bpm = period > 0 ? 60/period : 110; return bpm >= 115 ? 0.8 : bpm >= 85 ? 1 : 1.5; }
// one continuous action (an entry, a garland, a spin): a cut inside one clip is kept for a new moment, not for a beat
// alone. Where the clip's shots will roughly land (In my order spreads them forward over the clip's footage), a frame
// Shubix AI saw as action sits right on the cut, with no scene change around it: the cut would split that action, so
// it is let go (a beat-drop cut stays). The AI looks at up to 8 frames a clip, so this asks for that frame on the cut.
function oneAction(src, a, i, b, need, len){
  const F = src && src.ai && src.ai.frames; if(!F || !F.length) return false;
  const U = Math.max(0.05, src.dur - TAIL), s = Math.max(1, U/Math.max(0.05, need));
  let t = 0; for(let k = a; k < i; k++) t += len(k) + SEQ_JUMP;
  const end = Math.min(U, (t - SEQ_JUMP)*s), start = Math.min(U, t*s);
  if(crossesScene(src, end - 0.3, start + 0.3)) return false;
  return F.some(f => f.t >= end - 0.3 && f.t <= start + 0.3 && f.note && (f.roles || []).includes('action'));
}
function seqKeepCuts(seq){
  const P = plan, minL = seqMinShot(), rank = { cut: 0, hit: 1, break: 2, drop: 3 }, len = i => P[i].end - P[i].start;
  for(let guard = 0; guard < 500; guard++){
    let worst = -1, wc = -Infinity;
    for(let i = 1; i < P.length; i++){
      if(seq[i] !== seq[i-1]) continue;
      const si = seq[i]; let a = i; while(a > 0 && seq[a-1] === si) a--; let b = i; while(b + 1 < P.length && seq[b+1] === si) b++;
      let need = SEQ_JUMP*(b - a); for(let k = a; k <= b; k++) need += len(k);
      const short = Math.min(len(i), len(i-1)) < minL, tight = need > Math.max(0.05, sources[si].dur - TAIL);
      const one = !short && !tight && P[i].type !== 'drop' && oneAction(sources[si], a, i, b, need, len);
      if(!short && !tight && !one) continue;
      const c = (short ? 2 : one ? 1.5 : 1) - (rank[P[i].type] || 0)*0.5 - (len(i) + len(i-1))*0.05;
      if(c > wc){ wc = c; worst = i; }
    }
    if(worst < 0) break;
    P[worst-1] = { ...P[worst-1], end: P[worst].end, sp: slowAll ? SPEED.slow : SPEED.normal }; P.splice(worst, 1); seq.splice(worst, 1);
  }
}
// The shots the Reel really shows, in plain words (Shared/video-engine shotWords.ts, "one true shot plan"): Ask
// Shubix's list is made from the finished edit, so "In my order" (which keeps the person's order, not the clips Shubix
// AI asked for) and the repairs show as they are; what is in a shot is Shubix AI's note on that moment of the clip.
function shotLines(){
  const E = edit || [];
  return E.map((e, i) => {
    const src = sources[e.src], len = e.end - e.start;
    const cand = ((dirCands && dirCands[i]) || []).find(x => x.si === e.src && Math.abs(x.a - e.in) < 0.6);
    const ai = cand || !src ? null : aiAt(src, e.in, e.in + len);
    return shotWords({ start: e.start, type: e.type, first: i === 0, clip: e.src + 1, at: e.in, what: (cand && cand.note) || (ai && ai.note) || '',
      transition: i && e.tr && e.tr !== 'hard' && e.tr !== 'fadein' ? (TR_NAME[e.tr] || e.tr) : '',
      effect: e.efx && e.efx !== 'none' && e.efx !== 'hook' ? (FX_NAME[e.efx] || e.efx) : '',
      keys: (e.acc || []).map(k => k.do), move: !!(e.ak && e.ak.length), speed: e.sp && e.sp.label && e.sp.label !== '1×' ? e.sp.label : '' });
  });
}
function seqPick(seq, res, gmax){
  const n = plan.length, lenOf = i => plan[i].end - plan[i].start, fast = new Array(n).fill(false);
  for(let i = 0; i < n;){ let j = i; while(j < n && lenOf(j) <= SEQ_FAST) j++; if(j - i >= 4) for(let k = i; k < j; k++) fast[k] = true; i = Math.max(j, i + 1); }
  const t0 = n ? plan[0].start : 0, tEnd = n ? plan[n-1].end : 0, room = s => s.start - t0 >= 1.5 && tEnd - s.start >= 2;
  let slowAt = -1;
  if(sources.length === 1 && n > 1) for(const is of [s => s.type === 'drop', s => s.type === 'break', s => isPartStart(s.start) || isPartStart(s.start + 1/30)]){
    slowAt = plan.findIndex((s, k) => k > 0 && is(s) && room(s)); if(slowAt > 0) break; }
  if(slowAt < 0 && sources.length === 1 && n > 1){   // the song part names no moment: where a phrase of it begins (8 beats), nearest 40% of the Reel
    const T = tEnd - t0, ph = 8*period, off = s => { const x = (s.start + 1/30 - t0)/ph; return ph > 0 ? Math.abs(x - Math.round(x))*ph : 0; };
    let b = Infinity; plan.forEach((s, k) => { if(k > 0 && room(s)){ const c = Math.abs(s.start - t0 - ONE_TAKE.slowFrom*T) + (off(s) > 0.12 ? T : 0); if(c < b){ b = c; slowAt = k; } } });
  }
  for(const si of [...new Set(seq)]){
    // a clip that opens or ends on black (a fade in, the lens covered) is walked from its first picture to its last: the
    // black is not footage, so as for a shorter clip its shots play a little slower rather than show it
    const src = sources[si], ids = seq.map((x, i) => x === si ? i : -1).filter(i => i >= 0), { from, foot } = seqFoot(src), end = from + foot;
    const need = ids.map(i => plan[i].sp.pos(lenOf(i))), sum = a => a.reduce((x, y) => x + y, 0);
    const fastNeed = sum(need.filter((x, k) => fast[ids[k]])), spare = foot - sum(need);
    // a clip a little short for its shots (the cuts land on beats, not on its last picture) plays a hair slower over
    // them (seqFloor: 0.95 when the clips fill the Reel), instead of standing still on its last picture until the cut
    // (the floor is how slow the clip plays, its shots' own lengths against the footage they show: a speed ramp shows more
    // footage than its length, so the floor on the ramp's footage kept the clip from reaching its cut, and it stood still
    // there, 0.23 s, in a Fast Reel of 9 s of clips over 20 s, 2026-12-17)
    const fit = spare < 0 ? Math.max(seqFloor*sum(ids.map(i => lenOf(i)))/Math.max(1e-6, sum(need)), foot/sum(need)*0.98) : 1;
    const scale = ids.map(i => spare < 0 ? fit : fast[i] && fastNeed > 0 ? Math.min(SEQ_MAX, 1 + spare*0.6/fastNeed) : 1);
    const use = need.map((x, k) => x*scale[k]);
    let cur = from;
    // one clip is one take: every shot runs straight on from the one before, each at the speed the beat style or Shubix
    // AI chose for it (need), never a slow motion of the code's own (it slowed the clip from the song's drop and made the
    // Reel longer than the clip, 2026-12-01). Slow motion asked for in words (slowAll) is the only other slow.
    // (too little video for the take: the walk below)
    const want = ids.map((i, k) => slowAll ? lenOf(i)*ONE_TAKE.slow : need[k]), all = sum(want);
    if(slowAt > 0 && (slowAll ? all*0.8 <= foot : all <= foot/0.95)){
      // a clip a little short for it (the cuts land on beats) plays a hair slower all through
      const f = all > foot ? foot/all*0.98 : 1;
      const run = want.map(x => x*f), total = sum(run), stepT = Math.max(0.05, Math.min(0.5, src.dur/120));
      let bestA = from, bs = -Infinity;
      for(let a = from; a <= Math.max(from, end - total) + 1e-6; a += stepT){
        let sc = rng()*0.15, c = a; ids.forEach((i, k) => { sc += scoreWindow(i, src, c, run[k], gmax).sc*lenOf(i); c += run[k]; });
        if(sc > bs){ bs = sc; bestA = a; }
      }
      ids.forEach((i, k) => { const w = scoreWindow(i, src, bestA, run[k], gmax), st = w.st;
        res[i] = { src: si, in: bestA, scaleR: run[k]/Math.max(1e-6, need[k]), cx: st.face>0.3 ? st.fx : st.cx, cy: st.face>0.3 ? st.fy : 0.45, face: st.face, fs: st.fs, mot: w.m, ov: 0, aiNote: w.ai ? w.ai.note : '', byDir: false, take: slowAll ? 'slow' : 'filmed' };
        bestA += run[k]; });
      continue;
    }
    ids.forEach((i, k) => {
      cur = Math.min(cur, Math.max(from, end - use[k]));   // (never slowed: too little footage, the last shots stay inside the clip; the Reel is cut to the clips' length)
      const nd = use[k], rest = sum(use.slice(k + 1)), maxA = Math.max(cur, end - nd - rest);
      // its share of the room left (so the clip's later shots still have theirs)
      const hi = Math.min(maxA, cur + (maxA - cur)*2/(ids.length - k)), stepT = Math.max(0.05, Math.min(0.5, src.dur/120));
      let best = null, bs = -Infinity;
      // (a later shot of the same clip jumps forward a little, SEQ_JUMP, where the clip has room: a cut to the very next frame looks like a glitch)
      const a0 = k > 0 && !fast[i] ? Math.min(Math.max(cur, hi), cur + SEQ_JUMP) : cur;
      for(let a = a0; a <= Math.max(a0, hi) + 1e-6; a += fast[i] ? Infinity : stepT){   // a fast shot runs straight on from the last
        const w = scoreWindow(i, src, a, nd, gmax), sc = w.sc - (crossesScene(src, a, a + nd) ? 1 : 0) + rng()*0.15;
        if(sc > bs){ const st = w.st; bs = sc; best = { src: si, in: a, scaleR: scale[k], cx: st.face>0.3 ? st.fx : st.cx, cy: st.face>0.3 ? st.fy : 0.45, face: st.face, fs: st.fs, mot: w.m, ov: 0, aiNote: w.ai ? w.ai.note : '', byDir: false }; }
      }
      res[i] = best; cur = best.in + nd;
    });
  }
}
// The teaser (Shared/video-engine story.ts): "In my order" with three clips or more opens as the clips' order gives it.
// When that opening is clearly weaker than a moment further on in the clips (one the Reel shows nowhere else, sharp and
// light enough), the Reel opens on that moment for about a second, cut on a beat, then plays the clips from the start:
// an editor's flash-forward. Not for a copied Reel, slow motion asked for in words, or with Shubix AI on (its plan goes
// by the cuts' numbers and times, which the teaser would change).
function teaserOpen(seq, res, gmax){
  if(!seq || plan.length < 2 || sources.length < 3 || mode === 'copy' || slowAll || aiOn || director || !res[0]) return false;
  const s0 = plan[0], b = teaserCut(s0.start, s0.end, beats); if(b == null) return false;
  const L = b - s0.start, open = scoreWindow(0, sources[seq[0]], res[0].in, L, gmax).sc;
  let best = null;
  sources.forEach((src, si) => {
    if(si === seq[0] || src.removed || !(src.samples && src.samples.length) || src.dur - TAIL < L) return;
    const shown = res.map((r, i) => r && r.src === si ? [r.in, r.in + plan[i].sp.pos(plan[i].end - plan[i].start)*(r.scaleR || 1)] : null).filter(Boolean);
    const stepT = Math.max(0.1, Math.min(0.5, src.dur/120));
    for(let a = 0; a <= src.dur - L - TAIL + 1e-6; a += stepT){
      if(!teaserFree(a, a + L, shown) || crossesScene(src, a, a + L)) continue;
      const w = scoreWindow(0, src, a, L, gmax), st = w.st;
      if(st.b < EDIT_REVIEW_LIMITS.dark || (st.dark || 0)*L >= EDIT_REVIEW_LIMITS.darkSeconds || st.sh/(src.shMed||1) < EDIT_REVIEW_LIMITS.soft) continue;
      if(!best || w.sc > best.sc) best = { sc: w.sc, si, r: { src: si, in: a, scaleR: 1, cx: st.face>0.3 ? st.fx : st.cx, cy: st.face>0.3 ? st.fy : 0.45, face: st.face, fs: st.fs, mot: w.m, ov: 0, aiNote: w.ai ? w.ai.note : '', byDir: false, teaser: true, why: 'teaser: the strongest moment first, then your clips in order' } };
    }
  });
  if(!best || !teaserWorth(open, best.sc)) return false;
  plan.splice(0, 1, { ...s0, end: b, sp: SPEED.normal }, { ...s0, start: b, type: 'cut', tr: 'hard', efx: 'none' });
  seq.splice(0, 0, best.si); res.splice(0, 0, best.r);
  return true;
}
function setSeq(on, remake = true){
  seqOn = on; root.classList.toggle('seqon', on);
  [...$('seq').children].forEach(x => x.setAttribute('aria-pressed', String((x.dataset.q === 'order') === on)));
  $('seqhelp').textContent = on ? 'Your clips play one after another, in the order you added them' : 'Shubix picks the best moments from all your clips';
  wipNote();
  if(remake && buf && sources.length && kind !== 'talk' && !restoring) makeEdit();
}
// Opening text: Auto (Shubix's opening words when the Reel has no text) or None; remembered for the next Reels
function setHookPref(none){
  hookNone = none; try{ localStorage.setItem('shubix.openText', none ? 'none' : 'auto'); }catch(e){}
  [...$('htext').children].forEach(x => x.setAttribute('aria-pressed', String((x.dataset.h === 'none') === none)));
  if(!edit.length || kind === 'talk') return;
  // None: the words go also from an opened Reel (autoFinish leaves a saved Reel as it was); Auto: given again if it has no text
  if(none){ if(overlays.some(o => o.auto)){ overlays = overlays.filter(o => !o.auto); ovSel = -1; renderOvList(); } }
  else { autoHookOff = false; autoHookUsed = false; autoFinish(); }
  if(!playing) redrawFrame(); saveNow();
}
[...$('htext').children].forEach(x => x.setAttribute('aria-pressed', String((x.dataset.h === 'none') === hookNone)));
$('htext').addEventListener('click', e => { const b = e.target.closest('button'); if(b && !recording) setHookPref(b.dataset.h === 'none'); }, SIG);
$('seq').addEventListener('click', e => { const b = e.target.closest('button'); if(b && !recording) remakeOk(); if(b && !recording) setSeq(b.dataset.q === 'order'); }, SIG);
// The Reel is made again (a clip finished reading, the AI's plan came, a setting changed). If it was playing, it goes on
// playing from the same moment instead of stopping: Play pressed while clips are read keeps playing when they are done.
// the edit as the log shows it: each shot's place, clip, transition, effect, and how far its cut is from the nearest beat
// (a cut is made one frame, 1/30 s, before its beat on purpose: buildPlan; that frame is not counted as off the beat)
function shotsForLog(){
  const near = t0 => { const t = t0 + 1/30; let d = Infinity; for(const b of beats){ const x = Math.abs(b - t); if(x < d) d = x; } return d === Infinity ? null : Math.round(d*1000); };
  const prim = v => typeof v === 'number' ? +v.toFixed(3) : (typeof v === 'string' || typeof v === 'boolean') ? v : Array.isArray(v) ? '[' + v.length + ']' : undefined;
  const shots = edit.map((e, i) => { const o = { i, clip: sources[e.src] ? sources[e.src].name : e.src, offBeatMs: i ? near(e.start) : 0 };
    for(const k of Object.keys(e)){ if(k === 'el' || k === 'fc' || k === 'fcLast' || k === 'tail') continue; const v = prim(e[k]); if(v !== undefined) o[k] = v; }
    if(e.kf) o.keyframes = Array.isArray(e.kf) ? e.kf.length : Object.keys(e.kf).length; if(e.sp && e.sp.name) o.speed = e.sp.name; return o; });
  const offs = shots.slice(1).map(x => x.offBeatMs).filter(x => x != null);
  return { shots: shots.length, onBeat: offs.filter(x => x <= 30).length, cuts: offs.length, worstOffBeatMs: offs.length ? Math.max(...offs) : 0, mode, style: typeof look !== 'undefined' ? look : null, sectionStart: +secStart.toFixed(3), list: shots };
}
// The edit's own review (Shared/video-engine review.ts): the finished edit measured as a careful editor would look it
// over: cuts against the beats, drops without a cut, footage shown twice, soft or dark shots, a weak opening. It reads
// the edit and changes nothing; a shot the creator or Shubix AI chose is reviewed but never proposed for a change.
// Every transition lands on its beat (as an editor sets it, and as ChatGPT asked about this Reel's song put it: QA
// 2026-11-19): the new shot is fully in ON the beat, so the transition plays in the time just before it. A transition
// started at the beat showed the new shot 0.2-0.45 s late (a whole beat on a 185 BPM song). The shot then starts that
// much earlier (the one before it ends earlier) and its footage starts as much earlier, so on the beat it shows the
// moment chosen for it. A flash and a glitch are not moved: their peak is their first frame, already on the beat. The
// lead is kept (trLead) for the edit's review, which measures the cut at start + lead. At most 45% of the shot before.
function landTransitions(list){
  const NO = ['hard', 'flash', 'glitch', 'fadein'];
  for(let i = 1; i < list.length; i++){
    const e = list[i], pv = list[i-1]; e.trLead = 0;
    if(!e.tr || NO.includes(e.tr) || e.black || (e.cs && e.cs.rev)) continue;
    const d = e.trd ?? (TR_DUR[e.tr] || 0), r = Math.max(0.05, (e.sp && e.sp.at ? e.sp.at(0) : 1)*(e.scaleR || 1));
    // (footage from before its moment; else, a clip used from its first frame, the moment a little later, from the footage after it)
    const sd = sources[e.src] ? sources[e.src].dur : 0, after = Math.max(0, sd - TAIL - (e.in + e.sp.pos(e.end - e.start)*(e.scaleR || 1)));
    let L = Math.min(d, 0.45*(pv.end - pv.start)); const back = (e.in || 0) >= L*r;
    if(!back) L = Math.min(L, after/r);
    if(!(L >= 1/30)) continue;
    // (a Reel copied: the reader gives a transition where its new shot is fully in, as the studio plans one: the whole lead)
    L = +L.toFixed(3); pv.end -= L; e.start -= L; if(back) e.in = +Math.max(0, e.in - L*r).toFixed(3); e.sp = leadSpeed(e.sp, L); e.trLead = L;
    for(const x of [pv, e]){ x.kf = keyframesFor(x); x.beatsIn = beats.filter(b=>b>x.start+0.12 && b<x.end-0.05).map(b=>b-x.start); }
  }
}
function reviewOf(list){
  const t0 = list[0].start, gmax = Math.max(1e-6, ...sources.flatMap(s => (s.samples || []).map(x => x.m)));
  const shots = list.map(e => { const s = sources[e.src], need = e.sp.pos(e.end - e.start)*(e.scaleR || 1);
    const st = s && s.samples && s.samples.length ? windowStats(s, e.in, e.in + Math.max(need, 0.05)) : null;
    return { start: e.start - t0, end: e.end - t0, sourceIndex: e.src, sourceStart: e.in, sourceEnd: e.in + need, kind: e.type,
      ...(st ? { sharpness: st.sh/(s.shMed || 1), brightness: st.b, darkSeconds: (st.dark || 0)*Math.max(need, 0.05), motion: Math.min(1, st.m/gmax), face: st.face } : {}),
      effect: e.efx || 'none', transition: e.tr || 'hard', transitionLead: e.trLead || 0, locked: !!(e.byDir || (e.uk && e.uk.length)) }; });
  // the song's own drops (its analysis, before the plan was made from it): each should have a cut on it
  const drops = (cuts || []).filter((c, k) => cutType[k] === 'drop').map(c => c - t0);
  return reviewAutonomousEdit({ shots, beats: beats.map(x => x - t0), drops, duration: list[list.length-1].end - t0, sourceCount: sources.length, sourceDurations: sources.map(s => s.dur), cutLead: 1/30 });
}
function editReview(){ return reviewOf(edit); }
function makeEdit(){
  const was = (playing || starting) && !recording && !exportBusy && kind !== 'talk', at = playing ? curTime() : pos, gen = editGen;
  makeEditNow();
  if(edit.length && editGen !== gen){ try{ const L = shotsForLog(); rlog('edit', 'Reel made · ' + L.shots + ' shots · ' + L.onBeat + '/' + L.cuts + ' cuts on the beat (±30 ms)', L, L.cuts && L.onBeat < L.cuts ? 'warn' : 'info'); }catch(e){} }
  if(edit.length && editGen !== gen && kind !== 'talk'){ try{ const R = editReview(); root.__lastEditReview = R;
    // the review's score beside the shot count the creator already reads (makeEditNow has just written that line anew)
    const st = $('s3st'); if(st && !/quality \d/.test(st.textContent)) st.textContent += ' · quality ' + Math.round(R.score) + '/100';
    rlog('review', 'Edit review · ' + describeEditReview(R) + (editTakes.tried > 1 ? ' · take ' + editTakes.kept + ' of ' + editTakes.tried + ' kept' : ''), { status: R.status, score: R.score, takes: editTakes, metrics: R.metrics, issues: R.issues.slice(0, 40), repairs: R.repairs }, R.status === 'pass' ? 'info' : 'warn'); }catch(e){} }
  if(edit.length && editGen !== gen){ autoFinish(); brandFinish(); finishUI(); }
  if(editGen !== gen) histRebase();   // Shubix's plan / a new edit is the start of Undo, not a step in it
  if(was && buf && edit.length && !playing && !starting && !recording) startPlayback(Math.min(Math.max(0, at), Math.max(0, buf.duration - 0.2)));
}
// No text of the creator's and no Shubix AI plan with texts: the Reel still opens on words (autoHook, the first two
// seconds that stop the scroll), as an editor's does. A text like any other; once the creator deletes it, it is not
// given again. When Shubix AI's plan brings its own texts, these go. Opening text: None (the creator's choice, kept for
// their next Reels): never given, and one already on the Reel goes.
function autoFinish(){
  if(kind === 'talk' || mode === 'copy' || !edit.length || keepSaved) return;
  if(manual) return;   // Manual edit: the creator's own Reel, no words of Shubix's
  if(story && story.cards) return;   // Text & shapes: the cards are the words; no opening text or subject pop over them
  // a subject pop before the hero shot, when one has a clear subject (an old one of Shubix's went with the old edit)
  if(layers.some(L => L.pop === 'auto') && popKey !== String(editGen)){ layers = layers.filter(L => L.pop !== 'auto'); lyUI(); }
  if(!popOff && subjectMask && !layers.some(isPop) && reelLen() >= 8) subjectPop(true);
  const had = overlays.some(o => o.auto);
  if(hookNone){ if(had){ overlays = overlays.filter(o => !o.auto); ovSel = -1; renderOvList(); } return; }
  if(autoHookUsed && !had) autoHookOff = true;
  if(had && director && !director.interim && overlays.some(o => !o.auto)){ overlays = overlays.filter(o => !o.auto); renderOvList(); return; }
  if(autoHookOff || had || overlays.some(o => !o.brand) || hookText || (director && !director.interim)) return;
  const t0 = edit[0].start, drops = (cuts || []).filter((c, k) => cutType[k] === 'drop').map(c => c - t0).filter(c => c > 0.5);
  const h = autoHook({ firstDrop: drops.length ? drops[0] : null, kind: tplKind, seed: seed });
  const n = addTemplate(h.key, h.words, 0, h.len, false);
  if(n){ overlays.slice(-n).forEach(o => { o.auto = true; }); autoHookUsed = true; ovSel = -1; renderOvList(); }   // (not selected: the tools stay on the shots)
}
function makeEditNow(){
  if(refReading) return;   // the Reel to copy is being read: its copy is made right after (no ordinary Reel meanwhile)
  life({ stage: 'making the Reel', clips: sources.length });
  if(exportBusy){ remakeAfterExport = true; return; }   // a late AI answer: the video being made keeps its edit
  if(keepSaved) return;   // an opened Reel: as it was saved
  if(kind === 'talk'){ if(sources.length) buildTalk(); return; }
  if(story && storyEdit()) return;
  if(manual && manualEdit()) return;
  if(!buf || !sources.length) return;
  const keptUk = ukKeep();
  stopAll(); plan = adaptPlan(); { const pc = paceNow(); if(pc) plan = beatEdit(endWell(noFlashCuts(withPartCuts(repace(basePlan, pc.secs.map(x => ({ ...x, every: x.every === 'hits' ? 1 : x.every === 'flicker' ? 8 : x.every })), beats, buf.duration, mode, downbeats)))), pc.secs); } styleEdit(); let dirInfo = applyDirectorStyle(); if(!dirInfo) finishTransitions(); tastePlan();
  // no shot in the plan (the song's beats not known yet): no Reel yet. It threw here, and with it the song's reading
  // stopped: "Reading the song…" for ever (2026-11-12)
  if(!plan || !plan.length) return;
  // fewer shots than clips (a song with no clear cuts gave one 22 s shot, and In my order put it all on the first 6 s
  // clip, 2026-12-11): the longest shot is cut in two on the beat nearest its middle until every clip has a shot
  { const live = sources.filter(s => !s.removed).length;
    // each half at least as long as the edit's shortest shot (1-2.4 s): a calm Reel's 3 s phrases were cut to 1.9 s
    const m = Math.max(1, Math.min(2.4, ...plan.map(s => s.end - s.start)));
    for(let guard = 0; plan.length < live && guard < 64; guard++){
      let k = 0; plan.forEach((s, i) => { if(s.end - s.start > plan[k].end - plan[k].start) k = i; });
      const s = plan[k], mid = (s.start + s.end)/2, len = s.end - s.start; if(len < 2*m) break;
      const bt = (beats || []).filter(t => t >= s.start + m && t <= s.end - m).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid))[0] ?? mid;
      plan.splice(k, 1, { ...s, end: bt }, { ...s, type: 'cut', start: bt });
    } }
  if(slowAll) plan.forEach(s => { s.sp = SPEED.slow; });   // slow motion asked for in words: every shot, whatever the style gave it
  const gmax = Math.max(1e-6, ...sources.flatMap(s=>s.samples.map(x=>x.m)));
  const used = sources.map(()=>[]);
  // the opening shot picks first (the first 2 seconds decide if people keep watching), then drops, hits, breaks, the rest
  // "In my order": each shot has its clip and its part of that clip (seqSlots), so the clips play one after another
  // one clip always plays forward (its shots out of order jump back and forth in time)
  // several clips that are very little video together (under 5 s) play in order too: mixed, their moments showed twice
  const thin = sources.length > 1 && sources.reduce((t, s) => t + goodSecs(s), 0) < SHORT_REEL.enough;
  let seq = (seqOn || thin || sources.length === 1) && sources.length ? seqSlots(plan.length) : null; seqFloor = 0.4;
  // In my order, each clip is one shot (1 2 3 4…): the song's cuts that would fall inside a clip are let go, so its
  // shot runs on to the next clip's cut (a cut from a clip to itself looked like the same clip shown twice)
  // Copy a Reel keeps every one of the reference's cuts where it is (a cut inside one clip is a jump forward in it)
  if(seq && (seqOn || thin) && sources.length > 1 && !copyExact()){
    // (very little video in all: each clip one shot, as before; otherwise the cuts a clip has footage for stay: seqKeepCuts)
    if(thin){ for(let i = plan.length - 1; i > 0; i--) if(seq[i] === seq[i-1]){
      plan[i-1] = { ...plan[i-1], end: plan[i].end, sp: slowAll ? SPEED.slow : SPEED.normal }; plan.splice(i, 1); seq.splice(i, 1);
    } }
    else seqKeepCuts(seq);
    // a shot no longer than its clip fills at its own speed (a 2.5 s clip under a 9 s shot stood still for 3 s; slowed
    // to fill it, it stepped): its cut moves, its time goes to the clips beside it that have footage to spare, on a beat
    // where one is near. The code never slows clips to fill the song: the Reel is as long as the clips (Make the Reel as
    // long as my clips: goodHave counts no more than this footage). Only a length the person set by hand (the box
    // unticked), longer than all their clips, is still filled the old way (slower, down to 0.25x), and told (footCheck).
    const footAll = [...new Set(seq)].reduce((a, si) => a + seqFoot(sources[si]).foot, 0), reelLen = plan[plan.length-1].end - plan[0].start;
    seqFloor = footAll >= reelLen*0.97 || fitOn() ? 0.95 : Math.min(0.4, Math.max(0.25, footAll/reelLen*0.98));
    // a clip that is several shots (seqKeepCuts) has its footage once for all of them: each shot was let have the whole
    // clip, so 5 shots of 8.5 s were asked of a clip with 5.4 s and went back in it (seen once clips were no longer
    // slowed to fill, 2026-12-17). The limit is the clip's: its shots together, at most what it fills.
    const gCap = si => Math.max(0.3, seqFoot(sources[si]).foot/seqFloor), len = i => plan[i].end - plan[i].start, shots = new Map();
    seq.forEach((si, i) => { if(!shots.has(si)) shots.set(si, []); shots.get(si).push(i); });
    const gSum = (L, si) => shots.get(si).reduce((a, i) => a + L[i], 0), lens = plan.map((_, i) => len(i));
    if([...shots.keys()].some(si => gSum(lens, si) > gCap(si) + 0.02)){
      // each clip's shots at most what the clip fills (each shrunk alike); the time over goes to the clips with room, in
      // proportion to it, and within a clip to its shots in proportion to their lengths
      const L = lens.slice();
      for(const si of shots.keys()){ const tot = gSum(L, si), c = gCap(si); if(tot > c) shots.get(si).forEach(i => { L[i] *= c/tot; }); }
      for(let pass = 0; pass < 6; pass++){
        const D = reelLen - L.reduce((a, b) => a + b, 0), room = new Map([...shots.keys()].map(si => [si, Math.max(0, gCap(si) - gSum(L, si))]));
        const R = [...room.values()].reduce((a, b) => a + b, 0);
        if(D <= 0.01 || R <= 0.01) break;
        for(const [si, r] of room){ if(r <= 0) continue; const add = Math.min(r, D*r/R), tot = gSum(L, si), idx = shots.get(si);
          idx.forEach(i => { L[i] += tot > 0 ? add*L[i]/tot : add/idx.length; }); }
      }
      // the cuts again from these lengths, each on a beat its clip reaches (seqBeatCuts): a shot may reach a beat by its
      // share of its clip's footage still free, never more, so a clip's shots together stay within it
      const spare = new Map([...shots.keys()].map(si => [si, Math.max(0, gCap(si) - gSum(L, si))/shots.get(si).length]));
      const cap = i => Math.max(0.3, L[i] + spare.get(seq[i]));
      const dropAt = plan.map((s, i) => i && s.type === 'drop' ? s.start : null).slice(1);   // where the song's drops are
      const cuts = seqBeatCuts(plan[0].start, L, cap, beats, dropAt); let t = plan[0].start;
      for(let i = 0; i < plan.length - 1; i++){ plan[i] = { ...plan[i], start: t, end: cuts[i] }; t = cuts[i]; }
      plan[plan.length-1] = { ...plan[plan.length-1], start: t };
      // a drop's cut the clips could not reach (no footage to spare): that shot is a cut on a beat, not the drop; its flash
      // and punch went off a beat before the song's drop, in the quiet before it (26.95 s for a drop at 28 s, 2026-12-17)
      for(let i = 1; i < plan.length; i++) if(plan[i].type === 'drop' && dropAt[i-1] != null && Math.abs(plan[i].start - dropAt[i-1]) > 0.15) plan[i] = { ...plan[i], type: 'hit' };
      // as long as the clips (on): what the clips cannot fill is not shown either. The last shot ends where its clip's footage
      // does (what the clip's shots before it left; on a beat just before it when one is near), never past it: a clip of
      // 8 s under 13 s froze on its last picture (the twin of the other engine: website engine.ts / Android brain/reel.ts)
      if(fitOn()){ const k = plan.length - 1, s0 = plan[k].start, before = shots.get(seq[k]).filter(i => i < k).reduce((a, i) => a + len(i), 0);
        const most = s0 + Math.max(0.3, (gCap(seq[k]) - before) * 0.95);
        if(plan[k].end > most + 0.05){ const b = beats.filter(x => x > s0 + 0.5 && x <= most).pop(); plan[k] = { ...plan[k], end: b !== undefined && most - b < 0.6 ? b : most }; } }
      // off: the length is the person's, filled. What the last clip cannot fill (the time the clips before it left over, on
      // their beats) is filled by playing it a little slower, down to 0.25x as a length longer than all the clips, never by
      // standing still on its last picture (9.9 s asked of a 9 s clip at the end of a Smooth Reel, 2026-12-17)
      else { const k = plan.length - 1, before = shots.get(seq[k]).filter(i => i < k).reduce((a, i) => a + len(i), 0), left = (gCap(seq[k]) - before) * seqFloor, need = len(k);
        if(need * seqFloor > left) seqFloor = Math.max(0.25, Math.min(seqFloor, left / Math.max(0.05, need) * 0.98)); }
    }
  }
  // In my order moved the cuts to fit the clips (above), after Shubix AI's plan was looked for: the plan was asked for
  // these moved cuts, so it is applied now (it was dropped, and the paid plan's transitions, effects and keyframes with it)
  if(!dirInfo && aiTrusted()){ dirInfo = applyDirectorStyle(); if(slowAll) plan.forEach(s => { s.sp = SPEED.slow; }); }
  const order = plan.map((s,i)=>i).sort((a,b)=>{ const pr={drop:0,hit:1,break:2,cut:3}; return (a===0?-1:pr[plan[a].type]) - (b===0?-1:pr[plan[b].type]) || a-b; });
  const res = new Array(plan.length); dupCount = 0;
  // Shared Director pass: rank the source clips once, then use its explainable quality ranking
  // as a gentle prior in the existing per-shot visual scorer. The music edit still owns timing;
  // the existing AI's explicit shot choices remain authoritative.
  const directorShots = sources.map((src, sourceIndex) => {
    const samples = src.samples || [];
    const avg = (key, fallback = 0) => samples.length ? samples.reduce((n, x) => n + (Number(x[key]) || 0), 0) / samples.length : fallback;
    const sharp = avg('sh') / Math.max(1e-6, src.shMed || 1);
    const faceScore = Math.max(0, Math.min(1, (src.faces || []).filter(x => x.n).length / Math.max(1, (src.faces || []).length)));
    const quality = Math.max(0, Math.min(1, 0.55 + (sharp - 1) * 0.18 + (avg('b') - 0.45) * 0.2 - clipFlaw(src) * 0.08));
    const aiSummary = aiAt(src, 0, src.dur);
    const motion = Math.max(0, Math.min(1, avg('m')));
    const roles = aiSummary ? aiSummary.roles : {}, tags = aiTags(src);
    return { id: String(sourceIndex), sourceIndex, duration: src.dur, sourceStart: 0, sourceEnd: src.dur,
      quality, motion, aestheticScore: aiSummary ? Math.max(0, Math.min(1, aiSummary.score || 0)) : quality,
      faceScore, subjectScore: Math.max(faceScore, Math.max(0, Math.min(1, avg('b')))),
      isHighlight: !!(aiSummary && aiSummary.score > 0.82),
      tags, isProduct: tags.includes('product'), isFood: tags.includes('food'), isLandscape: tags.includes('travel'),
      isOpening: roles.hook > 0.55, isEnding: roles.ending > 0.55, isDetail: roles.detail > 0.55,
      isAction: motion > 0.68 || roles.action > 0.55,
      isUsable: src.dur > 0.35 && quality > 0.08,
      speech: !!(src.voice && src.voice.has) };
  });
  const directorMusic = { duration: buf.duration, beats, downbeats: downbeats.length ? downbeats : beats.filter((_, i) => i % 4 === 0),
    drops: plan.filter(x => x.type === 'drop').map(x => x.start),
    quietRanges: plan.filter(x => x.type === 'break').map(x => [x.start, x.end] as [number, number]) };
  const inferredMood = mode === 'fast' ? 'energetic' : mode === 'smooth' ? 'minimal' : inferAutonomousMood(directorShots, directorMusic).mood;
  const autonomousDirector = createAutonomousReelPlan({
    shots: directorShots, music: directorMusic,
    targetDuration: Math.min(180, buf.duration), aspect,
    mood: inferredMood,
    platform: /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ? 'android' : 'web',
    intensity: mode === 'fast' ? 'bold' : mode === 'smooth' ? 'subtle' : 'balanced',
  });
  const autonomousErrors = validateAutonomousReelPlan(autonomousDirector);
  // Keep the established scorer as a safety fallback until the autonomous plan passes validation.
  const sharedDirector = autonomousErrors.length ? createDirectorPlan({
    shots: directorShots, beats, drops: plan.filter(x => x.type === 'drop').map(x => x.start),
    targetDuration: Math.min(180, buf.duration), aspect,
    mood: mode === 'fast' ? 'energetic' : mode === 'smooth' ? 'minimal' : 'cinematic',
    mobile: /Android|iPhone|iPad|iPod/i.test(navigator.userAgent),
    intensity: mode === 'fast' ? 'bold' : mode === 'smooth' ? 'subtle' : 'balanced',
  }) : autonomousDirector;
  const sharedRank = new Map(sharedDirector.shots.map((shot, rank) => [shot.sourceIndex, rank]));
  const sharedRankMax = Math.max(1, sharedDirector.shots.length - 1);
  // the director's chosen moments are held for their own cuts
  const held = plan.map((s,i)=>{ const d = dirShot(i); return d ? {i, si:d.src, a:d.in, b:d.in + s.sp.pos(s.end-s.start)} : null; }).filter(Boolean);
  const pick = (i, allowNeighbour, allowOverlap, anyScene, seen, only) => {
    const s = plan[i], len = s.end - s.start, dir = dirShot(i), near = flowNear(i, res, gmax);
    let best=null, bs=-Infinity;
    sources.forEach((src,si)=>{
      if(only != null && si !== only) return;   // (a repair: a moment of this one clip)
      let need = s.sp.pos(len), scaleR = 1;
      // a clip shorter than the shot is not slowed down to fill it while another clip holds the shot at its own speed
      const aiClip = !!(dir && dir.src === si);   // Shubix AI chose this clip for the shot: no rule passes it by
      if(need > src.dur-TAIL && !aiClip && longEnough(need, si)) return;
      if(need > src.dur-TAIL){ scaleR = Math.max(0.05, (src.dur-TAIL)/need*0.98); need *= scaleR; }
      if(!allowNeighbour && !aiClip && sources.length>1 && [res[i-1],res[i+1]].some(x=>x && x.src===si)) return;
      const stepT = Math.max(0.1, Math.min(0.5, src.dur/120));
      const tryAt = (a) => {
        const aiAt = aiClip && Math.abs(a-dir.in) < 0.26;   // its exact moment
        let ov = 0; used[si].forEach(([u0,u1])=>{ ov += Math.max(0, Math.min(u1,a+need)-Math.max(u0,a)); });
        if(!allowOverlap && !aiAt && ov > 0.001) return;          // a moment of footage is used only once (not over Shubix AI's own choice)
        if(!allowOverlap && !aiAt && held.some(h=>h.i!==i && h.si===si && !res[h.i] && Math.min(h.b,a+need)-Math.max(h.a,a) > 0.001)) return;
        if(!anyScene && !aiAt && crossesScene(src, a, a+need)) return;   // a shot never runs across a cut inside the clip
        const w = scoreWindow(i, src, a, need, gmax, near);
        // A black part of a clip (it opens on black, a cut to black) is not footage to show: such a moment is not
        // taken while any other can be, footage shown twice included (a second of black looks broken; a moment seen
        // again does not). Not for a dark clip (night, a stage: four fifths of it or more under the limit): that is
        // the clip as filmed, and its moments are weighed as before. The last pass takes what there is.
        // (Shubix AI's own moment stays: it is told which moments are dark, and a dark opening can be its choice)
        if(!anyScene && !seen && !aiAt && blackPart(src) && (w.st.dark || 0)*need >= EDIT_REVIEW_LIMITS.darkSeconds) return;
        // (a repair: only a moment that can be seen; for a clip brought into the Reel, a sharp one too)
        if(seen && (w.st.b < EDIT_REVIEW_LIMITS.dark || (w.st.dark || 0)*need >= EDIT_REVIEW_LIMITS.darkSeconds || (seen === 2 && w.st.sh/(src.shMed||1) < EDIT_REVIEW_LIMITS.soft))) return;
        let sc = w.sc - 5*ov/need + rng()*0.15;
        const directorRank = sharedRank.get(si);
        if(directorRank != null) sc += 0.18 * (1 - directorRank / sharedRankMax); // soft preference, never overrides explicit AI picks
        const isDir = dir && dir.src===si && Math.abs(a-dir.in) < 0.26;
        if(isDir) sc += 4;   // the director's choice wins whenever the rules allow it
        if(sc>bs){ const st=w.st; bs=sc; best={src:si, in:a, scaleR, cx: st.face>0.3 ? st.fx : st.cx, cy: st.face>0.3 ? st.fy : 0.45, face: st.face, fs: st.fs, mot: w.m, ov, aiNote: w.ai ? w.ai.note : '', byDir: isDir}; }
      };
      for(let a=0; a<=src.dur-need-TAIL+1e-6; a+=stepT) tryAt(a);
      if(dir && dir.src===si && dir.in <= src.dur-need-TAIL+1e-6) tryAt(dir.in);   // its exact moment too (off the scan grid)
    });
    return best;
  };
  editTakes = { tried: 1, kept: 1 };
  if(seq){ seqPick(seq, res, gmax); teaserOpen(seq, res, gmax); }
  else {
    const take = () => { res.fill(undefined); used.forEach(u => { u.length = 0; }); dupCount = 0;
      order.forEach(i=>{
        const len = plan[i].end - plan[i].start;
        let best = pick(i,false,false) || pick(i,true,false) || pick(i,true,true) || pick(i,true,true,true) || {src:0,in:0,scaleR:1,cx:0.5,cy:0.5,face:0,ov:0};
        if(best.ov > 0.001) dupCount++;
        used[best.src].push([best.in, best.in + plan[i].sp.pos(len)*best.scaleR]);
        res[i] = best;
      }); };
    // The edit reviews itself and tries again (Shared/video-engine review.ts, chooseEditTake): when the first take has
    // a fault another take can change (footage shown twice, two parts of one clip in a row, a soft or dark moment, a
    // weak opening), up to two more takes are made, as "New mix" would make them, and the one with the best review is
    // kept. The first take wins a tie, so a clean edit is exactly the edit as before. The random numbers after this go
    // on from the first take's, whichever take is kept: the same clips and song make the same Reel every time.
    const seed0 = seed; let after = seed0, s = seed0;
    const choice = chooseEditTake(k => {
      if(k > 1){ s = (s*7919 + 13) % 2147483647 || 7; seed = s; }
      take(); if(k === 1) after = seed;
      return { res: res.slice(), used: used.map(u => u.slice()), dup: dupCount };
    }, t => reviewOf(plan.map((p, i) => ({ ...p, ...t.res[i] }))), editTakesFor(plan.length, sources.reduce((a, s) => a + (s.dur || 0), 0)));
    choice.take.res.forEach((r, i) => { res[i] = r; }); used.forEach((u, i) => { u.length = 0; u.push(...choice.take.used[i]); });
    dupCount = choice.take.dup; seed = after; editTakes = { tried: choice.tried, kept: choice.kept };
    // The review's repairs that have one right answer (the director's own moments, a copied Reel and Shubix AI's plan
    // are left as they are):
    //  - a shot too dark to see moves to a moment that can be seen, when unused footage has one. A soft shot is not
    //    moved: fast action is soft too, and on a drop it is the right shot.
    //  - a clip of the creator's that no shot shows takes a shot from a clip shown more than once: the shot that loses
    //    least by it, and only when that is less than the scorer takes off for footage it calls bad (the opening stays).
    // No repair shows footage twice or puts two parts of one clip in a row, and the random numbers go on as before it.
    // On Shubix AI's plan too (2026-11-20, agreed with ChatGPT: every clip of the creator's once before any is shown
    // twice): the AI's own moment may give way for a clip left out, never on the opening or a drop (the hero shots),
    // keeping its place, timing and transition; its camera move goes (it was framed for the other footage)
    if(mode !== 'copy'){
      const seedR = seed, len = i => plan[i].sp.pos(plan[i].end - plan[i].start), span = i => len(i)*res[i].scaleR;
      const stat = i => { const s = sources[res[i].src]; return s && s.samples && s.samples.length ? windowStats(s, res[i].in, res[i].in + Math.max(span(i), 0.05)) : null; };
      const put = (i, alt) => { const u = used[res[i].src], k = u.findIndex(r => r[0] === res[i].in); if(k >= 0) u.splice(k, 1);
        if(res[i].ov > 0.001) dupCount = Math.max(0, dupCount - 1);
        res[i] = alt; used[alt.src].push([alt.in, alt.in + span(i)]); };
      // another moment for shot i (its own footage counts as free while it is looked for), or null
      const other = (i, only) => { const u = used[res[i].src], k = u.findIndex(r => r[0] === res[i].in), own = k >= 0 ? u.splice(k, 1)[0] : null;
        const alt = pick(i, false, false, false, only != null ? 2 : 1, only); if(own) u.push(own); return alt && !(alt.ov > 0.001) ? alt : null; };
      let fixedDark = 0, addedClips = 0;
      order.forEach(i => { if(res[i].byDir) return; const st = stat(i); if(!st || (st.b >= EDIT_REVIEW_LIMITS.dark && (st.dark || 0)*span(i) < EDIT_REVIEW_LIMITS.darkSeconds)) return;
        const alt = other(i); if(alt){ put(i, alt); fixedDark++; } });
      sources.forEach((src, si) => {
        if(res.some(r => r.src === si) || !(src.samples && src.samples.length)) return;
        const count = sources.map((_, k) => res.filter(r => r.src === k).length);
        // the shots it may take: of the clips shown most, eight at most (each one tried is a search of the clip)
        const tryAt = res.map((_, i) => i).filter(i => i > 0 && (!res[i].byDir || (aiTrusted() && plan[i].type !== 'drop')) && count[res[i].src] >= 2).sort((x, y) => count[res[y].src] - count[res[x].src] || x - y).slice(0, 8);
        let bi = -1, balt = null, least = 1;
        for(const i of tryAt){
          const alt = other(i, si); if(!alt) continue;
          const loss = scoreWindow(i, sources[res[i].src], res[i].in, span(i), gmax).sc - scoreWindow(i, src, alt.in, len(i)*alt.scaleR, gmax).sc;
          if(loss < least){ least = loss; bi = i; balt = alt; } }
        if(bi >= 0){ const was = res[bi]; put(bi, balt); addedClips++; if(was.byDir){ res[bi].swapIn = true; plan[bi].ak = []; } } });
      editTakes.fixedDark = fixedDark; editTakes.addedClips = addedClips; seed = seedR;
    }
    // never the same moment twice while a clip beside it can run on over its time (video-engine clipUse.ts)
    if(mode !== 'copy' && dupCount && !(director || aiTrusted())){
      const n = absorbRepeats(plan, res, SPEED.normal, { end: si => Math.min(useOf(sources[si]).to, sources[si].dur - TAIL), from: si => useOf(sources[si]).from, crosses: (si, a, b) => crossesScene(sources[si], a, b) });
      if(n) dupCount = res.filter(r => r.ov > 0.001).length; }
  }
  const useCount = sources.map(()=>0);   // (players re-assigned by assignPlayers on manual edits)
  edit = plan.map((s,i)=>({...s, ...res[i], el: sources[res[i].src].els[(useCount[res[i].src]++)%3]}));
  flickBuild();
  colourMatch();   // a copied flicker montage: its stills (once per set of clips)
  const natural = naturalFootage();
  const taste = { n: edit.length, moves: 0, prevZoom: false, lastZoom: -99, shape: false, drops: edit.filter(x => x.type === 'drop').map(x => x.start) };
  edit.forEach((e,i)=>{
    const d = dirSlotOf(i), shared = sharedDirector.shots.find(x => x.sourceIndex === e.src);
    e.dirWhy = e.swapIn ? 'Shubix brought in a clip of yours that no shot showed' : d ? d.why : '';
    e.cx = 0.5 + (e.cx-0.5)*(e.face>0.3 ? 1 : 0.8);
    if(mode!=='smooth' && !e.fxByDir) suitFx(e);
    tasteFx(e, i, taste);
    // When the optional cloud AI director is unavailable, apply the shared on-device director's
    // renderable treatment as a conservative fallback. Never overwrite an explicit AI choice.
    if(!dirInfo && shared && !copyExact()){   // (a copied shot has the reference's own effect and move, or none)
      if(!e.fxByDir && e.efx === 'none'){
        const fx = shared.effects.find(id => !!FX_NAME[id]);
        if(fx && (e.end - e.start) >= 0.65) e.efx = fx;
      }
      // The shared plan's transition IDs are renderer-native; keep explicit rules/AI choices intact.
      // (not its transition: a plain cut here is the rules' choice, transitions only where the song changes and rationed;
      // this put the clip's own transition on any such cut, a flash on a cut where the song does nothing: QA 2026-11-19)
      // Apply the shared camera keyframes to the same WebGL/2D draw path used by preview and MP4 export.
      if(!e.ak || !e.ak.length){
        const len = e.end - e.start, scaleTrack = shared.keyframes.find(track => track.property === 'scale');
        const xTrack = shared.keyframes.find(track => track.property === 'x');
        if(len >= 0.3 && scaleTrack && xTrack){
          const sourceDuration = Math.max(0.001, shared.duration);
          e.ak = [0, len].map(t => {
            const sourceTime = t / len * sourceDuration;
            return { t, s: evaluateKeyframes(scaleTrack.keyframes, sourceTime), x: evaluateKeyframes(xTrack.keyframes, sourceTime), y: 0, r: 0, o: 1, ez: 'inOut' };
          });
        }
      }
      // a ramp shows more footage than the shot's length (1.8x, then 0.6x): it goes on only where the clip has that footage,
      // to its end and to the next shot of the same clip after it; the shot's footage was counted at its own speed, and the
      // ramp ran past the clip's last picture and stood still there (0.23 s, a Fast Reel In my order, 2026-12-17)
      if(!natural && !slowAll && e.type === 'drop' && shared.speed > 1.05 && (e.end - e.start) >= 0.4){
        const r = rampSpeed(e.end - e.start), src = sources[e.src], upto = Math.min(src ? src.dur - TAIL : 0, ...edit.filter((x, k) => k !== i && x.src === e.src && x.in >= e.in).map(x => x.in));
        if(e.in + r.pos(e.end - e.start)*(e.scaleR || 1) <= upto + 0.02) e.sp = r;
      }
    }
    if(shared && !e.why) e.why = shared.reason;
    if(natural){   // the clip as it was filmed: the AI's own explicit choices stay
      if(!e.fxByDir){ e.efx = 'none'; e.why = 'natural: the clip as filmed'; }
      if(!e.byDir){ e.ak = []; if(!slowAll) e.sp = SPEED.normal; }
      if(!e.trByDir) e.tr = i > 0 && (e.type === 'drop' || e.type === 'break' || isPartStart(e.start)) && e.end - e.start >= 1.2 ? 'dissolve' : 'hard';
    }
    e.kf = keyframesFor(e);
    e.beatsIn = beats.filter(b=>b>e.start+0.12 && b<e.end-0.05).map(b=>b-e.start);
  });
  if(!natural) motionMatch();
  landTransitions(edit);
  // the rule (2026-12-01): the code that lays the shots on the song never slows a clip down by itself; slow motion is
  // only the beat style's or Shubix AI's (a shot's speed), or asked for in words, or one clip's take. A shot it slowed
  // anyway (a length set by hand longer than the clips, or a new way in) is told, so it is seen and never comes back quietly.
  { const slowed = edit.filter(e => (e.scaleR || 1) < 0.94 && e.take !== 'slow' && !slowAll);
    if(slowed.length) rlog('edit', 'The code slowed ' + slowed.length + ' shot' + (slowed.length > 1 ? 's' : '') + ' to fill the song', { shots: slowed.map(e => ({ at: +e.start.toFixed(2), clip: e.src + 1, speed: +(e.scaleR || 1).toFixed(2) })).slice(0, 12), fit: fitOn() }, 'warn'); }
  ukRestore(keptUk);
  setCanvas(); edit.forEach(e=>camAt(e, 0)); renderEDL();
  autoTools(); speechScan();
  $('s3').classList.remove('locked'); $('s3').classList.add('done');
  const total = sources.reduce((a,s)=>a+s.dur,0);
  $('s3st').textContent = edit.length + ' shots · ' + fmt(buf.duration) + (natural ? ' · Natural style (your clips as filmed)' : '') + (dupCount ? ' · ' + dupCount + ' shots reused (not enough footage)' : ' · no repeated moments');
  showCopyMatch();
  if(dupCount) showMsg(dupCount + ' shot' + (dupCount>1?'s repeat':' repeats') + ': your clips are short for this song · add more clips to avoid it', false, 'addclips');
  else $('xmsg').hidden = true;
  ['play','remix','export','cover'].forEach(id=>$(id).disabled=false);
  if(dirInfo && !director.interim && lastBudget){ const said = describeBudget(lastBudget.changes), key = reelIdNow() + '|' + said;
    if(said && budgetTold !== key){ budgetTold = key; aiLog('Shubix checked its plan against the limits a pro editor keeps: ' + said + ' (' + lastBudget.changes.length + ' change' + (lastBudget.changes.length > 1 ? 's' : '') + ').');
      rlog('budget', 'Effect budget · ' + lastBudget.changes.length + ' changes · ' + said, { changes: lastBudget.changes.slice(0, 40), heroes: lastBudget.heroes }); } }
  if(dirInfo && !director.interim){ const shots = edit.filter((e,i)=>dirShot(i)).length, kept = edit.filter(e=>e.byDir).length;
    const keys = edit.reduce((n,e)=>n+((e.acc&&e.acc.length)||0), 0);
    // what the AI really decided: the cuts it answered; the rest are the phone's (said, never hidden)
    const answered = plan.filter((_, i) => { const d = director.slots[i]; return d && !d.auto; }).length;
    if(!answered) aiStat('Shubix could not plan this Reel. Your Reel uses the phone\'s own smart edit.');
    else aiStat('Shubix planned your Reel' + (director.story ? ': ' + director.story : '') + (answered < plan.length ? ' (' + answered + ' of ' + plan.length + ' shots; the rest from your phone\'s edit)' : '') + (keys ? ' · ' + keys + ' keyframe' + (keys>1?'s':'') + ' on the hits' : '') + (answered < plan.length || director.story ? '' : '.')); }
  // made while the person was in another app (the clips read, the AI's plan arrived): they are told
  if(isHidden() && !aiBusy && !dirBusy && !paceBusy && readyToldGen !== reelIdNow()){ readyToldGen = reelIdNow(); void notifyDone('Your Reel is ready', 'Tap to preview it in Shubix', 'shubix-reel'); }
  captureLoop(); editGen++;
  paceMaybe(); directorMaybe(); aiSettle();
  chatReportAuto();
  if(look === 'copy' && refProfile) setTimeout(()=>{ copyLook(); }, 0);
}
function captureLoop(){
  if(!edit.length) return;
  // the edit made again (a late AI answer, New mix): the playhead stays where the creator left it
  const at = () => pos > 0.31 && buf && pos < buf.duration - 0.05 ? pos : 0.3;
  return prepare(0, 0.6).then(()=>{ loopImg=null; const sv=showSafe, h=hookText; showSafe=false; hookText=''; drawFrame(0.6);
    const c=document.createElement('canvas'); c.width=out.width; c.height=out.height; c.getContext('2d').drawImage(out,0,0); loopImg=c;
    showSafe=sv; hookText=h; pos = at(); return prepare(segAt(pos), pos); }).then(()=>{ drawFrame(pos); if(kfOpen()) kfSync(); });
}
// an AI camera move in words: "zoom 1.00→1.18, slides right, turns 4°, fast then settles"
function moveWords(K){
  const a = K[0], b = K[K.length-1], w = [];
  if(Math.abs(b.s - a.s) > 0.02) w.push('zoom ' + a.s.toFixed(2) + '→' + b.s.toFixed(2));
  if(Math.abs(b.x - a.x) > 0.01) w.push(b.x > a.x ? 'slides right' : 'slides left');
  if(Math.abs(b.y - a.y) > 0.01) w.push(b.y > a.y ? 'slides down' : 'slides up');
  if(Math.abs(b.r - a.r) >= 1) w.push('turns ' + Math.round(b.r - a.r) + '°');
  const ez = { outExpo: 'fast then settles', outCubic: 'quick then eases', outBack: 'overshoots', inOut: 'smooth', lin: 'steady' }[b.ez];
  return (w.join(', ') || 'moves') + (ez ? ' · ' + ez : '') + ' · ' + K.length + ' keyframes';
}
function kfSummary(e){
  const cam = e.cam ? {face:'camera follows the face', subject:'camera follows the subject', still:'camera locked on the subject'}[e.cam.mode] : '';
  const notes = [e.dirWhy && aiOn ? 'Shubix: ' + e.dirWhy : '', e.aiNote && aiOn ? 'Shubix saw: ' + e.aiNote : '', e.why, cam].filter(Boolean).join(' · ');
  const why = (notes ? `<br><span style="font:11px var(--body);color:var(--muted)">${notes}</span>` : '')
    + (e.uk && e.uk.length ? `<br><span style="font:11px var(--body);color:#c99a00">◆ ${e.uk.length} keyframe${e.uk.length > 1 ? 's' : ''} of yours</span>` : '')
    + (e.acc && e.acc.length && aiOn ? `<br><span style="font:11px var(--body);color:var(--muted)">Shubix keyframes: ${e.acc.map(a => a.do + ' at ' + a.at.toFixed(2) + ' s').join(', ')}</span>` : '')
    + (e.ak && e.ak.length && aiOn ? `<br><span style="font:11px var(--body);color:var(--muted)">Shubix camera move: ${moveWords(e.ak)}</span>` : '');
  const s = e.kf && e.kf.scale; if(!s || s.length<2) return why;
  const a=s[0], b=s[s.length-1];
  return `<br><span style="font:11px var(--mono);color:var(--muted)">◆ scale ${a[1].toFixed(2)}→${b[1].toFixed(2)} · ${(b[0]-a[0]).toFixed(2)}s ${b[2]||''}</span>` + why;
}
/* ---- manual control: change any shot, the rest stays ---- */
const SPEED_KEYS = {normal:'1×', slow:'Slow 0.5×', fast:'Fast 1.6×', velocity:'Velocity (beat)', ramp:'Ramp 1.8×→0.6×', freeze:'Freeze → 1×', hold:'Freeze frame'};
const holdSpeed = {label:'Freeze frame', at:()=>0, pos:()=>0};   // the picture stands still for the whole shot
SPEED_KEYS.curve = 'Custom curve';
/* a custom speed curve: five speeds across the shot (start, 1/4, middle, 3/4, end; 0.2x-4x), smooth in between; the clip
 * time is the integral of the speed (precomputed in 96 steps) */
function curveSpeed(len, cv){
  const v = ['a','b','c','d','e'].map(k => Math.min(4, Math.max(0.2, +(cv && cv[k]) || 1)));
  const at = l => { const x = Math.min(1, Math.max(0, l/Math.max(1e-6, len)))*4, i = Math.min(3, Math.floor(x)), f = x - i, s2 = f*f*(3 - 2*f); return v[i] + (v[i+1] - v[i])*s2; };
  const N = 96, cum = new Float64Array(N + 1); for(let k = 0; k < N; k++){ const a = k*len/N, b = (k + 1)*len/N; cum[k+1] = cum[k] + (at(a) + at(b))/2*(b - a); }
  const pos = l => { const x = Math.min(N, Math.max(0, l/Math.max(1e-6, len)*N)), i = Math.min(N - 1, Math.floor(x)); return cum[i] + (cum[i+1] - cum[i])*(x - i) + Math.max(0, l - len)*v[4]; };   // (past its end, under the next transition: it plays on)
  return { label:'Custom curve', at, pos };
}
function speedFor(key, e){
  const len = e.end - e.start, bl = beats.filter(b=>b>e.start+0.15 && b<e.end-0.1).map(b=>b-e.start);
  if(key==='slow') return SPEED.slow; if(key==='fast') return SPEED.fast; if(key==='ramp') return rampSpeed(len);
  if(key==='velocity') return bl.length ? velocitySpeed(len, bl) : rampSpeed(len); if(key==='freeze') return snapSpeed; if(key==='hold') return holdSpeed; if(key==='curve') return curveSpeed(len, e.cs && e.cs.curve); return SPEED.normal;
}
const speedKey = sp => (Object.keys(SPEED_KEYS).find(k=>SPEED_KEYS[k]===sp.label) || (sp.label.startsWith('Ramp') ? 'ramp' : 'normal'));
function assignPlayers(){ const uc = sources.map(()=>0); edit.forEach(e=>{ e.el = sources[e.src].els[(uc[e.src]++)%3]; }); }
// pick another moment of footage for shot i: never one already used, never the same clip as its neighbours
function repick(i, avoidCurrent, onlySrc){
  const e = edit[i], len = e.end-e.start, gmax = Math.max(1e-6, ...sources.flatMap(s=>s.samples.map(x=>x.m)));
  const used = sources.map(()=>[]); edit.forEach((x,k)=>{ if(k!==i) used[x.src].push([x.in, x.in + x.sp.pos(x.end-x.start)*x.scaleR]); });
  let best=null, bs=-Infinity;
  sources.forEach((src,si)=>{
    if(onlySrc != null ? si !== onlySrc : sources.length>1 && [edit[i-1],edit[i+1]].some(x=>x && x.src===si)) return;
    let need = e.sp.pos(len), scaleR = 1;
    if(need > src.dur-TAIL && onlySrc == null && longEnough(need, si)) return;   // (another clip holds it at its own speed)
    if(need > src.dur-TAIL){ scaleR = Math.max(0.05, (src.dur-TAIL)/need*0.98); need *= scaleR; }
    for(let a=0; a<=src.dur-need-TAIL+1e-6; a+=Math.max(0.1, Math.min(0.5, src.dur/120))){
      if(avoidCurrent && si===e.src && Math.abs(a-e.in) < Math.max(0.3, need*0.5)) continue;
      if(used[si].some(([u0,u1])=>Math.min(u1,a+need)-Math.max(u0,a) > 0.001)) continue;
      if(crossesScene(src, a, a+need)) continue;
      const st = windowStats(src, a, a+need), m = st.m/gmax;
      let sc = e.type==='drop' ? 2.2*m : e.type==='hit' ? 1.5*m : e.type==='break' ? 1-Math.abs(m-0.18)*2 : 1-Math.abs(m-0.55);
      if(e.type!=='drop' && slowMo(e.sp, len)) sc = slowFit(m);
      if(st.b < 0.08) sc -= 1; const sharp = st.sh/(src.shMed||1); if(sharp<0.45) sc -= 0.9; else sc += 0.25*Math.min(1.5,sharp); sc -= clipFlaw(src);
      sc += st.face*0.6 + rng()*0.3;
      const ai = aiAt(src, a, a+need); if(ai) sc += aiBonus(ai, i===0 ? 'hook' : e.type, i===edit.length-1, storyRole(i), i/Math.max(1, edit.length-1));
      if(sc>bs){ bs=sc; best={src:si, in:a, scaleR, cx: st.face>0.3 ? st.fx : 0.5+(st.cx-0.5)*0.8, cy: st.face>0.3 ? st.fy : 0.45, face:st.face, fs: st.fs, mot: m, aiNote: ai ? ai.note : ''}; }
    }
  });
  if(!best) return false;
  Object.assign(e, best); e.cam = null; assignPlayers(); return true;
}
async function showShot(i){ pos = edit[i].start + Math.min(0.4, (edit[i].end-edit[i].start)*0.5);
  await Promise.all([edit[i-1]?prepare(i-1,edit[i-1].end-0.01):0, prepare(i, pos)]); drawFrame(pos); drawTimeline(); }
function changed(i, refit){
  stopAll(); const e = edit[i]; e.kf = keyframesFor(e);
  if(refit){ const need = e.sp.pos(e.end-e.start)*e.scaleR, src = sources[e.src];
    const clash = edit.some((x,k)=>k!==i && x.src===e.src && Math.min(x.in+x.sp.pos(x.end-x.start)*x.scaleR, e.in+need)-Math.max(x.in,e.in) > 0.001);
    if((e.in + need > src.dur || clash || crossesScene(src, e.in, e.in+need)) && !repick(i, false) && e.in + need > src.dur - TAIL){
      // no other moment fits (each crosses a scene, or no clip is long enough): its own moment, played a little slower
      // to end with its clip, never a picture standing still past the clip's end (2026-12-12)
      const room = src.dur - TAIL - e.in, raw = e.sp.pos(e.end-e.start); if(room > 0.1 && raw > 0) e.scaleR = Math.max(0.05, room/raw); } }
  if(kind !== 'talk') smoothShot(e, Math.max(30, xq.fps || 30));   // a speed changed: the shot glides if it now has too few pictures
  renderEDL(true); showShot(i);
}
/* ---- shot tools (as in every editor): split, duplicate, delete, replace. The song's timing stays: a shot's time goes to
 * its neighbours, so the Reel keeps its length and every cut stays on the beat. ---- */
const MIN_SHOT = 0.3;
// a locked shot (the new editor's right-click Lock) is not moved, trimmed, split, replaced or deleted until it is unlocked
function lockedSay(i){ if(!edit[i] || !edit[i].lock) return false; notify('Shot ' + (i + 1) + ' is locked. Unlock it to change it.'); return true; }
function shotLock(on){ if(!edit.length || kind === 'talk') return false; const i = segAt(pos), e = edit[i]; e.lock = on == null ? !e.lock : !!on; if(!e.lock) delete e.lock;
  notify('Shot ' + (i + 1) + (e.lock ? ' locked.' : ' unlocked.')); renderEDL(true); editGen++; try{ const st = stateOf(); saveProject(st, JSON.stringify(st)); }catch(err){} return true; }
function shotOp(op, arg){
  if(kind === 'talk' || !edit.length || exporting || recording) return false;
  if(lockedSay(segAt(pos))) return false;
  stopAll();
  const i = segAt(pos), e = edit[i], L = editOf(), x = L[i];
  const done = (list, j, msg) => { if(!restoreEdit(list)) return false; j = Math.min(j, edit.length - 1); pos = edit[j].start + 0.05; showShot(j); if(msg) notify(msg); return true; };
  if(op === 'split' || op === 'dup'){
    // split: exactly where the playhead is; duplicate: in the middle, and the moment plays twice
    let t = op === 'dup' ? (e.start + e.end) / 2 : pos;
    const nb = beats.filter(b => b > e.start + MIN_SHOT && b < e.end - MIN_SHOT).sort((a, b) => Math.abs(a - t) - Math.abs(b - t))[0];
    if(nb != null && op === 'dup' && Math.abs(nb - t) < (e.end - e.start) / 4) t = nb;   // a split is exactly at the playhead (as VN)
    const minP = op === 'split' ? 0.1 : MIN_SHOT;   // a split, as VN: any place but the very edge (cut a shot as many times as wanted)
    if(t - e.start < minP || e.end - t < minP){ notify(op === 'dup' ? 'This shot is too short to play twice.' : 'Move the playhead inside the shot to split it there.'); return false; }
    const at = t - e.start, uk = x.uk || [];
    const ua = uk.filter(k => k.t < at), ub = op === 'dup' ? ua.map(k => ({ ...k })) : uk.filter(k => k.t >= at).map(k => ({ ...k, t: k.t - at }));
    const a = { ...x, end: t, uk: ua.length ? ua : undefined };
    if(x.cs && x.cs.rev && op === 'split') a.in = srcPos(e, at);
    const b = { ...x, start: t, uk: ub.length ? ub : undefined, in: op === 'dup' ? x.in : x.cs && x.cs.rev ? x.in : srcPosF(e, at),
      tr: op === 'dup' ? (x.tr === 'hard' ? 'flash' : x.tr) : 'hard' };   // a replay reads better with a little transition
    L.splice(i, 1, a, b);
    return done(L, i + 1, op === 'dup' ? 'Shot ' + (i + 1) + ' now plays twice.' : 'Shot ' + (i + 1) + ' split in two.');
  }
  if(op === 'freeze'){
    // freeze frame: the picture at the playhead stands still (1 s, or up to the next beat), then the shot plays on from there
    const t = Math.max(e.start, Math.min(e.end - MIN_SHOT, pos)), at = t - e.start, src = x.cs && x.cs.rev ? srcPos(e, at) : srcPosF(e, at);
    const nb = beats.find(b => b > t + 0.45 && b < t + 1.6), hold = Math.min(e.end - t, nb ? nb - t : 1);
    if(hold < 0.25){ notify('Move the playhead earlier in the shot to freeze it there.'); return false; }
    const parts = [];
    if(at >= MIN_SHOT) parts.push({ ...x, end: t, uk: undefined });
    parts.push({ ...x, start: t, end: t + hold, in: src, sp: 'hold', tr: at >= MIN_SHOT ? 'flash' : x.tr, efx: 'none', uk: undefined });
    if(e.end - (t + hold) >= MIN_SHOT) parts.push({ ...x, start: t + hold, in: src, tr: 'hard', uk: undefined });
    else parts[parts.length - 1].end = e.end;
    L.splice(i, 1, ...parts);
    return done(L, i + (at >= MIN_SHOT ? 1 : 0), 'Freeze frame added to shot ' + (i + 1) + '.');
  }
  if(op === 'delete'){
    if(L.length < 2){ notify('A Reel needs at least one shot.'); return false; }
    // as VN: the shots after it move up (each cut stays on its beat: the shot ran beat to beat) and the Reel still ends
    // with the song; the time freed at the end is a new shot of fresh footage (Shubix picks it), never one shot stretched
    // past its clip (2026-12-12). Under a second freed: the last shot takes it.
    const d = x.end - x.start, D = buf.duration;
    if(i === 0) L[1].tr = x.tr;
    L.splice(i, 1);
    for(let k = i; k < L.length; k++){ L[k].start -= d; L[k].end -= d; }
    const last = L[L.length - 1];
    let fresh = -1;
    // (the new shot plays at normal speed with the last shot's look: a copied 2× curve needed more footage than any clip had,
    // and the same moment played twice)
    if(d >= 1 && D - last.end >= 1){ L.push({ ...last, start: last.end, end: D, tr: 'hard', uk: undefined, lock: undefined, sp: 'normal', scaleR: 1, ak: undefined,
      cs: last.cs ? { ...last.cs, curve: undefined } : last.cs }); fresh = L.length - 1; }
    else last.end = D;
    const k = Math.max(0, Math.min(i, L.length - 1));
    if(!restoreEdit(L)) return false;
    if(fresh >= 0){ repick(fresh, true); changed(fresh, true); }
    // a shot that now runs past the end of its clip (moved, or longer) is fitted again: never a picture standing still
    edit.forEach((e, q) => { if(q !== fresh && e.in + e.sp.pos(e.end - e.start)*(e.scaleR || 1) > sources[e.src].dur - 0.05) changed(q, true); });
    pos = edit[k].start + 0.05; showShot(k);
    notify('Shot ' + (i + 1) + ' deleted · the shots after it moved up.');
    return true;
  }
  if(op === 'replace'){
    const si = +arg; if(!sources[si]) return false;
    if(!repick(i, si === e.src, si)){ notify('Every moment of that clip is already in the Reel. Pick another clip.'); return false; }
    e.kf = keyframesFor(e); renderEDL(true); showShot(i); editGen++;
    notify('Shot ' + (i + 1) + ' now uses ' + sources[si].name.replace(/\.[^.]+$/, '') + '.'); return true;
  }
  return false;
}
// move a shot's footage to another place in the Reel (drag on the timeline): the cuts stay on the beat, so each place keeps
// its time, kind and transition; the moments move along, each fitted to its new length (the clip's end is not passed)
function shotReorder(from, to){   // (not shotMove: that name is refread's camera-move reader)
  if(kind === 'talk' || !edit.length || exporting || recording) return false;
  from = Math.trunc(from); to = Math.max(0, Math.min(edit.length - 1, Math.trunc(to)));
  if(lockedSay(from) || lockedSay(to)) return false;
  if(from === to || !edit[from]) return false;
  stopAll();
  const L = editOf(), KEEP = ['start', 'end', 'type', 'fx', 'tr', 'sp', 'acc', 'ak'];
  const look = L.map(x => { const c = { ...x }; KEEP.forEach(k => delete c[k]); return c; });
  const [m] = look.splice(from, 1); look.splice(to, 0, m);
  const lo = Math.min(from, to), hi = Math.max(from, to);
  for(let k = lo; k <= hi; k++){
    const slot = L[k], c = look[k], src = sources[c.src]; if(!src) return false;
    const x = { ...slot, ...c, start: slot.start, end: slot.end };
    const sp = speedFor(x.sp, x), need = sp.pos(x.end - x.start), room = Math.max(0.05, src.dur - TAIL);
    x.scaleR = need > room ? Math.max(0.05, room/need*0.98) : 1;
    x.in = Math.max(0, Math.min(x.in, room - need*x.scaleR));
    if(x.uk) x.uk = x.uk.filter(q => q.t < x.end - x.start);
    L[k] = x;
  }
  if(!restoreEdit(L)) return false;
  pos = edit[to].start + 0.05; showShot(to); notify('Shot ' + (from + 1) + ' moved to place ' + (to + 1) + '.');
  return true;
}
// the current shot's clip settings: read, change (a patch; null resets them all)
function shotCs(){ const e = edit.length ? edit[segAt(pos)] : null, l = e ? pos - e.start : 0, K = (e && e.cs && e.cs.kx) || [];
  return e && kind !== 'talk' ? { ...csOf(e, l), kx: K.length, kxHere: K.some(k => Math.abs(k.t - l) < 0.05), i: segAt(pos), crown: ['beauty','curve','stab'].filter(k => isLocked('tool', k)) } : null; }
function shotSet(patch){
  if(!edit.length || kind === 'talk' || exporting || recording) return;
  if(patch && patch.all === true){ const { all, ...rest } = patch, at = pos; for(const x of edit){ pos = x.start + 0.01; shotSet(rest); } pos = at; if(!playing) redrawFrame(); return; }   // the same on every shot (e.g. a fade on each)
  const e = edit[segAt(pos)];
  if(patch && ('kxOp' in patch || (e.cs && e.cs.kx && e.cs.kx.length))) patch = kxSet(e, patch);
  e.cs = patch === null ? undefined : { ...(e.cs || {}), ...patch };
  if(e.cs && e.cs.auto){ e.cs.auto = e.cs.auto.filter(k => !(k in patch)); if(!e.cs.auto.length) delete e.cs.auto; }
  if(e.cs) for(const k of Object.keys(e.cs)) if(JSON.stringify(e.cs[k]) === JSON.stringify(CS0[k])) delete e.cs[k];
  if(e.cs && e.cs.kx === null) delete e.cs.kx;
  if(e.cs && !Object.keys(e.cs).length) e.cs = undefined;
  if(patch && 'curve' in patch){ e.sp = speedFor('curve', e); changed(segAt(pos), true); }
  if(!playing) redrawFrame();
}
// keyframes: kxOp add (the shot as it is here), del (the key here), clear; with keys, a keyframed field changes the key at the
// playhead (made there if none: every keyed field as it shows now); what is left of the patch goes to the shot itself
function kxSet(e, patch){
  const l = Math.max(0, Math.min(e.end - e.start, pos - e.start)), K = ((e.cs && e.cs.kx) || []).map(k => ({ ...k, ...(k.mk ? { mk: { ...k.mk } } : {}) })), rest = { ...patch }, op = rest.kxOp; delete rest.kxOp;
  const now = csOf(e, l), here = () => { let k = K.find(q => Math.abs(q.t - l) < 0.05); if(k) return k;
    k = { t: +l.toFixed(3) }; const used = new Set(K.flatMap(q => Object.keys(q)));
    for(const n of KX) if(used.has(n) || (op === 'add' && !((n === 'cx' || n === 'cy') && now[n] == null))) k[n] = now[n] ?? KX_D[n] ?? 0;   // automatic framing (follows the face) stays automatic
    if(now.mk && (used.has('mk') || op === 'add')) k.mk = Object.fromEntries(KX_MK.map(n => [n, now.mk[n]]));
    K.push(k); K.sort((a, b) => a.t - b.t); return k; };
  if(op === 'add') here();
  else if(op === 'del'){ const i = K.findIndex(q => Math.abs(q.t - l) < 0.05); if(i >= 0) K.splice(i, 1); }
  else if(op === 'clear') K.length = 0;
  else if(K.length){
    for(const n of KX) if(n in rest && typeof rest[n] === 'number'){ here()[n] = rest[n]; delete rest[n]; }
    if(rest.mk && e.cs && e.cs.mk){ const k = here(); k.mk = Object.fromEntries(KX_MK.map(n => [n, rest.mk[n]])); rest.mk = { ...rest.mk, ...Object.fromEntries(KX_MK.map(n => [n, e.cs.mk[n]])) }; }
  }
  rest.kx = K.length ? K : null; return rest;
}
// slip: the same shot, an earlier or later moment of its clip (the shot's place in the song stays)
function shotSlip(d){
  if(!edit.length || kind === 'talk' || lockedSay(segAt(pos))) return false; stopAll();
  const i = segAt(pos), e = edit[i], need = e.sp.pos(e.end - e.start)*e.scaleR, max = Math.max(0, sources[e.src].dur - need - TAIL);
  const v = Math.max(0, Math.min(max, e.in + d)); if(Math.abs(v - e.in) < 1e-3){ notify(d < 0 ? 'This is the start of the clip.' : 'This is the end of the clip.'); return false; }
  e.in = v; e.cam = null; e.kf = keyframesFor(e); renderEDL(true); showShot(i); editGen++; return true;
}
// trim: the shot's end moves one beat (the next shot starts there), so the cuts stay on the beat
function shotTrim(dir){
  if(!edit.length || kind === 'talk' || lockedSay(segAt(pos))) return false; stopAll();
  const i = segAt(pos), e = edit[i], nx = edit[i+1];
  if(!nx){ notify('The last shot ends with the song.'); return false; }
  const grid = beats.length ? beats : [];
  const to = dir > 0 ? grid.find(b => b > e.end + 0.05 && b < nx.end - MIN_SHOT) : [...grid].reverse().find(b => b < e.end - 0.05 && b > e.start + MIN_SHOT);
  if(to == null){ notify(dir > 0 ? 'The next shot is too short to give a beat.' : 'This shot is already as short as it can be.'); return false; }
  const L = editOf(), d = to - L[i+1].start; L[i].end = to; L[i+1].start = to;
  if(L[i+1].uk) L[i+1].uk = L[i+1].uk.map(k => ({ ...k, t: k.t - d })).filter(k => k.t >= 0);
  if(!restoreEdit(L)) return false; changed(i, true); changed(i+1, true); pos = edit[i].start + 0.05; showShot(i); return true;
}
// a shot's left edge dragged (VN): its start in the clip moves (the first seconds cut, or earlier footage shown) and the shots
// after it move with it, as shotRipple does for the right edge (the left edge rolled the cut into the shot before, and on
// the first shot did nothing: "I cannot cut the first 5 s", 2026-12-11)
function shotTrimIn(i, to){
  if(!edit.length || kind === 'talk' || exporting || recording || !edit[i] || lockedSay(i)) return false;
  const D = buf.duration, e = edit[i];
  const nb = beats.reduce((b, x) => Math.abs(x - to) < Math.abs(b - to) ? x : b, Infinity);
  if(Math.abs(nb - to) < 0.12) to = nb;
  to = Math.min(e.end - MIN_SHOT, to);
  let d = to - e.start; if(Math.abs(d) < 0.01) return false;
  const rate = (e.sp && e.sp.at ? e.sp.at(0) : 1)*(e.scaleR || 1);
  let inn = d > 0 ? srcPosF(e, d) : e.in + d*rate;
  if(inn < 0){ d -= inn/rate; inn = 0; if(Math.abs(d) < 0.01){ notify('This is the start of the clip.'); return false; } }
  stopAll();
  const L = editOf(), x = L[i]; x.in = inn; x.end -= d;
  if(x.uk) x.uk = x.uk.map(q => ({ ...q, t: q.t - d })).filter(q => q.t >= 0);
  for(let k = i + 1; k < L.length; k++){ L[k].start -= d; L[k].end -= d; }
  const out = L.filter(y => y.start < D - MIN_SHOT); out[out.length - 1].end = D;
  if(!restoreEdit(out)) return false;
  changed(i, false); if(edit.length - 1 !== i) changed(edit.length - 1, true);   // (the trimmed shot keeps the start chosen: a refit picked another moment)
  pos = edit[i].start + 0.05; showShot(i);
  notify('Shot ' + (i + 1) + (d > 0 ? ': its first ' + d.toFixed(1) + ' s cut' : ': ' + (-d).toFixed(1) + ' s more of its start') + ' · the shots after it moved.');
  return true;
}
// ripple (dragging a shot's end on the timeline): shot i ends at `to` (on the nearest beat when one is close), every
// later shot moves with it, and the last shot still ends with the song (it gives or takes the difference)
function shotRipple(i, to){
  if(!edit.length || kind === 'talk' || exporting || recording || !edit[i] || lockedSay(i)) return false;
  const D = buf.duration, e = edit[i];
  if(i === edit.length - 1){ notify('The last shot ends with the song.'); return false; }
  const nb = beats.reduce((b, x) => Math.abs(x - to) < Math.abs(b - to) ? x : b, Infinity);
  if(Math.abs(nb - to) < 0.12) to = nb;
  to = Math.max(e.start + MIN_SHOT, Math.min(D - MIN_SHOT, to));
  const d = to - e.end; if(Math.abs(d) < 0.01) return false;
  stopAll();
  const L = editOf(); L[i].end = to;
  for(let k = i + 1; k < L.length; k++){ L[k].start += d; L[k].end += d; }
  const out = L.filter(x => x.start < D - MIN_SHOT); out[out.length - 1].end = D;   // shots pushed past the song's end go
  if(!restoreEdit(out)) return false;
  changed(i, true); if(edit.length - 1 !== i) changed(edit.length - 1, true);
  pos = edit[i].start + 0.05; showShot(i);
  notify('Shot ' + (i + 1) + ' is ' + (to - edit[i].start).toFixed(1) + ' s · the shots after it moved' + (d > 0 ? ' later.' : ' earlier.'));
  return true;
}
// Undo / Redo: a step is kept each time the edit or the texts change (any control, a new mix, a split…). The list starts
// again when the song or the clips change, because an older edit would not fit them.
const hist = { u: [], r: [], cur: null, cand: '', base: '' };
const HIST_MAX = 60;
const lyOf = () => layers.map(L => { const c = JSON.parse(JSON.stringify({ ...L, fc: undefined, _box: undefined })); return c; });
function histSnap(){ const ov = overlays.map(o => { const c = { ...o }; delete c.box; return c; }), ed = editOf(), ly = lyOf(), mu = { mcut: [...(au.mcut || [])], moff: (au.moff || []).map(r => [...r]) }; return { ed, ov, ly, mu, sig: JSON.stringify([ed, ov, ly, mu]) }; }
function histBase(){ return kind + '|' + sources.map(s => s.name + s.dur).join() + '|' + (buf ? buf.duration.toFixed(2) : ''); }
function histTick(){
  if(restoring || exporting || recording || pending || playing) return;
  const base = histBase();
  if(base !== hist.base){ hist.base = base; hist.u = []; hist.r = []; hist.cur = edit.length || overlays.length ? histSnap() : null; hist.cand = ''; histUI(); versUI(); return; }
  if(!edit.length && !overlays.length && !layers.length) return;
  const now = histSnap(); if(!hist.cur){ hist.cur = now; return; }
  if(now.sig === hist.cur.sig){ hist.cand = ''; return; }
  if(now.sig !== hist.cand){ hist.cand = now.sig; return; }   // kept once it stops changing (a drag is one step)
  hist.u.push(hist.cur); if(hist.u.length > HIST_MAX) hist.u.shift(); hist.r = []; hist.cur = now; hist.cand = ''; histUI();
}
// a made (or re-made) edit: Undo / Redo hold only what the creator changes from here (the timeline, the tools, the texts)
// How many changes the creator made after Shubix made the Reel (Undo starts at Shubix's plan: its steps, and a change not
// yet a step), for the export's log line: Admin → Overview's "Kept as Shubix made it" (BE/api server/studio/accuracy.ts).
// A Reel reopened from My Reels is not Shubix's edit of today: `opened`, left out of that number.
function creatorChanges(){ let n = hist.u.length; try{ if(hist.cur && histSnap().sig !== hist.cur.sig) n++; }catch(e){} return { changes: n, opened: !!keepSaved, platform: 'web' }; }
function histRebase(){ hist.u = []; hist.r = []; hist.cur = edit.length || overlays.length ? histSnap() : null; hist.cand = ''; histUI(); }
function histGo(back){
  if(exporting || recording || restoring) return;
  const now = histSnap(); if(hist.cur && now.sig !== hist.cur.sig){ hist.u.push(hist.cur); hist.r = []; hist.cur = now; }
  const from = back ? hist.u : hist.r, to = back ? hist.r : hist.u; if(!from.length || !hist.cur) return;
  to.push(hist.cur); const s = from.pop(); hist.cand = '';
  if(kind !== 'talk' && s.ed.length) restoreEdit(s.ed);
  overlays = s.ov.map(o => ({ ...o })); ovSel = -1; renderOvList();
  if(s.ly){ layers = s.ly.map(L => ({ ...L })); lySel = Math.min(lySel, layers.length - 1); lyUI(); clipMixKey = ''; }
  if(s.mu){ au = { ...au, mcut: [...s.mu.mcut], moff: s.mu.moff.map(r => [...r]) }; applyVo(); }
  if(edit.length) showShot(Math.min(segAt(pos), edit.length - 1)); else redrawFrame();
  hist.cur = histSnap(); histUI(); notify(back ? 'Undone' : 'Redone');
}
/* Your Reel is ready (owner, 2026-12-12): after Making, Shubix's Reel plays first; Edit in the editor edits a copy of it and
 * Shubix's own stays as it was. Kept: "My edit" becomes a second version; each can be watched and exported. Saved with
 * the Reel (settings.rv). `open`: the version the editor opened from, while it is open (✕ asks Keep your edit?). */
const RV0 = () => ({ seen: false, ai: null, mine: null, on: 'ai', open: null, from: 'ai' });
let rv = RV0();
const rvSnap = () => { const s = histSnap(); return { ed: s.ed, ov: s.ov, ly: s.ly, mu: s.mu }; };
const rvSig = s => JSON.stringify([s.ed, s.ov, s.ly, s.mu]);
function rvLoad(s){
  if(!s || !snapRestore(s)) return false;
  if(s.mu){ au = { ...au, mcut: [...(s.mu.mcut || [])], moff: (s.mu.moff || []).map(r => [...r]) }; applyVo(); }
  return true;
}
function rvSaved(){ return rv.seen && rv.ai ? { seen: true, ai: rv.ai, mine: rv.mine, on: rv.on, open: rv.open, from: rv.from } : undefined; }
function rvRestore(R){
  rv = RV0();
  if(!R || !R.seen || !R.ai || !Array.isArray(R.ai.ed)) return;
  rv = { seen: true, ai: R.ai, mine: R.mine && Array.isArray(R.mine.ed) ? R.mine : null, on: R.on === 'mine' && R.mine ? 'mine' : 'ai', open: R.open && Array.isArray(R.open.ed) ? R.open : null, from: R.from === 'mine' ? 'mine' : 'ai' };
}
const rvNow = () => ({ seen: rv.seen && !!rv.ai, two: !!rv.mine, on: rv.on, editing: !!rv.open, dur: buf ? buf.duration : 0, shots: edit.length });
// (no getter in here: `...rvApi` below copies values, a getter would be read once)
const rvApi = {
  // the Reel Shubix just made: its own version, the editor not opened yet
  rvFresh(){ if(!edit.length) return;   // (talking Reels too: Your Reel is ready shows What Shubix did, 2026-12-14)
    rv = { ...RV0(), seen: true, ai: rvSnap() }; histRebase(); void saveNow(); },
  rvShow(w){
    if(!rv.seen || (w === 'mine' && !rv.mine) || rv.on === w || exporting || recording) return false;
    if(playing) stopAll();
    if(!rv.open) rv[rv.on] = rvSnap();
    if(!rvLoad(rv[w])) return false;
    rv.on = w; pos = 0; histRebase(); redrawFrame(); void saveNow(); return true;
  },
  // (the Reel on Your Reel is ready is never changed there: what it shows now is that version, work Shubix finished after
  // Making included; it is the copy's starting point)
  rvEdit(){ if(!rv.seen) return; if(playing) stopAll(); rv.from = rv.on; rv[rv.on] = rvSnap(); rv.open = rv[rv.on]; histRebase(); void saveNow(); notify('This is your copy. Shubix\'s Reel stays as it is.'); },
  rvChanged(){ return !!rv.open && rvSig(rvSnap()) !== rvSig(rv.open); },
  rvKeep(){ if(playing) stopAll(); rv.mine = rvSnap(); rv.on = 'mine'; rv.open = null; histRebase(); void saveNow(); notify('Your edit is kept. Shubix\'s Reel is kept too.'); },
  rvThrow(){
    if(playing) stopAll();
    if(rv.open) rvLoad(rv.open);
    rv.on = rv.from; rv.open = null; histRebase(); void saveNow();
    notify(rv.from === 'ai' ? 'Your edit was thrown away. Shubix\'s Reel is as it was.' : 'Your changes were thrown away. My edit is as it was.');
  },
  rvBack(){ rv.open = null; void saveNow(); notify('Back to your Reel. Nothing was changed.'); },
};
// a pop-up's changes are tried live; its ✕ puts the Reel back as it was when it opened (views.ts)
function snapRestore(s){
  if(!s || exporting || recording || restoring) return false;
  if(kind !== 'talk' && s.ed.length) restoreEdit(s.ed);
  overlays = s.ov.map(o => ({ ...o })); ovSel = -1; renderOvList();
  if(s.ly){ layers = s.ly.map(L => ({ ...L })); lySel = Math.min(lySel, layers.length - 1); lyUI(); clipMixKey = ''; }
  if(edit.length) showShot(Math.min(segAt(pos), edit.length - 1)); else redrawFrame();
  return true;
}
function histUI(){ const u = $('undo'), r = $('redo'); if(u) u.disabled = !hist.u.length; if(r) r.disabled = !hist.r.length; }
setInterval(histTick, 500);
$('undo').addEventListener('click', () => histGo(true), SIG);
$('redo').addEventListener('click', () => histGo(false), SIG);
addEventListener('keydown', ev => {
  if(!(ev.ctrlKey || ev.metaKey) || ev.altKey) return; const k = ev.key.toLowerCase(); if(k !== 'z' && k !== 'y') return;
  const t = ev.target; if(t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;   // their own undo
  if(!root.isConnected) return; ev.preventDefault(); histGo(k === 'z' && !ev.shiftKey);
}, SIG);
function sel(opts, val, onch){ const s=document.createElement('select'); Object.entries(opts).forEach(([k,v])=>{ const o=document.createElement('option'); o.value=k; o.textContent=v; if(k===val) o.selected=true; s.appendChild(o); });
  s.addEventListener('click', ev=>ev.stopPropagation()); s.addEventListener('change', ()=>onch(s.value)); return s; }
function renderEDL(keepScroll){
  const box = $('edl').parentElement.parentElement, sc = box.scrollTop;
  const tb = $('edl'); tb.textContent='';
  edit.forEach((e,i)=>{
    const tr=document.createElement('tr');
    tr.innerHTML = `<td class="t">${fmt(e.start)}<br><span style="color:var(--muted)">${(e.end-e.start).toFixed(2)}s</span></td><td><span class="pill" style="background:var(${TCOL[e.type]})">${TNAME[e.type]}</span>${e.face>0.3?'<br><span title="face in shot">🙂</span>':''}</td><td class="clipc"></td><td></td><td></td><td></td>`;
    const cc = tr.children[2]; const nm = document.createElement('span'); nm.textContent = sources[e.src].name.replace(/\.[^.]+$/,'') + ' @ ' + e.in.toFixed(1) + 's'; cc.appendChild(nm);
    const rb = document.createElement('button'); rb.className='mini'; rb.textContent='↻ other moment'; rb.title='Use a different moment here (never a repeat)';
    rb.addEventListener('click', ev=>{ ev.stopPropagation(); if(lockedSay(i)) return; stopAll(); if(repick(i, true)){ renderEDL(true); showShot(i); } else showMsg('No unused footage left for this shot. Add more clips.', true); });
    cc.appendChild(document.createElement('br')); cc.appendChild(rb);
    tr.children[3].appendChild(sel(crownMap('tr', TR_NAME), e.tr, v=>{ noteEdit(e.type, 'tr', e.tr, v, e.trByDir); e.tr=v; e.trByDir=false; changed(i,false); }));
    const fxc = tr.children[4]; fxc.appendChild(sel(crownMap('fx', FX_NAME), e.efx, v=>{ noteEdit(e.type, 'efx', e.efx, v, e.fxByDir); e.efx=v; e.fxByDir=false; if(v==='snap'){ e.sp=snapSpeed; changed(i,true); } else { if(e.sp===snapSpeed) e.sp=SPEED.normal; changed(i,true); } }));
    fxc.insertAdjacentHTML('beforeend', kfSummary(e));
    tr.children[5].appendChild(sel(SPEED_KEYS, speedKey(e.sp), v=>{ noteEdit(e.type, 'sp', speedKey(e.sp), v, e.dirWhy && aiOn); e.sp = speedFor(v, e); changed(i,true); }));
    tr.addEventListener('click', ()=>{ if(playing) startPlayback(e.start); else showShot(i); });
    tb.appendChild(tr);
  });
  if(keepScroll) box.scrollTop = sc;
  drawTimeline();
}
// the clips' colours on the timelines (muted, as in the studio's design)
const CLIP_COL = ['#6b5540','#46596a','#5a4766','#476452','#6e4a44','#5f5a3c','#3f5d63','#6a5a2e'];
// timeline strip: one block per shot, coloured by clip, marker colour = shot type
function drawTimeline(){
  const cv = $('tl'); if(!cv || !buf) return;
  const dpr = window.devicePixelRatio||1, w = Math.max(1,Math.round(cv.clientWidth*dpr)), h = Math.round(46*dpr);
  cv.width=w; cv.height=h; const g=cv.getContext('2d'); g.clearRect(0,0,w,h);
  const D = buf.duration;
  edit.forEach((e,i)=>{ const x0 = e.start/D*w, x1 = e.end/D*w;
    g.fillStyle = CLIP_COL[e.src % CLIP_COL.length]; g.fillRect(x0+dpr*0.5, 10*dpr, Math.max(1,x1-x0-dpr), h-12*dpr);
    g.fillStyle = css(TCOL[e.type]); g.fillRect(x0, 0, Math.max(2*dpr, 3*dpr), 8*dpr);
    if(e.sp.label!=='1×'){ g.fillStyle='rgba(0,0,0,0.35)'; g.fillRect(x0+dpr, h-7*dpr, Math.max(1,x1-x0-2*dpr), 5*dpr); }
    if(e.uk && e.uk.length){ const cx = (x0+x1)/2, cy = h/2 + 5*dpr, r = 5*dpr; g.beginPath(); g.moveTo(cx, cy-r); g.lineTo(cx+r, cy); g.lineTo(cx, cy+r); g.lineTo(cx-r, cy); g.closePath(); g.fillStyle = '#FFD54A'; g.fill(); g.strokeStyle = '#000'; g.lineWidth = dpr; g.stroke(); } });
  for(const m of userMarks){ const x = (m - secStart)/D*w; if(x >= 0 && x <= w){ g.fillStyle = '#FFD54A'; g.beginPath(); g.moveTo(x - 4*dpr, 0); g.lineTo(x + 4*dpr, 0); g.lineTo(x, 7*dpr); g.closePath(); g.fill(); } }
  const t = playing ? curTime() : pos; g.fillStyle = css('--ink'); g.fillRect(Math.round(t/D*w)-dpr, 0, 2*dpr, h);
  if(tlZoom > 1){ const sc = cv.parentElement, px = t/D*cv.clientWidth; if(sc && (px < sc.scrollLeft + 20 || px > sc.scrollLeft + sc.clientWidth - 20)) sc.scrollLeft = px - sc.clientWidth/2; }
}
/* timeline zoom: 1x shows the whole Reel; 2x-8x widen the shot strip and the lanes, which then scroll and follow the playhead */
let tlZoom = 1;
// (the tracks under the preview zoom inside their own canvas, with a pinch or − / +: components/studio/views.ts)
function setTlZoom(z){ tlZoom = Math.max(1, Math.min(8, z)); const c = $('tl'); if(c) c.style.width = (tlZoom*100) + '%';
  root.classList.toggle('tlzoomed', tlZoom > 1); drawTimeline(); }
$('addbeat').addEventListener('click', () => addMark(playing ? curTime() : pos), SIG);
$('delbeat').addEventListener('click', () => delMark(playing ? curTime() : pos), SIG);
$('clrbeat').addEventListener('click', () => clearMarks(), SIG);
$('tl').addEventListener('click', ev=>{ if(!edit.length) return; const r=$('tl').getBoundingClientRect(), tt=(ev.clientX-r.left)/r.width*buf.duration;
  const i = segAt(tt); if(playing) startPlayback(tt); else { const rows=$('edl').children; rows[i] && rows[i].scrollIntoView({block:'nearest'}); showShot(i); } });
function remixNow(){
  if(!buf || !sources.length || !edit.length || exporting || recording) return false;
  remakeOk(); keepVer('Before another mix'); seed = (seed*7919 + 13) % 2147483647 || 7; mixNo++; makeEdit();
  return true;
}
$('remix').onclick = remixNow;

/* =============== RENDERER =============== */
const out = $('out'), og = out.getContext('2d');
// The live preview draws at half size (540×960 for a Reel): a quarter of the pixels, so it stays smooth on phones.
// Export and the cover switch to the full 1080p size.
const PREVIEW_SCALE = 0.5;
function setCanvas(full, scale = 1){ const [W0,H0]=SIZES[aspect], s = full ? scale : PREVIEW_SCALE, w = Math.round(W0*s/2)*2, h = Math.round(H0*s/2)*2;
  if(out.width!==w||out.height!==h){ out.width=w; out.height=h; loopImg=null; } }
function segAt(t){ let lo=0,hi=edit.length-1,r=0; while(lo<=hi){ const m=(lo+hi)>>1; if(edit[m].start<=t+1e-4){ r=m; lo=m+1; } else hi=m-1; } return r; }
/* ---- iPhone: only the players near the playhead hold their video ----
 * Each clip has 3 players (a shot and the next shots of the same clip, for transitions). On an iPhone each player that has
 * shown a picture keeps its own decoder and decoded frames: for a 4K HEVC clip about 100-200 MB, never given back while
 * its src is set. 3 clips are 9 such players, 6 clips 18: right after the clips were read and the Reel was made, the first
 * preview loaded them and Safari reloaded the page (Admin -> Errors: "reloaded at saved / making the Reel", 4K clips).
 * So on an iPhone a player gets its video only when its shot is prepared, and the players of shots far from the playhead
 * (more than one before, two after) let theirs go: at most 4 loaded at once, whatever the number of clips. */
/* Keep the decoder working set small on every platform, not only iPhone.
 * Desktop browsers also stutter when every clip eagerly opens three full-resolution decoders.
 * A player gets its source only when its shot is prepared; distant shots release their decoder.
 * The nearby window preserves transition look-ahead while avoiding N-clips × 3 active decoders. */
function lazyPlayer(url){ const v = makeVideo(''); v._url = url; return v; }
const playerLoaded = v => !!v.getAttribute('src');
// A player used in the last 4 s keeps its video: the Reel being made asks for shots all over it in a moment, and letting go
// and loading again each time sent a new request for the clip's blob, without end. At most PLAYERS_MAX stay loaded (the
// iPhone's memory): past that the one used longest ago lets go.
// Android phones too: their browser gives out only a few video decoders, and a player left without one stayed on its
// first frame while the song played on
const PLAYERS_MAX = IOS || /Android/i.test(typeof navigator !== 'undefined' ? navigator.userAgent : '') ? 4 : 8, PLAYER_KEEP_MS = 4000;
function playersAround(i){
  const c = playing || starting ? curIdx : i, keep = new Set(), now = Date.now();
  for(let k = Math.min(c, i) - 1; k <= Math.max(c, i) + 2; k++) if(edit[k]) keep.add(edit[k].el);
  const drop = v => { v.pause(); v.removeAttribute('src'); v.load(); };
  const loaded = [];
  for(const s of sources) for(const v of s.els || []) if(playerLoaded(v)){
    if(!keep.has(v) && now - (v._used || 0) > PLAYER_KEEP_MS) drop(v); else loaded.push(v); }
  const v = edit[i].el; v._used = now; if(!playerLoaded(v) && v._url){ v.src = v._url; loaded.push(v); }
  loaded.filter(x => !keep.has(x)).sort((a, b) => (a._used || 0) - (b._used || 0)).slice(0, Math.max(0, loaded.length - PLAYERS_MAX)).forEach(drop);
}
// quick: Play is waiting. Then the picture gets at most a moment: while clips are being read the phone's video decoder is
// busy (an iPhone may not answer at all), and the song must start anyway; the shot catches up while it plays.
async function prepare(i, t, quick, lead = 0){
  const e = edit[i]; if(!e) return;
  // Play waiting (quick): the photos get a moment, not as long as they take (heavy clips held Play at 0:00 for seconds)
  if(layers.length && !playing){ if(quick) await Promise.race([prepLayers(t), new Promise(r => setTimeout(r, 300))]); else await prepLayers(t); }   // lead: the next shot waits this much earlier in its clip, to be moving already at its cut
  if(e !== edit[i]) return;
  playersAround(i);
  const local = Math.max(0, t - e.start), target = Math.max(0, srcPos(e, local) - lead*(e.cs && e.cs.rev ? 0 : rateAt(e, local)));
  // A cold decoder often needs longer than 600 ms (especially the first 4K/HEVC preview). Wait for a real frame before starting audio, rather than letting the picture catch up with a visible hitch.
  // Play: the song starts within a moment, like VN, and the picture catches up (catchUp); a heavy clip held the time at
  // 0:00 for seconds and then started by itself (2026-12-11)
  if(e.el.readyState < 2){ try{ await videoData(e.el, quick ? 300 : 6000); }catch(err){} }
  if(lead && (e._rolled || (playing && curIdx >= i))) return;   // it plays already (a slow cue answering late)
  e.el.pause(); const r0 = rateAt(e, local); if(r0>0) e.el.playbackRate = r0;
  if(Math.abs(e.el.currentTime - target) > 0.04){ e.el.currentTime = target; try{ await waitEv(e.el,'seeked', quick ? 300 : 4000); }catch(err){} }
}
const srcPosF = (e, l) => e.in + e.sp.pos(l)*e.scaleR;
const srcPos = (e, l) => e.cs && e.cs.rev ? e.in + (e.sp.pos(e.end - e.start) - e.sp.pos(l))*e.scaleR : srcPosF(e, l);
const rateAt = (e, l) => { const r = e.sp.at(l)*e.scaleR; return r<=0 ? 0 : Math.max(0.0625, Math.min(16, r)); };
// faster than a video can play (16x, a very fast shot "In my order"): the preview shows it frame by frame, by seeking
const PLAY_MAX = 16, rawRate = (e, l) => e.sp.at(l)*e.scaleR;
const ease = x => 1 - Math.pow(1-Math.min(1,Math.max(0,x)),3);
const LOOKS = {
  natural:{name:'Natural', filter:'contrast(1.06) saturate(1.04)', grain:0},
  vivid:{name:'Vivid', filter:'contrast(1.15) saturate(1.12) brightness(1.02)', grain:0.04},
  cine:{name:'Cinematic', filter:'contrast(1.18) saturate(0.9) brightness(0.98)', tint:true, grain:0.08},
  mono:{name:'B&W', filter:'grayscale(1) contrast(1.25)', grain:0.1},
  copy:{name:'Copied', filter:'none', grain:0},   // until the copied look is matched (copyLook sets it)
};
let manual = false;   // Manual edit (manualRun below)
let look = 'vivid', hookText = '', showSafe = true, loopImg = null, holdText = false;
const bufA = document.createElement('canvas'), gA = bufA.getContext('2d');
const bufB = document.createElement('canvas'), gB = bufB.getContext('2d');
function fitBufs(){ [bufA,bufB].forEach(b=>{ if(b.width!==out.width||b.height!==out.height){ b.width=out.width; b.height=out.height; } }); }

// The beat pulse of a shot (bounce, Ken Burns): a small zoom and a soft light on its beats, never closer than 0.4 s (a fast
// song pulses on every other beat). Before, every beat gave a 4.5% zoom and a bright flash, 2-3 times a second on nearly
// every shot: the Reel looked like it was vibrating.
const PULSE_GAP = 0.4;
// the song's strong hits (its top third by strength): the beat bounce follows these, not every small beat underneath
// (a song with a busy background otherwise pulses the picture all the time, which reads as the video vibrating)
let strongFor = null, strongList = [];
function strongHit(t){
  if(strongFor !== hitsRaw){ strongFor = hitsRaw; const v = (hitsStr || []).slice().sort((a,b)=>a-b), cut = v[Math.floor(v.length*0.67)] ?? 0;
    strongList = (hitsRaw || []).filter((h, i) => (hitsStr[i] || 0) >= cut).sort((a,b)=>a-b); }
  if(!strongList.length) return true;
  let lo = 0, hi = strongList.length - 1; while(lo < hi){ const m = (lo + hi) >> 1; if(strongList[m] < t) lo = m + 1; else hi = m; }
  return Math.abs(strongList[lo] - t) < 0.08 || (lo > 0 && Math.abs(strongList[lo-1] - t) < 0.08);
}
function beatPulse(e, local){
  let s = 1, ex = 0, last = -Infinity;
  for(const bt of e.beatsIn){ if(bt > local) break; if(bt - last < PULSE_GAP || !strongHit(e.start + bt)) continue; last = bt;
    s *= 1 + 0.018*Math.exp(-(local-bt)/0.12); ex += 0.05*Math.exp(-(local-bt)/0.08); }
  return { s, ex };
}
// draw one shot with its keyframed properties into context g
function drawShot(g, e, local, o={}){
  const W=out.width, H=out.height, v=texOf(e, local), L=e.end-e.start;
  if(e.black){ g.save(); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.restore(); return; }   // the copied Reel's black end
  if(e.flick && flickPool.length){ g.save(); g.globalAlpha = o.alpha ?? 1; g.filter = LOOKS[look].filter; g.drawImage(v, 0, 0, W, H); g.restore(); return; }   // a flicker's still fills the frame
  if(!v || v.readyState<2) return;
  const K = e.kf || {};
  let scale = (kf(K.scale,local) ?? 1) * (o.scale||1) * (o.noFx ? 1 : emphAt(e.start + local));
  let x = (kf(K.x,local) ?? 0)*W + (o.dx||0), y = (o.dy||0), rot = (kf(K.rot,local) ?? 0) + (o.rot||0);
  const sh = kf(K.shake,local) || 0;
  if(sh){ x += Math.sin(local*38)*0.007*W*sh; y += Math.cos(local*29)*0.005*H*sh; rot += Math.sin(local*23)*0.45*sh; }   // a light shake (stronger read as the video vibrating)
  if(K.bounce && e.beatsIn) scale *= beatPulse(e, local).s;
  const ac = o.noFx ? null : accentAt(e, local);
  if(ac){ scale *= ac.s; if(ac.sh){ x += Math.sin(local*38)*0.01*W*ac.sh; y += Math.cos(local*29)*0.008*H*ac.sh; rot += Math.sin(local*23)*0.7*ac.sh; } }
  const am = uAt(e.ak, local);   // the AI director's camera keyframes
  if(am){ scale *= am.s; rot += am.r; x += am.x*W; y += am.y*H; }
  const u = uAt(e.uk, local), ux = u ? u.x*W : 0, uy = u ? u.y*H : 0;
  if(u){ scale *= u.s; rot += u.r; }
  const cs0 = csOf(e, local); let stab = null;
  if(cs0.stab > 0 && !o.noStab){ stab = stabAt(sources[e.src], srcPos(e, local)); scale *= 1 + 0.12*cs0.stab; }
  const G = csGeom(e, scale, local), c = G.c, dw = G.dw, dh = G.dh, [ccx, ccy] = csCam(e, local, c);
  if(stab){ x += stab[0]*dw*cs0.stab; y += stab[1]*dh*cs0.stab; }
  let px = W/2 - ccx*dw; px = panClamp(px, W, dw) + x;
  let py0 = H/2 - ccy*dh; py0 = panClamp(py0, H, dh);
  const py = py0 + y;
  const alpha = (o.alpha ?? 1) * (u ? Math.max(0, Math.min(1, u.o)) : 1);
  const paint = (gg, a, extra=1, ox=0, oy=0) => {
    gg.save(); gg.globalAlpha = a;
    if(ux || uy) gg.translate(ux, uy);   // the creator's move: after the turn, so a moved shot turns about its own middle
    if(rot || extra!==1){ gg.translate(W/2,H/2); gg.rotate(rot*Math.PI/180); gg.scale(extra,extra); gg.translate(-W/2,-H/2); }
    gg.filter = LOOKS[look].filter + csFilter(c); csDraw(gg, v, c, px+ox, py+oy, dw, dh); gg.restore(); };
  // a fitted picture: its canvas (blurred copy or a colour) and border, under the picture
  const canvasBg = (g, alpha) => { if(!c.fit) return;
    g.save(); g.globalAlpha = alpha;
    if(ux || uy) g.translate(ux, uy);
    if(c.bg === 'blur'){ const rb = Math.max(W/G.sw, H/G.sh)*1.12; g.filter = 'blur(' + Math.round(W*0.03) + 'px) brightness(0.62)'; csDraw(g, v, c, W/2 - G.sw*rb/2, H/2 - G.sh*rb/2, G.sw*rb, G.sh*rb); g.filter = 'none'; }
    else if(CANVAS_PATS.includes(c.bg)) canvasPat(g, W, H, c.bg, c.bgc);
    else { g.fillStyle = c.bgc; g.fillRect(-W, -H, 3*W, 3*H); }
    if(c.bd > 0){ const b = c.bd*0.04*W; if(rot){ g.translate(W/2,H/2); g.rotate(rot*Math.PI/180); g.translate(-W/2,-H/2); } g.fillStyle = c.bdc; g.fillRect(px-b, py-b, dw+2*b, dh+2*b); }
    g.restore(); };
  const rgb = (kf(K.rgb,local) || 0) + (o.rgb||0) + (ac ? ac.rgb : 0);
  if(rgb > 0.5 && !o.noFx){
    // chromatic aberration: red and blue channels pushed apart
    fitBufs(); gB.globalCompositeOperation='source-over'; gB.fillStyle='#000'; gB.fillRect(0,0,W,H);
    const chan = (col, ox) => { gA.globalCompositeOperation='source-over'; gA.clearRect(0,0,W,H); canvasBg(gA,1); paint(gA,1,1,ox,0);
      gA.globalCompositeOperation='multiply'; gA.fillStyle=col; gA.fillRect(0,0,W,H);
      gB.globalCompositeOperation='lighter'; gB.drawImage(bufA,0,0); };
    chan('#f00', -rgb); chan('#0f0', 0); chan('#00f', rgb);
    gB.globalCompositeOperation='source-over';
    g.save(); g.globalAlpha = alpha; g.drawImage(bufB,0,0); g.restore();
  } else { canvasBg(g, alpha); paint(g, alpha); }
  // zoom blur: faint bigger copies
  const zb = (kf(K.zblur,local) || 0) + (o.zblur||0);
  if(zb > 0.02 && !o.noFx) for(let k=1;k<=3;k++) paint(g, 0.22*zb*alpha, 1 + 0.045*k*zb);
  let expo = (kf(K.expo,local) || 0) + (ac ? ac.ex : 0);
  if(K.bounce && e.beatsIn && !o.noFx) expo += beatPulse(e, local).ex;   // a light pulse on the beats
  if(!o.noFx && e.sp && rateAt(e, local) >= 1.8) for(let k=1;k<=2;k++) paint(g, 0.16*alpha, 1 + 0.012*k);   // motion blur when fast
  if(expo > 0.01 && !o.noFx){ g.save(); g.globalCompositeOperation='lighter'; paint(g, Math.min(1,expo)*alpha); g.restore(); }
  const br = (kf(K.bright,local) ?? 1) * csFade(c, local, L);
  if(br < 1){ g.fillStyle=`rgba(0,0,0,${(1-br)*alpha})`; g.fillRect(0,0,W,H); }
}
// the shot's colour as a canvas filter (the shader's adj(); warmth as a sepia / hue nudge)
// the canvas patterns (the same as the GPU's pat()): the colour and a lighter one, sized to a 1080-wide frame
const CANVAS_PATS = ['grad','stripes','dots','grid','checker'];
function canvasPat(g, W, H, k, col){
  const [r, gg, b] = hexRgb(col), L = `rgb(${[r, gg, b].map(v => Math.round((v + (1 - v)*0.35)*255)).join(',')})`, z = W/1080;
  if(k === 'grad'){ const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, L); gr.addColorStop(1, `rgb(${[r, gg, b].map(v => Math.round(v*0.55*255)).join(',')})`); g.fillStyle = gr; g.fillRect(-W, -H, 3*W, 3*H); return; }
  g.fillStyle = L; g.fillRect(-W, -H, 3*W, 3*H); g.fillStyle = col;
  if(k === 'stripes'){ g.save(); g.beginPath(); for(let d = -H; d < W + H; d += 80*z){ g.moveTo(d + 40*z, 0); g.lineTo(d + 80*z, 0); g.lineTo(d + 80*z - H, H); g.lineTo(d + 40*z - H, H); } g.fill(); g.restore(); }
  else if(k === 'dots'){ g.fillRect(-W, -H, 3*W, 3*H); g.fillStyle = L; for(let y = 30*z; y < H + 60*z; y += 60*z) for(let x = 30*z; x < W + 60*z; x += 60*z){ g.beginPath(); g.arc(x, y, 14*z, 0, 7); g.fill(); } }
  else if(k === 'grid'){ g.fillRect(-W, -H, 3*W, 3*H); g.fillStyle = L; for(let x = 0; x < W; x += 64*z) g.fillRect(x, 0, 4*z, H); for(let y = 0; y < H; y += 64*z) g.fillRect(0, y, W, 4*z); }
  else for(let y = 0, j = 0; y < H; y += 72*z, j++) for(let x = 0, i = 0; x < W; x += 72*z, i++) if((i + j) % 2) g.fillRect(x, y, 72*z, 72*z);
}
function csFilter(c){ if(!c.bri && !c.con && !c.sat && !c.warm) return '';
  return ` brightness(${(1+c.bri*0.5).toFixed(3)}) contrast(${(1+c.con).toFixed(3)}) saturate(${(1+c.sat).toFixed(3)})` + (c.warm ? (c.warm > 0 ? ` sepia(${(c.warm*0.25).toFixed(3)})` : ` hue-rotate(${(c.warm*-12).toFixed(1)}deg)`) : ''); }
// the picture in its display rect: turned, then mirrored / flipped
function csDraw(g, v, c, x, y, w, h){
  if(!c.rot && !c.fh && !c.fv){ g.drawImage(v, x, y, w, h); return; }
  const odd = (c.rot/90)&1; g.save(); g.translate(x + w/2, y + h/2); g.scale(c.fh ? -1 : 1, c.fv ? -1 : 1); g.rotate(c.rot*Math.PI/180);
  const sw = odd ? h : w, sh = odd ? w : h; g.drawImage(v, -sw/2, -sh/2, sw, sh); g.restore();
}
// mosaic and magnifier on the 2D canvas (the shader does them in its own pass)
function lensPass2D(g, e){
  const c = csOf(e); if(!c.mz && !c.mg) return; const W = out.width, H = out.height, Z = lensOf(e); fitBufs();
  gA.globalCompositeOperation = 'source-over'; gA.clearRect(0,0,W,H); gA.drawImage(out, 0, 0);
  if(c.mz){ const [x,y,w,h] = Z.mz, tw = Math.max(1, Math.round(w/Z.mzc)), th = Math.max(1, Math.round(h/Z.mzc));
    gB.clearRect(0,0,W,H); gB.drawImage(bufA, x, y, w, h, 0, 0, tw, th); g.save(); g.imageSmoothingEnabled = false; g.drawImage(bufB, 0, 0, tw, th, x, y, w, h); g.restore();
    gA.clearRect(0,0,W,H); gA.drawImage(out, 0, 0); }
  if(c.mg){ const [cx,cy,R,z] = Z.mg; g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 2*Math.PI); g.clip(); g.drawImage(bufA, cx-R/z, cy-R/z, 2*R/z, 2*R/z, cx-R, cy-R, 2*R, 2*R); g.restore();
    g.save(); g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = Math.max(2, W*0.004); g.beginPath(); g.arc(cx, cy, R, 0, 2*Math.PI); g.stroke(); g.restore(); }
}

/* =============== OVERLAY TRACK: videos and photos on top of the Reel ===============
 * Each layer: a video or photo (lmedia) shown from t0 to t1, placed at x / y (its middle, 0..1 of the frame), s wide
 * (0..1 of the frame), turned r degrees, op opacity, cropped (crop l/t/r/b, 0..1 of the picture), mirrored / flipped,
 * masked (mask: none / circle / rect / line / mirror / star / heart / triangle / diamond / hexagon, with mk size, angle, feather, invert), faded in / out, and for a
 * video its own sound (vol). Drawn over the shot, under texts and captions, the same way in the preview and the export
 * (where each video layer has its own decoder). Saved with the Reel; Undo keeps them. Layouts place a layer in one tap. */
let lmedia = [], layers = [], lySeq = 0, lySel = -1;
const LY0 = { x:0.5, y:0.5, s:0.5, r:0, op:1, fh:false, fv:false, crop:{l:0,t:0,r:0,b:0}, mask:'none', mk:{w:0.8,h:0.8,a:0,f:0.12,th:0.5,inv:false,points:[[0.5,0.02],[0.92,0.25],[0.92,0.75],[0.5,0.98],[0.08,0.75],[0.08,0.25]]}, fin:0, fout:0, vol:0, rad:0 };
let lyBuf = null, lyG = null;
async function addLayerMedia(file){
  file = await showablePhoto(file).catch(() => { throw new Error('This photo cannot be read here.'); });
  const url = URL.createObjectURL(file), photo = /^image\//.test(file.type) || /\.(jpe?g|png|webp|hei[cf]|gif)$/i.test(file.name);
  if(photo && (file.type === 'image/gif' || /\.gif$/i.test(file.name)) && typeof ImageDecoder !== 'undefined'){   // an animated GIF: its frames, played in a loop
    try{ const dec = new ImageDecoder({ data: await file.arrayBuffer(), type: 'image/gif' }); await dec.tracks.ready; const n = Math.min(240, dec.tracks.selectedTrack.frameCount || 1), frames = [], times = []; let t = 0;
      for(let k = 0; k < n; k++){ const r = await dec.decode({ frameIndex: k }); frames.push(await createImageBitmap(r.image)); times.push(t); t += Math.max(0.02, (r.image.duration || 100000)/1e6); r.image.close(); }
      dec.close(); if(frames.length > 1) return { kind:'gif', file, url, frames, times, gdur: t, img: frames[0], w: frames[0].width, h: frames[0].height, dur: Infinity, name: file.name }; }catch(e){ console.info('GIF read as a picture:', e && e.message); } }
  if(photo){ const img = new Image(); img.src = url; await img.decode(); return { kind:'photo', file, url, img, w: img.naturalWidth, h: img.naturalHeight, dur: Infinity, name: file.name }; }
  const el = document.createElement('video'); el.muted = true; el.playsInline = true; el.preload = 'auto'; el.src = url;
  await new Promise((res, rej) => { el.onloadedmetadata = res; el.onerror = () => rej(new Error('This video cannot be opened.')); });
  return { kind:'video', file, url, el, w: el.videoWidth, h: el.videoHeight, dur: el.duration, name: file.name };
}
async function layerAdd(files){
  if(!edit.length){ notify('Make the Reel first, then add videos or photos on top.'); return; }
  for(const f of files){
    let M; try{ M = await addLayerMedia(f); }catch(err){ notify(String(err.message || err), 'err'); continue; }
    lmedia.push(M); const D = buf.duration, t0 = Math.min(pos, Math.max(0, D - 1)), len = M.kind === 'video' ? Math.min(M.dur, D - t0) : Math.min(3, D - t0);
    layers.push({ id: ++lySeq, m: lmedia.length - 1, t0, t1: t0 + Math.max(0.5, len), in: 0, ...JSON.parse(JSON.stringify(LY0)), x: 0.68, y: 0.3, s: 0.45 });
    lySel = layers.length - 1;
  }
  lyUI(); await prepLayers(pos); redrawFrame();
}
const lyOn = (L, t) => t >= L.t0 && t < L.t1;
const lyTime = (L, t) => L.in + (t - L.t0);
// the layer's picture, cropped, masked and faded, in its own canvas; then placed on the frame
const gifFrame = (M, t) => { const T = ((t % M.gdur) + M.gdur) % M.gdur; let k = 0; while(k + 1 < M.times.length && M.times[k + 1] <= T) k++; return M.frames[k]; };
/* ---- the finish (Shared/video-engine/src/finish.ts): layers that need no file ---- */
const FILLS = ['shade', 'bars', 'tint'];
const fillMedia = kind => ({ kind, name: { shade: 'End card (dark)', bars: 'Cinematic bars', tint: 'Colour flash on the beat' }[kind], w: 2, h: 2, dur: Infinity, file: null });
function fillLayer(g, L, M, t){
  const W = out.width, H = out.height, life = t - L.t0, left = L.t1 - t, clamp = v => Math.max(0, Math.min(1, v));
  const a = L.op * Math.min(L.fin > 0 ? Math.min(1, life/L.fin) : 1, L.fout > 0 ? Math.min(1, left/L.fout) : 1);
  g.save(); g.fillStyle = '#000';
  if(M.kind === 'shade'){ g.globalAlpha = clamp(a*(L.shade ?? 0.9)); g.fillRect(0, 0, W, H); }
  else if(M.kind === 'bars'){ const [y, h] = barsBand(W, H, L.ratio || 2.39); g.globalAlpha = clamp(a); g.fillRect(0, 0, W, Math.ceil(y)); g.fillRect(0, Math.floor(y + h), W, H); }
  else { const k = tintAt(L.pulses, t); if(k.a > 0){ g.globalAlpha = clamp(a*k.a*0.6); g.globalCompositeOperation = 'overlay'; g.fillStyle = k.c; g.fillRect(0, 0, W, H); } }
  g.restore();
}
function drawLayers(g, t){
  for(const L of layers){ if(!lyOn(L, t)) continue; const M = lmedia[L.m]; if(!M) continue;
    if(FILLS.includes(M.kind)){ fillLayer(g, L, M, t); continue; }   // the end card's black, cinematic bars, a colour flash
    const src = M.kind === 'photo' ? M.img : M.kind === 'gif' ? gifFrame(M, t - L.t0) : exporting ? L.fc : M.el;
    if(!src || (M.kind === 'video' && !exporting && M.el.readyState < 2)) continue;
    const W = out.width, H = out.height, c = L.crop, sw0 = src.videoWidth || src.naturalWidth || src.width, sh0 = src.videoHeight || src.naturalHeight || src.height;
    const sx = sw0*c.l, sy = sh0*c.t, sw = Math.max(2, sw0*(1 - c.l - c.r)), sh = Math.max(2, sh0*(1 - c.t - c.b));
    const P = popAt(L, t), B = bumpAt(L, t);   // a subject pop grows from small in the middle to its own size and place; a photo box pops in (boxes.ts)
    const dw = Math.max(2, Math.round(P.s*B.s*W)), dh = Math.max(2, Math.round(dw*sh/sw*(M.h && M.w ? (M.w/M.h)/(sw0/sh0) : 1)));
    if(!lyBuf){ lyBuf = document.createElement('canvas'); lyG = lyBuf.getContext('2d'); }
    if(lyBuf.width !== dw || lyBuf.height !== dh){ lyBuf.width = dw; lyBuf.height = dh; }
    const q = lyG; q.save(); q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, dw, dh); q.drawImage(src, sx, sy, sw, sh, 0, 0, dw, dh);
    if(L.key && L.key.on) chromaKey(q, dw, dh, L.key);
    if(L.mask !== 'none' || L.rad > 0){ layerMask(q, L, dw, dh); }
    q.restore();
    const life = t - L.t0, left = L.t1 - t, a = B.a * L.op * Math.min(L.fin > 0 ? Math.min(1, life/L.fin) : 1, L.fout > 0 ? Math.min(1, left/L.fout) : 1);
    const face = L.follow === 'face' ? facePosOnScreen(t) : null;
    const lx = face ? face.x + (L.followOffsetX || 0) : P.x, ly = face ? face.y + (L.followOffsetY || 0) : P.y;
    if(L.shade > 0){ g.save(); g.globalAlpha = Math.max(0, Math.min(1, a*L.shade)); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.restore(); }   // the Reel darker behind it
    // a matte: the layer is a window; the Reel shows only through it (matte) or only outside it (matte-inv), black elsewhere
    const matte = L.blend === 'matte' || L.blend === 'matte-inv';
    g.save(); g.globalAlpha = Math.max(0, Math.min(1, a)); g.globalCompositeOperation = matte ? (L.blend === 'matte' ? 'destination-in' : 'destination-out') : (L.blend || 'source-over'); g.translate(lx*W, ly*H); if(L.r) g.rotate(L.r*Math.PI/180); g.scale(L.fh ? -1 : 1, L.fv ? -1 : 1);
    g.drawImage(lyBuf, -dw/2, -dh/2);
    if(!exporting) L._box = [lx - dw/2/W, ly - dh/2/H, dw/W, dh/H];
    if(L.edge > 0){ const ew = Math.max(1, L.edge*W*B.s); g.strokeStyle = L.edgeC || '#FFFFFF'; g.lineWidth = ew; g.strokeRect(-dw/2 - ew/2, -dh/2 - ew/2, dw + ew, dh + ew); }   // a photo box's frame
    g.restore();
    if(matte){ g.save(); g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.restore(); }
    if(L === layers[lySel] && !exporting && !recording && !playing){   // the chosen layer: a thin frame (preview only)
      g.save(); g.translate(lx*W, ly*H); if(L.r) g.rotate(L.r*Math.PI/180); g.strokeStyle = 'rgba(176,92,255,0.95)'; g.lineWidth = Math.max(2, W*0.004); g.setLineDash([W*0.012, W*0.008]); g.strokeRect(-dw/2, -dh/2, dw, dh);
      g.setLineDash([]); g.fillStyle = '#fff'; g.beginPath(); g.arc(dw/2, dh/2, Math.max(6, W*0.014), 0, Math.PI*2); g.fill(); g.strokeStyle = 'rgba(176,92,255,0.95)'; g.stroke(); g.restore(); }   // its corner: drag to resize
  }
}
/* chroma key (green screen): pixels near the key colour become see-through, with a soft edge and the colour's spill
 * taken off the edges (a green rim turns neutral) */
function chromaKey(q, w, h, K){
  const im = q.getImageData(0, 0, w, h), d = im.data, [kr, kg, kb] = hexRgb(K.c).map(v => v*255), tol = 40 + (K.tol ?? 0.35)*180, soft = 40;
  const kmax = Math.max(kr, kg, kb), dom = kg === kmax ? 1 : kb === kmax ? 2 : 0;
  for(let i = 0; i < d.length; i += 4){
    const r = d[i], g = d[i+1], b = d[i+2], dist = Math.hypot(r - kr, g - kg, b - kb);
    if(dist < tol){ d[i+3] = 0; continue; }
    if(dist < tol + soft){ d[i+3] = Math.round(d[i+3]*(dist - tol)/soft);
      if(dom === 1 && g > Math.max(r, b)) d[i+1] = Math.max(r, b); else if(dom === 2 && b > Math.max(r, g)) d[i+2] = Math.max(r, g); }
  }
  q.putImageData(im, 0, 0);
}
// keep only the mask's shape (or cut it out, inverted); soft edges with a blur
/* the shape masks, as points around the layer's middle (-0.5..0.5 of the mask's size); the Android app has the same (StudioLayers.kt) */
const MASK_PTS = (() => { const P = {}, n = 48;
  P.triangle = [[0,-0.5],[0.5,0.5],[-0.5,0.5]]; P.diamond = [[0,-0.5],[0.5,0],[0,0.5],[-0.5,0]];
  P.hexagon = [...Array(6)].map((_, i) => [0.5*Math.cos(Math.PI/3*i), 0.5*Math.sin(Math.PI/3*i)]);
  P.star = [...Array(10)].map((_, i) => { const a = -Math.PI/2 + Math.PI/5*i, r = i % 2 ? 0.2 : 0.5; return [r*Math.cos(a), r*Math.sin(a)]; });
  P.heart = [...Array(n)].map((_, i) => { const t = 2*Math.PI*i/n; return [16*Math.pow(Math.sin(t), 3)/34, -(13*Math.cos(t) - 5*Math.cos(2*t) - 2*Math.cos(3*t) - Math.cos(4*t))/34 - 0.075]; });
  return P; })();
function layerMask(q, L, w, h){
  const k = L.mk, f = Math.max(0, k.f)*Math.min(w, h)*0.5;
  if(L.mask === 'luma'){
    const image = q.getImageData(0, 0, w, h), pixels = image.data;
    const threshold = Math.max(0, Math.min(1, k.th ?? 0.5)), softness = Math.max(0.015, Math.min(0.5, k.f ?? 0.12));
    const lo = Math.max(0, threshold - softness), hi = Math.min(1, threshold + softness);
    for(let i=0;i<pixels.length;i+=4){
      const lum = (0.2126*pixels[i] + 0.7152*pixels[i+1] + 0.0722*pixels[i+2])/255;
      const x = Math.max(0, Math.min(1, (lum - lo)/Math.max(0.0001, hi - lo)));
      let mask = x*x*(3 - 2*x);
      if(k.inv) mask = 1 - mask;
      pixels[i+3] = Math.round(pixels[i+3]*mask);
    }
    q.putImageData(image, 0, 0); return;
  }
  q.globalCompositeOperation = k.inv && L.mask !== 'none' ? 'destination-out' : 'destination-in';
  q.filter = f > 0.5 ? 'blur(' + f.toFixed(1) + 'px)' : 'none'; q.fillStyle = '#000'; q.beginPath();
  const cx = w/2, cy = h/2;
  if(L.mask === 'circle') q.ellipse(cx, cy, Math.max(1, k.w*w/2 - f), Math.max(1, k.h*h/2 - f), k.a*Math.PI/180, 0, 2*Math.PI);
  else if(L.mask === 'radial'){
    const gradient = q.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, Math.min(k.w*w, k.h*h)/2));
    if(k.inv){ gradient.addColorStop(0, 'rgba(0,0,0,0)'); gradient.addColorStop(1, '#000'); }
    else { gradient.addColorStop(0, '#000'); gradient.addColorStop(1, 'rgba(0,0,0,0)'); }
    q.fillStyle = gradient; q.ellipse(cx, cy, Math.max(1,k.w*w/2), Math.max(1,k.h*h/2), k.a*Math.PI/180, 0, 2*Math.PI);
  }
  else if(L.mask === 'rect'){ q.translate(cx, cy); q.rotate(k.a*Math.PI/180); const rw = k.w*w - 2*f, rh = k.h*h - 2*f; if(q.roundRect) q.roundRect(-rw/2, -rh/2, rw, rh, L.rad*Math.min(rw, rh)/2); else q.rect(-rw/2, -rh/2, rw, rh); }
  else if(L.mask === 'polygon'){ q.translate(cx, cy); q.rotate(k.a*Math.PI/180); const pts = Array.isArray(k.points) && k.points.length >= 3 ? k.points : [[0.5,0.02],[0.92,0.25],[0.92,0.75],[0.5,0.98],[0.08,0.75],[0.08,0.25]]; pts.forEach((p,i)=>{ const px=(p[0]-0.5)*k.w*w, py=(p[1]-0.5)*k.h*h; if(i===0) q.moveTo(px,py); else q.lineTo(px,py); }); q.closePath(); }
  else if(MASK_PTS[L.mask]){ q.translate(cx, cy); q.rotate(k.a*Math.PI/180); MASK_PTS[L.mask].forEach((p, i) => { const px = p[0]*k.w*w, py = p[1]*k.h*h; if(i) q.lineTo(px, py); else q.moveTo(px, py); }); q.closePath(); }
  else if(L.mask === 'line'){ q.translate(cx, cy); q.rotate(k.a*Math.PI/180); const R = Math.hypot(w, h); q.rect(-R, -R, 2*R, R + (k.h - 0.5)*h); }
  else if(L.mask === 'mirror'){ q.translate(cx, cy); q.rotate(k.a*Math.PI/180); const R = Math.hypot(w, h), bh = k.h*h; q.rect(-R, -bh/2, 2*R, bh); }
  else { const r = L.rad*Math.min(w, h)/2; if(q.roundRect) q.roundRect(0, 0, w, h, r); else q.rect(0, 0, w, h); }   // rounded corners only
  q.fill(); q.filter = 'none';
}
// video layers follow the playhead: paused (seek and wait) or playing (kept in step)
async function prepLayers(t){
  const waits = [];
  for(const L of layers){ const M = lmedia[L.m]; if(!M || M.kind !== 'video') continue;
    if(!lyOn(L, t)){ M.el.pause(); continue; }
    M.el.pause(); const want = Math.min(M.dur - 0.05, lyTime(L, t));
    if(Math.abs(M.el.currentTime - want) > 0.04){ M.el.currentTime = want; waits.push(waitEv(M.el, 'seeked', 3000).catch(()=>{})); } }
  await Promise.all(waits);
}
function syncLayers(t){
  for(const L of layers){ const M = lmedia[L.m]; if(!M || M.kind !== 'video') continue;
    if(!lyOn(L, t)){ if(!M.el.paused) M.el.pause(); continue; }
    const want = lyTime(L, t); if(want >= M.dur - 0.05){ if(!M.el.paused) M.el.pause(); continue; }
    if(Math.abs(M.el.currentTime - want) > 0.25) M.el.currentTime = want;
    if(M.el.paused) M.el.play().catch(()=>{}); }
}
const stopLayers = () => lmedia.forEach(M => M.el && M.el.pause());
// layouts: one tap places the chosen layer
const LAYOUTS = { tl:{x:0.27,y:0.2,s:0.42}, tr:{x:0.73,y:0.2,s:0.42}, bl:{x:0.27,y:0.78,s:0.42}, br:{x:0.73,y:0.78,s:0.42}, top:'top', bottom:'bottom', left:'left', right:'right', full:'full' };
function layoutLayer(L, k){
  const M = lmedia[L.m], W = out.width, H = out.height, ar = M ? M.w/M.h : 1; L.r = 0;
  const P = LAYOUTS[k]; if(typeof P === 'object'){ Object.assign(L, P); L.crop = {l:0,t:0,r:0,b:0}; return; }
  // a half or the whole frame: cropped to fill it exactly
  const box = k === 'full' ? [0.5, 0.5, 1, 1] : k === 'top' ? [0.5, 0.25, 1, 0.5] : k === 'bottom' ? [0.5, 0.75, 1, 0.5] : k === 'left' ? [0.25, 0.5, 0.5, 1] : [0.75, 0.5, 0.5, 1];
  const want = box[2]*W/(box[3]*H);   // the box's own shape
  L.crop = {l:0,t:0,r:0,b:0}; if(ar > want){ const cut = (1 - want/ar)/2; L.crop.l = L.crop.r = cut; } else { const cut = (1 - ar/want)/2; L.crop.t = L.crop.b = cut; }
  L.x = box[0]; L.y = box[1]; L.s = box[2];
}
function lyUI(){
  const box = $('lylist'); if(!box) return; box.innerHTML = '';
  layers.forEach((L, i) => { const M = lmedia[L.m], b = document.createElement('button'); b.type = 'button'; b.className = 'lyitem'; b.setAttribute('aria-pressed', String(i === lySel));
    b.innerHTML = '<span class="ln"></span><span class="lt"></span>'; b.querySelector('.ln').textContent = (M ? (M.kind === 'photo' ? '🖼 ' : '🎬 ') + M.name.replace(/\.[^.]+$/, '') : 'Missing file');
    b.querySelector('.lt').textContent = fmt(L.t0).replace(/\.\d+$/, '') + '–' + fmt(L.t1).replace(/\.\d+$/, '');
    b.addEventListener('click', () => { lySel = i; lyUI(); pos = Math.max(pos, L.t0); if(!lyOn(L, pos)) pos = L.t0 + 0.05; prepare(segAt(pos), pos).then(() => prepLayers(pos)).then(redrawFrame); });
    box.appendChild(b); });
  const L = layers[lySel], ed = $('lyedit'); ed.hidden = !L; if(!L) return;
  if(!L.key) L.key = { on: false, c: '#00FF00', tol: 0.35 }; if(!L.blend) L.blend = 'source-over';
  const M = lmedia[L.m];
  for(const el of ed.querySelectorAll('[data-ly]')){ const k = el.dataset.ly, v = k.includes('.') ? L[k.split('.')[0]][k.split('.')[1]] : L[k];
    if(el.type === 'checkbox') el.checked = !!v; else el.value = v; const o = el.parentElement.querySelector('output'); if(o) o.textContent = lyFmt(k, +v); }
  [...$('lymask').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.m === L.mask)));
  $('lymaskopts').hidden = L.mask === 'none'; $('lylumarow').hidden = L.mask !== 'luma'; $('lyvolrow').hidden = !M || M.kind !== 'video';
  // (when it shows: moved or stretched on the timeline's Photo track)
}
const lyFmt = (k, v) => /^(x|y|s|op|crop|mk\.(w|h|f|th)|vol)/.test(k) ? Math.round(v*100) + '%' : /^(r|mk\.a)$/.test(k) ? Math.round(v) + '°' : /^(fin|fout|rad)$/.test(k) ? (k === 'rad' ? Math.round(v*100) + '%' : v.toFixed(1) + ' s') : String(v);
function lySelect(i){
  if(!Number.isInteger(i) || !layers[i]) return false;
  lySel = i; lyUI(); pos = Math.max(pos, layers[i].t0);
  if(!lyOn(layers[i], pos)) pos = layers[i].t0 + 0.05;
  return prepare(segAt(pos), pos).then(() => prepLayers(pos)).then(redrawFrame).then(() => true);
}
function lyDelete(){
  if(!layers[lySel]) return false;
  if(layers[lySel].pop === 'auto') popOff = true;   // Shubix's own pop, deleted: not given again for this Reel
  const gone = layers[lySel];
  if(gone.brand === 'auto'){   // My brand's logo or end card, deleted: not given again for this Reel (the whole end card goes)
    if(gone.role === 'mark') brandOff.mark = true;
    else { brandOff.end = true; layers = layers.filter(L => L === gone || !(L.brand === 'auto' && L.role === 'end')); overlays = overlays.filter(o => o.brand !== 'auto'); renderOvList(); lySel = layers.indexOf(gone); }
  }
  layers.splice(lySel, 1); lySel = Math.min(lySel, layers.length - 1); clipMixKey = ''; lyUI(); redrawFrame(); return true;
}
function lySet(k, v){ const L = layers[lySel]; if(!L) return;
  if(k.includes('.')){ const [a, b] = k.split('.'); L[a] = { ...L[a], [b]: v }; } else L[k] = v;
  if(k === 'vol') clipMixKey = '';
  if(!playing) redrawFrame(); }
$('lyadd').addEventListener('click', () => $('lyfile').click(), SIG);
$('lyfile').addEventListener('change', e => { const f = [...e.target.files]; e.target.value = ''; if(f.length) layerAdd(f); }, SIG);
// AI pictures (B-roll, lib/broll/client.ts): a few words → a picture made at the Reel's shape, on the whole frame at the
// playhead for 3 s, fading in and out
function picturesPaint(){
  if(!aiPicture) return;
  $('brbox').hidden = false;
  $('brstyle').innerHTML = aiPicture.styles.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
  if(aiPicture.styles.some(s => s.id === 'photo')) $('brstyle').value = 'photo';
  $('brhdwrap').hidden = !aiPicture.hd; $('brollrow').hidden = false;
}
picturesPaint();
async function brollAdd(prompt, style, hd){
  if(!aiPicture) throw new Error('AI pictures are not available here.');
  if(!edit.length){ notify('Make the Reel first, then add AI pictures.'); return null; }
  prompt = String(prompt || '').trim(); if(prompt.length < 3){ notify('Describe the picture in a few words.', 'err'); return null; }
  tasks.start('broll', 'ai', 'AI picture', '"' + prompt.slice(0, 40) + (prompt.length > 40 ? '…' : '') + '"');
  try{
    const r = await aiPicture.make(prompt, { style: style || 'photo', aspect, hd: !!hd });
    const before = layers.length;
    await layerAdd([r.file]);
    if(layers.length <= before) throw new Error('The picture could not be added.');
    const L = layers[layers.length - 1]; L.x = 0.5; L.y = 0.5; L.s = 1; L.fin = 0.25; L.fout = 0.25;
    lyUI(); await prepLayers(pos); redrawFrame(); saveNow();
    tasks.done('broll', 'Picture added at ' + fmt(L.t0).replace(/\.\d+$/, '') + (r.charged ? ' · ' + r.charged + ' credit' + (r.charged > 1 ? 's' : '') : ''));
    return { id: L.id, t0: L.t0, t1: L.t1 };
  }catch(err){ tasks.fail('broll', (err && err.message) || 'The picture could not be made. Please try again.'); return null; }
}
/* ---- Subject pop (Shared/video-engine/src/pop.ts): the subject of a shot (a car, a bike, a person, a sign) cut out of
 * the shot's first frame by the subject model on the phone, small in the middle while the shot before plays on darker
 * behind it, growing slowly to its own size and place; then the cut to its shot. The edit offers one by itself (autoFinish)
 * when a shot has a whole, clear subject; Pop out makes one on demand (the best shot, or a better one again). Deleting
 * Shubix's own pop is kept: it is not offered again for this Reel. ---- */
let popBusy = false, popOff = false, popKey = '';
// one frame of a shot's clip at the shot's start: side x side RGBA for the model, or the whole frame (up to 1440 px)
async function popFrames(e, sides, local = 0){
  const s = sources[e.src], mb = await loadMediabunny(), input = new mb.Input({ source: new mb.BlobSource(decFile(s)), formats: mb.ALL_FORMATS });
  try{
    const track = await input.getPrimaryVideoTrack(), first = await track.getFirstTimestamp(), at = first + Math.max(0, Math.min(s.dur - 0.05, srcPos(e, local)));
    const outs = [];
    for(const side of sides){
      const sc = Math.min(1, 1440/Math.max(s.w, s.h)), w = side || Math.max(2, Math.round(s.w*sc/2)*2), h = side || Math.max(2, Math.round(s.h*sc/2)*2);
      const sink = new mb.CanvasSink(track, { width: w, height: h, fit: 'fill', poolSize: 1 }), wc = await sink.getCanvas(at);
      if(!wc) { outs.push(null); continue; }
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: !!side }); g.drawImage(wc.canvas, 0, 0, w, h);
      outs.push(side ? g.getImageData(0, 0, w, h).data : c);
    }
    return outs;
  } finally { try{ input.dispose(); }catch(err){} }
}
const isPop = L => !!(L && L.pop);
/* ---- Photo boxes (Shared/video-engine/src/boxes.ts): over the long shots, five tall boxes pop in one after another on
 * the beat, each a picture from the Reel's other clips in a white frame; they go together before the cut. Asked in
 * words ("photo boxes", "5 boxes on it") or /effect; Android: engine/brain/core.ts photoBoxes, the same. ---- */
const isBox = L => !!(L && L.boxes);
let boxBusy = false;
async function photoBoxes(from = 1, by = 'mine', at = null){   // at: a copied Reel's box moments (where and how many)
  if(!edit.length || kind === 'talk' || boxBusy) return null;
  const gen = editGen, where = at && at.length ? boxShotsAt(edit, at, period, from) : boxShots(edit, period, 3, from).map(i => ({ i, n: 5 }));
  const shots = where.map(w => w.i), many = new Map(where.map(w => [w.i, w.n]));
  if(!shots.length) return { shots: [] };
  boxBusy = true;
  try{
    const made = [], pics = new Map();
    for(const i of shots){
      const srcs = boxSources(edit, i, many.get(i)), plan = boxLayers(edit[i], period, many.get(i));
      for(let k = 0; k < plan.length; k++){
        const q = srcs[k]; if(!q) continue;
        const key = q.shot + ':' + q.local.toFixed(2);
        let M = pics.get(key);
        if(!M){
          let frame; try{ [frame] = await popFrames(edit[q.shot], [0], q.local); }catch(err){ frame = null; }
          if(!frame || editGen !== gen) continue;
          const c = boxCrop(frame.width, frame.height, BOX_ASPECT), cut = document.createElement('canvas');
          cut.width = Math.max(2, Math.round(frame.width*(1 - c.l - c.r))); cut.height = Math.max(2, Math.round(frame.height*(1 - c.t - c.b)));
          const s = Math.min(1, 720/cut.height); const fin = document.createElement('canvas'); fin.width = Math.max(2, Math.round(cut.width*s)); fin.height = Math.max(2, Math.round(cut.height*s));
          fin.getContext('2d').drawImage(frame, frame.width*c.l, frame.height*c.t, cut.width, cut.height, 0, 0, fin.width, fin.height);
          const blob = await new Promise(r => fin.toBlob(r, 'image/jpeg', 0.9)); if(!blob || editGen !== gen) continue;
          M = await addLayerMedia(new File([blob], 'Photo box ' + (q.shot + 1) + '.jpg', { type: 'image/jpeg' })); lmedia.push(M); M.at = lmedia.length - 1; pics.set(key, M);
        }
        made.push({ id: 0, m: M.at, in: 0, ...JSON.parse(JSON.stringify(LY0)), ...plan[k], boxes: by });
      }
    }
    if(editGen !== gen || !made.length) return null;
    layers = layers.filter(L => !isBox(L)).concat(made.map(L => ({ ...L, id: ++lySeq })));   // a new set replaces the last
    lyUI(); await prepLayers(pos); redrawFrame(); saveNow();
    rlog('boxes', 'Photo boxes · shots ' + shots.map(i => i + 1).join(', ') + ' · ' + made.length + ' boxes', { shots, boxes: made.length });
    return { shots };
  }catch(err){ console.warn('photo boxes', err); return null; }
  finally{ boxBusy = false; }
}
async function subjectPop(auto = false){
  if(!subjectMask){ if(!auto) notify('Pop out needs the subject tools, which this browser cannot run.', 'err'); return null; }
  if(!edit.length || kind === 'talk' || popBusy){ if(!auto && !edit.length) notify('Make the Reel first, then Pop out.'); return null; }
  const gen = editGen, shots = popShots(edit, period, auto ? 3 : 5);
  if(!shots.length){ if(!auto) notify('This Reel has no shot long enough for a pop. A longer song part or longer clips help.'); return null; }
  popBusy = true; if(!auto) tasks.start('pop', 'clips', 'Pop out', 'Finding the subject…');
  try{
    let best = null; const tried = []; root.__lastPop = { auto, tried };   // what was looked at (the studio's tests read it)
    for(const i of shots){
      if(editGen !== gen) break;   // the Reel was made again meanwhile: its shots are not these
      const e = edit[i]; if(!e) continue; const c0 = csOf(e, 0); if(c0.rot || c0.fh || c0.fv || e.flick || e.black || crossesScene(sources[e.src], srcPos(e, 0) - 0.05, srcPos(e, 0) + 0.6)) continue;   // a turned or mirrored picture, or a scene change at the shot's start: its cut-out would not line up
      let px; try{ [px] = await popFrames(e, [POP_SIDE]); }catch(err){ tried.push({ shot: i, error: String(err && err.message || err) }); continue; }
      if(!px || editGen !== gen){ tried.push({ shot: i, none: !px, newEdit: editGen !== gen }); continue; }
      const mask = await subjectMask(new Uint8ClampedArray(px)), f = popScore(mask, px); tried.push({ shot: i, score: f.score, cover: f.cover });
      if(f.score < (auto ? 0.45 : 0.2) || (best && f.score <= best.f.score)) continue;
      // the picture a moment later must be the same one (a cut inside the clip there would show something else)
      let later = null; try{ [later] = await popFrames(e, [POP_SIDE], Math.min(0.3, (e.end - e.start)/3)); }catch(err){ later = null; }
      if(!later || !popSteady(px, later)){ tried[tried.length - 1].unsteady = true; continue; }
      best = { i, f, mask };
      if(f.score >= 0.7) break;   // clear enough: no need to look further
    }
    if(editGen !== gen) return null;   // a new edit meanwhile: its own pop comes with it
    if(!best || best.f.score < (auto ? 0.45 : 0.2)){ if(!auto) tasks.fail('pop', 'No shot has one clear subject (a car, a person, a sign) whole in its picture.'); return null; }
    // the cut-out: the whole frame, the subject's alpha from the mask (smoothly enlarged), cropped to it with a little room
    const e = edit[best.i], [frame] = await popFrames(e, [0]); if(!frame || editGen !== gen) return null;
    const W = frame.width, H = frame.height, a = popAlpha(best.mask), am = document.createElement('canvas'); am.width = am.height = POP_SIDE;
    const id = new ImageData(POP_SIDE, POP_SIDE); for(let k = 0; k < a.length; k++){ id.data[k*4 + 3] = a[k]; } am.getContext('2d').putImageData(id, 0, 0);
    const g = frame.getContext('2d'); g.globalCompositeOperation = 'destination-in'; g.imageSmoothingQuality = 'high'; g.drawImage(am, 0, 0, W, H); g.globalCompositeOperation = 'source-over';
    const b = best.f.box, m = 0.015, x0 = Math.max(0, b[0] - m), y0 = Math.max(0, b[1] - m), x1 = Math.min(1, b[2] + m), y1 = Math.min(1, b[3] + m);
    const cut = document.createElement('canvas'); cut.width = Math.max(2, Math.round((x1 - x0)*W)); cut.height = Math.max(2, Math.round((y1 - y0)*H));
    cut.getContext('2d').drawImage(frame, x0*W, y0*H, cut.width, cut.height, 0, 0, cut.width, cut.height);
    const blob = await new Promise(r => cut.toBlob(r, 'image/png')); if(!blob || editGen !== gen) return null;
    const file = new File([blob], 'Subject pop.png', { type: 'image/png' }), M = await addLayerMedia(file);
    layers = layers.filter(L => !isPop(L));   // one pop at a time: a new one replaces the last
    lmedia.push(M);
    const win = popWindow(edit, best.i, period), P = popLayer([x0, y0, x1, y1], layerOf(e, 0, { noFx: true }).rect, { w: out.width, h: out.height }, win);
    layers.push({ id: ++lySeq, m: lmedia.length - 1, in: 0, ...JSON.parse(JSON.stringify(LY0)), ...P, pop: auto ? 'auto' : 'mine' });
    e.tr = 'hard';   // the cut from the pop to its shot is a plain cut: the subject is already where the shot shows it
    if(!auto) lySel = layers.length - 1;
    popKey = String(gen); lyUI(); await prepLayers(pos); redrawFrame(); saveNow();
    if(!auto) tasks.done('pop', 'The subject of shot ' + (best.i + 1) + ' pops out at ' + fmt(win.t0).replace(/\.\d+$/, ''));
    rlog('pop', 'Subject pop · shot ' + (best.i + 1) + ' · score ' + best.f.score, { shot: best.i, score: best.f.score, cover: best.f.cover, t0: win.t0, t1: win.t1, auto });
    return { shot: best.i, t0: win.t0, t1: win.t1, score: best.f.score };
  }catch(err){ console.warn('subject pop', err); if(!auto) tasks.fail('pop', 'The subject could not be cut out. Please try again.'); return null; }
  finally{ popBusy = false; }
}
/* ---- My brand: the creator's @handle and logo, kept in this browser. Shubix puts the logo small in a corner all through
 * and ends the Reel on an end card (dark, the logo, the @handle, Follow for more), as creators do (finish.ts). Made again
 * with every new edit; deleting one is kept for this Reel. ---- */
const BRAND_KEY = 'shubix.brand';
let brand = (() => { try{ return JSON.parse(localStorage.getItem(BRAND_KEY) || 'null'); }catch(e){ return null; } })(), brandOff = { mark: false, end: false }, brandLogo = null, brandBusy = 0;
async function logoMedia(){
  if(!brand || !brand.logo) return null;
  if(brandLogo && brandLogo.key === brand.logo.length + ':' + brand.logo.slice(-40)) return brandLogo.M;
  const blob = await (await fetch(brand.logo)).blob(), M = await addLayerMedia(new File([blob], 'My logo.png', { type: blob.type || 'image/png' }));
  brandLogo = { key: brand.logo.length + ':' + brand.logo.slice(-40), M }; return M;
}
const mediaIndex = M => { let i = lmedia.indexOf(M); if(i < 0){ lmedia.push(M); i = lmedia.length - 1; } return i; };
async function brandFinish(){
  if(!edit.length || mode === 'copy' || keepSaved) return;
  const gen = editGen, run = ++brandBusy, D = reelLen(); if(!D) return;
  const B = brand, h = B ? handleOf(B.handle) : '', end = B && B.end && !brandOff.end && (h || B.logo) ? endCardTime(D, (beats || []).map(b => b - edit[0].start)) : null;
  const M = B && B.logo && ((B.mark && !brandOff.mark) || end) ? await logoMedia().catch(() => null) : null;
  if(editGen !== gen || run !== brandBusy) return;
  layers = layers.filter(L => L.brand !== 'auto'); overlays = overlays.filter(o => o.brand !== 'auto');
  // the logo through the Reel (until the end card)
  if(M && B.mark && !brandOff.mark) layers.push({ id: ++lySeq, m: mediaIndex(M), in: 0, ...JSON.parse(JSON.stringify(LY0)), t0: 0, t1: end ? end.t0 : D, x: MARK.x, y: MARK.y, s: MARK.s, op: MARK.op, brand: 'auto', role: 'mark' });
  if(end){
    // the end card: the Reel goes dark (0.35 s), the logo settles in, the @handle and Follow for more come in under it
    layers.push({ id: ++lySeq, m: mediaIndex(fillMedia('shade')), in: 0, ...JSON.parse(JSON.stringify(LY0)), t0: end.t0, t1: end.t1, shade: 0.9, fin: 0.35, brand: 'auto', role: 'end' });
    if(M) layers.push({ id: ++lySeq, m: mediaIndex(M), in: 0, ...JSON.parse(JSON.stringify(LY0)), t0: end.t0 + 0.15, t1: end.t1, x: END_LOGO.x, y: END_LOGO.y, s: END_LOGO.s, grow: { ...END_LOGO.grow }, fin: 0.35, brand: 'auto', role: 'end' });
    const n = addTemplate(M ? 'endcard' : 'endtext', [h, h ? 'Follow for more' : ''], end.t0, end.t1 - end.t0, false);
    overlays.slice(-n).forEach(o => { o.brand = 'auto'; });
    ovSel = -1;
  }
  lyUI(); renderOvList(); await prepLayers(pos); redrawFrame();
}
function brandSave(next){
  brand = next && (next.handle || next.logo) ? { handle: String(next.handle || '').slice(0, 40), logo: next.logo || null, mark: next.mark !== false, end: next.end !== false } : null;
  try{ if(brand) localStorage.setItem(BRAND_KEY, JSON.stringify(brand)); else localStorage.removeItem(BRAND_KEY); }catch(e){ notify('Your brand could not be kept in this browser (storage full).', 'err'); }
  brandOff = { mark: false, end: false }; brandUI(); return brandFinish();
}
function brandUI(){
  const b = brand || { handle: '', logo: null, mark: true, end: true };
  if($('brhandle') && document.activeElement !== $('brhandle')) $('brhandle').value = b.handle || '';
  if($('brmark')) $('brmark').checked = b.mark !== false; if($('brend')) $('brend').checked = b.end !== false;
  if($('brlogo')){ $('brlogo').hidden = !b.logo; if(b.logo) $('brlogo').src = b.logo; }
  if($('brlogodel')) $('brlogodel').hidden = !b.logo;
}
// a logo picked: kept as a PNG of at most 512 px on its long side (transparent stays transparent)
async function brandLogoPick(f){
  if(!f) return;
  try{
    const img = new Image(), url = URL.createObjectURL(f); img.src = url; await img.decode();
    const k = Math.min(1, 512/Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(2, Math.round(img.naturalWidth*k)); c.height = Math.max(2, Math.round(img.naturalHeight*k));
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url);
    await brandSave({ ...(brand || { mark: true, end: true }), handle: (brand && brand.handle) || $('brhandle').value, logo: c.toDataURL('image/png') });
  }catch(err){ notify('This picture cannot be used as a logo. A PNG or JPG works.', 'err'); }
}
$('brhandle').addEventListener('change', () => brandSave({ ...(brand || { mark: true, end: true }), handle: $('brhandle').value }), SIG);
$('brmark').addEventListener('change', () => brandSave({ ...(brand || { end: true }), handle: (brand && brand.handle) || $('brhandle').value, mark: $('brmark').checked }), SIG);
$('brend').addEventListener('change', () => brandSave({ ...(brand || { mark: true }), handle: (brand && brand.handle) || $('brhandle').value, end: $('brend').checked }), SIG);
$('brlogobtn').addEventListener('click', () => $('brlogofile').click(), SIG);
$('brlogofile').addEventListener('change', e => { brandLogoPick(e.target.files && e.target.files[0]); e.target.value = ''; }, SIG);
$('brlogodel').addEventListener('click', () => brandSave({ ...brand, logo: null }), SIG);
brandUI();

/* ---- Cinematic bars, a colour flash on the beat, black and white until the drop (finish.ts): one tap each ---- */
function finishOn(what){ return what === 'bw' ? edit.some(e => e.bw) : layers.some(L => L.finish === what); }
function finishSet(what, on){
  if(!edit.length){ notify('Make the Reel first.'); return false; }
  const D = reelLen(), t0 = edit[0].start;
  if(what === 'bw'){
    for(const e of edit) if(e.bw){ e.cs = { ...(e.cs || {}), sat: 0 }; delete e.bw; }
    if(on){ const drop = (cuts || []).filter((c, k) => cutType[k] === 'drop').map(c => c - t0).filter(c => c > 0.5)[0] ?? null, idx = bwShots(edit, drop);
      if(!idx.length){ notify('This song part has no drop after its opening: black and white until the drop needs one.'); return false; }
      for(const i of idx){ edit[i].cs = { ...(edit[i].cs || {}), sat: -1 }; edit[i].bw = true; } }
  } else {
    layers = layers.filter(L => L.finish !== what);
    if(on){
      const L = { id: ++lySeq, m: mediaIndex(fillMedia(what)), in: 0, ...JSON.parse(JSON.stringify(LY0)), t0: 0, t1: D, finish: what };
      if(what === 'bars') L.ratio = 2.39;
      else { strongHit(0); const endAt = (layers.find(x => x.brand === 'auto' && x.role === 'end') || { t0: D }).t0; L.pulses = tintPulses(strongList.map(h => h - t0), 0.3, endAt); if(!L.pulses.length){ notify('This song part has no strong beats to flash on.'); return false; } }
      layers.unshift(L); if(lySel >= 0) lySel++;   // under the other layers: My brand's logo and the end card show over the bars
    }
  }
  lyUI(); redrawFrame(); saveNow(); return true;
}
for(const [id, what] of [['fxbars', 'bars'], ['fxtint', 'tint'], ['fxbw', 'bw']]) $(id).addEventListener('change', e => { if(!finishSet(what, e.target.checked)) e.target.checked = finishOn(what); }, SIG);
function finishUI(){ for(const [id, what] of [['fxbars', 'bars'], ['fxtint', 'tint'], ['fxbw', 'bw']]) if($(id)) $(id).checked = finishOn(what); }
// A Talking Reel's B-roll: what is said (its captions) in sentences; Shubix AI picks the moments a picture helps and
// writes each picture (/api/studio/broll/plan), each is made (aiPicture) and laid over the speaker for up to 3 s with a
// fade, as an editor cuts away to what is talked about. One tap; credits for the plan and each picture.
// when a B-roll picture's word is said in its sentence (the caption words' own times); the sentence's start when the
// word is not found. Lower case, without punctuation, a word that starts with it counts ("ghante" in "ghanton").
function brollWordAt(word, s){
  const key = String(word || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if(!key || !capWords) return s.start;
  const w = capWords.find(x => x.start >= s.start - 0.05 && x.start <= s.end && String(x.text || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').startsWith(key.slice(0, Math.max(3, key.length - 2))));
  return w ? Math.max(s.start, w.start - 0.1) : s.start;
}
async function brollAuto(){
  if(!aiPicture){ notify('AI pictures are not available here.', 'err'); return; }
  if(kind !== 'talk' || !talk){ notify('Pictures for what you say are for Talking Reels.'); return; }
  if(!capWords || !capWords.length){ if(!capsOn) await setCaptions(true); if(!capWords || !capWords.length){ notify('The words could not be heard yet: captions first, then the pictures.', 'err'); return; } }
  const segs = dubSegments(capWords).filter(s => s.end - s.start >= 1), n = Math.min(4, Math.max(1, Math.round(reelLen()/15)));
  if(segs.length < 2){ notify('This talk is too short for pictures.'); return; }
  tasks.start('brollauto', 'ai', 'Pictures for what you say', 'Choosing the moments…');
  try{
    const r = await apiFetch('/api/studio/broll/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ lines: segs.slice(0, 80).map(s => ({ i: s.i, text: s.text.slice(0, 200) })), count: n }), signal: ac.signal });
    const j = await r.json().catch(() => ({}));
    if(!r.ok) throw new Error((j.error && j.error.message) || ('The moments could not be chosen (' + r.status + ').'));
    const picks = (j.picks || []).slice(0, n); let done = 0, free = 0; const used = [];
    if(!picks.length) throw new Error('Shubix AI found no moment where a picture helps. Try again, or add one by hand (Layers).');
    for(const [k, p] of picks.entries()){
      const s = segs.find(x => x.i === p.i); if(!s) continue;
      tasks.update('brollauto', 0.1 + 0.85*k/picks.length, 'Finding picture ' + (k + 1) + ' of ' + picks.length + '…');
      // a free stock photo first (Pexels, Pixabay, Unsplash), an AI picture only when none fits
      const st = p.search && aiPicture.stock ? await aiPicture.stock(p.search, { aspect, skip: used }) : null;
      if(st) { used.push(st.id); free++; }
      const made = st || await aiPicture.make(p.prompt, { style: p.style || 'photo', aspect, hd: false });
      // in the moment its word is said ("ghante": a clock), else from the sentence's start
      const at = brollWordAt(p.word, s), before = layers.length; pos = Math.max(0, at); await layerAdd([made.file]);
      if(layers.length <= before) continue;
      const L = layers[layers.length - 1]; Object.assign(L, { x: 0.5, y: 0.5, s: 1, fin: 0.2, fout: 0.2, t0: +at.toFixed(2), t1: +Math.min(Math.max(s.end, at + 1.5), at + 2.6, reelLen()).toFixed(2), broll: true, ...(st ? { credit: st.credit } : {}) }); done++;
    }
    lyUI(); await prepLayers(pos); redrawFrame(); saveNow();
    if(!done) throw new Error('The pictures could not be made. Please try again.');
    tasks.done('brollauto', done + ' picture' + (done > 1 ? 's' : '') + ' added over what you say' + (free ? ' (' + free + ' free photo' + (free > 1 ? 's' : '') + ')' : '') + ' · each one in Layers');
  }catch(err){ if(err && err.name === 'AbortError') return; tasks.fail('brollauto', (err && err.message) || 'The pictures could not be made. Please try again.'); }
}
$('popout').addEventListener('click', async () => { const b = $('popout'); b.disabled = true; b.setAttribute('aria-busy', 'true'); try{ await subjectPop(false); } finally{ b.disabled = false; b.removeAttribute('aria-busy'); } }, SIG);
$('brollauto').addEventListener('click', async () => { const b = $('brollauto'); b.disabled = true; b.setAttribute('aria-busy', 'true'); try{ await brollAuto(); } finally{ b.disabled = false; b.removeAttribute('aria-busy'); } }, SIG);
$('bradd').addEventListener('click', async () => { const b = $('bradd'); b.disabled = true; b.setAttribute('aria-busy', 'true'); try{ if(await brollAdd($('brtext').value, $('brstyle').value, $('brhd').checked)) $('brtext').value = ''; } finally{ b.disabled = false; b.removeAttribute('aria-busy'); } }, SIG);
$('lyedit').addEventListener('input', e => { const el = e.target, k = el.dataset && el.dataset.ly; if(!k) return; const v = el.type === 'checkbox' ? el.checked : el.tagName === 'SELECT' ? el.value : +el.value; lySet(k, v); const o = el.parentElement.querySelector('output'); if(o && el.type !== 'checkbox') o.textContent = lyFmt(k, v); }, SIG);
$('lyedit').addEventListener('click', e => { const t = e.target.closest('button'); if(!t) return; const L = layers[lySel]; if(!L) return;
  if(t.dataset.m){ L.mask = t.dataset.m; lyUI(); redrawFrame(); }
  else if(t.dataset.lay){ layoutLayer(L, t.dataset.lay); lyUI(); redrawFrame(); }
  else if(t.dataset.lyf){ L[t.dataset.lyf] = !L[t.dataset.lyf]; redrawFrame(); }
  else if(t.dataset.lykey){ L.key = { ...(L.key || { tol: 0.35 }), on: true, c: t.dataset.lykey }; lyUI(); redrawFrame(); }
  else if(t.dataset.lydel){ layers.splice(lySel, 1); lySel = Math.min(lySel, layers.length - 1); clipMixKey = ''; lyUI(); redrawFrame(); }
}, SIG);
function wrapLines(g, text, maxW){ const words=text.split(/\s+/), lines=[]; let cur='';
  words.forEach(w=>{ const tryL = cur ? cur+' '+w : w; if(g.measureText(tryL).width > maxW && cur){ lines.push(cur); cur=w; } else cur=tryL; }); if(cur) lines.push(cur); return lines; }
/* ---- text: the hook word by word on the beats, captions of the song word by word ----
   Styles: pop (each word pops in on its beat / when it is sung), karaoke (the line is shown, the sung word lights up),
   box (words on coloured boxes), clean (calm, small). Everything stays inside Instagram's safe area (the top 220 px and
   the bottom 450 px of 1920 are its UI), captions move up when a face is in their way, and Hindi / Marathi (Devanagari)
   are drawn with a font that shapes them. Drawn into the frame itself, so the export has it too. */
let textStyle = 'pop', capsOn = false, capWords = null, capLines = null;
let ACCENT = '#FFD54A';   // the captions' highlight (a copied Reel can change it)
let CAPBOX = '';          // the box style's box colour (Shubix AI's design of a Talking Reel; else dark)
/* Shubix AI designs a Talking Reel's captions (POST /api/studio/captions/plan, the owner 2026-12-03: "fully dynamic"):
   each line gets its own place (upper / middle / lower, never on the face), style (pop, karaoke, box, clean, kinetic:
   the key word big, sentence: the whole line at once), key words with a shape on them (highlight, underline, circle, or
   the line on a pill), size and emoji, and the video gets its colours; with the creator's script, the words heard wrong
   are spelled as written. A design is found by the line's time (lines are built again when the words change). The
   creator's own choice of a style, or the switch, turns it off: then every line is drawn the one way chosen. */
let capAi = true, capPlan = null, capPlanKey = '', capPlanBusy = false;
const CAP_SIZE = { s: 0.85, m: 1, l: 1.22 };
const bareWord = s2 => String(s2).toLowerCase().replace(/[.,!?।"'“”‘’:;()]/g, '');
function designAt(line){
  if(!capAi || !capPlan || kind !== 'talk' || !line) return null;
  const mid = (line.a + line.b)/2; return capPlan.lines.find(d => mid >= d.a && mid < d.b) || null;
}
function faceZone(t){ const fy = faceYOnScreen(t); return fy === null ? 'none' : fy < 0.4 ? 'upper' : fy < 0.62 ? 'middle' : 'lower'; }
// the script's spelling on a line the AI corrected: its words take the said seconds, shared by their length
function capPlanText(){
  if(!capPlan || !capLines) return;
  for(const L of capLines){
    const d = designAt(L); if(!d || !d.text) continue;
    const now = L.words.map(w => w.text).join(' '); if(now !== d.orig || d.text === d.orig) continue;
    const ws = d.text.split(/\s+/).filter(Boolean); if(!ws.length) continue;
    const a = L.words[0].start, b = L.words[L.words.length-1].end, tot = ws.reduce((q, w) => q + [...w].length + 1, 0); let at = a;
    L.words = ws.map(w => { const dur = (b - a)*([...w].length + 1)/tot, o = { text: w, start: at, end: at + dur*0.92 }; at += dur; return o; });
  }
}
async function planCaptionsSoon(){
  if(kind !== 'talk' || !talk || !capAi || !capsOn || !capLines || !capLines.length || capPlanBusy) return;
  const script = talkPrefs && typeof talkPrefs.script === 'string' ? talkPrefs.script.slice(0, 6000) : '';
  const key = capKeyNow + '|' + capLines.length + '|' + script.length;
  if(capPlan && capPlanKey === key) return;
  capPlanBusy = true; const token = musicToken, lines = capLines.slice(0, 150);
  try{
    const r = await apiFetch('/api/studio/captions/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ac.signal,
      body: JSON.stringify({ lang: $('caplang').value || '', script, lines: lines.map((l, i) => ({ i, text: l.words.map(w => w.text).join(' ').slice(0, 200), face: faceZone((l.a + l.b)/2) })) }) });
    const res = await r.json().catch(() => ({}));
    if(token !== musicToken || !capAi) return;
    if(!r.ok){ $('capainote').textContent = r.status === 402 || r.status === 403 ? 'Part of Shubix AI (Editor, Pro or credits)' : 'Not this time: the captions keep one style'; return; }
    capPlan = { look: res.look || {}, lines: (res.lines || []).filter(d => lines[d.i]).map(d => ({ ...d, orig: lines[d.i].words.map(w => w.text).join(' '), a: lines[d.i].a, b: lines[d.i].b })) };
    capPlanKey = key; $('capainote').textContent = ''; capPlanText(); redraw(); saveNow();
    aiLog('Shubix AI designed the captions: ' + capPlan.lines.length + ' line' + (capPlan.lines.length === 1 ? '' : 's') + (res.charged ? ' · ' + res.charged + ' credits' : '') + '.');
  }catch(err){ if(!(err && err.name === 'AbortError')) console.warn('caption design failed:', err); }
  finally{ capPlanBusy = false; }
}
const isIndic = s2 => /[ऀ-෿]/.test(s2);
const fontFor = (txt, px, weight=800) => isIndic(txt) ? `${weight} ${px}px "Noto Sans Devanagari", "Nirmala UI", "Mangal", "Kohinoor Devanagari", sans-serif` : `${weight} ${px}px "Bricolage Grotesque", "Arial Black", system-ui, sans-serif`;
const shown = txt => isIndic(txt) ? txt : txt.toUpperCase();
// words laid out in lines centred on (W/2, cy): [{word, x, y, w}], wrapped to maxW
function layoutWords(g, words, fs, maxW, cy, lh){
  const rows = [[]]; let rw = 0; const sp = fs*0.3;
  words.forEach((w,i)=>{ g.font = fontFor(w.t, fs*(w.sz || 1)); const ww = g.measureText(shown(w.t)).width;
    if(rows[rows.length-1].length && rw + sp + ww > maxW){ rows.push([]); rw = 0; }
    rows[rows.length-1].push({...w, i, w: ww}); rw += (rows[rows.length-1].length > 1 ? sp : 0) + ww; });
  const W = out.width, outL = [];
  rows.forEach((r,k)=>{ const total = r.reduce((q,x)=>q+x.w,0) + sp*(r.length-1); let x = W/2 - total/2; const y = cy + (k-(rows.length-1)/2)*lh;
    r.forEach(x2=>{ outL.push({...x2, x: x + x2.w/2, y}); x += x2.w + sp; }); });
  return outL;
}
function drawWord(g, L, fs, style, state, a, sc){   // state: 0 not yet, 1 current, 2 done
  const txt = shown(L.t); g.save(); g.globalAlpha = a; g.translate(L.x, L.y); g.scale(sc, sc);
  g.font = fontFor(L.t, fs); g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  if(style === 'box'){
    const pw = L.w + fs*0.36, ph = fs*1.18, r = fs*0.18;
    g.fillStyle = state === 1 ? ACCENT : (CAPBOX || 'rgba(0,0,0,0.62)'); g.beginPath(); g.roundRect ? g.roundRect(-pw/2, -ph/2, pw, ph, r) : g.rect(-pw/2, -ph/2, pw, ph); g.fill();
    g.fillStyle = state === 1 ? '#111' : '#fff'; g.fillText(txt, 0, fs*0.03);
  } else if(style === 'bold'){   // Bold (board 32): a heavy black outline, the word being said in the accent colour
    g.lineWidth = fs*0.24; g.strokeStyle = '#000'; g.strokeText(txt, 0, 0);
    g.fillStyle = state === 1 ? ACCENT : '#fff'; g.fillText(txt, 0, 0);
  } else if(style === 'clean'){
    g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = fs*0.25; g.fillStyle = state === 0 ? 'rgba(255,255,255,0.55)' : '#fff'; g.fillText(txt, 0, 0);
  } else {
    g.lineWidth = fs*0.14; g.strokeStyle = 'rgba(0,0,0,0.85)'; g.strokeText(txt, 0, 0);
    g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = fs*0.2;
    g.fillStyle = style === 'karaoke' ? (state === 1 ? ACCENT : state === 2 ? '#fff' : 'rgba(255,255,255,0.55)') : (state === 1 && style === 'pop' ? ACCENT : '#fff');
    g.fillText(txt, 0, 0);
  }
  g.restore();
}
// the hook: one word per beat from the start (first word at once), each pops in; the hook stays until a little after its
// last word and pulses on the beats while it is up
function drawHook(t){
  if(!hookText) return;
  const W=out.width, H=out.height, words = hookText.split(/\s+/).filter(Boolean).slice(0, 8);
  const bt = beats.filter(b=>b > 0.15).slice(0, words.length);
  const at = words.map((w,k)=> k === 0 ? 0.05 : (bt[k-1] ?? (0.05 + 0.35*k)));
  const T = Math.max(2.2, at[at.length-1] + 1.1); if(t > T && !coverMode) return;
  const outP = coverMode ? 0 : Math.max(0, (t-(T-0.25))/0.25);
  const fs = Math.round(Math.min(W,H*0.5625)*(textStyle === 'clean' ? 0.075 : 0.1)), cy = H*(H>W ? 0.27 : 0.3);
  const L = layoutWords(og, words.map((w,k)=>({t:w, at:at[k]})), fs, W*0.8, cy, fs*1.12);
  const pulse = beats.reduce((q,b)=> t >= b && t-b < 0.2 ? Math.max(q, 1 - (t-b)/0.2) : q, 0);
  L.forEach(w=>{ const since = coverMode ? 9 : t - w.at; if(since < 0) return;
    const pin = Math.min(1, since/0.18), sc = (textStyle === 'clean' ? 1 : 0.65 + 0.35*EASE.outBack(pin)) * (1 + 0.04*pulse), a = Math.min(1, since/0.08)*(1-outP);
    const cur = !coverMode && since < 0.45; drawWord(og, w, fs, textStyle, textStyle === 'karaoke' ? 2 : (cur ? 1 : 2), a, sc); });
}
// lines of the song's words: a new line at a pause, after 4 words, or when it gets long
function buildCapLines(words){
  const lines = []; let cur = [];
  const flush = () => { if(cur.length) lines.push(cur); cur = []; };
  words.forEach((w,i)=>{ const prev = cur[cur.length-1], chars = cur.reduce((q,x)=>q+x.text.length+1,0) + w.text.length;
    if(prev && (w.start - prev.end > 0.45 || cur.length >= 4 || chars > (isIndic(w.text) ? 20 : 24) || /[.,!?।]$/.test(prev.text))) flush();
    cur.push(w); });
  flush();
  return lines.map((ws,k)=>({ words: ws, a: ws[0].start - 0.12, b: ws[ws.length-1].end + 0.3 })).map((l,k,arr)=>({ ...l, b: arr[k+1] ? Math.min(l.b, arr[k+1].a - 0.02) : l.b }));
}
// where a face is on the screen at t (fraction of the height), if the shot follows one
function facePosOnScreen(t){
  if(!edit.length) return null;
  const e = edit[segAt(t)], src = sources[e.src]; if(!src || !src.faces?.length) return null;
  const local = Math.max(0, t - e.start), st = srcPos(e, local), near = src.faces.filter(f=>f.n && Math.abs(f.t - st) < 0.6);
  if(!near.length) return null;
  const f = near.reduce((q,x)=>Math.abs(x.t-st) < Math.abs(q.t-st) ? x : q, near[0]);
  const W=out.width, H=out.height, r = Math.max(W/src.w, H/src.h), dw=src.w*r, dh=src.h*r, [ccx, ccy] = camAt(e, local);
  return { x: Math.max(0, Math.min(1, 0.5 + (f.fx-ccx)*dw/W)), y: Math.max(0, Math.min(1, 0.5 + (f.fy-ccy)*dh/H)), s: (f.fs || 0)*dw/W };
}
function faceYOnScreen(t){ const face = facePosOnScreen(t); return face ? face.y : null; }
// Shubix's own texts (the opening words, Shubix AI's) never sit on a face (Shared/video-engine clear.ts): each group (a
// template's parts, together) moves up or down just enough, inside Instagram's safe area, as an editor would by eye.
// The creator's own texts, and any the creator dragged, follow-the-person or keyframed, stay where they are.
let clearKey = '';
function clearTexts(){
  const key = editGen + '|' + aspect + '|' + overlays.map(o => o.id + ':' + o.t0 + ':' + o.t1 + ':' + (o.placed ? 1 : 0)).join(',');
  if(key === clearKey) return; clearKey = key;
  if(!edit.length) return;
  const W = out.width, H = out.height, groups = new Map();
  for(const o of overlays){
    if(!(o.auto || o.aiIntent) || o.placed || o.track || o.uk || o.all || o.kind) continue;
    if(o.y0 === undefined) o.y0 = o.y;
    const k = (o.tpl || o.id) + '|' + o.t1; if(!groups.has(k)) groups.set(k, []); groups.get(k).push(o);
  }
  for(const list of groups.values()){
    const a = Math.min(...list.map(o => o.t0)), b = Math.max(...list.map(o => o.t1)), faces = [];
    for(let t = a; t < b; t += 0.25){ const f = facePosOnScreen(t); if(f && f.s > 0) faces.push(f); }
    const dy = clearOfFaces(list.map(o => textBoxEstimate(o.text, o.size, !!o.emoji, o.x, o.y0, W, H)), faces, { W, H });
    for(const o of list) o.y = +(o.y0 + dy).toFixed(4);
  }
}
function drawCaptions(t){
  if(!capsOn || !capLines) return;
  const line = capLines.find(l => t >= l.a && t < l.b); if(!line) return;
  const d = designAt(line), style = d ? d.style : textStyle;
  if(d){ const a0 = ACCENT, b0 = CAPBOX; if(capPlan.look.accent) ACCENT = capPlan.look.accent; CAPBOX = capPlan.look.box || ''; try{ drawLine(t, line, d, style); } finally{ ACCENT = a0; CAPBOX = b0; } return; }
  drawLine(t, line, null, style);
}
function drawLine(t, line, d, style){
  const W=out.width, H=out.height, fs = Math.round(Math.min(W,H*0.5625)*(style === 'clean' ? 0.06 : 0.072)*(d ? CAP_SIZE[d.size] || 1 : 1));
  const hookUp = hookText && t < 2.6, fy = faceYOnScreen(t);
  let cy = H*(H>W ? 0.70 : 0.78);                                                  // above Instagram's caption / username
  if(d){   // the AI's place, unless the face is there now (it moves) or the hook is up there
    const Y = { upper: H>W ? 0.30 : 0.26, middle: 0.5, lower: H>W ? 0.70 : 0.78 }, ok = p => !(fy !== null && Math.abs(fy - Y[p]) < 0.17) && !(hookUp && p === 'upper');
    cy = H*Y[[d.place, 'lower', 'upper', 'middle'].find(ok) || d.place];
  } else if(fy !== null && fy > 0.52 && fy < 0.86 && !hookUp) cy = H*(H>W ? 0.36 : 0.3);  // a face is there: move up
  const lineIn = Math.min(1, (t - line.a)/0.12), lineOut = Math.max(0, (t - (line.b - 0.15))/0.15), la = lineIn*(1-lineOut);
  const tr = trOf(line);
  if(tr && trOnly){   // only the translation: the whole line, as one block
    const TL = layoutWords(og, tr.split(/\s+/).filter(Boolean).map(x => ({t: x})), fs, W*0.8, cy, fs*1.25);
    TL.forEach(w => drawWord(og, w, fs, ['karaoke', 'kinetic', 'sentence'].includes(style) ? 'pop' : style, 2, la, 1)); return;
  }
  const keys = d ? new Set(d.keys.map(bareWord)) : null; let emo = d ? d.emoji : '';
  const L = layoutWords(og, line.words.map(w=>{ const key = keys ? keys.has(bareWord(w.text)) : w.key, e2 = keys ? (key && emo ? emo : '') : (w.key ? w.emoji : ''); if(keys && key) emo = '';
    return { t: e2 ? w.text + ' ' + e2 : w.text, s: w.start, e: w.end, key, sz: style === 'kinetic' ? (key ? 1.45 : 0.78) : 1 }; }), fs, W*0.78, cy, fs*(style === 'kinetic' ? 1.4 : 1.25));
  if(d && d.shape === 'pill' && L.length){   // the whole line on a soft dark pill
    const x0 = Math.min(...L.map(w => w.x - w.w/2)) - fs*0.45, x1 = Math.max(...L.map(w => w.x + w.w/2)) + fs*0.45, y0 = Math.min(...L.map(w => w.y)) - fs*0.85, y1 = Math.max(...L.map(w => w.y)) + fs*0.85;
    og.save(); og.globalAlpha = la*0.9; og.fillStyle = CAPBOX || 'rgba(0,0,0,0.6)'; og.beginPath(); og.roundRect ? og.roundRect(x0, y0, x1 - x0, y1 - y0, fs*0.6) : og.rect(x0, y0, x1 - x0, y1 - y0); og.fill(); og.restore();
  }
  if(tr){   // both: the translation under the line, smaller and calm
    const fs2 = Math.round(fs*0.74), y0 = Math.max(...L.map(w => w.y)) + fs*0.62 + fs2*0.62, TL = layoutWords(og, tr.split(/\s+/).filter(Boolean).map(x => ({t: x})), fs2, W*0.84, 0, fs2*1.2);
    const top = Math.min(...TL.map(w => w.y)); TL.forEach(w => drawWord(og, { ...w, y: w.y - top + y0 }, fs2, 'clean', 2, la, 1));
  }
  L.forEach(w=>{
    const sung = t >= w.s || style === 'sentence', cur = t >= w.s && t < Math.max(w.e, w.s + 0.12), state = w.key && sung ? 1 : cur ? 1 : sung ? 2 : 0;
    let a = la, sc = w.key && sung && style !== 'kinetic' ? 1.16 : 1;
    if(style === 'pop' || style === 'kinetic'){ if(!sung) return; const since = t - w.s; a *= Math.min(1, since/0.06); sc *= 0.7 + 0.3*EASE.outBack(Math.min(1, since/0.16)); }
    else if(style === 'karaoke' && cur) sc = 1.08;
    const f2 = fs*(w.sz || 1), mark = d && w.key && sung ? d.shape : 'none';
    if(mark === 'highlight') drawWord(og, w, f2, 'box', 1, a, sc);   // the key word on an accent box
    else drawWord(og, w, f2, style === 'kinetic' || style === 'sentence' ? 'pop' : style, style === 'sentence' && !w.key ? 2 : state, a, sc);
    if(mark === 'underline' || mark === 'circle'){   // drawn on as the word is said
      const p = style === 'sentence' ? 1 : EASE.outCubic(Math.min(1, Math.max(0, t - w.s)/0.3));
      og.save(); og.globalAlpha = a; og.translate(w.x, w.y); og.scale(sc, sc); og.strokeStyle = ACCENT; og.lineCap = 'round'; og.lineWidth = f2*0.11;
      og.beginPath(); if(mark === 'underline'){ og.moveTo(-w.w/2, f2*0.62); og.lineTo(-w.w/2 + w.w*p, f2*0.62); } else og.ellipse(0, 0, w.w/2 + f2*0.38, f2*0.78, 0, -Math.PI/2, -Math.PI/2 + 2*Math.PI*p);
      og.stroke(); og.restore();
    }
  });
}
function drawText(t){ drawHook(t); drawCaptions(t); drawOverlays(t); if((exporting || recording) && !wmOff) drawWatermark(); }   // both ways of exporting (WebCodecs, or in real time)
// small and faint in the corner (it said Shubix too loudly at 24% and 85%): 17% of the width, 60%
function drawWatermark(){
  if(!wmImg || !wmImg.complete || !wmImg.naturalWidth) return;
  const W = out.width, H = out.height, w = Math.round(Math.min(W, H*0.5625)*0.17), h = Math.round(w*wmImg.naturalHeight/wmImg.naturalWidth), m = Math.round(Math.min(W, H)*0.035);
  og.save(); og.globalAlpha = 0.6; og.drawImage(wmImg, W - w - m, H - h - m*1.6, w, h); og.restore();
}
/* ---- captions for talking: the key word of each line, highlighted, and a zoom punch on it ----
 * In talking videos and voiceovers one word per caption line is the key word: the one said hardest (its loudness against
 * the line's) that is not a small word, numbers and long words counting a little more. It is drawn in the accent colour,
 * bigger, with an emoji when one fits, and, with a voiceover (not in a Talking Reel), the picture punches in on it (8% over
 * 0.12 s, eased back over 0.6 s). */
let keyOn = true;
const STOP = new Set('a an the and or but so to of in on at for with from by is are was were be been am i you he she it we they me my your our this that these those do does did not no yes just very really then than if as up out about into over also can will would there here what when how why who all any some more most much many one'.split(' ')
  .concat('है हैं था थी थे और या के की का को में से पर यह वह ये वो तो भी ही ना न हाँ आणि हे ते ती तो आहे आहेत होता होती चा ची चे ला ने मध्ये पण तर ही'.split(' ')));
const EMOJI = [[/money|paisa|rupee|₹|पैसा|पैसे|रुपये/i, '💰'], [/love|pyaar|प्यार|प्रेम/i, '❤️'], [/tip|idea|trick|hack|secret/i, '💡'], [/fire|hot|viral/i, '🔥'],
  [/fast|quick|speed|जल्दी|लवकर/i, '⚡'], [/food|eat|recipe|खाना|जेवण/i, '🍲'], [/win|best|top|great|amazing|बेस्ट/i, '🏆'], [/wrong|mistake|never|गलत|चूक/i, '❌'], [/right|correct|always|सही|बरोबर/i, '✅'],
  [/time|minute|second|समय|वेळ/i, '⏰'], [/hook|start|first/i, '👀'], [/short|small/i, '✂️'], [/caption|text|write/i, '✍️'], [/ganpati|bappa|गणपती|बाप्पा/i, '🌺'], [/diwali|दिवाळी|दीवाली|दिवाली/i, '🪔']];
function speakingVoice(){ if(kind === 'talk' && talk) return { x: talk.voice, sr: talk.sr }; if(vo) return { x: vo.pcm, sr: vo.sr }; return null; }
function markKeyWords(lines){
  const V = speakingVoice(); if(!lines) return;
  const loud = w => { if(!V) return 0; const a = Math.max(0, Math.floor(w.start*V.sr)), b = Math.min(V.x.length, Math.ceil(Math.max(w.end, w.start + 0.08)*V.sr)); let s2 = 0; for(let i=a;i<b;i+=4) s2 += V.x[i]*V.x[i]; return Math.sqrt(s2/Math.max(1, (b-a)/4)); };
  for(const L of lines){
    L.words.forEach(w => { w.key = false; w.emoji = ''; });
    if(!keyOn || !V) continue;
    const cands = L.words.map(w => { const t = String(w.text).replace(/[.,!?।"'“”]/g, ''), low = t.toLowerCase();
      if(!t || STOP.has(low) || (t.length < 3 && !/\d/.test(t))) return null;
      return { w, sc: loud(w)*(1 + 0.08*Math.min(8, [...t].length)) * (/\d|₹/.test(t) ? 1.4 : 1) }; }).filter(Boolean);
    if(!cands.length) continue;
    const top = cands.reduce((q, c) => c.sc > q.sc ? c : q, cands[0]);
    top.w.key = true; const em = EMOJI.find(([re]) => re.test(top.w.text)); top.w.emoji = em ? em[1] : '';
  }
}
// the zoom punch at time t: 1 when there is none
function emphAt(t){
  // a talking video is shown as it was filmed (2026-11-27): its key words are highlighted, the picture does not zoom on them
  if(kind === 'talk') return 1;
  if(!keyOn || !capsOn || !capLines || !speakingVoice()) return 1;
  let z = 1;
  for(const L of capLines){ if(L.a > t + 0.01 || L.b < t - 1) continue; for(const w of L.words){ if(!w.key) continue; const d = t - w.start; if(d < 0 || d > 0.72) continue;
    z = Math.max(z, d < 0.12 ? 1 + 0.08*EASE.outCubic(d/0.12) : 1 + 0.08*(1 - EASE.inOut((d - 0.12)/0.6))); } }
  return z;
}
$('kwon').addEventListener('change', e => { keyOn = e.target.checked; markKeyWords(capLines); redraw(); }, SIG);
/* ---- translated captions: each caption line also in another language (or only in it) ----
 * The lines the phone already has go to the server once (one text call); each translated line is shown for the same
 * seconds as its original, under it and a little smaller, or alone. Lines already translated are kept (by their text), so
 * a new part of the song or a style change asks for nothing again. */
let trTo = '', trOnly = false, trBusy = false; const trCache = new Map();
const trOf = line => trTo ? trCache.get(trTo + '|' + line.words.map(w => w.text).join(' ')) : null;
async function translateSoon(){
  if(!trTo || !capLines || !capLines.length || trBusy) return;
  const need = capLines.map(l => l.words.map(w => w.text).join(' ')).filter((t, i, a) => t && a.indexOf(t) === i && !trCache.has(trTo + '|' + t)).slice(0, 120);
  if(!need.length){ redraw(); return; }
  trBusy = true; const to = trTo; capStat('Translating the captions…');
  try{
    const r = await apiFetch('/api/studio/translate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ to, lines: need.map((text, i) => ({ i, text: text.slice(0, 160) })) }), signal: ac.signal });
    const res = await r.json().catch(() => ({}));
    if(!r.ok) throw new Error((res.error && res.error.message) || ('Translation failed (' + r.status + ').'));
    for(const l of res.lines || []) if(need[l.i] !== undefined) trCache.set(to + '|' + need[l.i], l.text);
    capStat((capWords ? capWords.length + ' words · ' : '') + 'translated');
    aiLog('Shubix AI translated ' + need.length + ' caption line' + (need.length === 1 ? '' : 's') + ' (' + to + ').');
  }catch(err){ if(!(err && err.name === 'AbortError')) { console.warn('translation failed:', err); capStat('Translation did not work this time. Please try again.', true); } }
  finally{ trBusy = false; if(trTo !== to) translateSoon(); redraw(); }
}
$('captr').addEventListener('change', e => { trTo = e.target.value; $('trwrap').hidden = !trTo; translateSoon(); redraw(); }, SIG);
$('tronly').addEventListener('change', e => { trOnly = e.target.checked; redraw(); }, SIG);

/* ---- text & stickers: anything the creator writes on the Reel ----
 * Each item: text or an emoji, a style (bold outline / box / neon / clean / tag), a colour, an entrance (pop / fade /
 * slide up / typewriter / none, with a short fade out), a time (from / to, or the whole Reel), a place (dragged on the
 * preview, kept inside Instagram's safe area) and a size. Drawn into the frame, so the export has them; Hindi and Marathi
 * are shaped by the Devanagari font stack. Ready-made: a price tag, a follow / save prompt, steps, before / after,
 * festival greetings. */
let overlays = [], ovSeq = 0, ovSel = -1;
const OV_COLORS = ['#FFFFFF', '#FFD54A', '#FF4D4D', '#3DDC84', '#4DA3FF', '#FF6FD8', '#111111'];
const OV_STYLES = { bold: 'Bold', box: 'Box', neon: 'Neon', clean: 'Clean', tag: 'Tag', outline: 'Outline only', shadow: 'Hard shadow', bubble: 'Speech bubble', glow: 'Soft glow', stack: 'Double outline', cutout: 'Video in letters' };
/* ---- fonts for texts: loaded from Google Fonts the first time one is picked (cached by the browser after that), so a
 * Reel looks the same in the preview and the export. Devanagari ones for Marathi / Hindi. ---- */
const OV_FONTS = {
  auto: ['Auto', ''], anton: ['Anton', 'Anton'], bebas: ['Bebas Neue', 'Bebas+Neue'], poppins: ['Poppins', 'Poppins:wght@600;800'],
  montserrat: ['Montserrat', 'Montserrat:wght@600;800'], oswald: ['Oswald', 'Oswald:wght@600'], bangers: ['Bangers', 'Bangers'],
  marker: ['Permanent Marker', 'Permanent+Marker'], pacifico: ['Pacifico', 'Pacifico'], lobster: ['Lobster', 'Lobster'],
  dancing: ['Dancing Script', 'Dancing+Script:wght@700'], caveat: ['Caveat', 'Caveat:wght@700'], playfair: ['Playfair Display', 'Playfair+Display:wght@700'],
  mukta: ['Mukta', 'Mukta:wght@600;800'], baloo: ['Baloo 2', 'Baloo+2:wght@600;800'], yatra: ['Yatra One', 'Yatra+One'], kalam: ['Kalam', 'Kalam:wght@700'], rozha: ['Rozha One', 'Rozha+One'],
};
const fontReady = new Set(), fontWait = new Map();
function loadFont(key){
  const f = OV_FONTS[key]; if(!f || !f[1] || fontReady.has(key)) return Promise.resolve();
  if(fontWait.has(key)) return fontWait.get(key);
  const pr = new Promise(res => {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + f[1] + '&display=block'; l.onerror = () => res(); document.head.appendChild(l);
    l.onload = () => Promise.all([document.fonts.load('800 40px "' + f[0] + '"'), document.fonts.load('800 40px "' + f[0] + '"', 'अ')]).catch(() => {}).then(() => { fontReady.add(key); res(); redrawSoon(); });
    setTimeout(res, 6000);
  });
  fontWait.set(key, pr); return pr;
}
function redrawSoon(){ clearTimeout(redrawSoon.h); redrawSoon.h = setTimeout(() => { if(!playing && edit.length) redraw(); }, 50); }
const ovFont = (ov, fs, weight) => { const f = OV_FONTS[ov.font]; if(!f || !f[1]) return fontFor(ov.text, fs, weight); loadFont(ov.font);
  return `${weight} ${fs}px "${f[0]}", ${isIndic(ov.text) ? '"Noto Sans Devanagari", ' : ''}"Arial Black", sans-serif`; };
const OV_ANIMS = { pop: 'Pop', fade: 'Fade', slide: 'Slide up', type: 'Typewriter', zoom: 'Zoom in', drop: 'Drop in', blur: 'Blur in', spin: 'Spin in', flicker: 'Flicker', glitch: 'Glitch', none: 'None' };
const OV_OUTS = { none: 'None', fade: 'Fade out', pop: 'Pop out', slide: 'Slide down', zoom: 'Zoom out', blur: 'Blur out', spin: 'Spin out' };   // how it leaves (its last 0.3 s)
const OV_LOOPS = { none: 'Still', bounce: 'Bounce', spin: 'Spin', wiggle: 'Wiggle', pulse: 'Pulse', float: 'Float', swing: 'Swing', shake: 'Shake' };   // keeps moving while it shows
// Shubix's own stickers (core/lib/stickers): drawn from their paths, kept once each
const stkPaths = new Map(), stkPath = k => { if(!stkPaths.has(k)) stkPaths.set(k, new Path2D(STICKERS[k].d)); return stkPaths.get(k); };
const OV_EMOJI = ['🔥','😂','😍','👇','👉','✅','❌','⭐','💯','🎉','❤️','👀','🙏','🪔','🌺','🎵','📍','💰','⚡','😱'];
const OV_PRESETS = {
  price:   { text: '₹999 only', style: 'tag', color: '#FFD54A', y: 0.62, size: 1 },
  follow:  { text: 'Follow for more 👉', style: 'box', color: '#FF4D4D', y: 0.66, size: 0.85, end: true },
  save:    { text: 'Save this for later 📌', style: 'box', color: '#4DA3FF', y: 0.66, size: 0.85, end: true },
  step1:   { text: 'Step 1', style: 'box', color: '#FFD54A', y: 0.2, size: 0.9 },
  before:  { text: 'BEFORE', style: 'box', color: '#111111', y: 0.2, size: 0.9 },
  after:   { text: 'AFTER', style: 'box', color: '#3DDC84', y: 0.2, size: 0.9 },
  ganpati: { text: 'गणपती बाप्पा मोरया 🌺', style: 'neon', color: '#FFD54A', y: 0.28, size: 1, all: true },
  diwali:  { text: 'शुभ दीपावली 🪔', style: 'neon', color: '#FFD54A', y: 0.28, size: 1, all: true },
  hdiwali: { text: 'Happy Diwali 🪔', style: 'neon', color: '#FFD54A', y: 0.28, size: 1, all: true },
};
const reelLen = () => (buf ? buf.duration : 0);
function setOverlaysFromNative(list){
  const D = reelLen(), incoming = Array.isArray(list) ? list : [];
  overlays = incoming.map(o => {
    const id = Number.isFinite(Number(o.id)) ? Number(o.id) : ++ovSeq;
    ovSeq = Math.max(ovSeq, id);
    const t0 = Math.max(0, Math.min(D, Number(o.start ?? o.t0) || 0));
    const t1 = Math.max(t0 + 0.05, Math.min(D, Number(o.end ?? o.t1) || D));
    if(o.kind === 'squareFrame') return { ...o, id, kind: 'squareFrame', t0, t1, frameColor: String(o.frameColor || '#FFFFFF'), frameWidth: Math.max(0.003, Math.min(0.03, Number(o.frameWidth) || 0.008)), all: false };
    return { ...o, id, text: String(o.text || '').slice(0, 300), emoji: !!o.emoji, style: String(o.style || 'pop'), color: String(o.color || '#FFFFFF'),
      anim: String(o.anim || 'pop'), t0, t1, x: Number.isFinite(Number(o.x)) ? Number(o.x) : 0.5, y: Number.isFinite(Number(o.y)) ? Number(o.y) : 0.4,
      size: Math.max(0.35, Math.min(2.5, (Number(o.size) || 36) / 36)), all: !!o.all || (t0 === 0 && t1 >= D) };
  });
  ovSel = -1; renderOvList(); redraw(); saveNow(); return overlays.length;
}
function addOverlay(o){
  const L = reelLen(), now = Math.max(0, Math.min(L - 0.5, (playing ? curTime() : pos) || 0));
  const t0 = o.all ? 0 : o.end ? Math.max(0, L - 3) : now, t1 = o.all ? L : o.end ? L : Math.min(L, t0 + 3);
  const sk = STICKERS[o.stk];
  const ov = { id: ++ovSeq, text: o.text || (sk ? sk.name : ''), emoji: !!o.emoji || !!sk, ...(sk ? { stk: o.stk } : {}), style: o.style || 'bold', color: o.color || (sk ? sk.color : '#FFFFFF'), anim: o.anim || (o.emoji ? 'pop' : 'pop'),
    t0, t1, x: o.x ?? 0.5, y: o.y ?? 0.4, size: o.size || 1, all: !!o.all };
  overlays.push(ov); ovSel = overlays.length - 1; renderOvList(); redraw();
  return ov;
}
// a text template (a ready-made animated title): its texts, each with its own start, all ending together
function addTemplate(key, words, at, len, ai){
  const L = reelLen(), t = Math.max(0, Math.min(Math.max(0, L - 0.6), at ?? ((playing ? curTime() : pos) || 0)));
  const parts = templateTexts(key, words, t, len); if(!parts.length) return 0;
  for(const q of parts){ const ov = { id: ++ovSeq, text: q.text, emoji: false, style: q.style, color: q.color, anim: q.anim, out: q.out, loop: q.loop, font: q.font,
    t0: q.start, t1: Math.min(L, q.end), x: q.x, y: q.y, size: q.size, all: false, tpl: key, ...(ai ? { aiIntent: 'ai' } : {}) };
    overlays.push(ov); if(ov.font) loadFont(ov.font).then(redraw); }
  ovSel = overlays.length - 1; renderOvList(); redraw(); return parts.length;
}
/* ---- Shubix AI as the editor: what a person does with the tools (texts and their keyframes, video boxes, the look, captions,
 * the song's sound, the voice), the AI does with the same tools; its steps are used as it gave them ---- */
function aiTexts(list){
  if(!Array.isArray(list) || !list.length) return 0;
  const D = reelLen();
  overlays = overlays.filter(o => o.aiIntent !== 'ai').concat(list.map(x => ({ id: ++ovSeq, aiIntent: 'ai', text: x.text, emoji: !!x.emoji || !!STICKERS[x.stk], ...(STICKERS[x.stk] ? { stk: x.stk } : {}), style: x.style, color: x.color, anim: x.anim,
    loop: x.loop === 'none' ? undefined : x.loop, out: x.out === 'none' ? undefined : x.out, font: x.font || undefined, behind: !!x.behind, track: !!x.track, x: x.x, y: x.y, size: x.size, all: false, ...(Number.isFinite(x.focus) ? { focus: x.focus } : {}),
    t0: Math.max(0, Math.min(D - 0.1, x.start)), t1: Math.max(0.1, Math.min(D, x.end)), uk: (x.keys || []).map(k => ({ t: k.at, x: k.x, y: k.y, s: k.s, r: k.r, o: k.o, ez: k.ez })) })));
  overlays.filter(o => o.font).forEach(o => loadFont(o.font).then(redraw));
  ovSel = -1; renderOvList(); redraw(); return list.length;
}
const BLENDS = ['source-over','multiply','screen','overlay','darken','lighten','color-dodge','color-burn','hard-light','soft-light','difference','exclusion','hue','saturation','color','luminosity','matte','matte-inv'];
// shot steps change the shots' numbers: the last shot's first, so each step's number is the shot the AI meant
const SHOT_OPS = ['split','dup','freeze','delete','reverse'];
async function aiActions(list){
  let done = 0, pics = 0;
  const steps = (Array.isArray(list) ? list : []).slice().sort((a, b) => a.do === 'shot' && b.do === 'shot' ? (+b.i || 0) - (+a.i || 0) : 0);
  for(const a of steps){
    try{
      if(a.do === 'look'){ const b = $('look').querySelector('[data-l="' + CSS.escape(String(a.name)) + '"]'); if(b){ b.click(); done++; } }
      else if(a.do === 'captions'){ await setCaptions(a.on !== false, a.language, a.translation); if(a.style) setCaptionStyle(a.style); done++; }
      else if(a.do === 'music'){ const p = {}; if(Number.isFinite(+a.volume)) p.mvol = Math.max(0, Math.min(1, +a.volume)); if(Number.isFinite(+a.fadeIn)) p.mfin = Math.max(0, +a.fadeIn);
        if(Number.isFinite(+a.fadeOut)){ p.mfout = Math.max(0, +a.fadeOut); p.mfoutManual = true; } auSet(p); clipMixKey = ''; await ensureMix(); done++; }
      else if(a.do === 'voicefx'){ const b = $('vfx').querySelector('[data-f="' + CSS.escape(String(a.fx)) + '"]'); if(b){ b.click(); done++; } }
      else if(a.do === 'broll' && aiPicture && kind === 'talk' && !pics){ pics = 9; await brollAuto(); done++; }
      else if(a.do === 'pop'){ if(await subjectPop(false)) done++; }
      else if(a.do === 'finish' && ['bars', 'tint', 'bw'].includes(a.what)){ if(finishSet(a.what, a.on !== false)){ finishUI(); done++; } }
      else if(a.do === 'picture' && aiPicture && a.prompt && pics < 2){ pics++; pos = Math.max(0, Math.min(reelLen() - 0.5, +a.at || 0)); if(await brollAdd(a.prompt, aiPicture.styles.some(s => s.id === a.style) ? a.style : 'photo', false)) done++; }
      else if(a.do === 'voiceover' && tts && tts.voices.length && a.text){ pos = Math.max(0, Math.min(reelLen() - 0.5, +a.at || 0)); await addTtsAtPlayhead(a.text, a.voice || tts.voices[0].key); done++; }
      else if(a.do === 'sound' && SFX_NAMES[a.kind] && buf){ sfxList.push({ id: ++sfxSeq, at: +Math.max(0, Math.min(reelLen(), +a.at || 0)).toFixed(2), kind: a.kind }); sfxUI(); clipMixKey = ''; await ensureMix(); done++; }
      else if(a.do === 'shot' && SHOT_OPS.includes(a.op) && edit[+a.i]){ const e = edit[+a.i], len = e.end - e.start;
        pos = e.start + Math.max(0.05, Math.min(len - 0.05, Number.isFinite(+a.at) ? +a.at : len/2));
        if(a.op === 'reverse'){ shotSet({ rev: a.on !== false }); done++; } else if(shotOp(a.op)) done++; }
      else if(a.do === 'beatmark'){ const ts = (Array.isArray(a.at) ? a.at : [a.at]).map(Number).filter(Number.isFinite); if(a.clear) clearMarks(); for(const t of ts.slice(0, 32)) if(addMark(Math.max(0, t))) done++; }
      else if(a.do === 'template' && TEXT_TEMPLATES[a.name]){ if(addTemplate(a.name, Array.isArray(a.words) ? a.words : [], +a.at || 0, Number.isFinite(+a.len) && +a.len > 0 ? +a.len : undefined, true)) done++; }
      else if(a.do === 'background' && ['none','blur','color'].includes(a.mode)){ if(/^#[0-9a-f]{6}$/i.test(a.color || '')) bgColor = a.color; bgmode.querySelector('[data-b="' + a.mode + '"]').click(); done++; }
      else if(a.do === 'layer'){
        const s = sources[parseInt(String(a.clip).replace(/\D/g, ''), 10) - 1]; if(!s || !s.file || !edit.length) continue;
        const M = await addLayerMedia(s.file), D = reelLen(), t0 = Math.max(0, Math.min(D - 0.1, +a.start || 0)), mask = ['circle', 'rect'].includes(a.mask) ? a.mask : 'none';
        lmedia.push(M);
        layers.push({ id: ++lySeq, m: lmedia.length - 1, t0, t1: Math.max(t0 + 0.1, Math.min(D, Number.isFinite(+a.end) ? +a.end : D)), in: Math.max(0, Math.min((M.dur || 1) - 0.1, +a.from || 0)),
          ...JSON.parse(JSON.stringify(LY0)), x: Number.isFinite(+a.x) ? +a.x : 0.5, y: Number.isFinite(+a.y) ? +a.y : 0.5, s: Math.max(0.05, Math.min(1, +a.size || 0.5)),
          rad: Math.max(0, Math.min(1, +a.radius || 0)), mask, fin: Math.max(0, +a.fadeIn || 0), fout: Math.max(0, +a.fadeOut || 0), aiIntent: 'ai',
          op: Number.isFinite(+a.opacity) ? Math.max(0, Math.min(1, +a.opacity)) : 1, r: +a.rotate || 0, blend: BLENDS.includes(a.blend) ? a.blend : 'source-over',
          ...(a.key ? { key: { on: true, c: /^#[0-9a-f]{6}$/i.test(a.key) ? a.key : '#00FF00', tol: Number.isFinite(+a.tolerance) ? Math.max(0.05, Math.min(0.9, +a.tolerance)) : 0.35 } } : {}) });
        done++;
      }
    }catch(e){ console.warn('Shubix AI step not done:', a && a.do, e); }
  }
  if(layers.length){ lyUI(); await prepLayers(pos); }
  redrawFrame(); saveNow(); return done;
}
// the AI's whole answer for this Reel: the cuts are in `director`; its texts and other steps are put on here
async function aiApply(d){ if(!d) return; layers = layers.filter(L => L.aiIntent !== 'ai' || !(d.actions || []).some(a => a.do === 'layer')); aiTexts(d.texts);
  // the AI's own shot steps (split, freeze, delete...) change the plan, so its key: the plan stays the AI's (else the
  // Reel counted as waiting for Shubix for ever: the phone stopped at 70%, and the house taste cut the AI's choices back)
  const k0 = dirKey(), mine = !!director && director.key === k0;
  await aiActions(d.actions);
  const k1 = dirKey(); if(mine && k1 !== k0){ director = { ...director, key: k1 }; dirCache.set(k1, director); } }
function ovTiming(ov){ const L = reelLen(); return ov.all ? [0, L] : [Math.max(0, Math.min(ov.t0, L)), Math.max(0, Math.min(ov.t1, L))]; }
// one item at time t; its box is kept (fractions of the frame) for picking it on the preview
let cutBuf = null;   // the cutout text's frame (the colour with the letters cut out)
function drawOverlay(g, ov, t){
  const [a, b] = ovTiming(ov); if(!(t >= a && t < b)) return;
  if(ov.ph && (recording || exporting || coverMode)) return;   // a copied Reel's text place not filled in yet: never in the video
  const W = out.width, H = out.height;
  if(ov.kind === 'squareFrame'){
    const side = Math.min(W, H), inset = side * 0.035;
    g.save(); g.lineJoin = 'round'; g.lineWidth = Math.max(3, side * (ov.frameWidth || 0.008));
    g.strokeStyle = ov.frameColor || '#FFFFFF'; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = side * 0.012;
    g.strokeRect((W - side) / 2 + inset, (H - side) / 2 + inset, side - inset * 2, side - inset * 2); g.restore(); return;
  }
  const base = Math.min(W, H*0.5625), since = t - a, left = b - t;
  const fs = Math.round(base*(ov.emoji ? 0.16 : 0.075)*ov.size);
  let blurPx = 0, turn = 0, glitchPx = 0, alpha = (ov.out && ov.out !== 'none') ? 1 : Math.min(1, left/0.15), sc = 1, dy = 0, txt = ov.emoji ? ov.text : (isIndic(ov.text) ? ov.text : ov.text);
  // paused in the editor: a text shows as it will look once in (its entrance played), so a text just added, or one being
  // keyframed at its first moment, is there to see and to drag (at its first frame it would still be invisible)
  const still = !playing && !recording && !exporting;
  if(!coverMode && !still){
    if(ov.anim === 'pop'){ const q = Math.min(1, since/0.22); sc = 0.6 + 0.4*EASE.outBack(q); alpha *= Math.min(1, since/0.08); }
    else if(ov.anim === 'fade') alpha *= Math.min(1, since/0.35);
    else if(ov.anim === 'slide'){ const q = Math.min(1, since/0.3); dy = (1 - EASE.outCubic(q))*fs*1.2; alpha *= q; }
    else if(ov.anim === 'type'){ const chars = [...txt]; txt = chars.slice(0, Math.max(1, Math.ceil(since/0.05))).join(''); }
    else if(ov.anim === 'zoom'){ const q = Math.min(1, since/0.3); sc = 2.4 - 1.4*EASE.outCubic(q); alpha *= q; }
    else if(ov.anim === 'drop'){ const q = Math.min(1, since/0.45); dy = -(1 - EASE.outBack(q))*fs*3; alpha *= Math.min(1, since/0.1); }
    else if(ov.anim === 'blur'){ const q = Math.min(1, since/0.4); blurPx = (1 - q)*fs*0.4; alpha *= q; }
    else if(ov.anim === 'spin'){ const q = Math.min(1, since/0.4); turn = (1 - EASE.outCubic(q))*-180; sc = 0.3 + 0.7*EASE.outCubic(q); alpha *= q; }
    else if(ov.anim === 'flicker'){ if(since < 0.5) alpha *= [1, 0, 1, 0.2, 1, 0, 1][Math.floor(since/0.07)] ?? 1; }
    else if(ov.anim === 'glitch'){ if(since < 0.45){ const j = Math.floor(since*40); dy = ((j*37) % 7 - 3)*fs*0.04; glitchPx = ((j*53) % 9 - 4)*fs*0.05; } }
    // the exit, in the text's last 0.3 s
    const q2 = Math.max(0, 1 - left/0.3);
    if(ov.out && q2 > 0){ if(ov.out === 'fade') alpha *= 1 - q2; else if(ov.out === 'pop'){ sc *= 1 - 0.7*EASE.inOut(q2); alpha *= 1 - q2; } else if(ov.out === 'slide'){ dy += q2*q2*fs*1.5; alpha *= 1 - q2; }
      else if(ov.out === 'zoom'){ sc *= 1 + 1.6*q2*q2; alpha *= 1 - q2; } else if(ov.out === 'blur'){ blurPx += q2*fs*0.4; alpha *= 1 - q2; } else if(ov.out === 'spin'){ turn += q2*q2*180; sc *= 1 - 0.7*q2; alpha *= 1 - q2; } }
    if(ov.emoji) sc *= 1 + 0.05*Math.sin(t*6);   // stickers breathe a little
  }
  let lx = 0, ly = 0, lr = 0;   // a sticker / text that keeps moving (its loop)
  if(ov.loop && ov.loop !== 'none' && !coverMode){ const w = since*Math.PI*2;
    if(ov.loop === 'bounce') ly = -Math.abs(Math.sin(w*0.9))*fs*0.35; else if(ov.loop === 'spin') lr = since*240; else if(ov.loop === 'wiggle') lr = Math.sin(w*2.2)*12;
    else if(ov.loop === 'pulse') sc *= 1 + 0.12*Math.abs(Math.sin(w*1.1)); else if(ov.loop === 'float'){ ly = Math.sin(w*0.5)*fs*0.18; lx = Math.cos(w*0.35)*fs*0.12; }
    else if(ov.loop === 'swing') lr = Math.sin(w*0.8)*18; else if(ov.loop === 'shake'){ lx = Math.sin(since*97)*fs*0.06; ly = Math.cos(since*71)*fs*0.05; } }
  const u = uAt(ov.uk, since);   // the creator's keyframes: moved, sized, turned, faded over its time
  if(u){ sc *= Math.max(0.01, u.s); alpha *= Math.max(0, Math.min(1, u.o)); }
  g.save(); g.globalAlpha = Math.max(0, alpha); if(blurPx > 0.5) g.filter = 'blur(' + Math.round(blurPx) + 'px)';
  g.font = ov.emoji ? `${fs}px "Apple Color Emoji","Noto Color Emoji","Segoe UI Emoji",sans-serif` : ovFont(ov, fs, ov.style === 'clean' ? 600 : 800);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  const lines = ov.emoji ? [txt] : wrapLines(g, txt, W*0.82), lh = fs*1.18;
  const stk = ov.emoji && STICKERS[ov.stk] ? ov.stk : '';
  const tw = stk ? fs*1.1 : Math.max(...lines.map(l => g.measureText(l).width), fs*0.6), th = stk ? fs*1.1 : lh*lines.length;
  // the place: inside the safe area (top 220 and bottom 450 of 1920 are Instagram's)
  const top = H*(220/1920) + th/2 + fs*0.3, bot = H*(1 - 450/1920) - th/2 - fs*0.3;
  let cx = Math.max(tw/2 + W*0.05, Math.min(W - tw/2 - W*0.05, ov.x*W)), cy = Math.max(top, Math.min(bot, ov.y*H)) + dy;
  if(u){ cx += u.x*W; cy += u.y*H; }
  if(ov.track && edit.length && !ov.emoji || ov.track && ov.emoji){   // follows the person / subject of the shot playing
    const e = edit[segAt(t)], lo = t - e.start, B = layerOf(e, lo, {noFx:true}), [ax, ay] = camAt(e, lo), [px, py, dw, dh] = B.rect;
    cx = Math.max(tw/2, Math.min(W - tw/2, px + ax*dw + (ov.x - 0.5)*W)); cy = Math.max(th/2, Math.min(H - th/2, py + ay*dh + (ov.y - 0.5)*H)) + dy; }
  const bs = u ? Math.max(0.2, u.s) : 1;
  ov.box = [(cx - (tw/2 + fs*0.4)*bs)/W, (cy - (th/2 + fs*0.3)*bs)/H, (tw + fs*0.8)*bs/W, (th + fs*0.6)*bs/H];
  // focus: where along the text it is sized and turned around (0.64: the O of WELCOME), so the frame can fly through one letter
  const fx = Number.isFinite(ov.focus) ? (ov.focus - 0.5)*tw : 0;
  g.translate(cx + lx + fx, cy + ly); if((u && u.r) || lr || turn) g.rotate(((u && u.r) || 0)*Math.PI/180 + (lr + turn)*Math.PI/180); g.scale(sc, sc); if(fx) g.translate(-fx, 0);
  if(glitchPx){ g.save(); g.globalAlpha *= 0.6; g.fillStyle = '#ff2a6d'; lines.forEach((l, k) => g.fillText(l, glitchPx, (k - (lines.length-1)/2)*lh)); g.fillStyle = '#05d9e8'; lines.forEach((l, k) => g.fillText(l, -glitchPx, (k - (lines.length-1)/2)*lh)); g.restore(); }
  const dark = c => { const n = parseInt(c.slice(1), 16); return ((n>>16)*0.299 + ((n>>8)&255)*0.587 + (n&255)*0.114) < 140; };
  if(stk){   // a Shubix sticker: its shape in its colour, with a sticker's white border (dark on a white sticker) and a soft shadow
    const k = fs*1.1/100, P = stkPath(stk); g.scale(k, k); g.translate(-50, -50);
    g.shadowColor = 'rgba(0,0,0,0.35)'; g.shadowBlur = fs*0.12; g.lineJoin = 'round'; g.lineWidth = 9; g.strokeStyle = ov.color.toUpperCase() === '#FFFFFF' ? '#111111' : '#FFFFFF';
    g.stroke(P); g.shadowBlur = 0; g.fillStyle = ov.color; g.fill(P, 'evenodd');
  } else if(!ov.emoji && (ov.style === 'box' || ov.style === 'tag')){
    const tag = ov.style === 'tag', pw = tw + fs*(tag ? 1.05 : 0.6), ph = th + fs*0.36, r = tag ? fs*0.5 : fs*0.2;
    g.fillStyle = ov.color; g.beginPath(); g.roundRect ? g.roundRect(-pw/2, -ph/2, pw, ph, r) : g.rect(-pw/2, -ph/2, pw, ph); g.fill();
    if(tag){ g.fillStyle = dark(ov.color) ? '#fff' : '#111'; g.beginPath(); g.arc(-pw/2 + fs*0.36, 0, fs*0.1, 0, Math.PI*2); g.fill(); g.translate(fs*0.24, 0); }   // the tag's hole, left of the text
    g.fillStyle = dark(ov.color) ? '#fff' : '#111';
    lines.forEach((l, k) => g.fillText(l, 0, (k - (lines.length-1)/2)*lh + fs*0.03));
  } else if(!ov.emoji && ov.style === 'cutout'){   // the colour fills the frame, the video shows only inside the letters (scale it up: the frame flies through them)
    if(!cutBuf) cutBuf = document.createElement('canvas');
    if(cutBuf.width !== W || cutBuf.height !== H){ cutBuf.width = W; cutBuf.height = H; }
    const q = cutBuf.getContext('2d'); q.setTransform(1, 0, 0, 1, 0, 0); q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, W, H); q.fillStyle = ov.color; q.fillRect(0, 0, W, H);
    q.setTransform(g.getTransform()); q.font = g.font; q.textAlign = 'center'; q.textBaseline = 'middle'; q.globalCompositeOperation = 'destination-out';
    lines.forEach((l, k) => q.fillText(l, 0, (k - (lines.length-1)/2)*lh));
    g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(cutBuf, 0, 0);
  } else if(!ov.emoji && ov.style === 'neon'){
    g.shadowColor = ov.color; g.shadowBlur = fs*0.6; g.fillStyle = '#fff';
    lines.forEach((l, k) => { const y = (k - (lines.length-1)/2)*lh; g.fillText(l, 0, y); g.fillText(l, 0, y); });
    g.shadowBlur = 0; g.lineWidth = fs*0.04; g.strokeStyle = ov.color; lines.forEach((l, k) => g.strokeText(l, 0, (k - (lines.length-1)/2)*lh));
  } else if(!ov.emoji && ov.style === 'outline'){   // hollow letters
    g.lineWidth = fs*0.07; g.strokeStyle = ov.color; g.shadowColor = 'rgba(0,0,0,0.5)'; g.shadowBlur = fs*0.12;
    lines.forEach((l, k) => g.strokeText(l, 0, (k - (lines.length-1)/2)*lh));
  } else if(!ov.emoji && ov.style === 'shadow'){   // a hard, offset shadow in the contrasting colour
    const off = fs*0.09; g.fillStyle = dark(ov.color) ? '#fff' : '#111';
    lines.forEach((l, k) => g.fillText(l, off, (k - (lines.length-1)/2)*lh + off));
    g.fillStyle = ov.color; lines.forEach((l, k) => g.fillText(l, 0, (k - (lines.length-1)/2)*lh));
  } else if(!ov.emoji && ov.style === 'bubble'){   // a speech bubble with a tail
    const pw = tw + fs*0.9, ph = th + fs*0.6, r = fs*0.45;
    g.fillStyle = ov.color; g.beginPath(); g.roundRect ? g.roundRect(-pw/2, -ph/2, pw, ph, r) : g.rect(-pw/2, -ph/2, pw, ph); g.fill();
    g.beginPath(); g.moveTo(-pw*0.22, ph/2 - 2); g.lineTo(-pw*0.34, ph/2 + fs*0.5); g.lineTo(-pw*0.06, ph/2 - 2); g.closePath(); g.fill();
    g.fillStyle = dark(ov.color) ? '#fff' : '#111'; lines.forEach((l, k) => g.fillText(l, 0, (k - (lines.length-1)/2)*lh + fs*0.03));
  } else if(!ov.emoji && ov.style === 'glow'){   // white letters in a soft glow of the colour
    g.shadowColor = ov.color; g.shadowBlur = fs*0.9; g.fillStyle = ov.color; lines.forEach((l, k) => g.fillText(l, 0, (k - (lines.length-1)/2)*lh));
    g.shadowBlur = fs*0.3; g.fillStyle = '#fff'; lines.forEach((l, k) => g.fillText(l, 0, (k - (lines.length-1)/2)*lh));
  } else if(!ov.emoji && ov.style === 'stack'){   // two outlines: the colour, then black, around white letters
    g.lineWidth = fs*0.34; g.strokeStyle = '#111'; lines.forEach((l, k) => g.strokeText(l, 0, (k - (lines.length-1)/2)*lh));
    g.lineWidth = fs*0.18; g.strokeStyle = ov.color; lines.forEach((l, k) => g.strokeText(l, 0, (k - (lines.length-1)/2)*lh));
    g.fillStyle = '#fff'; lines.forEach((l, k) => g.fillText(l, 0, (k - (lines.length-1)/2)*lh));
  } else if(!ov.emoji && ov.style === 'clean'){
    g.shadowColor = 'rgba(0,0,0,0.55)'; g.shadowBlur = fs*0.25; g.fillStyle = ov.color;
    lines.forEach((l, k) => g.fillText(l, 0, (k - (lines.length-1)/2)*lh));
  } else {
    if(!ov.emoji){ g.lineWidth = fs*0.16; g.strokeStyle = dark(ov.color) ? 'rgba(255,255,255,0.9)' : 'rgba(0,0,0,0.88)'; lines.forEach((l, k) => g.strokeText(l, 0, (k - (lines.length-1)/2)*lh)); }
    g.shadowColor = 'rgba(0,0,0,0.4)'; g.shadowBlur = fs*0.18; g.fillStyle = ov.color;
    lines.forEach((l, k) => g.fillText(l, 0, (k - (lines.length-1)/2)*lh));
  }
  g.restore();
  if(ovSel >= 0 && overlays[ovSel] === ov && !recording && !exporting && !coverMode){   // the one being edited: a dashed frame
    const [bx, by, bw, bh] = ov.box; g.save(); g.setLineDash([10, 8]); g.lineWidth = 3; g.strokeStyle = 'rgba(255,213,74,0.95)'; g.strokeRect(bx*W, by*H, bw*W, bh*H);
    const hr = Math.max(16, W*0.022); g.setLineDash([]); g.beginPath(); g.arc((bx + bw)*W, (by + bh)*H, hr, 0, Math.PI*2); g.fillStyle = '#ffd54a'; g.fill(); g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.55)'; g.stroke();
    g.beginPath(); g.moveTo((bx + bw)*W - hr*0.45, (by + bh)*H + hr*0.45); g.lineTo((bx + bw)*W + hr*0.45, (by + bh)*H - hr*0.45); g.strokeStyle = '#000'; g.lineWidth = 3; g.stroke(); g.restore(); }
}
function drawOverlays(t){ clearTexts(); for(const ov of overlays) if(!ov.behind || !personMask || !bgMask) drawOverlay(og, ov, t); }
// the list under "Text & stickers": edit the words, style, colour, entrance, size, when it shows
let ovTab = 'font';   // the text editor's open tab (Font, Style, Animation or Loop), the same for every text
function renderOvList(){
  const box = $('ovlist'); box.innerHTML = '';
  overlays.forEach((ov, i) => {
    if(ov.kind === 'squareFrame') return;
    const row = document.createElement('div'); row.className = 'ov' + (i === ovSel ? ' sel' : '');
    const [a, b] = ovTiming(ov);
    // the text / sticker editor (the design's frame 5): the words; Font · Style · Animation · Loop; the colour; follow the
    // person; start and end; delete. Each choice is a chip (its select stays, hidden, as the one place the value lives)
    row.innerHTML = `<div class="ovtop"><input class="ovt" maxlength="80" aria-label="Text"><button class="ovdel" title="Delete" aria-label="Delete">×</button></div>
      <div class="ovtabs" role="tablist"><button type="button" data-ovt="font">Font</button><button type="button" data-ovt="style">Style</button><button type="button" data-ovt="anim">Animation</button><button type="button" data-ovt="loop">Loop</button></div>
      <div class="ovpane" data-p="font"><div class="ovfrow"><select class="ovf" aria-label="Font"></select><label class="ovsz">Size <input type="range" min="0.3" max="4" step="0.05" aria-label="Size"></label></div>
        <div class="ovcrow"><span class="ovclab">Color</span><span class="ovc"></span><label class="ovpick" title="Any colour"><input type="color" class="ovcol" aria-label="Any colour"></label></div></div>
      <div class="ovpane" data-p="style"><select class="ovs" aria-label="Style" hidden></select><div class="ovchips" data-for="ovs"></div></div>
      <div class="ovpane" data-p="anim"><select class="ova" aria-label="Entrance" hidden></select><div class="ovchips" data-for="ova"></div><select class="ovo" aria-label="Exit" hidden></select><div class="ovchips" data-for="ovo"></div></div>
      <div class="ovpane" data-p="loop"><select class="ovl" aria-label="Keeps moving" hidden></select><div class="ovchips" data-for="ovl"></div></div>
      <div class="ovctl ovflags"><label class="tog switch"><input type="checkbox" class="ovtrk"> Follow the person</label><label class="tog switch"><input type="checkbox" class="ovbeh"> Behind the person</label></div>
      <div class="ovctl"><button class="${Button.small} ovdel2" type="button">Delete</button></div>`;   // (when it shows: moved or stretched on the timeline's Text track)
    const tk = row.querySelector('.ovtrk'); tk.checked = !!ov.track; if(isLocked('tool', 'track')) tk.parentElement.lastChild.textContent = ' 👑 Follow the person'; tk.addEventListener('change', () => { ov.track = tk.checked; if(tk.checked){ ov.x = 0.5; ov.y = ov.emoji ? 0.38 : 0.32; } redraw(); });
    const ti = row.querySelector('.ovt'); if(ov.ph){ ti.value = ''; ti.placeholder = 'Write your text'; } else ti.value = ov.text; if(ov.emoji){ ti.readOnly = true; ti.classList.add('emoji'); }
    ti.addEventListener('input', () => { ov.text = ti.value; delete ov.ph; redraw(); });
    const ss = row.querySelector('.ovs'), sa = row.querySelector('.ova');
    if(ov.emoji) ss.hidden = true;
    Object.entries(OV_STYLES).forEach(([k, v]) => ss.add(new Option(crown('text', k, v), k, false, k === ov.style)));
    Object.entries(OV_ANIMS).forEach(([k, v]) => sa.add(new Option(v, k, false, k === ov.anim)));
    ss.addEventListener('change', () => { ov.style = ss.value; redraw(); }); sa.addEventListener('change', () => { ov.anim = sa.value; redraw(); });
    const so = row.querySelector('.ovo'); Object.entries(OV_OUTS).forEach(([k, v]) => so.add(new Option(v, k, false, k === (ov.out || 'none')))); so.addEventListener('change', () => { ov.out = so.value === 'none' ? undefined : so.value; redraw(); });
    const sl = row.querySelector('.ovl'); Object.entries(OV_LOOPS).forEach(([k, v]) => sl.add(new Option(v, k, false, k === (ov.loop || 'none')))); sl.addEventListener('change', () => { ov.loop = sl.value === 'none' ? undefined : sl.value; redraw(); });
    const sf = row.querySelector('.ovf'); if(ov.emoji) sf.hidden = true;
    Object.entries(OV_FONTS).forEach(([k, v]) => sf.add(new Option(crown('font', k, v[0]), k, false, k === (ov.font || 'auto'))));
    sf.addEventListener('change', () => { ov.font = sf.value === 'auto' ? undefined : sf.value; loadFont(sf.value).then(redraw); redraw(); });
    const cs = row.querySelector('.ovc'); if(ov.emoji) cs.hidden = true;
    OV_COLORS.forEach(c => { const b2 = document.createElement('button'); b2.className = 'sw' + (c === ov.color ? ' on' : ''); b2.style.background = c; b2.title = c; b2.setAttribute('aria-label', 'Colour ' + c);
      b2.addEventListener('click', () => { ov.color = c; [...cs.children].forEach(x => x.classList.toggle('on', x === b2)); redraw(); }); cs.appendChild(b2); });
    const sz = row.querySelector('.ovsz input'); sz.value = ov.size; sz.addEventListener('input', () => { ov.size = +sz.value; redraw(); });
    const bh = row.querySelector('.ovbeh'); bh.checked = !!ov.behind; bh.addEventListener('change', () => { ov.behind = bh.checked; if(bh.checked && !personMask) $('bgstat').textContent = 'Text behind the person needs the background tools'; bgMask = null; bgFrame = -1; redrawFrame(); });
    row.querySelector('.ovdel').addEventListener('click', () => { overlays.splice(i, 1); ovSel = -1; renderOvList(); redraw(); });
    row.querySelector('.ovdel2').addEventListener('click', () => row.querySelector('.ovdel').click());
    // Font · Style · Animation · Loop (the last one chosen stays open); each select's choices as chips
    const tabTo = k => { ovTab = k; row.querySelectorAll('[data-ovt]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ovt === k))); row.querySelectorAll('.ovpane').forEach(p => { p.hidden = p.dataset.p !== k; }); };
    row.querySelectorAll('[data-ovt]').forEach(b => b.addEventListener('click', () => tabTo(b.dataset.ovt)));
    tabTo(ov.emoji && ovTab !== 'anim' && ovTab !== 'loop' ? 'anim' : ovTab);
    if(ov.emoji) row.querySelectorAll('[data-ovt="font"],[data-ovt="style"]').forEach(b => { b.hidden = true; });
    row.querySelectorAll('.ovchips').forEach(box2 => { const sel = row.querySelector('.' + box2.dataset.for);
      const paint = () => [...box2.children].forEach(c => c.setAttribute('aria-pressed', String(c.dataset.v === sel.value)));
      [...sel.options].forEach(o => { const c = document.createElement('button'); c.type = 'button'; c.className = `${Chip}`; c.dataset.v = o.value; c.textContent = o.text;
        c.addEventListener('click', () => { sel.value = o.value; sel.dispatchEvent(new Event('change')); paint(); }); box2.appendChild(c); });
      paint(); });
    const pick = row.querySelector('.ovcol'); pick.value = /^#[0-9a-f]{6}$/i.test(ov.color || '') ? ov.color : '#ffffff'; if(ov.emoji) pick.parentElement.hidden = true;
    pick.addEventListener('input', () => { ov.color = pick.value; [...cs.children].forEach(x => x.classList.remove('on')); redraw(); });
    row.addEventListener('focusin', () => { if(ovSel !== i){ ovSel = i; [...box.children].forEach((r, k) => r.classList.toggle('sel', k === i)); redraw(); } });
    box.appendChild(row);
  });
  $('ovhint').hidden = !overlays.length; out.classList.toggle('ovdrag', overlays.length > 0 || kfOpen());
  if(typeof kfSync === 'function') kfSync();   // drag texts; otherwise the page scrolls over the preview
}
$('ovtext').addEventListener('click', () => { const ov = addOverlay({ text: 'Your text', style: 'bold', color: '#FFFFFF', y: 0.4 }); const inp = $('ovlist').lastElementChild.querySelector('.ovt'); inp.focus(); inp.select(); }, SIG);
$('ovsticker').addEventListener('click', () => { $('emojis').hidden = !$('emojis').hidden; }, SIG);
// a shape: a text of one sign, in the text's colour (so every text tool works on it); ︎ keeps it a plain sign, not an emoji
$('ovshapes').addEventListener('click', e => { const b = e.target.closest('[data-shape]'); if(b) addOverlay({ text: b.dataset.shape + '︎', style: 'clean', size: 2.2 }); }, SIG);
OV_EMOJI.forEach(em => { const b = document.createElement('button'); b.textContent = em; b.className = 'em'; b.setAttribute('aria-label', 'Sticker ' + em);
  b.addEventListener('click', () => { addOverlay({ text: em, emoji: true, y: 0.5, x: 0.72, size: 1 }); $('emojis').hidden = true; }); $('emojis').appendChild(b); });
Object.entries(STICKERS).forEach(([k, s]) => { const b = document.createElement('button'); b.className = 'em'; b.setAttribute('aria-label', 'Sticker ' + s.name); b.title = s.name;
  b.innerHTML = `<svg viewBox="-6 -6 112 112" width="26" height="26" aria-hidden="true"><path d="${s.d}" fill="${s.color}" fill-rule="evenodd" stroke="${s.color === '#FFFFFF' ? '#111' : '#fff'}" stroke-width="8" paint-order="stroke"/></svg>`;
  b.addEventListener('click', () => { addOverlay({ stk: k, y: 0.5, x: 0.72, size: 1 }); $('emojis').hidden = true; }); $('emojis').appendChild(b); });
$('ovtpl').addEventListener('change', e => { const k = e.target.value; e.target.value = ''; if(k) addTemplate(k); }, SIG);
$('ovpreset').addEventListener('change', e => { const p = OV_PRESETS[e.target.value]; e.target.value = ''; if(p) addOverlay(p); }, SIG);
// drag on the preview: the item under the finger moves with it (a tap selects it)
{ let drag = null; const fingers = new Map();
  const at = ev => { const r = out.getBoundingClientRect(); return [(ev.clientX - r.left)/r.width, (ev.clientY - r.top)/r.height]; };
  // a text's size: two fingers on it (pinch), or its corner handle dragged away from / toward its middle
  const OV_MIN = 0.3, OV_MAX = 4;
  const midOf = ov => { const [bx, by, bw, bh] = ov.box, r = out.getBoundingClientRect(); return [r.left + (bx + bw/2)*r.width, r.top + (by + bh/2)*r.height]; };
  const spread = () => { const p = [...fingers.values()]; return Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) || 1; };
  out.addEventListener('pointerdown', ev => {
    if(recording) return;
    fingers.set(ev.pointerId, [ev.clientX, ev.clientY]);
    if(fingers.size === 2 && drag && drag.i != null && overlays[drag.i]){ const ov = overlays[drag.i]; drag = { i: drag.i, pinch: true, d0: spread(), s0: ov.size || 1 }; try{ out.setPointerCapture(ev.pointerId); }catch(e){} ev.preventDefault(); return; }
    const [x, y] = at(ev), t = playing ? curTime() : pos || 0;
    if(ovSel >= 0 && overlays[ovSel] && overlays[ovSel].box){ const ov = overlays[ovSel], [bx, by, bw, bh] = ov.box, r = out.getBoundingClientRect(), [a0, b0] = ovTiming(ov);
      const hx = r.left + (bx + bw)*r.width, hy = r.top + (by + bh)*r.height;
      if(t >= a0 && t < b0 && Math.hypot(ev.clientX - hx, ev.clientY - hy) < 28){ const [mx, my] = midOf(ov);
        drag = { i: ovSel, handle: true, d0: Math.hypot(ev.clientX - mx, ev.clientY - my) || 1, s0: ov.size || 1, mx, my }; out.setPointerCapture(ev.pointerId); ev.preventDefault(); return; } }
    for(let i = overlays.length - 1; i >= 0; i--){ const ov = overlays[i], [a, b] = ovTiming(ov); if(!ov.box || !(t >= a && t < b)) continue;
      const [bx, by, bw, bh] = ov.box; if(x >= bx && x <= bx + bw && y >= by && y <= by + bh){
        drag = { i, dx: x - ov.x, dy: y - ov.y }; ovSel = i; out.setPointerCapture(ev.pointerId); renderOvList(); ev.preventDefault(); redraw(); return; } }
    // layers (photos and videos on top): moved by dragging them, resized by their corner, on the picture itself
    { const r = out.getBoundingClientRect(), L0 = layers[lySel];
      if(L0 && L0._box && lyOn(L0, t)){ const [bx, by, bw, bh] = L0._box, hx = r.left + (bx + bw)*r.width, hy = r.top + (by + bh)*r.height;
        if(Math.hypot(ev.clientX - hx, ev.clientY - hy) < 28){ const mx = r.left + (bx + bw/2)*r.width, my = r.top + (by + bh/2)*r.height;
          drag = { ly: lySel, size: true, d0: Math.hypot(ev.clientX - mx, ev.clientY - my) || 1, s0: L0.s, mx, my }; try{ out.setPointerCapture(ev.pointerId); }catch(e){} ev.preventDefault(); return; } }
      for(let i = layers.length - 1; i >= 0; i--){ const L = layers[i]; if(!L._box || !lyOn(L, t) || L.brand === 'auto' && L.role === 'end') continue;
        const [bx, by, bw, bh] = L._box; if(x >= bx && x <= bx + bw && y >= by && y <= by + bh){
          if(ovSel >= 0){ ovSel = -1; renderOvList(); }
          lySel = i; drag = { ly: i, dx: x - L.x, dy: y - L.y, moved: false }; try{ out.setPointerCapture(ev.pointerId); }catch(e){} ev.preventDefault(); lyUI(); redrawFrame(); return; } } }
    if(ovSel >= 0){ ovSel = -1; renderOvList(); redraw(); }
    if(kfOpen() && edit.length){   // the keyframe panel is open: dragging the picture moves the shot (a keyframe at the playhead)
      if(playing){ pos = curTime(); stopAll(); }
      const T = kfTarget(), u = T && (uAt(T.obj.uk, kfLocal(T)) || UK0);
      if(T){ drag = { shot: true, x0: x, y0: y, ux: u.x, uy: u.y }; out.setPointerCapture(ev.pointerId); ev.preventDefault(); kfSync(); }
    }
  }, SIG);
  out.addEventListener('pointermove', ev => { if(fingers.has(ev.pointerId)) fingers.set(ev.pointerId, [ev.clientX, ev.clientY]); if(!drag) return; const [x, y] = at(ev);
    if(drag.pinch || drag.handle){ const ov = overlays[drag.i]; if(!ov) return;
      const f = drag.pinch ? (fingers.size === 2 ? spread()/drag.d0 : 1) : Math.hypot(ev.clientX - drag.mx, ev.clientY - drag.my)/drag.d0;
      ov.size = Math.round(Math.max(OV_MIN, Math.min(OV_MAX, drag.s0*f))*100)/100; redraw(); return; }
    if(drag.shot){ kfSet({ x: drag.ux + x - drag.x0, y: drag.uy + y - drag.y0 }); return; }
    if(drag.ly != null){ const L = layers[drag.ly]; if(!L) return;
      if(drag.size) L.s = Math.round(Math.max(0.1, Math.min(1.2, drag.s0*Math.hypot(ev.clientX - drag.mx, ev.clientY - drag.my)/drag.d0))*100)/100;
      else { L.x = Math.max(0, Math.min(1, x - drag.dx)); L.y = Math.max(0, Math.min(1, y - drag.dy)); }
      drag.moved = true; if(!playing) redrawFrame(); return; }
    const ov = overlays[drag.i]; if(!ov) return;
    ov.x = Math.max(0.05, Math.min(0.95, x - drag.dx)); ov.y = Math.max(0.05, Math.min(0.95, y - drag.dy)); ov.placed = true; redraw(); }, SIG);
  const end = ev => { fingers.delete(ev.pointerId); if(drag && drag.ly != null){ if(drag.moved) lyUI(); drag = null; return; } if(drag && (drag.pinch || drag.handle)){ if(drag.pinch && fingers.size) return; renderOvList(); } drag = null; };
  out.addEventListener('pointerup', end, SIG); out.addEventListener('pointercancel', end, SIG); }

/* ---- ◆ Keyframes: the creator animates a shot or a text: position, zoom, rotation, opacity, with an ease ----
 * The target is the selected text / sticker, else the shot under the playhead. Moving a slider (or dragging the picture)
 * writes a keyframe at the playhead, as in the big editors: on a keyframe it changes it, between keyframes it adds one
 * holding the in-between values. The shot or text moves from keyframe to keyframe; each keyframe's ease shapes the move
 * into it. Ready-made moves fill the keyframes in one tap. Saved with the Reel. */
let talkKfs = null, kfTimer = 0, kfLast = 0;
const KF_NEAR = 0.04;
let kfClipboard = [];
const KF_SL = { x: { min: -1, max: 1, step: 0.005, show: v => Math.round(v*100) + '%' }, y: { min: -1, max: 1, step: 0.005, show: v => Math.round(v*100) + '%' },
  s: { min: 0.1, max: 4, step: 0.01, show: v => v.toFixed(2) + '×' }, r: { min: -360, max: 360, step: 1, show: v => Math.round(v) + '°' }, o: { min: 0, max: 1, step: 0.01, show: v => Math.round(v*100) + '%' } };
const KF_NAME = { x: 'Move ↔', y: 'Move ↕', s: 'Zoom', r: 'Rotate', o: 'Opacity' };
const KF_EASE = { inOut: 'Smooth', lin: 'Linear', outCubic: 'Ease out', inQuad: 'Ease in', outBack: 'Overshoot', outExpo: 'Fast stop', bezier: 'Bezier', hold: 'Hold (jump)' };
const kq = (t, v = {}, ez) => ({ ...UK0, ...v, t, ...(ez ? { ez } : {}) });
const KF_PRESETS = {
  zoomin: { name: 'Slow zoom in', make: d => [kq(0), kq(d, { s: 1.3 }, 'lin')] },
  zoomout: { name: 'Slow zoom out', make: d => [kq(0, { s: 1.3 }), kq(d, {}, 'outCubic')] },
  panlr: { name: 'Pan left → right', make: d => [kq(0, { s: 1.3, x: 0.1 }), kq(d, { s: 1.3, x: -0.1 }, 'inOut')] },
  panud: { name: 'Pan up', make: d => [kq(0, { s: 1.3, y: -0.08 }), kq(d, { s: 1.3, y: 0.08 }, 'inOut')] },
  punch: { name: 'Zoom punch', make: d => [kq(0, { s: 1.3 }), kq(Math.min(0.3, d), {}, 'outBack')] },
  popin: { name: 'Pop in', make: d => [kq(0, { s: 0.2, o: 0 }), kq(Math.min(0.35, d), {}, 'outBack')] },
  spinin: { name: 'Spin in', make: d => [kq(0, { s: 0.3, r: -180, o: 0 }), kq(Math.min(0.5, d), {}, 'outCubic')] },
  slidein: { name: 'Slide in from left', make: d => [kq(0, { x: -1 }), kq(Math.min(0.4, d), {}, 'outExpo')] },
  rise: { name: 'Rise in', make: d => [kq(0, { y: 0.12, o: 0 }), kq(Math.min(0.4, d), {}, 'outCubic')] },
  fade: { name: 'Fade in + out', make: d => { const f = Math.min(0.3, d/3); return [kq(0, { o: 0 }), kq(f, {}, 'inOut'), kq(d - f), kq(d, { o: 0 }, 'inOut')]; } },
  tilt: { name: 'Tilt + zoom', make: d => [kq(0, { s: 1.15, r: -6 }), kq(d, { s: 1.15, r: 6 }, 'inOut')] },
};
function kfOpen(){ const b = $('kfbox'); return !!(b && b.open); }
function kfNow(){ return Math.max(0, playing ? curTime() : pos || 0); }
function kfTarget(){
  if(!edit.length) return null;
  if(ovSel >= 0 && overlays[ovSel]){ const ov = overlays[ovSel], [a, b] = ovTiming(ov);
    return { what: 'text', obj: ov, a, b: Math.max(a + 0.05, b), name: ov.emoji ? 'Sticker ' + ov.text : 'Text “' + (ov.text.length > 22 ? ov.text.slice(0, 21) + '…' : ov.text) + '”' }; }
  const i = segAt(kfNow()), e = edit[i];
  return { what: 'shot', obj: e, i, a: e.start, b: e.end, name: 'Shot ' + (i + 1) + ' · ' + sources[e.src].name.replace(/\.[^.]+$/, '') };
}
function kfLocal(T){ return Math.max(0, Math.min(T.b - T.a - 0.01, kfNow() - T.a)); }
function kfAtHead(T){ const l = kfLocal(T); return (T.obj.uk || []).find(q => Math.abs(q.t - l) < KF_NEAR) || null; }
function kfSeek(t){
  if(playing){ stopAll(); }
  pos = Math.max(0, Math.min(buf.duration - 0.01, t)); const i = segAt(pos); kfSync();   // the panel follows at once, the picture once decoded
  return Promise.all([edit[i-1] ? prepare(i-1, edit[i-1].end - 0.01) : 0, prepare(i, pos)]).then(() => { drawFrame(pos); drawTimeline(); kfSync(); });
}
// write values at the playhead: change the keyframe there, or add one holding the in-between values
function kfSet(vals){
  const T = kfTarget(); if(!T) return;
  if(playing){ pos = curTime(); stopAll(); }
  const L = T.obj.uk || (T.obj.uk = []), l = kfLocal(T);
  let k = kfAtHead(T);
  if(!k){ const u = uAt(L, l) || UK0; k = { x: u.x, y: u.y, s: u.s, r: u.r, o: u.o, t: l, ez: 'inOut' }; L.push(k); L.sort((p, q) => p.t - q.t); }
  for(const [n, v] of Object.entries(vals)){ const c = KF_SL[n]; k[n] = Math.max(c.min, Math.min(c.max, v)); }
  redraw(); kfSync(); kfListSoon();
}
let kfListT = 0; function kfListSoon(){ clearTimeout(kfListT); kfListT = setTimeout(() => { if(!playing) renderEDL(true); }, 400); }
function kfSoon(){ const now = performance.now(); if(now - kfLast > 120){ kfLast = now; kfSync(); } else if(!kfTimer) kfTimer = setTimeout(() => { kfTimer = 0; kfLast = performance.now(); kfSync(); }, 130); }
function kfSync(){
  if(!kfOpen()) return;
  const T = kfTarget(), box = $('kfbox');
  box.classList.toggle('none', !T);
  if(!T){ $('kftarget').textContent = 'Make the edit first'; return; }
  $('kftarget').textContent = T.name + ' · ' + fmt(T.a) + ' → ' + fmt(T.b);
  const L = T.obj.uk || [], l = kfLocal(T), u = uAt(L, l) || UK0, k = kfAtHead(T);
  for(const n of UK_PROPS){ const inp = $('kf_' + n); if(document.activeElement !== inp) inp.value = u[n]; $('kfv_' + n).textContent = KF_SL[n].show(u[n]); }
  $('kfadd').textContent = k ? '◆ On a keyframe' : '◇ Add keyframe'; $('kfadd').classList.toggle('on', !!k);
  $('kfdel').disabled = !k; $('kfease').disabled = !k || L.indexOf(k) === 0; $('kfease').value = k ? (k.ez || 'inOut') : 'inOut';
  $('kfcopy').disabled = !L.length; $('kfpaste').disabled = !kfClipboard.length;
  $('kfprev').disabled = !L.some(q => q.t < l - KF_NEAR); $('kfnext').disabled = !L.some(q => q.t > l + KF_NEAR); $('kfclear').disabled = !L.length;
  $('kfinfo').textContent = !L.length ? 'No keyframes: move a slider (or drag the picture) to add one here.'
    : L.length === 1 ? '1 keyframe: a fixed setting. Move the playhead and change something to animate.' : L.length + ' keyframes';
  // the strip: the target's time, its keyframes (◆) and the playhead
  const cv = $('kftl'), dpr = window.devicePixelRatio || 1, w = Math.max(1, Math.round(cv.clientWidth*dpr)), h = Math.round(34*dpr), D = T.b - T.a;
  cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.clearRect(0, 0, w, h);
  g.fillStyle = css('--line') || '#333'; g.fillRect(0, h/2 - 3*dpr, w, 6*dpr);
  for(let k2 = 1; k2 < L.length; k2++){ const x0 = L[k2-1].t/D*w, x1 = L[k2].t/D*w; g.fillStyle = 'rgba(255,213,74,0.55)'; g.fillRect(x0, h/2 - 3*dpr, x1 - x0, 6*dpr); }
  const ph = l/D*w;
  for(const q of L){ const x = Math.min(w - 7*dpr, Math.max(7*dpr, q.t/D*w)), r = 7*dpr; g.beginPath(); g.moveTo(x, h/2 - r); g.lineTo(x + r, h/2); g.lineTo(x, h/2 + r); g.lineTo(x - r, h/2); g.closePath();
    g.fillStyle = q === k ? '#FFD54A' : '#fff'; g.fill(); g.lineWidth = 1.5*dpr; g.strokeStyle = '#000'; g.stroke(); }
  g.fillStyle = css('--hot') || '#ff3d6e'; g.fillRect(Math.round(ph) - dpr, 0, 2*dpr, h);
}
for(const n of UK_PROPS){ const c = KF_SL[n], row = document.createElement('label'); row.className = 'kfsl';
  row.innerHTML = `<span>${KF_NAME[n]}</span><input type="range" id="kf_${n}" min="${c.min}" max="${c.max}" step="${c.step}" aria-label="${KF_NAME[n]}"><b id="kfv_${n}"></b>`;
  row.querySelector('input').addEventListener('input', ev => kfSet({ [n]: +ev.target.value }), SIG);
  row.querySelector('input').addEventListener('dblclick', () => kfSet({ [n]: UK0[n] }), SIG);   // double-tap: back to normal
  $('kfsliders').appendChild(row); }
Object.entries(KF_EASE).forEach(([k, v]) => $('kfease').add(new Option(v, k)));
Object.entries(KF_PRESETS).forEach(([k, v]) => $('kfpreset').add(new Option(v.name, k)));
$('kfbox').addEventListener('toggle', () => { out.classList.toggle('ovdrag', overlays.length > 0 || kfOpen()); kfSync(); }, SIG);
$('kfadd').addEventListener('click', () => { const T = kfTarget(); if(T && !kfAtHead(T)) kfSet({}); }, SIG);
$('kfdel').addEventListener('click', () => { const T = kfTarget(), k = T && kfAtHead(T); if(!k) return; T.obj.uk.splice(T.obj.uk.indexOf(k), 1); if(!T.obj.uk.length) delete T.obj.uk; redraw(); kfSync(); kfListSoon(); }, SIG);
$('kfclear').addEventListener('click', () => { const T = kfTarget(); if(T){ delete T.obj.uk; redraw(); kfSync(); kfListSoon(); } }, SIG);
$('kfcopy').addEventListener('click', () => { const T = kfTarget(); kfClipboard = T && T.obj.uk ? T.obj.uk.map(q => ({ ...q })) : []; kfSync(); });
$('kfpaste').addEventListener('click', () => { const T = kfTarget(); if(!T || !kfClipboard.length) return; const max = Math.max(0, T.b - T.a - 0.01); T.obj.uk = kfClipboard.map(q => ({ ...q, t: Math.min(max, Math.max(0, q.t)) })).sort((a,b) => a.t - b.t); redraw(); kfSync(); kfListSoon(); });
$('kfease').addEventListener('change', ev => { const T = kfTarget(), k = T && kfAtHead(T); if(k){ k.ez = ev.target.value; redraw(); kfSync(); } }, SIG);
$('kfprev').addEventListener('click', () => { const T = kfTarget(); if(!T) return; const l = kfLocal(T), q = (T.obj.uk || []).filter(x => x.t < l - KF_NEAR).pop(); if(q) kfSeek(T.a + q.t); }, SIG);
$('kfnext').addEventListener('click', () => { const T = kfTarget(); if(!T) return; const l = kfLocal(T), q = (T.obj.uk || []).find(x => x.t > l + KF_NEAR); if(q) kfSeek(T.a + q.t); }, SIG);
$('kfpreset').addEventListener('change', ev => { const p = KF_PRESETS[ev.target.value]; ev.target.value = ''; const T = kfTarget(); if(!p || !T) return;
  T.obj.uk = p.make(Math.max(0.05, T.b - T.a - 0.01)); kfSeek(T.a + 0.001); kfListSoon(); }, SIG);
// the strip: tap to move the playhead inside the shot or text (a tap near a keyframe lands on it)
$('kftl').addEventListener('pointerdown', ev => { const T = kfTarget(); if(!T) return; const r = $('kftl').getBoundingClientRect(), D = T.b - T.a;
  let l = Math.max(0, Math.min(1, (ev.clientX - r.left)/r.width))*D;
  const near = (T.obj.uk || []).find(q => Math.abs(q.t - l)/D*r.width < 12); if(near) l = near.t;
  kfSeek(T.a + Math.min(l, D - 0.01)); }, SIG);

/* ---- the background behind the person: blurred, a colour, a photo; and text behind the person ----
 * The person is found in every frame (MediaPipe Selfie Segmentation in a worker) on the finished picture, just before the
 * text: the frame fitted into 256x256 (letterboxed), a soft mask back at full size; the person is drawn over the new
 * background, and texts marked "behind the person" go between the two. The preview uses the mask of the frame before
 * (it arrives a few ms later; when paused the frame is drawn again with its own), the export waits for each frame's own. */
let bgMode = 'none', bgColor = '#1DB954', bgImg = null, bgFile = null, bgMask = null, bgBusy = false, bgErr = '', bgFrame = -1;
const segC = Object.assign(document.createElement('canvas'), {width:256, height:256}), segG = segC.getContext('2d', {willReadFrequently:true});
const mC = Object.assign(document.createElement('canvas'), {width:256, height:256}), mG = mC.getContext('2d');
let rawC = null, rawG = null, perC = null, perG = null;
const bgNeeded = () => bgMode !== 'none' || overlays.some(o => o.behind);
function segRegion(){ const W = out.width, H = out.height, k = 256/Math.max(W, H); return [W*k, H*k, (256 - W*k)/2, (256 - H*k)/2]; }
// the finished frame (before text) into the 256x256 letterbox, as RGBA
function segInput(){ const [w, h, ox, oy] = segRegion(); segG.fillStyle = '#000'; segG.fillRect(0,0,256,256); segG.drawImage(out, ox, oy, w, h); return segG.getImageData(0,0,256,256).data; }
function setMask(m){ const id = mG.createImageData(256, 256); for(let i=0;i<65536;i++){ const a = Math.max(0, Math.min(1, (m[i] - 0.25)/0.5)); id.data[i*4+3] = Math.round(a*255); } mG.putImageData(id, 0, 0); bgMask = true; }
async function maskNow(){   // export: this frame's own mask
  if(!personMask || bgErr) return;
  try{ setMask(await personMask(segInput())); }catch(err){ bgErr = String(err && err.message || err); bgStat(); }
}
function maskSoon(t){   // preview: ask for the next one, use it when it comes (paused: once per frame, then drawn again)
  const key = playing ? -1 : Math.round(t*1000);
  if(!personMask || bgBusy || bgErr || (key >= 0 && key === bgFrame)) return;
  bgBusy = true; const data = segInput();
  personMask(data).then(m => { setMask(m); bgBusy = false; bgFrame = key; if(!playing && key >= 0) redrawFrame(); }, err => { bgBusy = false; bgErr = String(err && err.message || err); bgStat(); });
}
const redrawFrame = () => { if(!playing && edit.length) drawFrame(pos || 0.3); };
function bgStat(){ $('bgstat').textContent = bgErr ? 'Background effects do not work on this phone.' : (bgMode === 'photo' && !bgImg ? 'Choose a photo' : ''); }
function bgPass(t){
  if(!bgNeeded() || !personMask) return;
  if(!exporting) maskSoon(t);
  if(!bgMask) return;
  const W = out.width, H = out.height;
  if(!rawC || rawC.width !== W || rawC.height !== H){ rawC = Object.assign(document.createElement('canvas'), {width:W, height:H}); rawG = rawC.getContext('2d'); perC = Object.assign(document.createElement('canvas'), {width:W, height:H}); perG = perC.getContext('2d'); }
  rawG.globalCompositeOperation = 'copy'; rawG.drawImage(out, 0, 0); rawG.globalCompositeOperation = 'source-over';
  // the person: the frame where the mask is (the mask's letterboxed part stretched back over the frame)
  const [w, h, ox, oy] = segRegion();
  perG.globalCompositeOperation = 'copy'; perG.drawImage(mC, ox, oy, w, h, 0, 0, W, H);
  perG.globalCompositeOperation = 'source-in'; perG.drawImage(rawC, 0, 0); perG.globalCompositeOperation = 'source-over';
  // the background
  og.save();
  if(bgMode === 'blur'){ og.filter = `blur(${Math.round(Math.max(W, H)/90)}px)`; og.drawImage(rawC, -W*0.03, -H*0.03, W*1.06, H*1.06); og.filter = 'none'; }
  else if(bgMode === 'color'){ og.fillStyle = bgColor; og.fillRect(0, 0, W, H); }
  else if(bgMode === 'photo' && bgImg){ const r = Math.max(W/bgImg.width, H/bgImg.height); og.drawImage(bgImg, (W - bgImg.width*r)/2, (H - bgImg.height*r)/2, bgImg.width*r, bgImg.height*r); }
  og.restore();
  for(const ov of overlays) if(ov.behind) drawOverlay(og, ov, t);   // text behind the person
  og.drawImage(perC, 0, 0);
}
$('bgmode').addEventListener('click', e => { const b = e.target.closest('button'); if(!b || recording) return; bgMode = b.dataset.b;
  [...$('bgmode').children].forEach(x => x.setAttribute('aria-pressed', String(x === b)));
  $('bgrow').hidden = bgMode !== 'color' && bgMode !== 'photo'; $('bgcolors').hidden = bgMode !== 'color'; $('bgpick').hidden = bgMode !== 'photo';
  if(!personMask && bgMode !== 'none') bgErr = 'not built in'; bgStat(); bgMask = null; bgFrame = -1; redrawFrame(); }, SIG);
['#1DB954','#FFFFFF','#111111','#FFD54A','#FF6FD8','#4DA3FF'].forEach(c => { const b = document.createElement('button'); b.className = 'sw' + (c === bgColor ? ' on' : ''); b.style.background = c; b.setAttribute('aria-label', 'Background ' + c);
  b.addEventListener('click', () => { bgColor = c; [...$('bgcolors').children].forEach(x => x.classList.toggle('on', x === b)); redrawFrame(); }); $('bgcolors').appendChild(b); });
$('bgpick').addEventListener('click', () => $('bgfile').click(), SIG);
$('bgfile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if(!f) return;
  void showablePhoto(f).catch(() => f).then(f => { bgFile = f; const im = new Image(); im.onload = () => { bgImg = im; bgStat(); redrawFrame(); }; im.onerror = () => { $('bgstat').textContent = 'This photo cannot be read here.'; }; im.src = URL.createObjectURL(f); }); }, SIG);
// the song as speech recognition wants it: 16 kHz mono, the vocal band (drums and bass mostly out), normalised, as WAV
async function songWav(src = mono, sr = buf.sampleRate, from = 0){
  const a = Math.round(from*sr), len = Math.min(src.length - a, Math.round(180*sr)), n16 = Math.max(1, Math.ceil(len*16000/sr));
  const oc = new OfflineAudioContext(1, n16, 16000), b = oc.createBuffer(1, len, sr); b.copyToChannel(src.slice(a, a + len), 0);
  const s2 = oc.createBufferSource(); s2.buffer = b;
  const hp = oc.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 150;
  const lp = oc.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 4200;
  s2.connect(hp); hp.connect(lp); lp.connect(oc.destination); s2.start();
  const y = (await oc.startRendering()).getChannelData(0); let pk = 0; for(let i=0;i<y.length;i++) if(Math.abs(y[i]) > pk) pk = Math.abs(y[i]);
  const gain = pk > 0 ? 0.9/pk : 1, dv = new DataView(new ArrayBuffer(44 + y.length*2)), str = (o, x) => { for(let i=0;i<x.length;i++) dv.setUint8(o+i, x.charCodeAt(i)); };
  str(0,'RIFF'); dv.setUint32(4, 36 + y.length*2, true); str(8,'WAVE'); str(12,'fmt '); dv.setUint32(16,16,true); dv.setUint16(20,1,true); dv.setUint16(22,1,true);
  dv.setUint32(24,16000,true); dv.setUint32(28,32000,true); dv.setUint16(32,2,true); dv.setUint16(34,16,true); str(36,'data'); dv.setUint32(40, y.length*2, true);
  for(let i=0;i<y.length;i++) dv.setInt16(44 + i*2, Math.max(-32768, Math.min(32767, Math.round(y[i]*gain*32767))), true);
  return dv.buffer;
}
const capCache = new Map(); let musicKey = '', capAll = null;
// The words are transcribed once for the whole song (up to 3 minutes, from where the part starts if it starts later)
// and the part's words are taken from them: changing the part costs nothing and the words keep their sung timing.
function shiftCaptions(){
  if(!capAll) return;
  const a = (vo && kind !== 'talk') ? 0 : secStart - capAll.from, L = buf.duration;
  capWords = capAll.words.filter(w => w.end > a + 0.05 && w.start < a + L - 0.05).map(w => ({ ...w, start: Math.max(0, w.start - a), end: Math.min(L, w.end - a) }));
  capLines = buildCapLines(capWords); capPlanText(); markKeyWords(capLines); redraw(); if(trTo) translateSoon(); planCaptionsSoon();
}
function capStat(t, err){ const el = $('capstat'); el.textContent = t || '';
  if(!t) tasks.clear('caps'); else if(/…$/.test(t)) tasks.start('caps', 'voice', 'Captions', t.replace(/…$/, '')); else if(err) tasks.fail('caps', t); else if(tasks.has('caps')) tasks.done('caps', t); el.style.color = err ? 'var(--drop)' : ''; }
async function loadCaptions(){
  if(!capsOn || !buf) return;
  const tk = kind === 'talk' && talk, vk = !tk && vo, W = tk || vk ? null : song ? song.buf : buf, M = tk ? talk.voice : vk ? vo.pcm : song ? song.mono : mono, sr = tk ? talk.sr : vk ? vo.sr : W.sampleRate;
  const from = !tk && !vk && secStart + buf.duration > 179 ? secStart : 0;   // a part past 3 minutes: from where it starts
  const lang = $('caplang').value, key = (tk ? 'talk|' + talk.sig : vk ? 'vo|' + vo.key : song ? song.key : musicKey) + '|' + from.toFixed(2) + '|' + lang, token = musicToken;
  if(capCache.has(key)){ capAll = capCache.get(key); capKeyNow = key; shiftCaptions(); capStat(capWords.length + ' words'); return; }
  capStat(tk || vk ? 'Listening to what is said…' : 'Listening to the words of the song…');
  try{
    const wav = await songWav(M, sr, from);
    const r = await apiFetch('/api/studio/transcribe?lang=' + encodeURIComponent(lang), { method:'POST', headers:{'Content-Type':'audio/wav'}, body: wav, signal: ac.signal });
    const res = await r.json().catch(()=>({}));
    if(!r.ok) throw new Error((res.error && res.error.message) || ('Captions failed (' + r.status + ').'));
    if(token !== musicToken) return;
    capAll = { from, words: Array.isArray(res.words) ? res.words : [] }; capCache.set(key, capAll); capKeyNow = key;
    if(tk && dropRetakes(lang)) return;   // the talk is made again without its retakes (its words already moved with it)
    shiftCaptions();
    capStat(capWords.length ? capWords.length + ' words found' + (res.language && res.language !== 'auto' ? ' (' + res.language + ')' : '') + (res.charged ? ' · ' + res.charged + ' credit' + (res.charged > 1 ? 's' : '') : '') : 'No words in this song (instrumental?)');
    redraw();
  }catch(err){ if(!(err && err.name === 'AbortError')) { console.warn('captions failed:', err); capStat('Captions could not be made this time. Please try again.', true); } }
}
(async () => {   // is speech recognition set up on this server?
  try{ const r = await fetch('/api/studio/transcribe', { signal: ac.signal }); if(!r.ok) return; const j = await r.json(); if(!j || !j.available) return;
    if(j.planAi === false){ $('capwrap').hidden = false; $('caps').disabled = true; $('capwrap').title = 'Captions from the song are part of the Editor and Pro plans'; $('capwrap').lastChild.textContent = ' Captions from the song · Editor and Pro plans'; return; }
    $('capwrap').hidden = false; if(j.credits) $('capwrap').title = 'Uses ' + j.credits + ' credit' + (j.credits > 1 ? 's' : '') + ' per song';
    autoCaptions(); }catch(e){}
})();
// a Talking Reel gets its captions by itself (what is said, on screen: most people watch with the sound off), once the
// server can make them for this person; a creator who turns them off is not given them again
let capsTouched = false;
// what the creator chose on the Vlog page before the Reel was made (captions on or off, the language spoken, pictures
// for what you say, an AI dub): done by itself once, as soon as the talk is in, so nothing is asked after the Reel
// (the owner, 2026-12-03: "ye sab before dikhana chahiye, na ki after reels user kuch kare")
let talkPrefs = null, talkPrefsDone = false;
function setTalkPrefs(p){
  talkPrefs = p && typeof p === 'object' ? p : null; talkPrefsDone = false;
  if(talkPrefs && typeof talkPrefs.lang === 'string' && [...$('caplang').options].some(o => o.value === talkPrefs.lang)) $('caplang').value = talkPrefs.lang;
  if(talkPrefs){ capAi = talkPrefs.aiCaps !== false; $('capai').checked = capAi; }
}
async function applyTalkPrefs(){
  if(!talkPrefs || talkPrefsDone || kind !== 'talk' || !talk) return;
  talkPrefsDone = true; const p = talkPrefs;
  try{
    if(p.broll && aiPicture) await brollAuto();   // it needs the words: captions are read for it
    if(p.captions === false && capsOn) await setCaptions(false);
    if(p.dub && tts && tts.voices.length && [...$('dublang').options].some(o => o.value === p.dub)){
      // the voice chosen with it on the Vlog page, when the studio has it (else its first)
      if(p.dubVoice && tts.voices.some(v => v.key === p.dubVoice)){ dubVoice = p.dubVoice; $('dubvoice').value = p.dubVoice; }
      dubLang = p.dub; $('dublang').value = p.dub; await makeDub();
    }
  }catch(e){ /* each one is still in Captions, to do by hand */ }
}
function autoCaptions(){
  if(kind !== 'talk' || !talk || keepSaved || $('capwrap').hidden) return;
  if(talkPrefs && talkPrefs.captions === false) capsTouched = true;   // asked for none: never put on by itself
  if(capsTouched || capsOn || $('caps').disabled){ applyTalkPrefs(); return; }
  setCaptions(true).then(applyTalkPrefs, applyTalkPrefs);
}
$('caps').addEventListener('change', e=>{ if(e.isTrusted) capsTouched = true; capsOn = e.target.checked; $('caprow').hidden = !capsOn; if(capsOn) loadCaptions(); else { capStat(''); redraw(); } });
$('caplang').addEventListener('change', ()=>{ if(capsOn) loadCaptions(); });
$('capai').addEventListener('change', e => { capAi = e.target.checked; $('capainote').textContent = ''; if(capAi) planCaptionsSoon(); redraw(); saveNow(); }, SIG);
$('tstyle').addEventListener('click', e=>{ const b = e.target.closest('button'); if(!b) return; textStyle = b.dataset.t; if(capAi && capPlan){ capAi = false; $('capai').checked = false; } [...$('tstyle').children].forEach(x=>x.setAttribute('aria-pressed', x===b)); redraw(); });
function drawSafe(){
  const W=out.width, H=out.height; if(aspect!=='9:16') return;
  og.save(); og.fillStyle='rgba(255,40,80,0.18)';
  og.fillRect(0,0,W,H*220/1920); og.fillRect(0,H-H*450/1920,W,H*450/1920); og.fillRect(W-W*120/1080,H*0.45,W*120/1080,H*0.55-H*450/1920);
  og.strokeStyle='rgba(255,255,255,0.5)'; og.setLineDash([12,10]); og.lineWidth=3;
  og.strokeRect(0,(H-H*1440/1920)/2,W,H*1440/1920);   // 3:4 profile grid crop
  og.fillStyle='rgba(255,255,255,0.85)'; og.font=`600 ${Math.round(W*0.026)}px system-ui, sans-serif`; og.textAlign='center';
  og.fillText('Instagram UI (keep text out)', W/2, H*110/1920); og.fillText('Caption / username', W/2, H-H*225/1920);
  og.restore();
}
const grainC = (()=>{ const c=document.createElement('canvas'); c.width=c.height=256; const g=c.getContext('2d'), im=g.createImageData(256,256);
  for(let i=0;i<im.data.length;i+=4){ const v=Math.random()*255; im.data[i]=im.data[i+1]=im.data[i+2]=v; im.data[i+3]=255; } g.putImageData(im,0,0); return c; })();
let grainPat = null;
function grain(g, amt){   // film grain: shifts every frame, very light
  if(!amt) return; if(!grainPat) grainPat = g.createPattern(grainC, 'repeat');
  g.save(); g.globalCompositeOperation='overlay'; g.globalAlpha=amt; g.translate(Math.random()*256, Math.random()*256);
  g.fillStyle=grainPat; g.fillRect(-256,-256,out.width+512,out.height+512); g.restore();
}
function vignette(g, amt){
  const W=out.width, H=out.height, gr = g.createRadialGradient(W/2,H/2,Math.min(W,H)*0.35,W/2,H/2,Math.hypot(W,H)*0.62);
  gr.addColorStop(0,'rgba(0,0,0,0)'); gr.addColorStop(1,`rgba(0,0,0,${amt})`); g.fillStyle=gr; g.fillRect(0,0,W,H);
}
// mask transition: new shot drawn through a soft-edged shape over the previous shot
function maskReveal(e, local, p, kind){
  const W=out.width, H=out.height; fitBufs();
  gA.globalCompositeOperation='source-over'; gA.clearRect(0,0,W,H); drawShot(gA, e, local);
  gA.globalCompositeOperation='destination-in';
  const q = EASE.outCubic(p);
  if(kind==='iris'){
    const cx = e.cx*W, cy = H/2, R = Math.hypot(Math.max(cx,W-cx), H/2)*q*1.05, f = Math.max(1, R*0.18);
    const gr = gA.createRadialGradient(cx,cy,Math.max(0,R-f),cx,cy,R+1); gr.addColorStop(0,'#000'); gr.addColorStop(1,'rgba(0,0,0,0)');
    gA.fillStyle=gr; gA.fillRect(0,0,W,H);
  } else if(kind==='wipe'){
    const span = W+H, edge = -0.25*span + q*1.5*span, f = span*0.12;
    const gr = gA.createLinearGradient(0,0,W,H*0.6); const a=Math.min(1,Math.max(0,(edge-f)/span)), b=Math.min(1,Math.max(0,edge/span));
    gr.addColorStop(0,'#000'); gr.addColorStop(Math.max(0,Math.min(a,0.999)),'#000'); gr.addColorStop(Math.max(b,Math.min(a,0.999)+0.001),'rgba(0,0,0,0)'); gr.addColorStop(1,'rgba(0,0,0,0)');
    gA.fillStyle=gr; gA.fillRect(0,0,W,H);
  } else if(kind==='diamond' || kind==='heart' || kind==='star'){
    const cx = e.cx*W, cy = H/2, R = Math.hypot(Math.max(cx,W-cx), H/2)*EASE.inOut(p)*SHAPE_REACH[kind], path = new Path2D(), N = 72;
    for(let k=0;k<N;k++){ const a = k/N*Math.PI*2; let r = 1;
      // the edge of the unit shape along this direction (refread.shapeInside), by bisection
      let lo = 0, hi = 2.5; for(let it=0; it<14; it++){ const m = (lo+hi)/2; if(shapeInside(kind, Math.cos(a)*m, Math.sin(a)*m)) lo = m; else hi = m; } r = lo;
      const x = cx + Math.cos(a)*r*R, y = cy + Math.sin(a)*r*R; k ? path.lineTo(x, y) : path.moveTo(x, y); }
    path.closePath(); gA.fillStyle='#000'; gA.fill(path);
  } else if(kind==='bars'){
    const n=6, bw=W/n; gA.fillStyle='#000';
    for(let k=0;k<n;k++){ const pk = Math.min(1,Math.max(0,(p*1.6 - k*0.12))); const hh = H*EASE.outCubic(pk); gA.fillRect(k*bw-0.5, k%2 ? 0 : H-hh, bw+1, hh); }
  }
  gA.globalCompositeOperation='source-over';
  og.drawImage(bufA,0,0);
}
function drawMain(e, local){
  const W=out.width, H=out.height;
  if(!(e.efx==='snap' && local < SNAP_T+0.16)) return drawShot(og, e, local);
    // photo print: blurred dark backdrop, tilted frame with white border, then it opens back to full frame
    const q = Math.max(0, (local-SNAP_T)/0.16), k = EASE.outCubic(q), sc = 0.84 + 0.16*k, rot = -3*(1-k), bw = W*0.025*(1-k);
    drawShot(og, e, local, {scale:1.15, noFx:true}); og.fillStyle=`rgba(0,0,0,${0.55*(1-k)})`; og.fillRect(0,0,W,H);
    og.save(); og.translate(W/2,H/2); og.rotate(rot*Math.PI/180); og.scale(sc,sc);
    if(bw>0.5){ og.shadowColor='rgba(0,0,0,0.5)'; og.shadowBlur=W*0.04; og.fillStyle='#fff'; og.fillRect(-W/2-bw,-H/2-bw,W+2*bw,H+2*bw); og.shadowBlur=0; }
    og.beginPath(); og.rect(-W/2,-H/2,W,H); og.clip(); og.translate(-W/2,-H/2); drawShot(og, e, local); og.restore();
    if(local < 0.12){ og.fillStyle=`rgba(255,255,255,${0.9*(1-local/0.12)})`; og.fillRect(0,0,W,H); }
}
function drawFrame2D(t){
  const W=out.width, H=out.height; og.globalCompositeOperation='source-over'; og.fillStyle='#000'; og.fillRect(0,0,W,H);
  if(!edit.length) return;
  const i = segAt(t), e = edit[i], local = t - e.start, pe = edit[i-1], pl = pe ? pe.end-pe.start : 0;
  const d = trDur(e), p = d ? Math.min(1, local/d) : 1;
  if(p < 1 && (pe || e.tr==='fadein')){
    const q = EASE.outCubic(p);
    switch(e.tr){
      case 'whip': {   // slide with motion blur trails
        const sg = e.trRev ? -1 : 1;   // trRev: the whip goes right, with a camera panning left
        for(let k=4;k>=0;k--){ const a = k ? 0.18 : 1; drawShot(og, pe, pl, {alpha:a, dx:sg*(-q*W - k*0.05*W), noFx:true}); }
        for(let k=4;k>=0;k--){ const a = k ? 0.18 : 1; drawShot(og, e, local, {alpha:a, dx:sg*((1-q)*W + k*0.05*W), noFx:!!k}); }
        break; }
      case 'zoom': drawShot(og, pe, pl, {scale:1+0.9*EASE.inQuad(p), zblur:1, noFx:false}); drawShot(og, e, local, {alpha:q, scale:1.6-0.6*q, zblur:1-q}); break;
      case 'spin': drawShot(og, pe, pl, {rot:90*EASE.inQuad(p), scale:1+0.5*p, alpha:1-q}); drawShot(og, e, local, {rot:-90*(1-q), scale:1.5-0.5*q, alpha:q, zblur:1-q}); break;
      case 'glitch': {
        drawShot(og, e, local, {rgb:18*(1-p)});
        const strips = 10, sh = H/strips;
        for(let k=0;k<strips;k++){ if(((k*7 + Math.floor(local*70))%3)!==0) continue;
          og.save(); og.beginPath(); og.rect(0, k*sh, W, sh*0.7); og.clip();
          drawShot(og, k%2 ? pe : e, k%2 ? pl : local, {dx:((k*37)%11-5)*0.015*W, noFx:true}); og.restore(); }
        break; }
      case 'iris': case 'wipe': case 'bars': case 'diamond': case 'heart': case 'star': drawShot(og, pe, pl, {noFx:true}); maskReveal(e, local, p, e.tr); break;
      case 'dip':
        if(p<0.5){ drawShot(og, pe, pl); og.fillStyle=`rgba(0,0,0,${EASE.inOut(p*2)})`; og.fillRect(0,0,W,H); }
        else { drawShot(og, e, local); og.fillStyle=`rgba(0,0,0,${1-EASE.inOut((p-0.5)*2)})`; og.fillRect(0,0,W,H); }
        break;
      case 'slideleft': case 'slideright': case 'slideup': case 'slidedown': case 'swipeup': case 'zoomout': case 'blur': case 'flashblur': case 'stretch': case 'flip': case 'luma': case 'pixelate': case 'clock': case 'doors': case 'ripple': case 'burn': case 'dropin': case 'stripes': case 'blinds': case 'checker': case 'dots': case 'noise': case 'splith': case 'wave': case 'dipwhite': case 'chroma': case 'tiles': case 'zoomblur': case 'shake': case 'squeeze': case 'rotatein': case 'cube': case 'cubeup': case 'flip3d': case 'swing': case 'panels': case 'hpanels': case 'vpanels': case 'window':   // the 2D renderer: a dissolve
      case 'dissolve': drawShot(og, pe, pl, {noFx:true}); drawShot(og, e, local, {alpha:EASE.inOut(p)}); break;
      case 'fadein': drawShot(og, e, local, {alpha:q}); break;
      case 'flash': {   // exposure flash: picture blows out to white, then settles
        drawMain(e, local);
        if(e.efx!=='snap'){ og.save(); og.globalCompositeOperation='lighter'; drawShot(og, e, local, {alpha:Math.max(0,1-p*1.6), noFx:true}); og.restore(); }
        og.fillStyle=`rgba(255,255,255,${0.85*Math.pow(1-p,2)})`; og.fillRect(0,0,W,H); break; }
      default: drawShot(og, e, local);
    }
  } else drawMain(e, local);
  lensPass2D(og, e);
  if(e.type==='drop' && local < 0.7){   // warm light leak sweeping across on drops
    const q = local/0.7, lx = -0.3*W + q*1.6*W, gr = og.createRadialGradient(lx, H*0.35, 0, lx, H*0.35, W*0.9);
    gr.addColorStop(0, `rgba(255,170,90,${0.38*(1-q)})`); gr.addColorStop(1,'rgba(255,120,60,0)');
    og.save(); og.globalCompositeOperation='screen'; og.fillStyle=gr; og.fillRect(0,0,W,H); og.restore(); }
  grain(og, LOOKS[look].grain);
  if(LOOKS[look].tint){ // teal shadows, warm highlights
    og.save(); og.globalCompositeOperation='soft-light'; og.fillStyle='rgba(0,110,130,0.36)'; og.fillRect(0,0,W,H);
    og.globalCompositeOperation='overlay'; og.fillStyle='rgba(255,150,70,0.12)'; og.fillRect(0,0,W,H); og.restore(); }
  const vg = kf(e.kf && e.kf.vig, local); vignette(og, vg !== undefined ? vg : 0.22);
  // seamless loop: the last 0.4 s melts into the opening frame
  const dur = buf.duration;
  if(loopImg && t > dur-0.4){ og.globalAlpha = EASE.inOut((t-(dur-0.4))/0.4); og.drawImage(loopImg,0,0,W,H); og.globalAlpha=1; }
  shotGrade(t); shotFx(t); shotKey(t); shotMask(t); if(layers.length) drawLayers(og, t);
  if(holdText) return;
  bgPass(t); drawText(t);
  if(showSafe && !recording && !coverMode) drawSafe();
  if(!exporting){ $('prog').style.width = (t/buf.duration*100).toFixed(2)+'%';
    const rows = $('edl').children; if(rows[i] && !rows[i].classList.contains('cur')){ [...rows].forEach(r=>r.classList.remove('cur')); rows[i].classList.add('cur'); } }
}

/* =============== GPU RENDERER (WebGL) =============== */
const GLSL_V = MAIN_VERT;
const GLSL_F = MAIN_FRAG;
// WebGL renderer. Phones can take the GPU context away (memory pressure, the app in the background): then frames are
// drawn by the 2D renderer until the context comes back, when everything is set up again - never a black frame.
const GL = (()=>{
  try{
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl', {preserveDrawingBuffer:true, premultipliedAlpha:false, antialias:false});
    if(!gl) return null;
    let lost = false, tex = [], U = {}, loopSrc = null;
    const init = () => {
      const sh = (type, src) => { const s=gl.createShader(type); gl.shaderSource(s,src); gl.compileShader(s); if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
      const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER,GLSL_V)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER,GLSL_F)); gl.linkProgram(pr);
      if(!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
      gl.useProgram(pr);
      const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER,b); gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
      const loc = gl.getAttribLocation(pr,'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc,2,gl.FLOAT,false,0,0);
      tex = [0,1,2].map(k=>{ const t=gl.createTexture(); gl.activeTexture(gl.TEXTURE0+k); gl.bindTexture(gl.TEXTURE_2D,t);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([0,0,0,255])); return t; });
      U = {}; const n = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS);
      for(let i=0;i<n;i++){ const info=gl.getActiveUniform(pr,i); U[info.name]=gl.getUniformLocation(pr,info.name); }
      gl.uniform1i(U.tA,0); gl.uniform1i(U.tB,1); gl.uniform1i(U.tL,2);
      loopSrc = null;
    };
    init();
    c.addEventListener('webglcontextlost', e=>{ e.preventDefault(); lost = true; });
    c.addEventListener('webglcontextrestored', ()=>{ try{ init(); lost = false; shown.length = 0; }catch(err){ console.warn('WebGL could not be restored:', err && err.message); } });
    // a 4K video is not made a 4K texture each frame (33 MB, two during a transition); it is drawn into a copy of at most
    // 1920 px first (every phone and computer), and on an iPhone, while the preview plays, no bigger than it covers the
    // canvas. The shader reads the texture in 0-1 coordinates, so the picture is the same.
    const small = [], fitIOS = (k, v) => {
      const W = v.videoWidth, H = v.videoHeight, most = 1920/Math.max(W, H), live = IOS && playing && !recording && !exporting ? Math.max(out.width/W, out.height/H) : 1;
      const sc = Math.min(most, live); if(!(sc < 1)) return v;
      const c2 = small[k] || (small[k] = document.createElement('canvas')), w = Math.round(W*sc), h = Math.round(H*sc);
      if(c2.width !== w || c2.height !== h){ c2.width = w; c2.height = h; }
      c2.getContext('2d').drawImage(v, 0, 0, w, h); return c2; };
    // a video frame goes to the GPU once while the preview plays: the screen is redrawn more often than a clip has new frames
    // (60-120 a second against 24-30), and each copy is a full picture (Safari's is slow; an Android phone's costs too)
    const shown = [], frameNo = v => { if(!v.requestVideoFrameCallback) return null;
      if(v.__frames === undefined){ v.__frames = 0; const cb = () => { v.__frames++; v.requestVideoFrameCallback(cb); }; v.requestVideoFrameCallback(cb); } return v.__frames; };
    // (the count alone is not enough: Chrome tells the frames of a video that is not on the page about once a second, less
    // after the tab was hidden, so the picture stood still while the song played on, 2026-12-12; a frame whose time moved
    // on by about a frame is a new one too)
    const sameFrame = (k, v) => { if(!playing || recording || exporting) { shown[k] = null; return false; } const n = frameNo(v), was = shown[k], t = v.currentTime;
      if(n === null || !n) { shown[k] = null; return false; }
      if(was && was.v === v && was.n === n && Math.abs(t - was.t) < 0.025) return true;
      shown[k] = { v, n, t }; return false; };
    const upload = (k, src) => { if(!src) return; if(src.readyState!==undefined && src.readyState<2) return; if(src.readyState!==undefined){ if(sameFrame(k, src)) return; src = fitIOS(k, src); } else shown[k] = null; gl.activeTexture(gl.TEXTURE0+k); gl.bindTexture(gl.TEXTURE_2D,tex[k]);
      try{ gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,src); }catch(e){} };
    const set = (name, v) => { const l=U[name]; if(!l) return; if(typeof v==='number') gl.uniform1f(l,v); else if(v.length===2) gl.uniform2fv(l,v); else if(v.length===3) gl.uniform3fv(l,v); else gl.uniform4fv(l,v); };
    return { canvas:c, gl, get lost(){ return lost || gl.isContextLost(); }, render(S){
      if(c.width!==out.width || c.height!==out.height){ c.width=out.width; c.height=out.height; }
      gl.viewport(0,0,c.width,c.height);
      if(S.A) upload(0, S.A.el); upload(1, S.B.el);
      if(S.loopImg && S.loopImg!==loopSrc){ upload(2, S.loopImg); loopSrc = S.loopImg; }
      set('res',[c.width,c.height]);
      const L = (pre, X) => { set('r'+pre, X.rect); set('rot'+pre, X.rot); set('zb'+pre, X.zb); set('db'+pre, X.db); set('rgb'+pre, X.rgb); set('ex'+pre, X.expo); set('br'+pre, X.bright);
        set('off'+pre, X.off || [0,0]); set('cl'+pre, X.clip || 0);
        set('tf'+pre, X.tf || [1,0,0,1]); set('bg'+pre, X.bg || [0,0,0,-1]); set('bgr'+pre, X.bgr || [0,0,1,1]); set('bd'+pre, X.bd || [0,0,0,0]); set('ad'+pre, X.ad || [0,0,0,0]); set('ad2'+pre, X.ad2 || [0,0,0,0]); set('be'+pre, X.be || 0); };
      if(S.A){ L('A', S.A); set('alA', S.A.alpha ?? 1); } else { set('offA', [0,0]); set('clA', 0); }
      L('B', S.B); set('alB', S.B.uo ?? 1);
      set('hasA', S.A ? 1 : 0); set('mode', S.mode); set('prog', S.prog); set('mixv', S.mix); set('irisC', S.iris || [c.width/2,c.height/2]);
      set('time', S.time); set('snap', S.snap ? 1 : 0); set('bgR', S.bgR || [0,0,1,1]); set('bgDark', S.bgDark||0); set('frR', S.frR || [0,0,c.width,c.height]); set('border', S.border||0);
      const G = S.grade; set('con',G.con); set('sat',G.sat); set('bri',G.bri); set('teal',G.teal); set('mono',G.mono); set('vig',G.vig); set('grain',G.grain); set('warm',G.warm||0); set('lift',G.lift||0); set('tsh', G.tsh || [0.5,0.5,0.5,0]); set('thi', G.thi || [0.5,0.5,0.5,0]);
      set('flash', S.flash||0); set('leak', S.leak || [0,0,0]); set('loopMix', S.loopMix||0);
      const LZ = S.lens || { mz:[0,0,0,0], mzc:1, mg:[0,0,0,1] }; set('mz', LZ.mz); set('mzc', LZ.mzc); set('mg', LZ.mg);
      set('shp', S.shp ? S.shp.a : [0,0,0,0]); set('shq', S.shp ? S.shp.b : [0,0,0,0]);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
    }};
  }catch(err){ console.warn('WebGL off:', err && err.message); try{ window.__shubixReport && window.__shubixReport('webgl', 'WebGL off: ' + String(err && err.message || err).slice(0, 300)); }catch(e){} return null; }
})();
const GRADES = { natural:{con:1.06,sat:1.04,bri:1.0,teal:0,mono:0,grain:0}, vivid:{con:1.14,sat:1.14,bri:1.02,teal:0,mono:0,grain:0.035},
  cine:{con:1.16,sat:0.92,bri:0.98,teal:0.55,mono:0,grain:0.07}, mono:{con:1.25,sat:1,bri:1.0,teal:0,mono:1,grain:0.09},
  /* filters: the same controls in other mixes, plus a tint in the shadows and one in the highlights (split toning) */
  warmfilm:{con:1.05,sat:1.0,bri:1.0,teal:0,mono:0,grain:0.06,warm:0.5,lift:0.05},
  cool:{con:1.06,sat:0.95,bri:1.0,teal:0,mono:0,grain:0,warm:-0.55},
  retro:{con:0.98,sat:0.8,bri:1.0,teal:0,mono:0,grain:0.09,warm:0.3,lift:0.1,tsh:[0.42,0.56,0.6,0.35]},
  moody:{con:1.22,sat:0.7,bri:0.92,teal:0.2,mono:0,grain:0.05,vig:0.5},
  wedding:{con:0.95,sat:0.95,bri:1.05,teal:0,mono:0,grain:0,warm:0.2,lift:0.05,thi:[0.56,0.52,0.48,0.25]},
  golden:{con:1.06,sat:1.12,bri:1.02,teal:0,mono:0,grain:0.03,warm:0.7,thi:[0.6,0.52,0.4,0.3]},
  tealorange:{con:1.12,sat:1.05,bri:1.0,teal:0.95,mono:0,grain:0.03},
  faded:{con:0.88,sat:0.85,bri:1.02,teal:0,mono:0,grain:0.04,lift:0.15},
  noir:{con:1.45,sat:1,bri:0.97,teal:0,mono:1,grain:0.12,vig:0.55},
  sepia:{con:1.05,sat:1,bri:1.0,teal:0,mono:1,grain:0.08,tsh:[0.58,0.48,0.38,0.7],thi:[0.6,0.54,0.44,0.6]},
  cyber:{con:1.15,sat:1.2,bri:1.0,teal:0,mono:0,grain:0.03,tsh:[0.55,0.35,0.65,0.6],thi:[0.4,0.6,0.62,0.45]},
  pastel:{con:0.9,sat:0.75,bri:1.06,teal:0,mono:0,grain:0,lift:0.12,thi:[0.55,0.5,0.56,0.25]},
  dramatic:{con:1.35,sat:0.85,bri:0.97,teal:0.3,mono:0,grain:0.05,vig:0.6},
  summer:{con:1.06,sat:1.22,bri:1.04,teal:0,mono:0,grain:0,warm:0.4},
  night:{con:1.1,sat:0.8,bri:0.86,teal:0,mono:0,grain:0.06,warm:-0.4,tsh:[0.38,0.45,0.66,0.5]},
  vintage:{con:0.95,sat:0.7,bri:1.0,teal:0,mono:0,grain:0.11,warm:0.35,lift:0.12,thi:[0.6,0.55,0.42,0.3]},
  matte:{con:0.92,sat:0.92,bri:1.0,teal:0,mono:0,grain:0.03,lift:0.1},
  punchy:{con:1.26,sat:1.3,bri:1.02,teal:0,mono:0,grain:0.02},
  forest:{con:1.08,sat:0.95,bri:0.98,teal:0,mono:0,grain:0.04,tsh:[0.44,0.58,0.46,0.45],thi:[0.56,0.56,0.46,0.2]},
  rose:{con:1.0,sat:1.0,bri:1.03,teal:0,mono:0,grain:0.02,lift:0.04,tsh:[0.6,0.44,0.5,0.4],thi:[0.6,0.5,0.52,0.25]},
  /* the pro film and mood looks */
  kodak:{con:1.08,sat:1.08,bri:1.0,teal:0,mono:0,grain:0.06,warm:0.35,lift:0.04,tsh:[0.46,0.55,0.5,0.3],thi:[0.6,0.54,0.44,0.3]},
  fuji:{con:1.05,sat:1.0,bri:1.0,teal:0,mono:0,grain:0.05,warm:-0.15,tsh:[0.42,0.56,0.55,0.35],thi:[0.56,0.56,0.5,0.15]},
  film90:{con:0.96,sat:0.9,bri:1.0,teal:0,mono:0,grain:0.12,warm:0.25,lift:0.1,vig:0.35,tsh:[0.5,0.48,0.56,0.3]},
  chrome:{con:1.1,sat:0.75,bri:1.0,teal:0,mono:0,grain:0.04,warm:0.05,tsh:[0.44,0.5,0.54,0.3]},
  bolly:{con:1.12,sat:1.25,bri:1.03,teal:0,mono:0,grain:0.02,warm:0.45,thi:[0.62,0.52,0.42,0.3]},
  sunglow:{con:1.08,sat:1.15,bri:1.0,teal:0,mono:0,grain:0.03,warm:0.6,tsh:[0.56,0.42,0.56,0.35],thi:[0.64,0.5,0.38,0.4]},
  neon:{con:1.15,sat:1.25,bri:1.0,teal:0,mono:0,grain:0.03,tsh:[0.62,0.36,0.62,0.55],thi:[0.38,0.62,0.66,0.45]},
  moon:{con:1.12,sat:0.7,bri:0.9,teal:0,mono:0,grain:0.05,warm:-0.6,vig:0.45,tsh:[0.36,0.44,0.66,0.55]},
  ice:{con:1.05,sat:0.85,bri:1.05,teal:0,mono:0,grain:0,warm:-0.7,lift:0.05},
  desert:{con:1.06,sat:0.9,bri:1.0,teal:0,mono:0,grain:0.04,warm:0.6,lift:0.06,thi:[0.62,0.54,0.4,0.35]},
  silver:{con:0.95,sat:1,bri:1.02,teal:0,mono:1,grain:0.05,lift:0.08},
  clean:{con:1.04,sat:1.06,bri:1.06,teal:0,mono:0,grain:0,lift:0.02} };
const LOOK_EXTRA = { warmfilm:'Warm film', cool:'Cool', retro:'Retro', moody:'Moody', wedding:'Wedding', golden:'Golden hour', tealorange:'Teal & orange', faded:'Faded', noir:'Noir', sepia:'Sepia',
  cyber:'Cyber', pastel:'Pastel', dramatic:'Dramatic', summer:'Summer', night:'Night', vintage:'Vintage', matte:'Matte', punchy:'Punchy', forest:'Forest', rose:'Rose',
  kodak:'Kodak film', fuji:'Fuji film', film90:'90s film', chrome:'Classic chrome', bolly:'Bollywood', sunglow:'Sunset glow', neon:'Neon nights', moon:'Moonlight', ice:'Ice', desert:'Desert', silver:'Silver B&W', clean:'Clean bright' };
for(const [k, n] of Object.entries(LOOK_EXTRA)){ const G = GRADES[k];   // the 2D renderer's version of each filter, and its button in Look
  LOOKS[k] = { name: n, filter: (G.mono ? 'grayscale(1) ' : '') + 'contrast(' + G.con + ') saturate(' + G.sat + ') brightness(' + G.bri + ')' + (G.warm > 0.2 ? ' sepia(' + (G.warm*0.3).toFixed(2) + ')' : ''), grain: G.grain || 0 };
  const lb = $('look'), cp = lb && lb.querySelector('[data-l="copy"]'); if(lb && !lb.querySelector('[data-l="' + k + '"]')){ const b = document.createElement('button'); b.dataset.l = k; b.setAttribute('aria-pressed', 'false'); b.textContent = n; lb.insertBefore(b, cp); } }
// the same keyframed motion as the 2D path, expressed as numbers for the shader
/* ---- Clip tools: each shot's own settings (e.cs), drawn the same by both renderers and in the export.
 * rot 0/90/180/270 (clockwise), fh / fv mirror and flip, fit (whole picture) on a canvas (bg 'blur' or a colour) with a
 * border, bri / con / sat / warm (-1..1), fin / fout fades (s), mz mosaic {x,y,w,h,s} and mg magnifier {x,y,r,z}
 * (0..1 of the frame). The AI can set the same fields. ---- */
const CS0 = { rev:false, zoom:1, cx:null, cy:null, vol:0, pitch:0, mus:1, rot:0, fh:false, fv:false, fit:false, bg:'blur', bgc:'#000000', bd:0, bdc:'#ffffff', bri:0, con:0, sat:0, warm:0, hi:0, sh:0, hue:0, sharp:0, vig:0, beauty:0, stab:0, smooth:0, enh:false, curve:null, fin:0, fout:0, mz:null, mg:null, mk:null, ck:null, cv:null, hsl:null };
/* ---- a shot's mask (Clip tools -> Mask, CapCut's Mask): the shot shows only inside a shape (or outside it, inverted);
 * the rest is a colour. Drawn over the finished shot, before the boxes and texts, by both renderers and in the export. ---- */
/* ---- a shot's green screen (Clip tools -> Chroma key, CapCut's Chroma key): its key colour goes, the colour behind shows ---- */
/* ---- a shot's Curves and HSL (Clip tools -> Curves / HSL, as CapCut's): one small GPU pass over the finished shot, the same
 * for both renderers and the export. cv: {m, r, g, b}: each 5 outputs (0-1) at the inputs 0, ¼, ½, ¾, 1 (m = all three);
 * hsl: per colour band (red orange yellow green aqua blue purple magenta) [hue, saturation, lightness], each -1..1 ---- */
const HSL_BANDS = ['red','orange','yellow','green','aqua','blue','purple','magenta'];
let gradeGL = null;
function gradeProgram(){
  if(gradeGL !== null) return gradeGL;
  try{
    const cv = document.createElement('canvas'), gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true });
    if(!gl){ gradeGL = false; return false; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, PASS_VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, GRADE_FRAG));
    gl.linkProgram(p); gl.useProgram(p);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)); [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR));
    const u = n => gl.getUniformLocation(p, n);
    gradeGL = { cv, gl, M: u('M'), R: u('R'), G: u('G'), B: u('B'), H: u('H'), useH: u('useH') };
  }catch(e){ console.warn('Curves / HSL are not available here:', e); gradeGL = false; }
  return gradeGL;
}
const CV_ID = [0, 0.25, 0.5, 0.75, 1];
function shotGrade(t){
  const e = edit[segAt(t)], cs = e && e.cs; if(!cs || (!cs.cv && !cs.hsl)) return;
  const P = gradeProgram(); if(!P) return;
  const W = out.width, H = out.height, { gl, cv } = P;
  if(cv.width !== W || cv.height !== H){ cv.width = W; cv.height = H; }
  gl.viewport(0, 0, W, H);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, out);
  const curve = k => { const a = cs.cv && Array.isArray(cs.cv[k]) && cs.cv[k].length === 5 ? cs.cv[k] : CV_ID; return new Float32Array(a.map(x => Math.max(0, Math.min(1, +x || 0)))); };
  gl.uniform1fv(P.M, curve('m')); gl.uniform1fv(P.R, curve('r')); gl.uniform1fv(P.G, curve('g')); gl.uniform1fv(P.B, curve('b'));
  gl.uniform3fv(P.H, new Float32Array(HSL_BANDS.flatMap(k => { const x = cs.hsl && cs.hsl[k]; return Array.isArray(x) ? x.slice(0, 3).map(n => Math.max(-1, Math.min(1, +n || 0))) : [0, 0, 0]; })));
  gl.uniform1f(P.useH, cs.hsl ? 1 : 0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  og.save(); og.setTransform(1, 0, 0, 1, 0, 0); og.globalAlpha = 1; og.globalCompositeOperation = 'copy'; og.drawImage(cv, 0, 0); og.restore();
}/* ---- the picture effects (Effect: film grain, light leak, rainbow, negative, halftone, 8-bit, CRT, fisheye, swirl, sketch,
 * duotone): one small GPU pass over the finished shot, the same for both renderers and the export ---- */
let picGL = null;
function picProgram(){
  if(picGL !== null) return picGL;
  try{
    const cv = document.createElement('canvas'), gl = cv.getContext('webgl', { premultipliedAlpha: false, preserveDrawingBuffer: true });
    if(!gl){ picGL = false; return false; }
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if(!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, PASS_VERT));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, PIC_FRAG));
    gl.linkProgram(p); gl.useProgram(p);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'a'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE)); [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER].forEach(k => gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR));
    const u = n => gl.getUniformLocation(p, n);
    picGL = { cv, gl, res: u('res'), time: u('time'), kind: u('kind'), amt: u('amt') };
  }catch(e){ console.warn('Picture effects are not available here:', e); picGL = false; }
  return picGL;
}
function shotFx(t){
  const i = segAt(t), e = edit[i], k = e && PIC_FX[e.efx]; if(!k) return;
  const P = picProgram(); if(!P) return;
  const W = out.width, H = out.height, { gl, cv } = P;
  if(cv.width !== W || cv.height !== H){ cv.width = W; cv.height = H; }
  gl.viewport(0, 0, W, H); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, out);
  const local = t - e.start, ramp = k === 12 ? 1 : Math.min(1, local/0.25, Math.max(0, e.end - t)/0.15);   // in over 0.25 s, out over the last 0.15 s (3D zoom: the whole shot)
  gl.uniform2f(P.res, W, H); gl.uniform1f(P.time, k === 12 ? local/Math.max(0.1, e.end - e.start) : local); gl.uniform1f(P.kind, k); gl.uniform1f(P.amt, Math.max(0, ramp)*(e.fxAmt ?? 1));
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  og.save(); og.setTransform(1, 0, 0, 1, 0, 0); og.globalAlpha = 1; og.globalCompositeOperation = 'copy'; og.drawImage(cv, 0, 0); og.restore();
}let ckBuf = null;
function shotKey(t){
  const e = edit[segAt(t)], k = e && e.cs && e.cs.ck; if(!k) return;
  const W = out.width, H = out.height;
  if(!ckBuf) ckBuf = document.createElement('canvas');
  if(ckBuf.width !== W || ckBuf.height !== H){ ckBuf.width = W; ckBuf.height = H; }
  const q = ckBuf.getContext('2d', { willReadFrequently: true }); q.globalCompositeOperation = 'copy'; q.drawImage(out, 0, 0); q.globalCompositeOperation = 'source-over';
  chromaKey(q, W, H, k);
  og.save(); og.setTransform(1, 0, 0, 1, 0, 0); og.globalAlpha = 1; og.globalCompositeOperation = 'source-over'; og.fillStyle = k.bg || '#000000'; og.fillRect(0, 0, W, H); og.drawImage(ckBuf, 0, 0); og.restore();
}let mkBuf = null;
function maskPath(q, m, W, H){
  const w = m.w*W, h = m.h*W, R = Math.hypot(W, H)*2;   // sized on the width, so a circle stays round
  q.translate(m.x*W, m.y*H); q.rotate((m.a || 0)*Math.PI/180); q.beginPath();
  if(m.s === 'rect') q.rect(-w/2, -h/2, w, h);
  else if(m.s === 'heart'){ const s = w/2; q.moveTo(0, s*0.9); q.bezierCurveTo(-s*1.7, -s*0.15, -s*0.65, -s*1.35, 0, -s*0.45); q.bezierCurveTo(s*0.65, -s*1.35, s*1.7, -s*0.15, 0, s*0.9); }
  else if(m.s === 'star'){ for(let k = 0; k < 10; k++){ const r = k % 2 ? w*0.21 : w/2, a = -Math.PI/2 + k*Math.PI/5; q.lineTo(Math.cos(a)*r, Math.sin(a)*r); } q.closePath(); }
  else if(m.s === 'split') q.rect(-R, 0, 2*R, R);      // one side of a line through the centre
  else if(m.s === 'film') q.rect(-R, -h/2, 2*R, h);    // a band across the frame
  else q.ellipse(0, 0, w/2, h/2, 0, 0, 2*Math.PI);
}
function shotMask(t){
  const e = edit[segAt(t)], m = e && e.cs && e.cs.mk && csOf(e, t - e.start).mk; if(!m) return;
  const W = out.width, H = out.height;
  if(!mkBuf) mkBuf = document.createElement('canvas');
  if(mkBuf.width !== W || mkBuf.height !== H){ mkBuf.width = W; mkBuf.height = H; }
  const q = mkBuf.getContext('2d'); q.setTransform(1, 0, 0, 1, 0, 0); q.filter = 'none'; q.globalCompositeOperation = 'source-over'; q.clearRect(0, 0, W, H);
  const soft = m.f > 0.005 ? 'blur(' + Math.round(m.f*W*0.4) + 'px)' : 'none';
  if(!m.inv){ q.fillStyle = m.c || '#000000'; q.fillRect(0, 0, W, H); q.globalCompositeOperation = 'destination-out'; }
  q.save(); q.filter = soft; maskPath(q, m, W, H); q.fillStyle = m.inv ? (m.c || '#000000') : '#000'; q.fill(); q.restore();
  og.drawImage(mkBuf, 0, 0);
}/* ---- keyframes on a shot's settings (as CapCut's keyframes on colour, volume, zoom, framing, mask): cs.kx is a list of
 * { t: seconds into the shot, ez, and any of the KX fields / mk: {x,y,w,h,a,f} }; between two the values glide with the
 * ease, a field a key leaves out is the shot's own value. Once a shot has keys, changing one of these at the playhead
 * changes (or adds) the key there, as in CapCut. ---- */
const KX = ['bri','con','sat','warm','hi','sh','hue','vig','sharp','zoom','cx','cy','vol'], KX_MK = ['x','y','w','h','a','f'], KX_D = { cx: 0.5, cy: 0.5 };
function kxAt(c, l){ const K = c.kx; if(!Array.isArray(K) || !K.length || l === undefined) return c;
  let a = K[0], b = K[0], p = 0;
  if(l >= K[K.length-1].t) a = b = K[K.length-1];
  else if(l > K[0].t) for(let k=1;k<K.length;k++) if(l <= K[k].t){ a = K[k-1]; b = K[k]; p = (EASE[b.ez || 'inOut'] || EASE.inOut)((l - a.t)/Math.max(1e-6, b.t - a.t)); break; }
  const o = { ...c }, mix = (x, y, d) => { const A = x ?? d, B = y ?? d; return A + (B - A)*p; };
  for(const n of KX) if(n in a || n in b) o[n] = mix(a[n], b[n], c[n] ?? KX_D[n] ?? CS0[n] ?? 0);
  if(c.mk && (a.mk || b.mk)){ o.mk = { ...c.mk }; for(const n of KX_MK) o.mk[n] = mix(a.mk && a.mk[n], b.mk && b.mk[n], c.mk[n]); }
  return o; }
// a shot's settings (at `l` seconds into it, when it has keyframes)
const csOf = (e, l) => e && e.cs ? kxAt({ ...CS0, ...e.cs }, l) : CS0;
const ROTI = [[1,0,0,1],[0,1,-1,0],[-1,0,0,-1],[0,-1,1,0]];   // display -> source, per quarter turn
// display uv -> source uv: the picture is turned, then mirrored / flipped
function csMat(c){ const R = ROTI[(c.rot/90)&3], fx = c.fh ? -1 : 1, fy = c.fv ? -1 : 1; return [R[0]*fx, R[1]*fy, R[2]*fx, R[3]*fy]; }
// a point of the source (0..1) on the display
function csFwd(c, x, y){ const R = ROTI[(c.rot/90)&3], sx = x-0.5, sy = y-0.5; return [(R[0]*sx + R[2]*sy)*(c.fh?-1:1) + 0.5, (R[1]*sx + R[3]*sy)*(c.fv?-1:1) + 0.5]; }
const hexRgb = h => { const n = parseInt(String(h).replace('#',''), 16) || 0; return [(n>>16&255)/255, (n>>8&255)/255, (n&255)/255]; };
// the picture's size on the display (turned a quarter: width and height swap) and its scale (fill or fit)
function csGeom(e, scale, l){
  const W=out.width, H=out.height, c = csOf(e, l), odd = (c.rot/90)&1, s0 = sources[e.src];
  const sw = odd ? s0.h : s0.w, sh = odd ? s0.w : s0.h, r = (c.fit ? Math.min(W/sw, H/sh) : Math.max(W/sw, H/sh))*scale*(c.zoom || 1);
  return { c, odd, sw, sh, dw: sw*r, dh: sh*r };
}
const csFade = (c, local, L) => Math.min(c.fin > 0 ? Math.min(1, local/c.fin) : 1, c.fout > 0 ? Math.min(1, Math.max(0, (L-local)/c.fout)) : 1);
function csCam(e, local, c){ if(c.cx != null && c.cy != null) return [c.cx, c.cy]; const [x, y] = camAt(e, local); return c.rot || c.fh || c.fv ? csFwd(c, x, y) : [x, y]; }
/* stabilize (basic): the camera's own shake, measured while the clip was read (a global shift per frame), is taken out:
 * the path of the camera is smoothed over about 0.8 s and the picture is moved by what the smoothing removed, a little
 * zoomed so no edge shows */
function stabPath(src){
  if(src._stab) return src._stab; const S = src.samples || []; if(S.length < 4) return null;
  const t = S.map(x => x.t), cx = [0], cy = [0];
  for(let k = 1; k < S.length; k++){ cx.push(cx[k-1] + (S[k].gx || 0)/SW); cy.push(cy[k-1] + (S[k].gy || 0)/SH); }
  const dt = Math.max(1e-3, (t[t.length-1] - t[0])/(t.length - 1)), R = Math.max(2, Math.round(0.4/dt));
  const sm = a => a.map((_, k) => { let s = 0, w = 0; for(let j = Math.max(0, k - R); j <= Math.min(a.length - 1, k + R); j++){ const g = Math.exp(-(((j - k)/(R*0.6))**2)); s += a[j]*g; w += g; } return s/w; });
  const sx = sm(cx), sy = sm(cy);
  return (src._stab = { t, dx: cx.map((v, k) => sx[k] - v), dy: cy.map((v, k) => sy[k] - v) });
}
function stabAt(src, st){ const P = stabPath(src); if(!P) return null; const t = P.t; let lo = 0, hi = t.length - 1;
  if(st <= t[0]) return [P.dx[0], P.dy[0]]; if(st >= t[hi]) return [P.dx[hi], P.dy[hi]];
  while(hi - lo > 1){ const m = (lo + hi) >> 1; if(t[m] <= st) lo = m; else hi = m; } const f = (st - t[lo])/Math.max(1e-6, t[hi] - t[lo]);
  return [P.dx[lo] + (P.dx[hi] - P.dx[lo])*f, P.dy[lo] + (P.dy[hi] - P.dy[lo])*f]; }
function layerOf(e, local, o={}){
  const W=out.width, H=out.height, K=e.kf||{};
  let scale = (kf(K.scale,local) ?? 1)*(o.scale||1)*(o.noFx ? 1 : emphAt(e.start + local));
  let x = (kf(K.x,local) ?? 0)*W + (o.dx||0), y = o.dy||0, rot = (kf(K.rot,local) ?? 0) + (o.rot||0);
  const sh = kf(K.shake,local) || 0;
  if(sh){ x += Math.sin(local*38)*0.007*W*sh; y += Math.cos(local*29)*0.005*H*sh; rot += Math.sin(local*23)*0.45*sh; }   // a light shake (stronger read as the video vibrating)
  let expo = o.noFx ? 0 : (kf(K.expo,local) || 0);
  if(K.bounce && e.beatsIn){ const bp = beatPulse(e, local); scale *= bp.s; if(!o.noFx) expo += bp.ex; }
  const ac = o.noFx ? null : accentAt(e, local);
  if(ac){ scale *= ac.s; expo += ac.ex; if(ac.sh){ x += Math.sin(local*38)*0.01*W*ac.sh; y += Math.cos(local*29)*0.008*H*ac.sh; rot += Math.sin(local*23)*0.7*ac.sh; } }
  const am = uAt(e.ak, local);   // the AI director's camera keyframes
  if(am){ scale *= am.s; rot += am.r; x += am.x*W; y += am.y*H; }
  const u = uAt(e.uk, local);
  if(u){ scale *= u.s; rot += u.r; }
  const cs0 = csOf(e, local); let stab = null;
  if(cs0.stab > 0 && !o.noStab){ stab = stabAt(sources[e.src], srcPos(e, local)); scale *= 1 + 0.12*cs0.stab; }
  const G = csGeom(e, scale, local), c = G.c, dw = G.dw, dh = G.dh, [ccx, ccy] = csCam(e, local, c);
  if(stab){ x += stab[0]*dw*cs0.stab; y += stab[1]*dh*cs0.stab; }
  let px = W/2 - ccx*dw; px = panClamp(px, W, dw) + x;
  let py = H/2 - ccy*dh; py = panClamp(py, H, dh) + y;
  const rb = Math.max(W/G.sw, H/G.sh)*1.12, fade = csFade(c, local, e.end - e.start);
  let zb = o.noFx ? 0 : (kf(K.zblur,local) || 0);
  if(!o.noFx && rateAt(e, local) >= 1.8) zb += 0.35;   // motion blur when the shot runs fast
  const br = kf(K.bright,local);
  const still = (e.flick && flickPool.length) || e.black;   // a flicker's still / the black end: filling the frame
  return { el:texOf(e, local), rect: still ? [0,0,W,H] : [px,py,dw,dh], rot: still ? 0 : rot*Math.PI/180, zb: zb + (o.zb||0), db: o.db || [0,0], rgb: (o.noFx ? 0 : (kf(K.rgb,local)||0)) + (o.rgb||0) + (ac ? ac.rgb : 0),
    expo, bright: (br===undefined ? 1 : br) * (e.type==='break' ? 0.88 : 1) * fade, alpha: (o.alpha ?? 1) * (u ? Math.max(0, Math.min(1, u.o)) : 1),
    off: u ? [u.x*W, u.y*H] : [0,0], clip: u ? 1 : 0, uo: u ? Math.max(0, Math.min(1, u.o)) : 1,
    tf: csMat(c), bg: !c.fit ? [0,0,0,-1] : c.bg === 'blur' ? [0,0,0,1] : [...hexRgb(c.bgc), CANVAS_PATS.includes(c.bg) ? 2 + CANVAS_PATS.indexOf(c.bg) : 0], bgr: [W/2 - G.sw*rb/2, H/2 - G.sh*rb/2, G.sw*rb, G.sh*rb],
    bd: c.fit && c.bd > 0 ? [...hexRgb(c.bdc), c.bd*0.04*W] : [0,0,0,0], ad: [c.bri, c.con, c.sat, c.warm], ad2: [c.hi || 0, c.sh || 0, c.hue || 0, (c.sharp || 0) + upSharp(e, dh)], be: c.beauty || 0 };
}
// a clip smaller than it is shown (a 480p or 720p video in a 1080p or 4K Reel): sharpened in step with how much it is
// enlarged, so the chosen quality looks like that quality (a clip at its own size or larger: untouched)
function upSharp(e, dh){ const src = sources[e.src], h = src && (src.h || src.w); if(!h || !(dh > 0)) return 0; const up = dh / h; return up > 1.15 ? Math.min(0.55, (up - 1) * 0.3) : 0; }
/* ---- Reverse: a shot played backwards ----
 * The preview plays it from its frames, decoded once at a small size (rc); the export decodes it forwards in windows of
 * a dozen frames (a ring of canvases, so a long or 4K shot never fills the memory) and hands them out backwards. ---- */
const REV_MAX = 8;   // seconds of clip a shot may play backwards
function revFrame(e, local){
  const rc = e.rc, st = srcPos(e, local), k = Math.max(0, Math.min(rc.frames.length - 1, Math.round((st - rc.a)/rc.dt)));
  return rc.frames[k] || e.el;
}
async function revCache(e){
  const need = e.sp.pos(e.end - e.start)*e.scaleR, key = e.src + '|' + e.in.toFixed(3) + '|' + need.toFixed(3);
  if(e.rc && e.rc.key === key) return;
  if(e.rc) e.rc.frames.forEach(f => f && f.close && f.close()); e.rc = null;
  const s = sources[e.src], mb = await loadMediabunny(), input = new mb.Input({ source: new mb.BlobSource(decFile(s)), formats: mb.ALL_FORMATS });
  try{
    const track = await input.getPrimaryVideoTrack(), first = await track.getFirstTimestamp(), sc = Math.min(1, 480/Math.max(s.w, s.h));
    const sink = new mb.CanvasSink(track, { width: Math.max(16, Math.round(s.w*sc/2)*2), height: Math.max(16, Math.round(s.h*sc/2)*2), fit: 'fill', poolSize: 2 });
    const dt = 1/30, ts = []; for(let t = e.in; t <= e.in + need + 1e-6; t += dt) ts.push(first + Math.min(s.dur - 0.02, t));
    const frames = []; for await (const wc of sink.canvasesAtTimestamps(ts)) frames.push(wc ? await createImageBitmap(wc.canvas) : null);
    e.rc = { key, a: e.in, dt, frames };
  } finally { try{ input.dispose(); }catch(err){} }
}
async function shotReverse(){
  if(!edit.length || kind === 'talk') return false; stopAll();
  const i = segAt(pos), e = edit[i];
  if(e.cs && e.cs.rev){ shotSet({ rev: false }); if(e.rc){ e.rc.frames.forEach(f => f && f.close && f.close()); e.rc = null; } prepare(i, pos).then(redrawFrame); return true; }
  if(e.sp.pos(e.end - e.start)*e.scaleR > REV_MAX){ notify('This shot is too long to reverse (up to ' + REV_MAX + ' s of clip).'); return false; }
  shotSet({ rev: true }); tasks.start('rev', 'clips', 'Reversing the shot', 'Shot ' + (i + 1));
  try{ await revCache(e); tasks.done('rev', 'Shot ' + (i + 1) + ' plays backwards'); }
  catch(err){ console.warn('reverse', err); tasks.fail('rev', 'Could not read this clip backwards. The paused frame still shows it.'); }
  await prepare(i, pos); redrawFrame(); return true;
}
// reversed shots get their frames again when they change (Slip, Trim, a new mix) or a saved Reel opens
setInterval(() => { if(playing || exporting || recording) return; for(const e of edit) if(e.cs && e.cs.rev && !e._revBusy){
  const need = e.sp.pos(e.end - e.start)*e.scaleR, key = e.src + '|' + e.in.toFixed(3) + '|' + need.toFixed(3);
  if(!e.rc || e.rc.key !== key){ e._revBusy = true; revCache(e).catch(()=>{}).finally(() => { e._revBusy = false; }); break; } } }, 1500);
// export: the timestamps come newest first; each window is decoded oldest first, then handed out backwards
async function* revFramesExport(sink, tsDesc){
  const WIN = 12, ring = [];
  for(let a = 0; a < tsDesc.length; a += WIN){
    const asc = tsDesc.slice(a, a + WIN).reverse(), got = [];
    for(let j = 1; j < asc.length; j++) asc[j] = Math.max(asc[j], asc[j-1]);
    let j = 0;
    for await (const wc of sink.canvasesAtTimestamps(asc)){
      if(wc){ const c = ring[j] || (ring[j] = document.createElement('canvas')); if(c.width !== wc.canvas.width || c.height !== wc.canvas.height){ c.width = wc.canvas.width; c.height = wc.canvas.height; }
        c.getContext('2d').drawImage(wc.canvas, 0, 0); got[j] = c; } else got[j] = null;
      j++; }
    for(let q = got.length - 1; q >= 0; q--) yield got[q] ? { canvas: got[q] } : null;
  }
}
// mosaic and magnifier of the shot on screen: pixels (shared by both renderers)
function lensOf(e){ const c = csOf(e), W = out.width, H = out.height;
  return { mz: c.mz ? [c.mz.x*W, c.mz.y*H, c.mz.w*W, c.mz.h*H] : [0,0,0,0], mzc: c.mz ? Math.max(3, (c.mz.s || 0.035)*W) : 1,
    mg: c.mg ? [c.mg.x*W, c.mg.y*H, c.mg.r*W, Math.max(1.1, c.mg.z || 2)] : [0,0,0,1] }; }
/* ---- Beat shapes and beat effects: the shot shown through a shape that steps on its beats ----
 * boxgrow: a small box, bigger on the next beat, then the whole frame · grid: 2x2 (3x3 on long shots) windows open one a
 * beat · strips: 3 strips one a beat · circle / heartbeat / starbeat: the shape pulses on each beat · frame: the shot in
 * a white-edged frame on its own blurred copy, bumping on the beats · mirror, kaleido · triple: the shot three times,
 * one band a beat · vhs: retro tape. Shot without beats (talking): a step every 0.6 s. Drawn by the WebGL renderer. */
const SHAPE_K = { boxgrow:1, grid:2, strips:3, circle:4, heartbeat:5, starbeat:6, frame:7, mirror:8, kaleido:9, triple:10, vhs:11 };
const shotBeats = e => { const L = e.end - e.start, b = (e.beatsIn || []).filter(x => x > 0.08 && x < L - 0.05); if(b.length) return b; const o = []; for(let x = 0.6; x < L - 0.1; x += 0.6) o.push(x); return o; };
function shapeAt(e, local, B){
  const k = SHAPE_K[e.efx]; if(!k) return null;
  const W = out.width, H = out.height, bts = shotBeats(e), past = bts.filter(b => local >= b), n = past.length, since = n ? local - past[n-1] : local;
  const step = (levels) => { const a = levels[Math.min(n, levels.length - 1)], b0 = n ? levels[Math.min(n - 1, levels.length - 1)] : a*0.7, q = Math.min(1, since/0.16); return b0 + (a - b0)*EASE.outBack(q); };
  const bump = n ? Math.exp(-since/0.12) : 0;
  let lv = 1, cells = 0;
  if(k === 1) lv = step([0.4, 0.62, 0.84, 1]);
  else if(k === 2){ cells = (e.end - e.start) > 2.4 && bts.length >= 6 ? 3 : 2; lv = Math.min(cells*cells, 1 + n); }
  else if(k === 3){ cells = 3; lv = Math.min(3, 1 + n); }
  else if(k === 4) lv = 0.5*(1 + 0.14*bump);
  else if(k === 5) lv = 0.36*(1 + 0.16*bump);
  else if(k === 6) lv = 0.42*(1 + 0.16*bump);
  else if(k === 7) lv = 0.8*(1 + 0.035*bump);
  else if(k === 10) lv = Math.min(3, 1 + n);
  // the shape's centre: on the subject, kept so the shape stays in the frame
  let cx = W/2, cy = H/2;
  if(k === 1 || (k >= 4 && k <= 6)){ const [px,py,dw,dh] = B.rect, [ax, ay] = camAt(e, local), off = B.off || [0,0];
    const sx = px + ax*dw + off[0], sy = py + ay*dh + off[1], m = k === 1 ? lv*0.5 : 0.25;
    cx = Math.min(W*(1 - m), Math.max(W*m, sx)); cy = Math.min(H*(1 - m), Math.max(H*m, sy)); }
  return { a: [k, lv, cx, cy], b: [cells, 0, 0, 0] };
}
// beat effects that ride on the picture's own settings: an RGB split or a blur on each beat
function beatFxOf(e, local){
  if(e.efx !== 'rgbpulse' && e.efx !== 'blurpulse' && e.efx !== 'vhs') return null;
  if(e.efx === 'vhs') return { rgb: 5 + 3*Math.abs(Math.sin(local*7)), zb: 0 };
  let r = 0; for(const b of shotBeats(e)){ const d = local - b; if(d >= 0 && d < 0.4) r = Math.max(r, Math.exp(-d/0.09)); }
  return e.efx === 'rgbpulse' ? { rgb: 18*r, zb: 0 } : { rgb: 0, zb: 1.4*r };
}
function drawFrameGL(t){
  const W=out.width, H=out.height, i = segAt(t), e = edit[i], local = t - e.start, pe = edit[i-1], pl = pe ? pe.end-pe.start : 0;
  const d = trDur(e), p = d ? Math.min(1, local/d) : 1, q = EASE.outCubic(p);
  const S = { mode:0, prog:p, mix:1, time:t, grade:{...GRADES[look]}, A:null, B:null, lens: lensOf(e) };
  S.grade.vig = (kf(e.kf && e.kf.vig, local) ?? (look === 'copy' ? (GRADES.copy.vig || 0) : (GRADES[look].vig ?? 0.22))) + (csOf(e, local).vig || 0)*0.9;
  const inTr = p < 1 && (pe || e.tr==='fadein');
  if(inTr && pe) S.A = layerOf(pe, pl, {noFx:true});
  S.B = layerOf(e, local);
  { const bf = beatFxOf(e, local); if(bf){ S.B.rgb += bf.rgb; S.B.zb += bf.zb; } }
  S.shp = shapeAt(e, local, S.B);
  if(e.efx === 'strobe'){ const bts = shotBeats(e).filter(b => local >= b), d = bts.length ? local - bts[bts.length-1] : 9; if(d < 0.1){ S.grade.mono = 1; S.flash = Math.max(S.flash||0, 0.3*(1 - d/0.1)); S.grade.con *= 1.25; } }
  if(inTr){
    switch(e.tr){
      case 'whip': { const blur = 0.09*W*Math.sin(Math.PI*q); const sg = e.trRev ? -1 : 1; S.A = layerOf(pe, pl, {dx:-sg*q*W, db:[blur,0], noFx:true}); S.B = layerOf(e, local, {dx:sg*(1-q)*W, db:[blur,0]}); S.mode = 3; break; }
      case 'zoom': S.A = layerOf(pe, pl, {scale:1+0.9*p*p, zb:1.2, noFx:true}); S.B = layerOf(e, local, {scale:1.6-0.6*q, zb:1-q}); S.mode = 1; S.mix = q; break;
      case 'spin': S.A = layerOf(pe, pl, {rot:90*p*p, scale:1+0.5*p, zb:0.8, noFx:true}); S.B = layerOf(e, local, {rot:-90*(1-q), scale:1.5-0.5*q, zb:1-q}); S.mode = 1; S.mix = q; break;
      case 'glitch': S.B = layerOf(e, local, {rgb:22*(1-p)}); S.mode = 5; break;
      case 'iris': { const [px,py,dw,dh] = S.B.rect, [ccx,ccy] = camAt(e, local); S.mode = 6; S.prog = p; S.iris = [px+ccx*dw+S.B.off[0], py+ccy*dh+S.B.off[1]]; break; }
      case 'wipe': S.mode = 7; S.prog = p; break;
      case 'bars': S.mode = 8; S.prog = p; break;
      case 'diamond': case 'heart': case 'star': { const [px,py,dw,dh] = S.B.rect, [ccx,ccy] = camAt(e, local); S.mode = {diamond:9, heart:10, star:11}[e.tr]; S.prog = p; S.iris = [px+ccx*dw+S.B.off[0], py+ccy*dh+S.B.off[1]]; break; }
      case 'dip': S.mode = 2; S.prog = EASE.inOut(p); break;
      case 'slideleft': case 'slideright': { const sg = e.tr === 'slideleft' ? -1 : 1; S.A = layerOf(pe, pl, {dx:sg*q*W, noFx:true}); S.B = layerOf(e, local, {dx:-sg*(1-q)*W}); S.mode = 3; break; }
      case 'slideup': case 'slidedown': { const sg = e.tr === 'slideup' ? -1 : 1; S.A = layerOf(pe, pl, {dy:sg*q*H, noFx:true}); S.B = layerOf(e, local, {dy:-sg*(1-q)*H}); S.mode = 3; break; }
      case 'swipeup': { const k = EASE.outExpo(p), bl = 0.08*H*Math.sin(Math.PI*p); S.A = layerOf(pe, pl, {dy:-k*H, db:[0,bl], noFx:true}); S.B = layerOf(e, local, {dy:(1-k)*H, db:[0,bl]}); S.mode = 3; break; }
      case 'zoomout': S.A = layerOf(pe, pl, {scale:1-0.45*p, zb:0.6*p, noFx:true}); S.B = layerOf(e, local, {scale:1.3-0.3*q}); S.mode = 1; S.mix = q; break;
      case 'blur': S.A = layerOf(pe, pl, {zb:2.2*p, noFx:true}); S.B = layerOf(e, local, {zb:2.2*(1-q)}); S.mode = 1; S.mix = EASE.inOut(p); break;
      case 'flip': { const first = p < 0.5, X = first ? layerOf(pe, pl, {noFx:true}) : S.B, k = first ? 1 - 2*p : 2*p - 1, [x, y, w, h] = X.rect;
        X.rect = [W/2 - (W/2 - x)*k, y, Math.max(1, w*k), h]; X.clip = 1; S.B = X; S.A = null; S.mode = 0; break; }
      case 'luma': S.mode = 12; S.prog = EASE.inOut(p); break;
      case 'pixelate': S.mode = 13; S.prog = p; break;
      case 'clock': S.mode = 14; S.prog = EASE.inOut(p); break;
      case 'doors': S.mode = 15; S.prog = EASE.outCubic(p); break;
      case 'ripple': S.mode = 16; S.prog = p; break;
      case 'burn': S.mode = 1; S.mix = EASE.inOut(p); S.leak = [W*0.55, H*0.4, 1.5*Math.sin(Math.PI*p)]; S.flash = 0.25*Math.sin(Math.PI*p); break;
      case 'dropin': S.A = layerOf(pe, pl, {noFx:true}); S.B = layerOf(e, local, {dy:-(1 - EASE.outBack(p))*H}); S.mode = 3; break;
      case 'stripes': case 'blinds': case 'checker': case 'dots': case 'noise': case 'splith': case 'wave': case 'dipwhite': case 'chroma': case 'tiles':
        S.mode = {stripes:17, blinds:18, checker:19, dots:20, noise:21, splith:22, wave:23, dipwhite:24, chroma:25, tiles:26}[e.tr]; S.prog = EASE.inOut(p); break;
      // seen in trending Reels (2026-11-28 study): the picture blows out to white with a strong sideways smear, on the beat
      case 'flashblur': { const b = 0.14*W*Math.sin(Math.PI*p); S.A = layerOf(pe, pl, {db:[b,0], noFx:true}); S.B = layerOf(e, local, {db:[b,0]});
        S.A.expo += 1.6*p; S.B.expo += 1.6*(1-q); S.mode = 1; S.mix = EASE.inOut(p); S.flash = Math.max(S.flash||0, 0.55*Math.sin(Math.PI*p)); break; }
      // the picture smears up and down into the next shot
      case 'stretch': { const b = 0.16*H*Math.sin(Math.PI*p); S.A = layerOf(pe, pl, {db:[0,b], dy:-0.06*H*p, noFx:true}); S.B = layerOf(e, local, {db:[0,b], dy:0.06*H*(1-q)}); S.mode = 1; S.mix = EASE.inOut(p); break; }
      case 'zoomblur': S.A = layerOf(pe, pl, {scale:1+1.2*p*p, zb:2.5*p, noFx:true}); S.B = layerOf(e, local, {scale:1+0.8*(1-q)*(1-q), zb:2.5*(1-q)}); S.mode = 1; S.mix = EASE.inOut(p); break;
      case 'shake': { const j = Math.sin(Math.PI*p)*0.05*W, sx = Math.sin(p*90)*j, sy = Math.cos(p*70)*j; S.A = layerOf(pe, pl, {dx:sx, dy:sy, noFx:true}); S.B = layerOf(e, local, {dx:-sx, dy:-sy}); S.mode = 1; S.mix = EASE.inOut(p); break; }
      case 'squeeze': { const k = EASE.inOut(p), a = layerOf(pe, pl, {noFx:true}), [ax, ay, aw, ah] = a.rect, [bx, by, bw, bh] = S.B.rect;
        a.rect = [ax*(1-k), ay, Math.max(1, aw*(1-k)), ah]; a.clip = 1; S.A = a; S.B.rect = [W*(1-k) + bx*k, by, Math.max(1, bw*k), bh]; S.B.clip = 1; S.mode = 3; break; }
      case 'panels': case 'hpanels': case 'vpanels': case 'window': S.mode = {panels:31, hpanels:32, vpanels:33, window:34}[e.tr]; S.prog = p; break;
      case 'cube': case 'cubeup': case 'flip3d': case 'swing': S.mode = {cube:27, cubeup:28, flip3d:29, swing:30}[e.tr]; S.prog = EASE.inOut(p); break;
      case 'rotatein': S.A = layerOf(pe, pl, {scale:1-0.3*p, zb:0.6*p, noFx:true}); S.B = layerOf(e, local, {rot:-180*(1-q)*(1-q), scale:0.4+0.6*q}); S.mode = 1; S.mix = EASE.inOut(p); break;
      case 'dissolve': S.mode = 1; S.mix = EASE.inOut(p); break;
      case 'fadein': S.mode = 1; S.mix = q; if(!pe) S.A = null; break;
      case 'flash': S.flash = 0.85*Math.pow(1-p,2); if(e.efx!=='snap') S.B.expo += Math.max(0, 1-p*1.6); break;
    }
  }
  if(e.efx==='snap' && local < SNAP_T+0.16){
    const k = EASE.outCubic(Math.max(0,(local-SNAP_T)/0.16)), sc = 0.84+0.16*k;
    const full = layerOf(e, local), [px,py,dw,dh] = full.rect;
    // shrink the visible frame (not the picture) like a printed photo, tilted, on a blurred backdrop
    const cxw = W/2, cyh = H/2;
    S.B.rect = [cxw + (px-cxw)*sc, cyh + (py-cyh)*sc, dw*sc, dh*sc];
    S.B.rot = (-3*(1-k))*Math.PI/180; S.snap = true; S.border = W*0.025*(1-k);
    S.frR = [cxw - W*sc/2, cyh - H*sc/2, W*sc, H*sc];
    S.bgR = layerOf(e, local, {scale:1.15, noFx:true}).rect; S.bgDark = 0.55*(1-k);
    // the photo must not show outside the canvas-sized frame: clip by forcing the border area around the frame
    if(local < 0.12) S.flash = Math.max(S.flash||0, 0.9*(1-local/0.12));
  }
  if(e.type==='drop' && local < 0.7){ const lq = local/0.7; S.leak = [-0.3*W + lq*1.6*W, H*0.35, 0.38*(1-lq)]; }
  const dur = buf.duration; if(loopImg && t > dur-0.4){ S.loopMix = EASE.inOut((t-(dur-0.4))/0.4); S.loopImg = loopImg; }
  GL.render(S); if(playing && (Math.floor(t*10)%3===0)) drawTimeline();
  og.globalCompositeOperation='source-over'; og.globalAlpha=1; og.drawImage(GL.canvas, 0, 0);
  shotGrade(t); shotFx(t); shotKey(t); shotMask(t); if(layers.length) drawLayers(og, t);
  if(holdText) return;
  bgPass(t); drawText(t);
  if(showSafe && !recording && !coverMode) drawSafe();
  if(!exporting){ $('prog').style.width = (t/buf.duration*100).toFixed(2)+'%';
    const rows = $('edl').children; if(rows[i] && !rows[i].classList.contains('cur')){ [...rows].forEach(r=>r.classList.remove('cur')); rows[i].classList.add('cur'); } }
}
// the preview while playing: a shot whose video has no picture yet (Play starts the song at once; a heavy clip, or one the
// background work is copying, answers later) keeps the last picture on screen instead of a blank one ("blank, the song
// plays, the picture comes 2 s later", 2026-12-12). Saving and a still picture always draw.
function notReady(t){ const e = edit[segAt(t)], v = e && e.el; return !!v && v.readyState !== undefined && v.readyState < 2; }
let drewOnce = false, pvAsked = 0;
function drawFrame(t){ if(!edit.length){ og.fillStyle='#000'; og.fillRect(0,0,out.width,out.height); return; }
  if(playing && !exporting && !recording && drewOnce && notReady(t)) return;
  drewOnce = true;
  if(GL && !GL.lost) drawFrameGL(t); else drawFrame2D(t);
  if(!exporting && !recording && kfOpen()) kfSoon(); }

let coverMode=false;
let playing=false, src=null, startedAt=0, startOff=0, pos=0, curIdx=-1, timer=0, recording=false, latencyOn=true;
function curTime(){ if(!playing) return pos; const lat = latencyOn ? (ctx.outputLatency||ctx.baseLatency||0) : 0; return startOff + ctx.currentTime - startedAt - lat; }
// button labels: the text beside the button's icon (the icon stays)
function setLabel(id, t){ const el = $(id); if(!el) return; const sp = el.querySelector('span'); if(sp) sp.textContent = t;
  else { const tn = [...el.childNodes].reverse().find(n => n.nodeType === 3 && n.textContent.trim()); if(tn) tn.textContent = t; else el.append(t); } }
const PLAY_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>';
const PAUSE_SVG = '<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" fill="currentColor"/></svg>';
function setPlayLabel(on){ $('play').innerHTML = (on ? PAUSE_SVG : PLAY_SVG) + '<span>' + (on ? 'Pause' : 'Preview') + '</span>'; }
// every start or stop gets a new number: a start that is still loading (the mix, the clips) gives up when the number
// moved on, so two quick taps never leave two songs playing (and Pause always stops the one that plays)
function stopAll(){ pwEnd(); playGen++; starting = false; stopPart(); stopLayers(); playing=false; if(src){ const s=src; src=null; try{s.stop();}catch(e){} } clearInterval(timer); cancelAnimationFrame(rafId); edit.forEach(e=>e.el.pause()); setPlayLabel(false); }
let rafId=0;
let liveShot = -1, liveDrawn = 0;
const PHONE = IOS || (typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches);
// how the preview runs on an iPhone, once for each page: there is no other way to see it (Admin -> Errors, as "perf")
const LP = { at: 0, n: 0, ms: 0, sent: false };
function livePerf(t0, ms, e){ if(LP.sent) return; if(!LP.at || t0 - LP.last > 1000){ LP.at = t0; LP.n = 0; LP.ms = 0; } LP.last = t0; LP.n++; LP.ms += ms; if(t0 - LP.at < 8000) return;
  LP.sent = true; const v = e && e.el, s = (t0 - LP.at)/1000;
  try{ window.__shubixReport && window.__shubixReport('perf', 'Preview on iPhone: ' + (LP.n/s).toFixed(1) + ' pictures a second, ' + (LP.ms/LP.n).toFixed(1) + ' ms each, video ' + (v ? v.videoWidth + 'x' + v.videoHeight : '?') + ', canvas ' + out.width + 'x' + out.height); }catch(err){} }
/* ---- how the preview really plays, on every phone and computer (Admin -> Logs, step "preview"; Errors when it is bad) ----
 * Pictures drawn a second, screen frames that came late (over 50 ms: a hitch), the longest wait, the video players that
 * hold a decoder, the pictures the browser's video decoders dropped, and the page's memory (Chrome). Measured from Play to
 * stop, nothing is drawn or loaded for it. A test reads the last one as __studio.previewStats. */
let PW = null, previewStats = null;
const loadedPlayers = () => sources.reduce((n, s) => n + (s.els || []).filter(v => v.getAttribute('src')).length, 0);
const droppedNow = () => sources.reduce((n, s) => n + (s.els || []).reduce((m, v) => { try{ return m + (v.getAttribute('src') && v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality().droppedVideoFrames : 0); }catch(e){ return m; } }, 0), 0);
const heapMB = () => { try{ const m = performance.memory; return m ? Math.round(m.usedJSHeapSize / 1e6) : null; }catch(e){ return null; } };
function pwStart(){ const t = performance.now(); PW = { t0: t, last: t, frames: 0, drawn: 0, late: 0, longest: 0, players: loadedPlayers(), dropped0: droppedNow(), heapMax: heapMB() || 0 }; }
function pwTick(t, drew){ if(!PW) return; const gap = t - PW.last; PW.last = t; PW.frames++; if(drew) PW.drawn++;
  if(gap > 50) PW.late++; if(gap > PW.longest) PW.longest = gap;
  if(!(PW.frames % 30)){ PW.players = Math.max(PW.players, loadedPlayers()); const h = heapMB(); if(h && h > PW.heapMax) PW.heapMax = h; } }
function pwEnd(){
  const w = PW; PW = null; if(!w || recording) return;
  const sec = (performance.now() - w.t0) / 1000; if(sec < 2 || !w.frames) return;
  previewStats = { seconds: +sec.toFixed(1), picturesPerSecond: +(w.drawn / sec).toFixed(1), screenFps: +(w.frames / sec).toFixed(1), lateFrames: w.late, longestMs: Math.round(w.longest),
    videoDropped: Math.max(0, droppedNow() - w.dropped0), players: w.players, clips: sources.length, shots: edit.length, heapMB: w.heapMax || null, phone: PHONE, lowMemory: LOW_MEMORY_DEVICE };
  rlog('preview', 'Preview: ' + previewStats.picturesPerSecond + ' pictures/s, ' + w.late + ' late frames, longest ' + previewStats.longestMs + ' ms, ' + w.players + ' players loaded, ' + previewStats.videoDropped + ' video frames dropped', previewStats, previewStats.picturesPerSecond < 20 || previewStats.longestMs > 400 ? 'warn' : 'info');
  if(previewStats.picturesPerSecond < 18 || previewStats.longestMs > 700){ try{ window.__shubixReport && window.__shubixReport('perf', 'Preview not smooth: ' + previewStats.picturesPerSecond + ' pictures a second, longest wait ' + previewStats.longestMs + ' ms, ' + sources.length + ' clips, ' + w.players + ' players, ' + (previewStats.heapMB || '?') + ' MB'); }catch(e){} }
}
async function startPlayback(from, destNode){
  if(!destNode && root.classList.contains('aineed')) return;   // waiting for Shubix AI: nothing to play yet
  // a place on the song before 0 or past its end (a timeline tap, or a place kept from the song before a new one) made
  // the sound's start() throw and Play stop (prod: "offset -168.759 is less than the minimum bound")
  from = Number.isFinite(from) ? Math.min(Math.max(0, from), Math.max(0, (buf ? buf.duration : 0) - 0.05)) : 0;
  stopAll();
  const g0 = playGen; starting = true; setPlayLabel(true);
  life({ stage: destNode ? 'exporting' : 'playing the preview', players: sources.reduce((n, s) => n + (s.els || []).filter(v => v.getAttribute('src')).length, 0) });
  const gone = () => g0 !== playGen;
  // the phone's sound wakes up first. An iPhone leaves it "interrupted" after a call, Siri, a locked screen or another
  // app's sound, and then waking it may never answer: Play would hang. So it gets 1.5 s; if the sound still sleeps, Play
  // stops and says so, and the next tap (a new touch, which an iPhone needs) wakes it.
  const c = getCtx(); await Promise.race([c.resume().catch(()=>{}), new Promise(r => setTimeout(r, 1500))]); if(gone()) return;
  if(c.state !== 'running' && !destNode){
    stopAll(); showMsg('The sound did not start (the phone paused it). Tap Play again.', true);
    try{ window.__shubixReport && window.__shubixReport('audio', 'Sound did not start: AudioContext ' + c.state); }catch(e){}
    return;
  }
  // the clips' sound mix: made before playing, except while clips are being read (decoding an iPhone video's sound then
  // would hold Play for many seconds); the next Play has it. Exporting always waits for it (destNode).
  // Preview must not wait for decoding every source clip's audio before it can start.
  // Play immediately with the current music/mix buffer; the completed mix is used by the next
  // preview start. Export still waits for the complete mix so the rendered file is lossless.
  const mixReady = ensureMix();
  if(destNode) await mixReady;
  else mixReady.catch(()=>{});
  if(gone()) return;
  edit.forEach(x=>{ x._cued = false; x._rolled = false; });
  curIdx = segAt(from); const quick = !destNode;
  if(edit[curIdx-1]){ if(quick) prepare(curIdx-1, edit[curIdx-1].end-0.01, true); else await prepare(curIdx-1, edit[curIdx-1].end-0.01); }
  if(gone()) return; await prepare(curIdx, from, quick); if(gone()) return; if(edit[curIdx+1]) prepare(curIdx+1, edit[curIdx+1].start, false, PREROLL);
  starting = false;
  const s = c.createBufferSource(); s.buffer = buf;
  // loudness: bring the song to about -14 LUFS (social media level), limiter stops clipping, tiny fades stop clicks
  const g = c.createGain(), lim = c.createDynamicsCompressor();
  lim.threshold.value = -1.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.08;
  const now = c.currentTime, endAt = now + (buf.duration - from);
  g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(normGain, now+0.02);
  g.gain.setValueAtTime(normGain, Math.max(now+0.03, endAt-0.25)); g.gain.linearRampToValueAtTime(0.0001, endAt);
  s.connect(g); g.connect(lim);
  if(destNode){ lim.connect(destNode); } lim.connect(c.destination);
  s.start(0, from); src = s; startedAt = c.currentTime; startOff = from; playing = true; if(!destNode) pwStart();
  if(rawRate(edit[curIdx], Math.max(0, from - edit[curIdx].start)) <= PLAY_MAX) edit[curIdx].el.play().catch(()=>{});
  setPlayLabel(true);
  s.onended = () => { if(src===s){ pwEnd(); src=null; playing=false; pos=0; edit.forEach(e=>e.el.pause()); setPlayLabel(false); onEnd && onEnd();
    // back at the start: the picture, the progress bar and the playhead too (the time already says 0:00)
    if(!recording){ try{ if(edit.length){ prepare(0, 0).then(() => { if(!playing){ drawFrame(0); drawTimeline(); } }); } drawTimeline(); }catch(e){} } } };
  const loop = () => {
    if(!playing) return;
    const t = Math.max(0, curTime()), i = segAt(t);
    if(i !== curIdx){
      const prevEl = edit[curIdx]?.el; curIdx = i; const e = edit[i], l = t-e.start;
      const r1 = rateAt(e, l), want = srcPos(e, l);
      // already moving (started before its cut): a small difference is caught up by its speed, a seek would stop it
      if(Math.abs(e.el.currentTime-want) > (e._rolled && !e.el.paused ? 0.35 : 0.12)) e.el.currentTime = want;
      if(r1>0 && rawRate(e, l) <= PLAY_MAX){ if(Math.abs(e.el.playbackRate - r1) > 0.02) e.el.playbackRate = r1; if(e.el.paused) e.el.play().catch(()=>{}); } else e.el.pause();
      // it goes on moving under the transition, as in the saved Reel (it stood still there: the Reel seemed to stop at every transition)
      if(prevEl && prevEl!==e.el && !(trDur(e) > 0)) prevEl.pause();
      if(edit[i+1] && !edit[i+1]._cued) prepare(i+1, edit[i+1].start, false, PREROLL);
    } else {
      const e = edit[i], l = t-e.start, r = rateAt(e, l), want = srcPos(e, l);
      if(e.cs && e.cs.rev){ if(!e.el.paused) e.el.pause(); if(!e.rc && Math.abs(e.el.currentTime-want) > 0.12) e.el.currentTime = want; }
      else if(r===0){ if(!e.el.paused) e.el.pause(); if(Math.abs(e.el.currentTime-want) > 0.05) e.el.currentTime = want; }   // freeze frame
      else if(rawRate(e, l) > PLAY_MAX){ if(!e.el.paused) e.el.pause(); if(!e.el.seeking && Math.abs(e.el.currentTime-want) > 0.03) e.el.currentTime = want; }   // too fast to play: frame by frame
      else {   // speed ramps + gentle catch-up: nudge the speed a little instead of jumping (a jump shows as a hitch)
        const diff = want - e.el.currentTime, tNow = performance.now();
        if(IOS){   // Safari hitches each time a video's speed is set, and a seek stops it for a moment: both only when it has really drifted
          if(Math.abs(diff) > 0.45 && !e.el.seeking && tNow - (e.el.__seekAt || 0) > 1500) catchUp(e.el, want, r, tNow);
          const nr = Math.max(0.0625, Math.min(16, Math.abs(diff) > 0.12 ? r * (1 + Math.max(-0.2, Math.min(0.2, diff*1.2))) : r));
          if(Math.abs(e.el.playbackRate - nr) > 0.03 && tNow - (e.el.__rateAt || 0) > 400){ e.el.__rateAt = tNow; e.el.playbackRate = nr; }
        } else {
          // fallen behind: one seek, never one on top of another, at most once a second (a heavy 4K clip seeks slower than a
          // frame: it was sent to the song's time again every frame, never got there, and the picture stood still while the
          // song played; a pause, a seek and a wait "fixed" it, 2026-12-11)
          if(Math.abs(diff) > 0.45 && !e.el.seeking && tNow - (e.el.__seekAt || 0) > 1000) catchUp(e.el, want, r, tNow);
          // a speed set almost every frame (the nudge followed each tiny drift) made the browser re-time the video each
          // time: a small drift is left alone, and the speed changes at most 4 times a second
          const nr = Math.max(0.0625, Math.min(16, Math.abs(diff) > 0.06 ? r * (1 + Math.max(-0.2, Math.min(0.2, diff*1.2))) : r));
          if(Math.abs(e.el.playbackRate - nr) > 0.02 && (tNow - (e.el.__rateAt || 0) > 250 || Math.abs(e.el.playbackRate - r) > 0.25)){ e.el.__rateAt = tNow; e.el.playbackRate = nr; }
        }
        if(e.el.paused) e.el.play().catch(()=>{});
        unstick(e.el, want, tNow); }
      { const pv = edit[i-1]?.el; if(pv && pv !== e.el && !pv.paused && l > trDur(e) + 0.05 && !(edit[i+1] && edit[i+1].el === pv)) pv.pause(); }
      // the shot after next is cued once this one's transition is over (its player may be the one that transition used)
      const n2 = edit[i+2];
      if(n2 && !n2._cued && l > trDur(e) + 0.05){ n2._cued = true; const pv = edit[i-1]?.el; if(pv && pv !== e.el && !pv.paused) pv.pause(); prepare(i+2, n2.start, false, PREROLL); }
      // the next shot's player starts a moment before its cut (a paused video needs 0.1-0.3 s to show a moving picture
      // again on a phone): that wait was a still picture at every cut, of the preview and of a video saved in real time
      const nx = edit[i+1], left = e.end - t;
      // A shot from its clip's very start (most of Shubix's shots) cannot start earlier in its clip: it starts at the clip's
      // start up to 0.1 s early (a little ahead at the cut, under the 0.12 s that would seek it again). It was not started at
      // all, so on Android (real time when the decoders are taken back) nearly every cut stood still (2026-11-12).
      if(nx && !nx._rolled && nx.el !== e.el && l > trDur(e) + 0.05 && !(nx.cs && nx.cs.rev)){
        const r0 = rateAt(nx, 0), from = srcPos(nx, 0), lim = r0 > 0 ? Math.max(0.1/r0, Math.min(PREROLL, from/r0)) : 0;
        if(left <= lim){ nx._rolled = true;
          if(r0 > 0 && rawRate(nx, 0) <= PLAY_MAX){ const at = Math.max(0, from - left*r0); if(Math.abs(nx.el.currentTime - at) > (recording ? 0.02 : 0.12)) nx.el.currentTime = at; nx.el.playbackRate = r0; nx.el.play().catch(()=>{}); } }
      }
    }
    if(layers.length) syncLayers(t);
    // a phone: 30 pictures a second are enough for a Reel (its clips have 24-30), and leave the phone time to decode; a
    // 60-120 Hz screen drew every picture two to four times. A new shot is drawn at once.
    const t0 = performance.now();
    if(!PHONE || recording || i !== liveShot || t0 - liveDrawn >= 30){
      liveShot = i; liveDrawn = t0; drawFrame(t);
      if(IOS) livePerf(t0, performance.now() - t0, edit[i]);
      pwTick(t0, true);
    } else pwTick(t0, false);
  };
  // one picture that fails (a video not ready, the graphics busy right after the Reel was made) must not stop the preview:
  // the loop stopped for good, the song went on and the picture and time stood at 0:00 (2026-11-12). The next picture is
  // tried again; what failed is told once (Admin -> Errors).
  let failed = 0;
  const safeLoop = () => { try{ loop(); failed = 0; }catch(err){ if(++failed === 1 || failed === 60){ console.error('preview frame failed', err); try{ window.__shubixReport && window.__shubixReport('preview', 'Preview frame failed (' + failed + ' in a row): ' + String(err && err.stack || err).slice(0, 400)); }catch(e2){} } } };
  const raf = () => { safeLoop(); if(playing) rafId = requestAnimationFrame(raf); };
  rafId = requestAnimationFrame(raf);
  timer = setInterval(()=>{ if(document.hidden) safeLoop(); }, 33);
}
const PREROLL = 0.3;   // seconds
// a player behind the song seeks to where the song will be when the seek is done: ahead by the time its last seek took
// (a slow seek in a heavy clip landed behind again)
function catchUp(el, want, rate, now){
  if(!el.__lagOn){ el.__lagOn = true; el.addEventListener('seeked', () => { if(el.__mine){ el.__mine = false; el.__seekLag = Math.min(1, (performance.now() - el.__seekAt)/1000); } }); }
  el.__seekAt = now; el.__mine = true;
  const to = want + (el.__seekLag || 0)*rate, d = el.duration;
  el.currentTime = d > 0 ? Math.min(d - 0.05, to) : to;
}
// a shot's player that stopped moving while it should play (the song goes on, the picture stays on the shot's first
// frame): a phone's browser sometimes leaves a video without a decoder after the heavy work of making the Reel (a page
// refresh "fixed" it). After 1.2 s without a new frame it is loaded again where the shot is, at most once in 3 s.
function unstick(el, want, now){
  if(el.currentTime !== el.__ct){ el.__ct = el.currentTime; el.__movedAt = now; return; }
  if(!el.__movedAt || el.seeking || el.ended){ el.__movedAt = el.__movedAt || now; return; }
  if(now - el.__movedAt < 1200 || now - (el.__kickAt || 0) < 3000) return;
  el.__kickAt = now; el.__movedAt = now;
  const url = el.currentSrc || el.src || el._url; if(!url) return;
  console.info('preview: a player stopped, loading it again');
  const rate = el.playbackRate; el.removeAttribute('src'); el.load(); el.src = url;
  const go = () => { el.removeEventListener('loadedmetadata', go); try{ el.currentTime = want; }catch(err){} el.playbackRate = rate; el.play().catch(()=>{}); };
  el.addEventListener('loadedmetadata', go);
}
let onEnd = null;
$('play').onclick = () => { if(recording) return; if(playing){ pos = curTime(); stopAll(); } else if(starting) stopAll(); else startPlayback(pos >= buf.duration-0.05 ? 0 : pos); };

/* =============== EXPORT =============== */
function pickMime(){
  const c = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2','video/mp4','video/webm;codecs=vp9,opus','video/webm;codecs=vp8,opus','video/webm'];
  for(const m of c) if(window.MediaRecorder && MediaRecorder.isTypeSupported(m)) return m;
  return '';
}
const _sm=0;
// On a phone the video goes to the share sheet ("Save Video" puts it in Photos, or straight to Instagram); a download would
// land in Files on an iPhone, where Instagram cannot see it. Sharing needs a tap, so a button appears for it. Computers
// download it as before.
let savedUrl = null;
/* ---- the post's caption: a first line and hashtags that fit the Reel (its template, song, hook), ready to paste ----
 * Made on the phone from what the Reel already is; the person can change it, and what they write is kept while they stay. */
const CAP_TPL = {
  montage: ['', '#reels #reelsinstagram #trending #beatsync #explorepage'],
  beforeafter: ['Wait for the after ✨', '#beforeandafter #transformation #reels #reelsinstagram'],
  talking: ['', '#reels #creator #reelsindia #talkinghead'],
  tutorial: ['Save this for later 📌', '#tutorial #howto #learnoninstagram #reels'],
  product: ['New arrival ✨ DM to order 📩', '#newarrival #shopnow #smallbusiness #dmtoorder #reels'],
  recipe: ['Easy recipe 🍳 Save it for later!', '#recipe #easyrecipe #foodreels #homecooking #reels'],
  travel: ['📍', '#travel #travelreels #explore #wanderlust #reels'],
  ganpati: ['गणपती बाप्पा मोरया 🌺', '#ganpati #ganeshchaturthi #ganpatibappamorya #bappa #reels'],
  diwali: ['शुभ दीपावली 🪔', '#diwali #happydiwali #festivaloflights #reels'],
};
let tplName = '', capEdited = false;
function captionOf(){
  const t = CAP_TPL[tplName] || ['', kind === 'talk' ? '#reels #creator #reelsindia' : '#reels #reelsinstagram #trending #explorepage'];
  const tplHook = tplName && TEMPLATES[tplName] ? TEMPLATES[tplName].hook : undefined;
  const hook = hookText && hookText !== tplHook ? hookText.trim() : '';
  const songName = kind !== 'talk' && song && song.name ? song.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() : '';
  const lines = [];
  if(hook) lines.push(hook === hook.toUpperCase() ? hook.charAt(0) + hook.slice(1).toLowerCase() : hook);   // the screen's CAPITALS read as shouting in a caption
  if(t[0]) lines.push(t[0]);
  if(songName && !/^(audio|song|track|music|rec|recording|voice)\s*\d*$/i.test(songName)) lines.push('🎵 ' + songName);
  if(!lines.length) lines.push('✨');
  return lines.join('\n') + '\n\n' + t[1];
}
function fillCaption(){
  const box = $('postcap'); if(!box) return;
  box.hidden = false; if(!capEdited) $('postcapt').value = captionOf(); $('postcapst').textContent = '';
}
async function copyCaption(text, sharing){
  let ok = false;
  try{ await navigator.clipboard.writeText(text); ok = true; }catch(e){
    try{ const ta = $('postcapt'); ta.focus(); ta.select(); ok = document.execCommand('copy'); }catch(e2){} }
  $('postcapst').textContent = ok ? (sharing ? 'Caption copied: paste it in Instagram' : 'Copied ✓') : 'Select the text and copy it';
  if(ok && sharing) notify('Caption copied: paste it when you post', 'ok');
  return ok;
}
let lastVideo = null;
let exportKeep = false, exportP = 0, lastName = '';
function saveFile(blob, name){
  if(/^video\//.test(blob.type)){ lastVideo = blob; fillCaption(); rememberTools(); offerMade(); }
  if(exportKeep){ lastName = name; return false; }
  const file = new File([blob], name, { type: blob.type });
  const phone = matchMedia('(pointer: coarse)').matches;
  let canShare = false; try{ canShare = phone && !!navigator.canShare && navigator.canShare({ files: [file] }); }catch(e){}
  if(savedUrl) URL.revokeObjectURL(savedUrl);
  savedUrl = URL.createObjectURL(blob);
  $('dlvid').href = savedUrl; $('dlvid').download = name;   // the made file, also for the Create flow's "Reel Exported" screen (flow.ts)
  if(canShare){
    $('saverow').hidden = false;
    $('savevid').textContent = 'Share';
    $('savevid').onclick = async () => {
      // the caption goes along with the video (WhatsApp puts it under it); nothing is copied by itself: "Copy caption" does that
      const isVid = /^video\//.test(blob.type), text = isVid ? $('postcapt').value.trim() : '';
      const data = text ? { files: [file], title: name, text } : { files: [file], title: name };
      try{ await navigator.share(data); }
      catch(err){
        if(err && err.name === 'AbortError') return;
        if(text){ try{ await navigator.share({ files: [file], title: name }); return; }catch(e2){ if(e2 && e2.name === 'AbortError') return; } }   // an app that takes no text with a file
        $('dlvid').click();
      }
    };
    return true;
  }
  const a = document.createElement('a');
  a.href = savedUrl; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  return false;
}
const savedMsg = (shared, what) => shared ? what + ' is ready: tap the button below to save it to Photos or share it.' : what + ' saved';
function showMsg(t, err, cls){ if(err) t = safeMessage(t); const m=$('xmsg'); m.hidden=false; m.textContent=t; m.title=t; m.classList.toggle('err', !!err); m.classList.toggle('addclips', cls === 'addclips'); if(err) notify(t, 'err'); }
// a short note that pops up at the bottom and goes away by itself (errors stay a little longer)
// a message: a popup with OK (Toaster). What only says an action worked says nothing: its result is on the screen
const QUIET = /^(Undone|Redone|Shot \d|Marker|Using the sound|Your clips' own|The clips' own|Only the voices|All the sound|Your phone reloaded)/;
function notify(t, kind){
  if(!t || kind === 'ok' || (!kind && QUIET.test(t))) return;
  if(kind === 'err') t = safeMessage(t);   // an error says what happened in our words, never a path, a code or a system error
  window.dispatchEvent(new CustomEvent('shubix-toast', { detail: { kind: kind === 'err' ? 'error' : 'info', text: t } }));
}
// a message with one action button (a late AI plan: "Use it"); it stays a while, the action runs once
function notifyAct(t, label, fn){
  void askCredits({ title: t, text: '', bal: null, ok: label, no: 'Not now' }).then(v => { if(v === true) try{ fn(); }catch(e){ console.warn(e); } });
}
// a yes / no question inside the studio (instead of the browser's own box)
function askConfirm(text, okLabel){
  return new Promise(res => {
    const d = document.createElement('div'); d.className = 'askbg';
    d.innerHTML = `<div class="ask" role="alertdialog" aria-modal="true"><p></p><div class="askrow"><button type="button" class="${Button.secondary}">Cancel</button><button type="button" class="${Button.danger}"></button></div></div>`;
    d.querySelector('p').textContent = text;
    const [no, yes] = d.querySelectorAll('button'); yes.textContent = okLabel;
    const key = e => { if(e.key === 'Escape') done(false); };
    const done = v => { d.remove(); removeEventListener('keydown', key); res(v); };
    no.onclick = () => done(false); yes.onclick = () => done(true); d.onclick = e => { if(e.target === d) done(false); };
    addEventListener('keydown', key); root.appendChild(d); yes.focus();
  });
}
// Real-time recording: only when this browser has no WebCodecs encoder (older Firefox / Safari)
let bgStopped = false, recCleanup = null;
async function recordExport(){
  bgStopped = false;
  const mime = pickMime();
  if(!mime || !out.captureStream){ showMsg('This browser cannot save videos. Please open the studio in Chrome or Safari.', true); return; }
  const keepBuf = buf, keepNorm = normGain;
  let stream = null, dest = null, rec = null, tick = null;
  const chunks = [];
  recording = true; latencyOn = false; ['play','remix','export','cover'].forEach(id=>$(id).disabled=true);
  try{
    setCanvas(true, XQ[xq.res].scale); await captureLoop();
    showMsg('Saving your Reel in real time on this browser (' + fmt(buf.duration) + '). Please keep this screen open.');
    tasks.start('export', 'export', 'Exporting your Reel', 'In real time on this browser · keep this screen open');
    { const t0 = performance.now(), D = Math.max(1, buf.duration*1000); tick = setInterval(() => { if(!recording){ clearInterval(tick); return; } tasks.update('export', Math.min(0.99, (performance.now()-t0)/D)); }, 500); }
    const c = getCtx(); await c.resume();
    dest = c.createMediaStreamDestination();
    stream = new MediaStream([...out.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    rec = new MediaRecorder(stream, {mimeType:mime, videoBitsPerSecond: 12_000_000, audioBitsPerSecond: 256_000});
    rec.ondataavailable = e=>{ if(e.data.size) chunks.push(e.data); };
    const done = new Promise((resolve, reject)=>{
      rec.onstop = resolve;
      rec.onerror = e => reject(e.error || new Error('The browser recorder failed while saving the video.'));
    });
    rec.start(500);
    // this way records the screen as it plays: in the background the browser stops drawing it (a frozen video), so the
    // recording stops there and starts again when the page is back (runExport)
    const onHide = () => { if(isHidden() && rec && rec.state !== 'inactive'){ bgStopped = true; try{ rec.stop(); }catch(err){} } };
    document.addEventListener('visibilitychange', onHide); recCleanup = () => document.removeEventListener('visibilitychange', onHide);
    onEnd = () => { onEnd=null; setTimeout(()=>{ try{ if(rec && rec.state !== 'inactive') rec.stop(); }catch(err){} }, 150); };
    if(noSong){ const sd = exportSound(); buf = sd ? sd.buf : c.createBuffer(2, Math.ceil(keepBuf.duration*c.sampleRate), c.sampleRate); normGain = sd ? sd.gain : 1; }
    pos = 0;
    await startPlayback(0, dest);
    await done;
    if(bgStopped){ const err = new Error('Paused in the background'); err.code = 'BG_PAUSED'; throw err; }
    if(!chunks.length) throw new Error('The browser produced an empty video. Please retry the export.');
    const ext = mime.includes('mp4') ? 'mp4' : 'webm';
    const blob = new Blob(chunks, {type: mime.split(';')[0]});
    if(!blob.size) throw new Error('The exported video is empty. Please retry.');
    const name = fileTitle() + '.' + ext;
    const sh = saveFile(blob, name);
    tasks.done('export', 'Your Reel is ready · ' + (blob.size/1e6).toFixed(1) + ' MB');
    notify('Your Reel is ready', 'ok');
    $('xmsg').hidden = true;   // the export sheet shows the saved video and its buttons: no note left on the editor after it
  } finally {
    onEnd = null; if(recCleanup){ recCleanup(); recCleanup = null; }
    if(tick) clearInterval(tick);
    try{ if(rec && rec.state !== 'inactive') rec.stop(); }catch(err){}
    try{ stopAll(); }catch(err){}
    if(stream) stream.getTracks().forEach(track=>{ try{ track.stop(); }catch(err){} });
    if(dest) dest.stream.getTracks().forEach(track=>{ try{ track.stop(); }catch(err){} });
    buf = keepBuf; normGain = keepNorm;
    recording = false; latencyOn = true; ['play','remix','export','cover'].forEach(id=>$(id).disabled=false);
    setCanvas(false);
    if(edit.length) captureLoop();
  }
}

// Fast export: every frame is decoded (WebCodecs, through mediabunny), drawn and encoded off-screen, faster than real
// time and frame-accurate (no dropped frames). The sound goes through the same gain + limiter as the preview.
// "Export without the song": for adding the same song as Instagram's own sound (trending audio, which this app may not
// include). The voice stays (talking videos, voiceovers); with nothing else there is no sound track at all. The message
// says which song and from where, so the beat cuts line up when the sound is added in Instagram.
let noSong = false;
function exportSound(){
  if(!noSong) return { buf, gain: normGain };
  const c = getCtx();
  const one = (x, sr, g) => { const b = c.createBuffer(2, x.length, sr); for(let k=0;k<2;k++){ const d = b.getChannelData(k); for(let i=0;i<x.length;i++) d[i] = x[i]*g; } return { buf: b, gain: 1 }; };
  if(kind === 'talk' && talk) return one(talk.voice, talk.sr, 1);
  if(vo){ let s2 = 0, n = 0; for(let i=0;i<vo.pcm.length;i+=4){ const x = vo.pcm[i]; if(Math.abs(x) > 0.01){ s2 += x*x; n++; } } return one(vo.pcm, vo.sr, 0.2/Math.max(0.003, Math.sqrt(s2/Math.max(1, n)))); }
  return null;
}
function noSongTip(){
  if(kind === 'talk') return 'your voice is in the video; add any song as Instagram\'s sound, quietly under it.';
  const nm = song ? song.name.replace(/\.[^.]+$/, '') : 'the song';
  return 'in Instagram tap "Add audio", choose "' + nm + '" and start it at ' + fmt(secStart).replace(/\.\d+$/, '') + (vo ? ' (your voiceover is in the video)' : '') + ' — the cuts land on its beats.';
}
$('nosong').addEventListener('change', e => { noSong = e.target.checked; }, SIG);
// a check that may never answer on some browsers gets a time limit (then the export takes the other way)
const inTime = (p, ms, fallback) => Promise.race([Promise.resolve(p).catch(() => fallback), new Promise(r => setTimeout(() => r(fallback), ms))]);
async function fastExport(){
  if(!window.VideoEncoder || !window.OfflineAudioContext) return false;
  tasks.update('export', null, 'Getting the encoder ready');
  const mb = await loadMediabunny();
  // Safari before 26 (iPhone iOS 16.4-18) encodes video but has no AAC encoder: a small WebAssembly AAC encoder stands in,
  // so the file is still the H.264 + AAC MP4 Instagram wants
  // asked with the exact settings: some browsers have AAC but not at 256 kbps stereo 48 kHz (then the export used to fail)
  const AUD = { numberOfChannels: 2, sampleRate: 48000, bitrate: 256e3 };
  if(loadAacEncoder && !(await inTime(mb.canEncodeAudio('aac', AUD), 8000, false))){
    try{ const m = await inTime(loadAacEncoder(), 15000, null); if(m && !loadAacEncoder.done){ m.registerAacEncoder(); loadAacEncoder.done = true; } else if(!m) console.warn('AAC encoder did not load in time'); }catch(err){ console.warn('AAC encoder unavailable', err); }
  }
  const [W, H] = exportDims(), fps = xq.fps, dur = buf.duration;
  // H.264 + AAC in MP4 (what Instagram wants); browsers without an H.264 encoder get VP9 + Opus in WebM
  const vcodec = await inTime(mb.getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], {width:W, height:H}), 10000, null);
  if(!vcodec) return false;
  const mp4 = vcodec === 'avc';
  const acodec = await inTime(mb.getFirstEncodableAudioCodec(mp4 ? ['aac', 'opus'] : ['opus'], AUD), 10000, null);
  if(!acodec){ console.warn('fast export: no audio encoder for', vcodec); return false; }
  console.info('fast export:', vcodec, acodec, W + 'x' + H, fps + ' fps');
  // too little room for the finished Reel: said before it is made (it would stop near the end); only warned (lib/spaceLeft.ts)
  { const need = videoBytes(dur, XQ[xq.res].bitrate * (fps > 30 ? 1.5 : 1)), w = shortOfRoom(need, await inTime(spaceLeft(), 3000, null)); if(w){ notify(w); rlog('export', 'Low storage at export', { needMb: Math.round(need/1e6) }, 'warn'); } }
  stopAll();
  recording = true; latencyOn = false; ['play','remix','export','cover'].forEach(id=>$(id).disabled=true);
  setCanvas(true, XQ[xq.res].scale); await captureLoop();   // export size; the loop-back frame at that size too
  const t0 = performance.now();
  showMsg('Exporting… 0%');
  tasks.update('export', null, XQ[xq.res].label + ' · ' + xq.fps + ' fps · keep this screen on');
  const inputs = [];
  let pre = null;   // the next shot's decoder, seeking ahead (finished before the decoders are let go)
  try{
    // sound: rendered offline, the same chain as the preview (loudness, limiter, tiny fades)
    await ensureMix();
    const snd = exportSound(), sr = 48000, oc = new OfflineAudioContext(2, Math.ceil(dur*sr), sr);
    const sn = oc.createBufferSource(); sn.buffer = snd ? snd.buf : oc.createBuffer(2, Math.ceil(dur*sr), sr);
    const g = oc.createGain(), lim = oc.createDynamicsCompressor();
    lim.threshold.value = -1.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.08;
    const eg = snd ? snd.gain : 1;
    g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(eg, 0.02);
    g.gain.setValueAtTime(eg, Math.max(0.03, dur-0.25)); g.gain.linearRampToValueAtTime(0.0001, dur);
    sn.connect(g); g.connect(lim); lim.connect(oc.destination); sn.start(0);
    tasks.update('export', null, 'Mixing the sound');
    const audio = snd ? await oc.startRendering() : null;
    // the limiter above is a fast compressor, not a wall: a loud, dense song still overshoots past 0 dB here and there
    // (a crackle on phones, and the quality check below). The whole mix is brought down so its peak sits at -0.5 dBFS
    // (a fraction of a decibel: no audible change).
    if(audio){ let pk = 0; for(let c=0;c<audio.numberOfChannels;c++){ const d = audio.getChannelData(c); for(let i=0;i<d.length;i++){ const v = d[i] < 0 ? -d[i] : d[i]; if(v > pk) pk = v; } }
      if(pk > 0.944){ const k = 0.944/pk; for(let c=0;c<audio.numberOfChannels;c++){ const d = audio.getChannelData(c); for(let i=0;i<d.length;i++) d[i] *= k; } } }
    tasks.update('export', 0, 'Putting your Reel together · keep this screen on');
    const chunkOf = (k) => { // one second of the sound as its own AudioBuffer (fed in step with the picture)
      const a = Math.round(k*sr), b = Math.min(audio.length, Math.round((k+1)*sr)); if(b<=a) return null;
      const ab = new AudioBuffer({length:b-a, numberOfChannels:2, sampleRate:sr});
      for(let c=0;c<2;c++) ab.copyToChannel(audio.getChannelData(Math.min(c, audio.numberOfChannels-1)).subarray(a,b), c);
      return ab; };

    // An MP4 Reel is written out piece by piece (lib/blobTarget.ts), not held whole in the page: 'in-memory' kept every frame
    // until the end and then copied the file once more (a long 4K Reel is hundreds of MB: an iPhone reloads a tab past
    // ~1.5 GB, and the Reel was lost at 100%). Its index still goes at the front (Fast Start: it plays at once when shared):
    // room is kept there for it ('reserve'), sized by the most pictures and sound packets the Reel can have. WebM (no
    // H.264 encoder here: rare) is written as before.
    const vMax = Math.round(dur*fps) + 2*fps + 60, aMax = Math.ceil(dur*50) + 200;
    // (onto the device's disk where it can be, lib/disk/diskTarget.ts: an iPhone keeps Blobs in memory)
    const xout = mp4 ? (await diskTarget(mb, 'reel')) ?? blobTarget(mb, reserveHead(vMax, audio ? aMax : 0)) : null;
    const output = new mb.Output({ format: mp4 ? new mb.Mp4OutputFormat({ fastStart: 'reserve' }) : new mb.WebMOutputFormat(), target: xout ? xout.target : new mb.BufferTarget() });
    // each frame made into Rec. 709 limited-range video here (lib/videoColor.ts), not by the browser: its own made the colours
    // of the export differ from the preview (crushed blacks, stronger colours), and differently on each device
    const vs = new mb.VideoSampleSource({ codec: vcodec, bitrate: XQ[xq.res].bitrate * (fps > 30 ? 1.5 : 1), keyFrameInterval: 2 });
    const as = audio ? new mb.AudioBufferSource({ codec: acodec, bitrate: 256e3 }) : null;   // no sound at all: no audio track
    output.addVideoTrack(vs, { frameRate: fps, maximumPacketCount: vMax });
    if(as) output.addAudioTrack(as, { maximumPacketCount: aMax });
    await output.start();

    // Two decoders per clip (shots alternate between them), frames scaled to what the output needs (not the full 4K),
    // each with a small ring of reused canvases. While a shot is drawn, the next shot's decoder already seeks to its
    // first frame: phone video has a keyframe only every 1-2 s, so that seek is the slow part of a cut.
    // At most a few decoders live at once: each holds a ring of full-size canvases, and iPhone Safari caps the memory all
    // canvases of a page may use (a Reel from ten clips would pass it); the ones not used for longest are let go.
    const sinks = new Map(), LIVE = EXPORT_DECODER_LIMIT;
    const sinkFor = async (si, slot) => {
      const key = si + ':' + slot;
      if(sinks.has(key)){ const v = sinks.get(key); sinks.delete(key); sinks.set(key, v); }   // most recently used last
      else {
        while(sinks.size >= LIVE){ const [k0, old] = sinks.entries().next().value; sinks.delete(k0); try{ old.input.dispose(); }catch(err){} const ii = inputs.indexOf(old.input); if(ii >= 0) inputs.splice(ii, 1); }
        // a heavy iPhone clip is read from its edit copy (1080p 30 fps H.264); a 4K export reads the original when it decodes
        const s0 = sources[si];
        let input = null, track = null, sw = s0.w, sh0 = s0.h;
        if(s0.edFile && xq.res === '4k'){ const i0 = new mb.Input({ source: new mb.BlobSource(s0.file), formats: mb.ALL_FORMATS }); const t0 = await i0.getPrimaryVideoTrack().catch(() => null); if(t0 && await t0.canDecode().catch(() => false)){ input = i0; track = t0; } else { try{ i0.dispose(); }catch(err){} } }
        if(!input){ input = new mb.Input({ source: new mb.BlobSource(decFile(s0)), formats: mb.ALL_FORMATS }); track = await input.getPrimaryVideoTrack(); if(s0.edFile && s0.edW){ sw = s0.edW; sh0 = s0.edH; } }
        inputs.push(input);
        const r = Math.min(1, Math.max(W/sw, H/sh0)*1.3);
        let sfps = 30; try{ const stt = await track.computePacketStats(90); if(stt && stt.averagePacketRate > 1) sfps = stt.averagePacketRate; }catch(err){}
        const first = await track.getFirstTimestamp(), vEnd = await pictureEnd(mb, track, first);
        sinks.set(key, { input, sink: new mb.CanvasSink(track, { width: Math.max(16, Math.round(sw*r/2)*2), height: Math.max(16, Math.round(sh0*r/2)*2), fit: 'fill', poolSize: EXPORT_FRAME_POOL }), first, vEnd, half: 0.5/sfps });
      }
      return sinks.get(key);
    };
    // video layers: one decoder each, its frames asked for in time order (one per output frame while it shows)
    const lyIts = [];
    for(const L of layers){ const M = lmedia[L.m]; if(!M || M.kind !== 'video') continue;
      const input = new mb.Input({ source: new mb.BlobSource(M.file), formats: mb.ALL_FORMATS }); inputs.push(input);
      const track = await input.getPrimaryVideoTrack(); if(!track) continue;
      const r = Math.min(1, (L.s*W)/M.w*1.4), first = await track.getFirstTimestamp();
      const sink = new mb.CanvasSink(track, { width: Math.max(16, Math.round(M.w*r/2)*2), height: Math.max(16, Math.round(M.h*r/2)*2), fit: 'fill', poolSize: LOW_MEMORY_DEVICE ? 2 : 3 });
      const k0 = Math.ceil(L.t0*fps - 1e-6), k1 = Math.min(Math.round(dur*fps), Math.ceil(L.t1*fps - 1e-6)), ts = [];
      for(let k=k0;k<k1;k++){ const v = first + Math.min(M.dur - 0.05, Math.max(0, lyTime(L, k/fps))); ts.push(ts.length ? Math.max(v, ts[ts.length-1]) : v); }
      lyIts.push({ L, k0, k1, it: sink.canvasesAtTimestamps(ts)[Symbol.asyncIterator]() }); }
    const layerFrames = async (k) => { for(const q of lyIts){ if(k < q.k0 || k >= q.k1) continue; const r = await q.it.next(); if(!r.done && r.value) q.L.fc = r.value.canvas; } };
    exporting = true;
    const total = Math.round(dur*fps);
    // the frames of every shot: a frame belongs to the shot showing at its time (the same rule as drawFrame)
    const shots = []; { let f0 = 0; edit.forEach((e,i)=>{ const fEnd = i+1 < edit.length ? Math.min(total, Math.ceil(edit[i+1].start*fps - 1e-6)) : total; shots.push({ f0, fEnd }); f0 = fEnd; }); }
    const open = async (i) => {
      const e = edit[i], sh = shots[i]; if(!e || sh.fEnd <= sh.f0) return null;
      const { sink, first, half, vEnd } = await sinkFor(e.src, i % 2), ts = [];
      // the file's last picture, not its length: a phone clip's sound often runs on after it (and the length read first
      // can be the sound's). A shot planned past that picture showed it still for up to a second before the cut ("it
      // stops when a clip ends"); it starts that much earlier in its clip instead, and keeps moving to the cut.
      const sdur = vEnd > 0.3 ? Math.min(sources[e.src].dur, vEnd) : sources[e.src].dur, lastOk = sdur - 2*half - 0.01;
      const over = e.cs && e.cs.rev ? 0 : srcPos(e, Math.max(0, (sh.fEnd - 1)/fps - e.start)) - lastOk, back = over > 0 ? Math.min(over, Math.max(0, e.in)) : 0;
      // and the frames it shows after its end, under the next shot's transition (half a second at most)
      const nx = edit[i+1], tailN = nx && !e.black && !nx.black && trDur(nx) > 0 ? Math.min(Math.ceil(trDur(nx)*fps) + 1, Math.round(0.5*fps)) : 0;
      for(let k=sh.f0; k<sh.fEnd + tailN; k++){ const v = first + half + Math.min(Math.max(0, srcPos(e, Math.max(0, k/fps - e.start)) - back), lastOk); ts.push(!ts.length ? v : e.cs && e.cs.rev ? Math.min(v, ts[ts.length-1]) : Math.max(v, ts[ts.length-1])); }
      const it = (e.cs && e.cs.rev ? revFramesExport(sink, ts) : sink.canvasesAtTimestamps(ts))[Symbol.asyncIterator]();
      const firstP = it.next(); firstP.catch(()=>{});
      return { it, firstP, ts, sink, first, half, tailN };
    };
    // a frame kept for a transition: a copy (the decoder reuses its canvases), at most 1080 × 1920 (half that on phones
    // with little memory): it is under a moving, blending transition for a few frames only
    const tailCopy = (pic) => { const w0 = pic.width, h0 = pic.height, sc = Math.min(1, Math.sqrt((LOW_MEMORY_DEVICE ? 540*960 : 1080*1920)/(w0*h0)));
      const c = document.createElement('canvas'); c.width = Math.max(2, Math.round(w0*sc)); c.height = Math.max(2, Math.round(h0*sc)); c.getContext('2d').drawImage(pic, 0, 0, c.width, c.height); return c; };
    // yield to the page without timers (a hidden tab throttles setTimeout to once a second or less)
    const yieldNow = () => (globalThis.scheduler && scheduler.yield) ? scheduler.yield() : new Promise(r => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });
    let f = 0, nextAudio = 0; const prof = root.__prof = { decode:0, draw:0, encode:0, frames:0, glLostFrames:0, missing:0, recovered:0, unresolved:0 }; let tq = performance.now(); exportTailN = 0;
    // Sample the actual composited output (not source footage) for the autonomous quality gate.
    const qualityFrames = []; let previousQualityPixels = null, lastQualityShot = -1;
    const qualityCanvas = document.createElement('canvas'); qualityCanvas.width = qualityCanvas.height = 32;
    const qualityCtx = qualityCanvas.getContext('2d', { willReadFrequently: true });
    const sampleQualityFrame = (time) => {
      if(!qualityCtx) return { time, hasFrame: true };
      try {
        qualityCtx.drawImage(out, 0, 0, 32, 32);
        const pixels = qualityCtx.getImageData(0, 0, 32, 32).data;
        let black = 0, distance = 0, count = 0;
        for(let i=0;i<pixels.length;i+=4){
          const luma = 0.2126*pixels[i] + 0.7152*pixels[i+1] + 0.0722*pixels[i+2];
          if(luma < 8) black++;
          if(previousQualityPixels){ distance += (Math.abs(pixels[i]-previousQualityPixels[i]) + Math.abs(pixels[i+1]-previousQualityPixels[i+1]) + Math.abs(pixels[i+2]-previousQualityPixels[i+2]))/3; count++; }
        }
        previousQualityPixels = new Uint8ClampedArray(pixels);
        return { time, hasFrame: true, blackRatio: black/1024, ...(count ? { duplicateDistance: distance/(count*255) } : {}) };
      } catch(err) { return { time, hasFrame: true }; }
    };
    const tStart = performance.now();
    pre = open(0);
    for(let i=0; i<edit.length; i++){
      const e = edit[i], sh = shots[i], cur = await pre; pre = null;
      if(!cur){ pre = open(i+1); continue; }
      let k = sh.f0, r = await cur.firstP, consecutiveMissing = 0;
      pre = open(i+1);   // the next shot starts seeking now, while this one is drawn
      // Encode the complete timeline range, not merely however many frames the decoder happens to yield.
      // A short/variable-frame-rate source can end its timestamp iterator early; skipping those output timestamps
      // makes the muxer hold the last picture, which looks exactly like a still photo at the next transition.
      while(k < sh.fEnd){
        const wc = r.done ? null : r.value;
        const ta = performance.now(); prof.decode += ta - tq;
        if(wc){ const l = k/fps - e.start; e.fc = smoothOn(e, l) ? smoothPic(e, wc.canvas, wc.timestamp, cur.ts[k-sh.f0], wc.duration > 0 ? wc.duration : 2*cur.half) : wc.canvas; consecutiveMissing = 0; }
        else {
          prof.missing++;
          const requested = cur.ts[k-sh.f0];
          // Ask the same source decoder for the nearest real frame around this output timestamp. Never substitute
          // a frame from the previous shot: each clip owns its own fallback image.
          let nearest = null;
          for(const offset of [0, 0.05, -0.05, 0.1, -0.1]){
            nearest = await cur.sink.getCanvas(requested + offset);
            if(nearest) break;
          }
          // nothing near it: the frame just before stays one more frame (never the clip's first frame, which flashed a
          // picture from another moment into the shot); only a shot with no picture at all starts from its first frame
          if(!nearest && !e.fc) nearest = await cur.sink.getCanvas(cur.first + 0.02);
          if(nearest){ e.fc = nearest.canvas; consecutiveMissing = 0; prof.recovered = (prof.recovered || 0) + 1; }
          else {
            consecutiveMissing++; prof.unresolved = (prof.unresolved || 0) + 1;
            // a few held frames (a fifth of a second) are better than the slow real-time way, whose video stutters
            if(!e.fc || consecutiveMissing > Math.round(fps/5)) throw new Error('The video decoder could not supply consecutive frames for this clip; retrying with real-time export.');
          }
        }
        if(GL && GL.lost) prof.glLostFrames++;
        exportK = k;
        if(lyIts.length) await layerFrames(k);
        if(bgNeeded() && personMask){ holdText = true; try{ drawFrame(k/fps); } finally { holdText = false; } await maskNow(); bgPass(k/fps); drawText(k/fps); }
        else drawFrame(k/fps);
        {
          const shotStart = sh.f0/fps, shotDuration = (sh.fEnd-sh.f0)/fps, local = k/fps-shotStart, inset = Math.min(0.18, shotDuration*0.2);
          const firstUsefulFrame = lastQualityShot !== i && local >= inset;
          const periodicFrame = k % Math.max(1, Math.round(fps*0.5)) === 0 && local >= inset && local <= shotDuration-inset;
          if(firstUsefulFrame || periodicFrame){ qualityFrames.push(sampleQualityFrame(k/fps)); lastQualityShot = i; }
        }
        const tb = performance.now(); prof.draw += tb - ta;
        { // a browser that will not take our frame (an old WebCodecs): the canvas itself for the rest of the Reel, as before
          let sample = null;
          if(!ownYuvOff) try{ sample = new mb.VideoSample(i420Of(og, out.width, out.height), { format: 'I420', codedWidth: out.width, codedHeight: out.height, timestamp: k/fps, duration: 1/fps, colorSpace: REC709 }); }
            catch(err){ ownYuvOff = true; console.warn('own video colours off:', err); }
          if(!sample) sample = new mb.VideoSample(out, { timestamp: k/fps, duration: 1/fps });
          try{ await vs.add(sample); }
          catch(err){ if(ownYuvOff || k > 0) throw err; ownYuvOff = true; console.warn('own video colours off:', err); sample.close(); sample = new mb.VideoSample(out, { timestamp: k/fps, duration: 1/fps }); await vs.add(sample); }
          finally { sample.close(); } }
        if(expCancel){ const err = new Error('Export cancelled'); err.code = 'CANCELLED'; throw err; }
        tq = performance.now(); prof.encode += tq - tb; prof.frames++;
        while(as && nextAudio <= k/fps + 1 && nextAudio*1 < dur){ const ab = chunkOf(nextAudio); if(ab) await as.add(ab); nextAudio++; }
        k++;
        if(k % 15 === 0){
          const done = k/total, el = (performance.now()-tStart)/1000, left = done > 0.03 ? el/done - el : null;
          $('xmsg').textContent = 'Exporting… ' + Math.round(done*100) + '%' + (left !== null ? ' · about ' + (left < 60 ? Math.ceil(left) + ' s' : Math.ceil(left/60) + ' min') + ' left' : '') + (document.hidden ? '' : ' · keep this screen on');
          $('prog').style.width = (done*100).toFixed(1) + '%';
          tasks.update('export', done, done < 0.95 ? 'Putting your Reel together · keep this screen on' : 'Finishing the video file'); exportP = done; titleProgress('export', 'Exporting your Reel', done);
          await yieldNow();
        }
        if(k < sh.fEnd && !r.done) r = await cur.it.next();
      }
      if(e.fc){ const c = document.createElement('canvas'); c.width = e.fc.width; c.height = e.fc.height; c.getContext('2d').drawImage(e.fc,0,0); e.fcLast = c; }
      // its frames after its end, for the next shot's transition (a missing one repeats the one before)
      if(cur.tailN){ e.tail = []; e.tailF0 = sh.fEnd;
        for(let j=0; j<cur.tailN; j++){ r = await cur.it.next(); if(r.done) break; const wc = r.value;
          if(wc) e.tail.push(tailCopy(wc.canvas)); else if(e.tail.length) e.tail.push(e.tail[e.tail.length-1]); } }
      e.fc = null; f = sh.fEnd;
      { const o = edit[i-2]; if(o && o.fcLast){ o.fcLast.width = o.fcLast.height = 0; o.fcLast = null; } }   // older last frames are not drawn again
      { const o = edit[i-1]; if(o && o.tail){ o.tail.forEach(c => { c.width = c.height = 0; }); o.tail = null; } }   // its transition is over
    }
    prof.tail = exportTailN;
    { const p2 = await pre; pre = null; if(p2 && p2.it.return) try{ await p2.it.return(); }catch(err){} }
    while(as && nextAudio < dur){ const ab = chunkOf(nextAudio); if(ab) await as.add(ab); nextAudio++; }
    if(prof.frames !== total) throw new Error('Export frame count mismatch: expected ' + total + ', encoded ' + prof.frames + '. Retrying with real-time export.');
    const audioQuality = audio ? (() => {
      let peak = 0, clipped = 0, silent = 0, count = 0;
      for(let ch=0;ch<audio.numberOfChannels;ch++){
        const data = audio.getChannelData(ch);
        for(let i=0;i<data.length;i+=8){ const v=Math.abs(data[i]||0); peak=Math.max(peak,v); if(v>=0.999) clipped++; if(v<0.001) silent++; count++; }
      }
      return { peakDbfs: 20*Math.log10(Math.max(peak,1e-10)), clippedRatio: clipped/Math.max(1,count), silenceRatio: silent/Math.max(1,count) };
    })() : undefined;
    const quality = assessAutonomousRenderQuality({
      expectedDuration: dur, actualDuration: prof.frames/fps, width: W, height: H, fps,
      frames: qualityFrames, ...(audioQuality ? { audio: audioQuality } : {}),
    });
    root.__lastQualityReport = quality;
    // a finished Reel is never thrown away by the check (a night clip is mostly black; the picture was already checked
    // frame by frame above): what it found is reported (Admin → Errors) and kept for tests
    if(quality.status === 'fail'){
      console.warn('Shubix export quality check:', quality.errors);
      try{ window.__shubixReport && window.__shubixReport('export', 'Quality check: ' + quality.errors.join(' '), JSON.stringify({ score: quality.score, repairs: quality.repairs })); }catch(err){}
    }
    if(quality.warnings.length) console.warn('Shubix export quality warnings:', quality.warnings);
    await output.finalize();
    const blob = xout ? await xout.blob('video/mp4') : new Blob([output.target.buffer], {type: 'video/webm'});
    const name = fileTitle() + '.' + (mp4 ? 'mp4' : 'webm');   // the Reel's own name (Shubix 1, or what it was renamed to)
    const sh = saveFile(blob, name);
    tasks.done('export', 'Your Reel is ready · ' + (blob.size/1e6).toFixed(1) + ' MB');
    if(noSong){ notify('Your Reel is ready', 'ok'); $('xmsg').hidden = true; return true; }
    notify('Your Reel is ready', 'ok'); $('xmsg').hidden = true;   // the export sheet says it; nothing stays on the editor
    return true;
  } finally {
    exporting = false; edit.forEach(e=>{ e.fc = null; e.fcLast = null; if(e.tail){ e.tail.forEach(c => { c.width = c.height = 0; }); e.tail = null; } }); layers.forEach(L => { L.fc = null; });
    // a read-ahead still running (the export stopped early) ends first: letting its decoder go under it fails
    if(pre){ try{ const p2 = await pre; if(p2 && p2.it.return) await p2.it.return(); }catch(err){} pre = null; }
    inputs.forEach(x=>{ try{ x.dispose(); }catch(err){} });
    recording = false; latencyOn = true; ['play','remix','export','cover'].forEach(id=>$(id).disabled=false);
    setCanvas(false); if(edit.length) captureLoop();
  }
}
// While exporting, the screen is kept on (Screen Wake Lock): a phone that dims and locks halfway stops the page and with
// it the export. The lock is taken again if the page comes back from the background; it is let go at the end.
let wakeLock = null, exportBusy = false;
async function holdScreen(){ try{ if(navigator.wakeLock && !document.hidden){ wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', ()=>{ wakeLock = null; }); } }catch(err){ wakeLock = null; } }
$('fexpcancel')?.addEventListener('click', () => { if(!exportBusy) return; expCancel = true; $('fexpcancel').textContent = 'Cancelling…'; }, SIG);
// the editor's head: tap the name to rename the Reel (Enter or tap away keeps it, Esc does not)
{ const btn = $('tbrename'), inp = $('tbnamein');
  if(btn && inp){
    let open = false;
    const close = (keep) => { if(!open) return; open = false; const v = inp.value; inp.hidden = true; btn.hidden = false;
      if(keep && setReelTitle(v)){ notify('Renamed to "' + reelTitle + '"', 'ok'); try{ const st = stateOf(); saveProject(st, JSON.stringify(st)); }catch(e){} } };
    btn.addEventListener('click', () => { open = true; inp.value = reelTitle || ''; btn.hidden = true; inp.hidden = false; inp.focus(); inp.select(); }, SIG);
    inp.addEventListener('keydown', ev => { if(ev.key === 'Enter'){ ev.preventDefault(); close(true); } else if(ev.key === 'Escape'){ ev.preventDefault(); close(false); } }, SIG);
    inp.addEventListener('blur', () => close(true), SIG);
  } }
document.addEventListener('visibilitychange', ()=>{ if((exportBusy || reading > 0) && !document.hidden && !wakeLock) holdScreen(); }, SIG);
// the preview stops when the person goes to another tab or app (the song is WebAudio: pausing the page's videos alone keeps it playing)
document.addEventListener('visibilitychange', ()=>{ if(isHidden() && playing && !recording) stopAll(); }, SIG);
// back after a long time away (the phone locked, another tab: 20-30 min): the browser took the clips' video decoders back,
// and Play showed one clip again and again while the song went on (owner, 2026-12-12; a page refresh fixed it). After a
// 30 s or more hidden, every clip's player is let go and loads fresh when it is needed (playersAround), and the picture
// where the playhead stands is made again.
let hiddenAt = 0;
document.addEventListener('visibilitychange', ()=>{
  if(isHidden()){ hiddenAt = Date.now(); return; }
  const away = hiddenAt ? Date.now() - hiddenAt : 0; hiddenAt = 0;
  if(away < 30000 || exporting || recording || playing || !edit.length) return;   // (30 s: a phone may take the decoders back that soon)
  for(const s of sources) for(const v of s.els || []) if(v.tagName === 'VIDEO' && v.getAttribute('src')){
    try{ v.pause(); v.removeAttribute('src'); v.load(); }catch(e){}
    v.__seekLag = 0; v.__movedAt = 0; v.__kickAt = 0; }
  edit.forEach(x => { x._cued = false; x._rolled = false; });
  const i = segAt(pos); prepare(i, pos).then(() => { if(!playing){ try{ drawFrame(pos); }catch(e){} } }).catch(() => {});
}, SIG);
async function autoExport(cloud = false){
  if(exportBusy) return null; exportKeep = true; exportP = 0; lastVideo = null;
  // cloud: also kept in My Reels, as the website's Export sheet does (when the account has room and the switch is on)
  try{ await runExport(!!cloud && !!cloudInfo && cloudInfo.used < cloudInfo.limit && xq.my); } finally { exportKeep = false; }
  return lastVideo;
}
async function runExport(toCloud){
  if(recording || exportBusy) return;
  if(root.classList.contains('aineed') && !$('aiaskgo').dataset.change){ $('aiaskgo').click(); return; }   // no Reel without its Shubix AI (the creator closed the question)
  exportBusy = true; $('saverow').hidden = true; lastVideo = null;
  xq.my = false;   // (asked for this export only: the next Reel starts with Save to My Reels off again)
  if(kind !== 'talk') smoothSlowShots();   // the export's frame rate is chosen now: a 60 fps Reel needs more slowed shots blended
  const expT0 = performance.now();
  try{ const L = shotsForLog(); rlog('export', 'Export started · ' + L.shots + ' shots · ' + L.onBeat + '/' + L.cuts + ' cuts on the beat', { ...L, ...creatorChanges(), clips: sources.length, toCloud: !!toCloud, mem: navigator.deviceMemory || null, ua: navigator.userAgent.slice(0, 200) }); }catch(e){}
  tasks.start('export', 'export', 'Exporting your Reel', 'Getting ready');   // in view at once, whatever comes next
  askToNotify();   // once: a notification when the Reel is ready while the person is in another app
  const awake = holdAwake();
  await holdScreen();
  expCancel = false;
  // work interrupted by the background (the browser took the decoder back, or stopped drawing) is not lost: it waits
  // for the page to come back and goes on (twice at most), instead of falling to the slower way or failing
  const paused = async () => { tasks.update('export', null, 'Paused while you were away · it goes on when you come back'); showMsg('Your export paused while Shubix was in the background. It goes on now that you are back.'); await whenVisible(); tasks.update('export', exportP || 0, 'Going on with your export'); };
  const fastBg = async () => { for(let k = 0; ; k++){ const seq = bgSeq; try{ return await fastExport(); } catch(err){ if(err && (err.code === 'CANCELLED' || err.code === 'QUALITY_GATE_FAILED')) throw err; if(k >= 2 || !(isReclaimed(err) || isHidden() || bgSeq !== seq)) throw err; console.info('export paused by the background', err); await paused(); } } };
  const recordBg = async () => { for(let k = 0; ; k++){ try{ return await recordExport(); } catch(err){ if(k >= 3 || !(err && err.code === 'BG_PAUSED')) throw err; await paused(); } } };
  try{
    // the clips' smooth copies still being made behind: the export reads them (the same picture as the preview, faster)
    if(copyJobs.size){ tasks.update('export', null, 'Finishing the smooth copies of your clips…'); await copiesReady(); }
    let ok = false;
    try{ ok = await fastBg(); rlog('export', ok ? 'Fast export done' : 'Fast export not possible in this browser', { prof: root.__prof || null }, ok ? 'info' : 'warn', performance.now() - expT0); }
    catch(err){ if(err && err.code === 'CANCELLED'){ tasks.clear('export'); notify('Export cancelled. Your Reel is still here.'); rlog('export', 'Export cancelled', null, 'warn', performance.now() - expT0); return; }
      rlog('export', 'Fast export failed: ' + String(err && err.message || err).slice(0, 300), { code: err && err.code, prof: root.__prof || null }, 'error', performance.now() - expT0);
      if(err && err.code === 'QUALITY_GATE_FAILED'){ tasks.fail('export', err.message); showMsg(err.message, true); throw err; } console.warn('fast export failed', err);
      // why the fast way was left (a phone's decoders taken back, a missing frame…): Admin → Errors, to make it stay fast
      try{ window.__shubixReport && window.__shubixReport('export', 'Fast export fell back to real time: ' + String(err && err.message || err).slice(0, 240), JSON.stringify({ ua: navigator.userAgent.slice(0, 160), mem: navigator.deviceMemory || null, clips: sources.length, shots: edit.length, res: xq.res, fps: xq.fps })); }catch(x){} tasks.update('export', null, 'Switching to a slower way to save on this phone…'); showMsg('Switching to a slower way to save on this phone. Please keep this screen open…'); }
    if(!ok){
      try{
        const recT0 = performance.now(); rlog('export', 'Real-time export started (the slower way)');
        ok = await recordBg();
        rlog('export', ok ? 'Real-time export done' : 'This browser cannot export video', null, ok ? 'info' : 'error', performance.now() - recT0);
        if(!ok){ tasks.fail('export', 'This browser cannot export video. Open Fast Studio in Chrome or Safari.'); showMsg('This browser cannot export video. Please open Fast Studio in Chrome or Safari.', true); }
      } catch(err){ console.error('real-time export failed', err); rlog('export', 'Real-time export failed: ' + String(err && err.message || err).slice(0, 300), { code: err && err.code }, 'error'); tasks.fail('export', 'Export failed. Please retry with the screen open.'); showMsg('Export failed: ' + (err && err.message ? err.message : 'Please retry in Chrome or Safari.'), true); }
    }
    rlog('export', lastVideo ? 'Reel saved · ' + mb2(lastVideo.size) + ' MB · ' + ((performance.now() - expT0)/1000).toFixed(1) + ' s in all' : 'Export ended without a video', lastVideo ? { mb: mb2(lastVideo.size), type: lastVideo.type } : null, lastVideo ? 'info' : 'error', performance.now() - expT0);
    if(toCloud && lastVideo) await saveToMyReels(lastVideo);
    // the review pop-up (components/organisms/ReviewPrompt.tsx): once per Reel, after it is exported
    if(lastVideo) try{ window.dispatchEvent(new CustomEvent('shubix:reel-exported', { detail: { reelId: proj ? proj.id : '' } })); }catch(e){}
    if(lastVideo) void notifyDone('Your Reel is ready', fileTitle() + ' is saved · tap to open Shubix', 'shubix-export');
    else void notifyDone('Your export stopped', 'Open Shubix to try again', 'shubix-export');
  } finally {
    titleDone('export'); awake();
    exportBusy = false; if(wakeLock){ try{ await wakeLock.release(); }catch(err){} wakeLock = null; }
    if(remakeAfterExport){ remakeAfterExport = false; if(buf && sources.length && !recording) makeEdit(); }
  }
}

/* ---- the export sheet: quality, frame rate, the file size, "Export to phone" or "Export & save to My Reels" ---- */
// bitrates for 30 fps (60 fps gets half as much again); 4K is offered only where this browser can encode it
const XQ = { '720': { scale: 2/3, bitrate: 6e6, label: '720p' }, '1080': { scale: 1, bitrate: 12e6, label: '1080p' }, '4k': { scale: 2, bitrate: 35e6, label: '4K' } };
// my (Save to My Reels): off for every Reel, the person turns it on each time (owner, 2026-12-12); never kept from the last one
const xq = { res: '1080', fps: 30, nowm: false, my: false };
try{ const v = JSON.parse(localStorage.getItem('studio-export') || 'null'); if(v && XQ[v.res]) xq.res = v.res; if(v && (v.fps === 25 || v.fps === 30 || v.fps === 60)) xq.fps = v.fps; if(v && typeof v.nowm === 'boolean') xq.nowm = v.nowm; }catch(e){}
wmOff = false;   // set from the person's plan when the sheet opens (sheetOpen)
let can4k = null, cloudInfo = null, cloudAt = 0;
function exportDims(){ const [W0,H0] = SIZES[aspect], k = XQ[xq.res].scale; return [Math.round(W0*k/2)*2, Math.round(H0*k/2)*2]; }
function planPaint(){
  const lb = $('look'); if(lb) for(const b of lb.querySelectorAll('[data-l]')){ const k = b.dataset.l, on = isLocked('look', k); b.classList.toggle('crowned', on); b.title = on ? PLAN_NAME[lockNeed('look', k)] + ' filter: try it, export asks' : ''; }
  if(edit.length){ renderEDL(true); renderOvList(); }
}
// what in this Reel needs a higher plan, each with how to take it out
function lockedUsed(inReel){
  const out = [], add = (cat, key, name, fix) => { if(isLocked(cat, key)) out.push({ need: lockNeed(cat, key), name, fix }); };
  for(const e of edit){
    if(e.tr && e.tr !== 'hard') add('tr', e.tr, TR_NAME[e.tr] || e.tr, () => { e.tr = 'dissolve'; });
    if(e.efx && e.efx !== 'none') add('fx', e.efx, FX_NAME[e.efx] || e.efx, () => { e.efx = 'none'; e.kf = keyframesFor(e); });
    const c = e.cs || {};
    if(c.beauty) add('tool', 'beauty', 'Beauty', () => { delete e.cs.beauty; });
    if(c.stab) add('tool', 'stab', 'Stabilize', () => { delete e.cs.stab; });
    if(c.curve) add('tool', 'curve', 'Speed curve', () => { delete e.cs.curve; e.sp = SPEED.normal; });
  }
  add('look', look, (LOOKS[look] || {}).name || look, () => { const b = $('look').querySelector('[data-l="vivid"]'); if(b) b.click(); });
  for(const o of overlays){ if(o.font) add('font', o.font, 'Font ' + ((OV_FONTS[o.font] || [])[0] || o.font), () => { o.font = undefined; });
    if(!o.emoji) add('text', o.style, 'Text style ' + (OV_STYLES[o.style] || o.style), () => { o.style = 'bold'; });
    if(o.track) add('tool', 'track', 'Text follows the person', () => { o.track = false; }); }
  if(inReel){ const seen = new Set(); return out.filter(x => !seen.has(x.name) && seen.add(x.name)); }   // the Reel's own (not the export's quality)
  const R = exRule(), rk = { '720': 0, '1080': 1, '4k': 2 };
  if(rk[xq.res] > rk[R.maxRes]) out.push({ need: xq.res === '4k' ? 'pro' : 'creator', name: XQ[xq.res].label + ' quality', fix: () => { xq.res = R.maxRes; } });
  if(xq.fps === 60 && !R.fps60) out.push({ need: 'creator', name: '60 fps', fix: () => { xq.fps = 30; } });
  const seen = new Set(); return out.filter(x => !seen.has(x.name) && seen.add(x.name));
}
// above the timeline, only when it is real (as on Android): what in the Reel is not in the person's plan, and that the
// export leaves it out (or upgrade: See plans). Checked every second; the page changes only when the list does.
let lockSig = '';
function lockBar(){
  const bar = $('lockbar'); if(!bar) return;
  let L = []; try{ L = edit.length && !exporting && !recording ? lockedUsed(true) : []; }catch(e){ L = []; }
  const sig = L.map(x => x.name).join('|'); if(sig === lockSig) return; lockSig = sig;
  bar.hidden = !L.length; if(!L.length) return;
  $('lockbart').textContent = (L.length > 1 ? L.length + " effects aren't included in your plan. They'll be left out of the exported video: " : "1 effect isn't included in your plan. It'll be left out of the exported video: ") + L.map(x => x.name).join(', ') + '.';
}
setInterval(lockBar, 1000);
$('lockbarp').addEventListener('click', e => { e.preventDefault(); void toPricing(''); }, SIG);
$('xwmpro').addEventListener('click', e => { e.preventDefault(); void toPricing('?feature=watermark'); }, SIG);   // (the export sheet's PRO tag)
// the export's question when the Reel uses crowned items: upgrade, or take them out and export
function planGate(list){
  return new Promise(res => {
    const top = list.reduce((a, x) => planRank(x.need) > planRank(a) ? x.need : a, 'creator');
    const d = document.createElement('div'); d.className = 'askbg';
    // as the design (frame 9): ✕, a crown, what it is, what is in it, Upgrade Now · Take them out
    d.innerHTML = `<div class="ask lockpop" role="alertdialog" aria-modal="true" aria-labelledby="lkt"><button type="button" class="${Button.close} absolute top-3 right-3" aria-label="Close">✕</button><div class="lkcrown" aria-hidden="true">👑</div><h3 class="lkt" id="lkt"></h3><p class="gt"></p><ul class="gl"></ul><div class="askrow"><button type="button" class="${Button.primary}">Take them out and export</button><a class="${Button.secondary}" href="/pricing">See plans</a></div></div>`;
    d.querySelector('.lkt').textContent = 'Your Reel uses features your plan does not include';   // as board 38
    d.querySelector('.gt').textContent = 'They are taken out when you export.';
    const ul = d.querySelector('.gl'); for(const x of list.slice(0, 8)){ const li = document.createElement('li'); li.textContent = x.name + ' · ' + PLAN_NAME[x.need]; ul.appendChild(li); }
    const [no, fix] = d.querySelectorAll('button'), done = v => { d.remove(); res(v); };
    no.onclick = () => done(false); fix.onclick = () => { list.forEach(x => x.fix()); done(true); }; d.onclick = e => { if(e.target === d) done(false); };
    // Upgrade Now: Pricing with the Reel saved, Back opens it again (a plain link lost it, 2026-11-28)
    d.querySelector('a').addEventListener('click', e => { e.preventDefault(); done(false); void toPricing('?feature=export'); });
    root.appendChild(d); fix.focus();
  });
}
function sheetPaint(){
  [...$('xres').children].forEach(b => { b.setAttribute('aria-pressed', b.dataset.r === xq.res); if(b.dataset.r === '4k'){ b.disabled = can4k === false; b.title = can4k === false ? 'This phone cannot make 4K videos' : ''; } });
  [...$('xfps').children].forEach(b => b.setAttribute('aria-pressed', +b.dataset.f === xq.fps));
  const [W, H] = exportDims(), dur = buf ? buf.duration : 0, mb = (XQ[xq.res].bitrate * (xq.fps > 30 ? 1.5 : 1) + 256e3) * dur / 8 / 1e6;
  $('xsize').textContent = W + ' × ' + H + ' · ' + xq.fps + ' fps · up to ' + (mb < 10 ? mb.toFixed(1) : Math.round(mb)) + ' MB';
  { const fn = $('xfname'); if(fn) fn.textContent = fileTitle() + '.mp4'; }
  // Remove Watermark, and Save to My Reels (when the account has My Reels); "Export to phone" does what they say
  wmPaid = exRule().noWatermark; const R = exRule();
  for(const b of $('xres').children) b.classList.toggle('crowned', { '720': 0, '1080': 1, '4k': 2 }[b.dataset.r] > { '720': 0, '1080': 1, '4k': 2 }[R.maxRes]);
  for(const b of $('xfps').children) b.classList.toggle('crowned', b.dataset.f === '60' && !R.fps60);
  $('xwm').disabled = !wmPaid; $('xwm').checked = wmPaid && xq.nowm; $('xwmpro').hidden = wmPaid;
  wmOff = wmPaid && xq.nowm;
  const note = $('xcloudnote'), my = $('xmy');
  $('xmyrow').hidden = note.hidden = !cloudInfo;
  // a computer (board 36): Download beside Export & save to My Reels; with nothing to save to, one Download
  const saves = !!cloudInfo && cloudInfo.used < cloudInfo.limit && xq.my;
  $('xgolbl').textContent = saves ? 'Export & save to My Reels' : 'Download'; $('xgodl').hidden = !saves; $('xgo').classList.toggle('lg:col-span-2', !saves);
  if(cloudInfo){
    const full = cloudInfo.used >= cloudInfo.limit;
    my.disabled = full; my.checked = xq.my && !full;
    note.textContent = full ? 'My Reels is full (' + cloudInfo.used + ' of ' + cloudInfo.limit + '). Delete a Reel there to make room.' : 'Also kept in your account, to watch, download or share anywhere · ' + cloudInfo.used + ' of ' + cloudInfo.limit + ' used';
  }
}
// the export sheet's picture: the preview's own picture, copied while the sheet is open (it plays the Reel as the
// editor does, with its song); closing the sheet stops it
// One loop at a time (each opening started another), and while the Reel stands still a copy twice a second only:
// copying the picture every screen refresh while it stood still competed with the preview itself.
let xprevOn = false, xprevAt = 0;
function xprevLoop(){
  if($('xsheet').hidden){ xprevOn = false; return; }
  xprevOn = true;
  const live = playing || starting, now = performance.now();
  if(now - xprevAt >= (live ? (PHONE ? 30 : 0) : 500)){
    xprevAt = now;
    const c = $('xprevc'); if(c.width !== out.width || c.height !== out.height){ c.width = out.width; c.height = out.height; }
    try{ c.getContext('2d').drawImage(out, 0, 0); }catch(e){}
  }
  $('xprevplay').hidden = live;
  requestAnimationFrame(xprevLoop);
}
$('xprev').addEventListener('click', () => { if(!exporting) $('play').click(); }, SIG);
function sheetOpen(open){
  $('xsheet').hidden = !open;
  if(!open){ if(playing && !recording){ pos = curTime(); stopAll(); } return; }
  // the Reel beside the settings (the design's frame 8)
  if(edit.length){ $('xprev').setAttribute('src', 'live'); xprevAt = 0; if(!xprevOn){ xprevOn = true; requestAnimationFrame(xprevLoop); } }
  sheetPaint();
  $('xgo').focus();
  if(can4k === null) loadMediabunny().then(mb => { const [W0,H0] = SIZES[aspect]; return mb.getFirstEncodableVideoCodec(['avc','vp9','av1'], {width: W0*2, height: H0*2}); })
    .then(c => { can4k = !!c; if(!can4k && xq.res === '4k') xq.res = '1080'; sheetPaint(); }, () => { can4k = false; sheetPaint(); });
  // My Reels' room, asked once a minute at most (the sheet opens often; each request wakes the API's container)
  if(cloud && Date.now() - cloudAt > 60_000){ cloudAt = Date.now(); cloud.usage().then(u => { cloudInfo = u; sheetPaint(); }, () => { cloudAt = 0; }); }
  // a paid plan (or the administrator) may remove the watermark
  planLoad();   // the plan's rules (watermark, quality) are read again; sheetPaint follows
}
const sheetPick = () => { try{ localStorage.setItem('studio-export', JSON.stringify(xq)); }catch(e){} sheetPaint(); };
$('xres').addEventListener('click', e => { const b = e.target.closest('button'); if(!b || b.disabled) return; xq.res = b.dataset.r; sheetPick(); }, SIG);
$('xfps').addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return; xq.fps = +b.dataset.f; sheetPick(); }, SIG);
$('xshclose').addEventListener('click', () => sheetOpen(false), SIG);
$('xsheet').addEventListener('click', e => { if(e.target === $('xsheet')) sheetOpen(false); }, SIG);
addEventListener('keydown', e => { if(e.key === 'Escape' && !$('xsheet').hidden) sheetOpen(false); }, SIG);
$('xwm').addEventListener('change', e => { if(!wmPaid){ e.target.checked = false; return; } xq.nowm = e.target.checked; wmOff = xq.nowm; sheetPick(); }, SIG);
$('xmy').addEventListener('change', e => { xq.my = e.target.checked; sheetPick(); }, SIG);
$('xgo').addEventListener('click', async () => { const L = lockedUsed(); if(L.length){ if(!(await planGate(L))) return; renderEDL(true); renderOvList(); sheetPaint(); }
  wmOff = wmPaid && xq.nowm; sheetOpen(false); runExport(!!cloudInfo && cloudInfo.used < cloudInfo.limit && xq.my); }, SIG);
$('xgodl').addEventListener('click', async () => { const L = lockedUsed(); if(L.length){ if(!(await planGate(L))) return; renderEDL(true); renderOvList(); sheetPaint(); }
  wmOff = wmPaid && xq.nowm; sheetOpen(false); runExport(false); }, SIG);
$('export').onclick = () => { if(recording || exportBusy) return; if(root.classList.contains('aineed') && !$('aiaskgo').dataset.change){ $('aiaskgo').click(); return; } sheetOpen(true); };

async function saveToMyReels(blob){
  if(!cloud) return;
  const [W, H] = exportDims(), name = reelTitle || 'Reel';
  const msg = $('xmsg').textContent;
  try{
    showMsg('Saving to My Reels… 0%');
    tasks.start('cloud', 'cloud', 'Saving to My Reels', (blob.size/1e6).toFixed(1) + ' MB · you can keep editing');
    await cloud.save(blob, { name, dur: buf ? Math.round(buf.duration*10)/10 : 0, width: W, height: H, fps: xq.fps, thumb: thumbOf() || undefined },
      p => { $('xmsg').textContent = 'Saving to My Reels… ' + Math.round(p*100) + '%'; $('prog').style.width = (p*100).toFixed(1) + '%'; tasks.update('cloud', p); });
    tasks.done('cloud', 'Saved to My Reels');
    if(cloudInfo) cloudInfo.used++;
    showMsg(msg + ' Also saved to My Reels.');
  }catch(err){
    console.warn('My Reels:', err);
    showMsg(msg); tasks.fail('cloud', err && err.code ? err.message : 'Your Reel is saved on your phone, but not in My Reels. Please try again.');
  }
}

/* ---- options ---- */
const redraw = () => { if(!playing && edit.length) drawFrame(pos || 0.3); };
// the opening text: drawn once the typing stops (a seek and a draw for every letter piled up on phones: Android reloaded the page)
let hookDraw = 0;
$('hook').addEventListener('input', e=>{ hookText = e.target.value.trim(); clearTimeout(hookDraw);
  hookDraw = setTimeout(() => { if(!playing && edit.length){ pos = Math.min(pos, 1.0) || 0.6; prepare(segAt(pos), pos).then(redraw); } }, 350); });
$('look').addEventListener('click', e=>{ const b=e.target.closest('button'); if(!b) return; look=b.dataset.l; [...$('look').children].forEach(x=>x.setAttribute('aria-pressed', x===b)); if(edit.length && !playing && !recording) captureLoop(); });
$('safe').addEventListener('change', e=>{ showSafe = e.target.checked; redraw(); });
// the create flow's Look chips: press the editor's look (#look), and show whichever look is on (also one set by a template or a copied Reel)
{ const fl = $('flook'), lb = $('look');
  if(fl && lb){ const sync = () => { const on = lb.querySelector('[aria-pressed="true"]'); for(const c of fl.children) c.setAttribute('aria-pressed', String(!!on && c.dataset.l === on.dataset.l)); };
    fl.addEventListener('click', e => { const c = e.target.closest('button'); const b = c && lb.querySelector('[data-l="' + CSS.escape(c.dataset.l) + '"]'); if(b) b.click(); sync(); }, SIG);
    new MutationObserver(sync).observe(lb, { attributes: true, subtree: true, childList: true, attributeFilter: ['aria-pressed'] }); sync(); } }
// (reads the saved choice itself: smoothAuto is declared further down, and reading it here stopped the studio starting)
{ const sw = $('fsmooth'); if(sw){ sw.checked = (() => { try { return localStorage.getItem('shubix.smoothSlow') !== '0'; } catch { return true; } })(); sw.addEventListener('change', () => setSmoothAuto(sw.checked), SIG); } }
const MODE_HELP = {
  auto: 'Auto: the music decides. Calm parts get longer shots, drops and hits get effects.',
  ai: 'Shubix AI: Shubix watches your clips and listens to the song, then decides every cut, transition, effect, speed and camera move.',
  smooth: 'Smooth: fewer, longer shots on the strong beats, soft camera moves, no flashy effects.',
  fast: 'Fast: a cut on every beat, a transition on every cut, punches and speed changes on the hits.',
  copy: "Match a Reel's Style: its pace, transitions and shapes, camera moves, speed and colours, on this song and your clips. With Shubix on, it follows what the Reel does on each kind of music moment.",
};
// a learned style used for a creator (by their template's kind, styleForTemplate) changes only the edit: the creator never
// sees it, the mode they had stays pressed. The administrator sees it as Copy a Reel.
const silentStyle = () => !!(refProfile && refProfile.silent);
// with the AI on (aiOn), "Auto" is the AI deciding freely: named so (Smooth and Fast are styles the AI is asked for)
function modeWords(shown){ const b = $('mode').querySelector('[data-m="auto"]'); if(b) b.textContent = aiOn ? 'Shubix AI' : 'Auto';
  $('modehelp').textContent = MODE_HELP[shown === 'auto' && aiOn ? 'ai' : shown]; }
function setMode(m){ mode = m; const shown = m === 'copy' && silentStyle() ? refProfile.shown || 'auto' : m;
  [...$('mode').children].forEach(x=>x.setAttribute('aria-pressed', x.dataset.m===shown)); modeWords(shown);
  $('refbox').hidden = !refProfile || silentStyle();
  if(buf){ plan = adaptPlan(); drawMusic(); $('mclips').textContent = plan.length; }
  if(buf && sources.length) makeEdit(); }
$('mode').addEventListener('click', e=>{ const b=e.target.closest('button'); if(!b || recording) return; remakeOk();
  if(b.dataset.m === 'copy' && (!refProfile || silentStyle())){ $('reffile').click(); return; }
  if(silentStyle() && mode === 'copy' && b.dataset.m === (refProfile.shown || 'auto')) return;   // already what they see
  setMode(b.dataset.m); });
$('cover').onclick = () => busyBtn($('cover'), async () => {
  // cover: the best drop shot (or the hook) with the hook text, full frame
  // (the new editor's Cover, as VN: the picture where the playhead is, data-at)
  const at = parseFloat($('cover').dataset.at ?? ''); delete $('cover').dataset.at;
  const d = edit.find(x=>x.type==='drop') || edit[0], tt = isFinite(at) ? Math.max(0, Math.min(at, (edit[edit.length-1]?.end ?? at) - 0.02)) : d.start + Math.min(0.6, (d.end-d.start)*0.6);
  setCanvas(true); coverMode = true; const i = segAt(tt); await prepare(i, tt); drawFrame(tt);
  const blob = await new Promise(r=>out.toBlob(r,'image/jpeg',0.92)); coverMode = false; setCanvas(false); captureLoop();
  const sh = saveFile(blob, fileTitle() + ' cover.jpg'); showMsg(savedMsg(sh, 'Cover') + '. Pick it under "Edit cover" when you post.');
});


/* =============== COPY A REEL ===============
   The person uploads a Reel they like. Measured on this device: every cut (the scene-change reader of the clips,
   frame-accurate), the transition at each cut (flash, fade, whip pan, zoom-through, dissolve or a hard cut, from the
   frames around it), zooms inside shots, the shot lengths in beats of its own song (so the pace carries over to a song
   at another tempo), whether it cuts on the beat, its hook, and its colour look (brightness, contrast, saturation,
   warmth, teal-orange split, black and white, faded blacks, vignette, grain). "Copy a Reel" then cuts the new edit at
   that pace on this song's beats, uses that mix of transitions and effects, and grades the clips toward that look. */
let refProfile = null;
// colour statistics of the frame drawn into g (w x h), plus a 1:1 crop for grain
function lookStats(g, w, h, crop){ return lookStatsOf(g.getImageData(0,0,w,h).data, w, h, crop ? crop.getImageData(0,0,96,96).data : null); }
// colour statistics of one full-size frame (canvas or video): a 96-wide copy for colours, a 1:1 centre crop for grain
function lookOfImage(img, w, h){
  const cw = 96, ch = Math.max(2, Math.round(96*h/w)), c = document.createElement('canvas'); c.width=cw; c.height=ch; const g = c.getContext('2d', {willReadFrequently:true}); g.drawImage(img,0,0,cw,ch);
  const c2 = document.createElement('canvas'); c2.width=96; c2.height=96; const g2 = c2.getContext('2d', {willReadFrequently:true}); g2.drawImage(img, Math.max(0,w/2-48), Math.max(0,h/2-48), 96, 96, 0, 0, 96, 96);
  return lookStats(g, cw, ch, g2);
}
async function frameLook(v, t, w, h){
  v.currentTime = t; try{ await waitEv(v,'seeked',3000); }catch(e){ return null; }
  return lookOfImage(v, w, h);
}
// Frames of a video at exact times. WebCodecs (through mediabunny) decodes them in one pass, in order; without it the
// video element seeks to each one (slower, works everywhere).
async function frameSource(file, player, w, h, dur){
  const SH2 = Math.max(8, Math.round(64*h/w));
  try{
    const mb = await loadMediabunny();
    const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
    const track = await input.getPrimaryVideoTrack(); if(!track || !(await track.canDecode())) throw new Error('no decoder');
    const first = await track.getFirstTimestamp();
    const small = smallFrames(mb, track, 64, SH2), whole = new mb.CanvasSink(track, { poolSize: 1 }), full = { async *at(ts){ for await (const wc of whole.canvasesAtTimestamps(ts)) yield wc ? wc.canvas : null; } };
    const at = async (sink, ts, of = c => c) => { const order = ts.map((t,i)=>[t,i]).sort((x,y)=>x[0]-y[0]), out = new Array(ts.length); let k = 0;
      for await (const c of sink.at(order.map(o=>first + Math.max(0, o[0])))) out[order[k++][1]] = c ? of(c) : null;
      return out; };
    // (looks: one big frame at a time; 24 kept at once filled the graphics memory, some came back black and the same Reel
    // was read differently each time)
    // a Reel of 30 frames a second or fewer, up to 90 s: every frame is kept small (some 25 MB), so the cuts, the transitions
    // and the zooms are read from one decoding; a longer or faster one is decoded for each, as it was
    const few = dur <= 90 && await track.computePacketStats(100).then(s => s.averagePacketRate <= 31, () => false); let kept = null;
    const smallAt = async ts => { if(!few) return at(small, ts); kept = kept || small.all().catch(e => { kept = null; throw e; }); const list = await kept;
      return ts.map(t => { const f = frameAt(list, first + Math.max(0, t)); return f ? f.c : null; }); };
    return { small: smallAt, looks: ts => at(full, ts, c => lookOfImage(c, c.width, c.height)), close: () => { try{ input.dispose && input.dispose(); }catch(e){} }, fast: true };
  }catch(e){
    const v = await player(); try{ await videoData(v); }catch(err){}
    const grab = async (ts, cw, ch) => { const out = [];
      for(const t of ts){ v.currentTime = Math.min(Math.max(0.01, t), v.duration-0.02); try{ await waitEv(v,'seeked',3000); }catch(err){ out.push(null); continue; }
        const c = document.createElement('canvas'); c.width = cw || v.videoWidth; c.height = ch || v.videoHeight; c.getContext('2d').drawImage(v,0,0,c.width,c.height); out.push(c); }
      return out; };
    return { small: ts => grab(ts, 64, SH2), looks: async ts => (await grab(ts)).map(c => c && lookOfImage(c, c.width, c.height)), close: () => {}, fast: false };
  }
}
// a canvas as pixels (the shared reader's Pic)
const picOf = c => ({ width: c.width, height: c.height, data: c.getContext('2d', {willReadFrequently:true}).getImageData(0, 0, c.width, c.height).data });
const greyOf = c => greyPic(picOf(c));
// how much a shot zooms between two of its frames (scale and a small shift together: drifting sideways is not zooming)
function zoomBetween(ca, cb){
  if(!ca || !cb) return 1;
  const a = greyOf(ca), b = greyOf(cb), A = a.Y, B = b.Y, FW = a.FW, FH = a.FH; let best = Infinity, zoom = 1;
  if(Math.abs(a.mean - b.mean) > 0.08) return 1;   // the light changed (a fade, a flash): not a zoom to judge
  for(let sc=0.85; sc<=1.25; sc+=0.02) for(let dx=-6; dx<=6; dx+=2) for(let dy=-6; dy<=6; dy+=2){ let s2=0, n=0;
    for(let y=FH*0.25;y<FH*0.75;y+=2) for(let x=FW*0.25;x<FW*0.75;x+=2){ const sx=Math.round(FW/2+(x-FW/2)/sc)+dx, sy=Math.round(FH/2+(y-FH/2)/sc)+dy; if(sx<0||sy<0||sx>=FW||sy>=FH) continue; s2+=Math.abs(B[Math.round(y)*FW+Math.round(x)]-A[sy*FW+sx]); n++; }
    if(n && s2/n < best){ best = s2/n; zoom = sc; } }
  return zoom;
}
const refKeyOf = f => f ? f.name + '|' + f.size + '|' + (f.lastModified || 0) : '';
async function analyzeReference(file, onP){
  const url = URL.createObjectURL(file);
  try{
    // its length and size from the file itself: a hidden page's <video> may not open for as long as it is hidden (the Reel
    // counted as bad). The player is used only where the decoder cannot read the file.
    const facts = await probeVideo(file); let dur = facts && facts.decodes ? facts.duration : 0, w = facts ? facts.width : 0, h = facts ? facts.height : 0, v = null;
    const player = async () => { if(!v){ v = makeVideo(url); await waitEv(v,'loadedmetadata', 15000); } return v; };
    if(!(dur > 0) || !w || !h){ await player(); dur = v.duration; w = v.videoWidth; h = v.videoHeight; }
    if(!isFinite(dur) || dur <= 1 || !w) throw new Error('This video cannot be read here.');
    onP(0.02, 'listening to its music');
    // its music: the beats (shot lengths are measured in beats, so the pace carries over to another tempo)
    let rb = null, rr = null, rmap = null, refAudio = null;
    try{ const ab = await decodeAnyAudio(file); let m = new Float32Array(ab.length);
      for(let c=0;c<ab.numberOfChannels;c++){ const d = ab.getChannelData(c); for(let i=0;i<m.length;i++) m[i] += d[i]/ab.numberOfChannels; }
      // saved from Instagram: the card at its end is Instagram's, not the editor's last shot (nor a black end, nor a name to copy)
      { const end = instaCardStart(m, ab.sampleRate); if(end !== null && end > 1){ m = m.slice(0, Math.floor(end*ab.sampleRate)); dur = Math.min(dur, end); } }
      let r; try{ r = await analyseInWorker(m, ab.sampleRate); }catch(e){ r = songAnalysis(m, ab.sampleRate); }
      if(r.beats && r.beats.length > 8) rb = r.beats;
      refAudio = { mono: m, sr: ab.sampleRate, curve: onsetCurve(m, ab.sampleRate) };   // where it is in the creator's song (refAlign)
      rr = r; try{ rmap = soundMap(m, ab.sampleRate); }catch(e){ rmap = null; } }catch(e){ /* no soundtrack: pace in seconds */ }
    // its cuts: the same reading as a clip (scene changes, frame-accurate); everything decided from the pictures and the
    // sound is decided by the reader the Android app uses too (video-engine refReader.ts)
    const ps = { url, dur, w, h, file };   // file: the scene reading decodes it with WebCodecs (without it, one seek a frame: minutes)
    await scanMotion(ps, p => onP(0.05 + 0.35*p, 'finding its cuts'));
    const fs = await frameSource(file, player, w, h, dur);
    let read;
    try{ read = await readReel({ dur, trDur: k => TR_DUR[k === 'fade' ? 'dip' : k] || 0, small: async ts => (await fs.small(ts)).map(c => c ? picOf(c) : null), looks: fs.looks, scenes: ps.scenes, samples: ps.samples,
      rb, rr, rmap, describeCut, onP }); }
    finally { fs.close(); }
    if(v){ v.removeAttribute('src'); v.load(); }
    // for the style library's reading (readingOf): the motion and light frame by frame, and the music as it was heard
    const r3 = x => Number.isFinite(+x) ? +(+x).toFixed(3) : 0, r3s = a => Array.isArray(a) ? a.slice(0, 4000).map(r3) : [];
    const samples = (ps.samples || []).slice(0, 6000).map(q => [r3(q.t), r3(q.m), r3(q.b), r3(q.sh)]);
    const music = rr ? { bpm: rb ? r3(60 / ((rb[rb.length-1] - rb[0]) / Math.max(1, rb.length - 1))) : 0, beats: r3s(rr.beats), downbeats: r3s(rr.downbeats), accents: r3s(rr.beatAccents),
      sections: r3s(rr.cuts), sectionKinds: Array.isArray(rr.cutType) ? rr.cutType.slice(0, 4000).map(String) : [], drums: r3s((rr.drumHits || []).map(h => h && typeof h === 'object' ? h.t : h)) } : null;
    return { name: file.name, key: refKeyOf(file), audio: refAudio, w, h, size: file.size, samples, music, ...read };
  } finally { setTimeout(()=>URL.revokeObjectURL(url), 1000); }
}
function describeRef(R){
  const L = R.look || {}, words = [];
  if(L.sat < 0.05) words.push('black & white'); else if(L.sat > 0.42) words.push('saturated'); else if(L.sat < 0.22) words.push('muted colours');
  if(L.sat >= 0.05){ if(L.warm > 0.07) words.push('warm'); else if(L.warm < -0.05) words.push('cool'); if(L.split > 0.25) words.push('teal-orange'); }
  if(L.std > 0.25) words.push('high contrast'); if(L.p5 > 0.12) words.push('faded blacks'); if(L.vig > 0.25) words.push('vignette'); if(L.grain > 0.01) words.push('film grain');
  const tr = Object.entries(R.trans).sort((a,b)=>b[1]-a[1]).map(([k,v])=>Math.round(v*100)+'% '+REF_KINDS[k]).join(', ');
  const pace = R.medianBeats ? 'a cut every ' + R.medianBeats + ' beat' + (R.medianBeats===1?'':'s') + ' (' + Math.round(R.onBeat*100) + '% on the beat)' : 'a cut every ' + R.medianSec.toFixed(1) + ' s';
  return (R.learned ? 'typically ' : R.cuts.length + ' cuts in ' + R.dur.toFixed(0) + ' s · ') + pace + (R.energy !== 'steady' ? ' · pace ' + R.energy : '') + ' · ' + (tr || 'no cuts') +
    (R.zoomShare > 0.15 ? ' · zooms in ' + Math.round(R.zoomShare*100) + '% of shots' : '') + ((R.boxes || []).length ? ' · photo boxes' : '') + (words.length ? ' · ' + words.join(', ') : '');
}
// Copy a Reel with the Reel's own song (the usual case: its song comes with it): every shot at its own time, to the frame,
// not fitted again to beats found in the song: a cut on each eighth note, a stutter of a tenth of a second and a flicker
// land exactly where they were. Another song: copyPlan (the shots' lengths in beats, on that song's beats).
const copyTimed = () => mode === 'copy' && !!refProfile && !refProfile.learned && !!song && !!song.file && (refProfile.moments || []).some(m => m.at !== undefined)
  && ((!!refProfile.key && refKeyOf(song.file) === refProfile.key) || refAlign() !== null);
// The same song given as its own file (an mp3, another length, from the song's start): the Reel's sound found in it, to a
// millisecond (songAlign.ts), so every cut lands at its own moment of the song all the same. null: not the same music.
// Where the Reel's first frame is in the song (s): 0 for the Reel's own file.
const refAligned = new WeakMap();
function refAlign(){
  const R = refProfile;
  if(!R || R.learned || !R.audio || !song || !song.mono || !song.buf) return null;
  if(R.key && song.file && refKeyOf(song.file) === R.key) return { at: 0 };
  let byRef = refAligned.get(R); if(!byRef){ byRef = new Map(); refAligned.set(R, byRef); }
  if(byRef.has(song.key)) return byRef.get(song.key);
  let out = null;
  try{
    const sr = song.buf.sampleRate; if(!song.alignCurve) song.alignCurve = onsetCurve(song.mono, sr);
    const a = alignInSong(R.audio.curve, song.alignCurve);
    if(a){ out = { at: refineAlign(R.audio.mono, R.audio.sr, song.mono, sr, a.at), score: a.score };
      rlog('song', 'Copy a Reel: the same song · the Reel starts at ' + out.at.toFixed(3) + ' s of it', { score: +a.score.toFixed(3), margin: +a.margin.toFixed(3) }); }
  }catch(e){ console.warn('song alignment', e); }
  byRef.set(song.key, out);
  return out;
}
const refSongAt = () => { const a = refAlign(); return a ? a.at : 0; };
function copyPlanTimed(){
  const R = refProfile, M = R.moments, dur = buf.duration, off = (secStart || 0) - refSongAt(), out = [];   // the Reel's time + its start in the song - the part's start
  const typeAt = t => { const b = basePlan.find(s=>Math.abs(s.start - t) < 0.06); return b ? b.type : 'cut'; };
  M.forEach((m, i) => {
    const a = Math.max(0, m.at - off), b = Math.min(dur, m.at + m.sec - off);
    if(b - a < 1/30 - 1e-3 || a >= dur - 1/30) return;
    out.push({ start: out.length ? a : 0, end: b, type: out.length ? typeAt(a) : (basePlan[0] ? basePlan[0].type : 'cut'), fx: 'Hard cut', ref: i, flick: !!m.flick, black: !!m.black });
  });
  if(!out.length) return copyPlan();
  for(let i=1;i<out.length;i++) out[i].start = out[i-1].end;   // no gaps
  out[out.length-1].end = dur;   // the song goes on past the last shot read: the last shot holds
  return out;
}
// the edit's cut points: the reference's sequence of shot lengths (in beats), on this song's beats; its drops and breaks stay
function copyPlan(){
  const R = refProfile, dur = buf.duration, P0 = period || 0.5;
  const bt = beats.map(b=>b-1/30).filter(b=>b>0.2 && b<dur-0.3);
  const keep = basePlan.filter(s=>s.type==='drop' || s.type==='break').map(s=>s.start);
  const seq = R.shotBeats.length ? R.shotBeats.slice(1) : [], wantAt = k => R.medianBeats ? (seq.length ? seq[(k) % seq.length] : R.medianBeats) : 0;
  const typeAt = t => { const b = basePlan.find(s=>Math.abs(s.start - t) < 0.06); return b ? b.type : 'cut'; };
  // which of the reference's shots shot k copies: the hook, then its sequence over and over
  const nRef = R.medianBeats ? (R.shotBeats || []).length : (R.shotSec || []).length;
  const refIdx = k => nRef < 2 ? 0 : k === 0 ? 0 : R.medianBeats ? 1 + (k-1) % (nRef-1) : k % nRef;
  // as long as the reference's own longest shot (a calm Reel's 5 s shot stays 5 s), never under 3.5 s nor over 12 s
  const LMAX = Math.min(12, Math.max(3.5, ...(R.medianBeats ? (R.shotBeats || []).map(b=>b*P0) : (R.shotSec || []))) + 0.05);
  const out = []; let start = 0, k = 0;
  while(start < dur - 0.3){
    let len = R.medianBeats ? (k === 0 ? (R.hookBeats || wantAt(0)) : wantAt(k-1))*P0 : (k === 0 ? R.hookSec : R.shotSec[k % R.shotSec.length]);
    // pace curve: a rising Reel gets shorter shots towards the end (already in its sequence when it repeats; scaled here)
    len = Math.min(LMAX, Math.max(0.1, len));   // a stutter of a tenth of a second stays one
    let end = start + len;
    const drop = keep.find(t => t > start + 0.08 && t < end + 0.5*P0);
    if(drop !== undefined && drop - start < 0.5*len && out.length){ out[out.length-1].end = drop; start = drop; continue; }   // a sliver before a drop joins the shot before it
    if(drop !== undefined) end = drop;
    else if(bt.length){
      // on the beat; a shot shorter than a beat (the Reel's eighth-note cuts, its stutters) on half beats
      const half = len < 0.9*P0, grid = half ? bt.concat(bt.slice(1).map((x,i)=>(x + bt[i])/2)) : bt, step = half ? P0/2 : P0;
      const b = grid.reduce((q,x)=>Math.abs(x-end) < Math.abs(q-end) ? x : q, grid[0]); if(Math.abs(b-end) < 0.6*step && b > start + Math.min(0.25, 0.6*len)) end = b; }
    if(end > dur - 0.35) end = dur;
    out.push({ start, end, type: k === 0 ? (basePlan[0] ? basePlan[0].type : 'cut') : typeAt(start), fx: 'Hard cut', ref: refIdx(k) });
    start = end; k++;
  }
  return out;
}
// the reference's mix of transitions and effects, placed where they suit (energetic ones on drops and hits, soft ones
// on calm, long shots), counted so the shares match
const REF_TR = { hard:'hard', dissolve:'dissolve', fade:'dip', flash:'flash', whip:'whip', zoom:'zoom', glitch:'glitch', spin:'spin', iris:'iris', diamond:'diamond', heart:'heart', star:'star', wipe:'wipe', bars:'bars', blur:'blur',
  burn:'burn', zoomblur:'zoomblur', doors:'doors', wave:'wave', flashblur:'flashblur', stretch:'stretch', zoomout:'zoomout', slideleft:'slideleft', slideright:'slideright', panels:'panels', hpanels:'hpanels', vpanels:'vpanels' };
let copyBudget = null;
function copyStyle(){
  const R = refProfile, n = plan.length - 1; if(n < 1) return;
  const kinds = Object.keys(R.trans), want = {};
  let acc = 0; kinds.forEach(k=>{ want[k] = Math.floor(R.trans[k]*n); acc += want[k]; });
  kinds.map(k=>[k, R.trans[k]*n - want[k]]).sort((a,b)=>b[1]-a[1]).slice(0, n-acc).forEach(([k])=>{ want[k]++; });
  const energy = i => { const s = plan[i]; return (s.type==='drop' ? 3 : s.type==='hit' ? 2 : s.type==='break' ? -1 : 0) - 0.3*(s.end-s.start); };
  const idx = plan.map((s,i)=>i).slice(1), free = new Set(idx);
  plan.forEach((s,i)=>{ s.tr = i===0 ? 'hard' : 'hard'; s.efx = i===0 ? 'none' : 'none'; s.sp = SPEED.normal; });
  const place = (k, order) => { let c = want[k] || 0; for(const i of order){ if(!c) break; if(!free.has(i)) continue;
      if(plan[i-1] && plan[i-1].tr === REF_TR[k] && k !== 'hard') continue; plan[i].tr = REF_TR[k]; free.delete(i); c--; }
    for(const i of order){ if(!c) break; if(free.has(i)){ plan[i].tr = REF_TR[k]; free.delete(i); c--; } } };
  const hot = [...idx].sort((a,b)=>energy(b)-energy(a)), calm = [...idx].sort((a,b)=>energy(a)-energy(b));
  // every kind the style has (styleKindOrder: the strong ones on the strongest shots), its newer kinds too
  styleKindOrder(kinds).forEach(({ k, hot: h }) => { if(REF_TR[k]) place(k, h ? hot : calm); });
  // zooms inside shots: on that share of shots, the longest first
  const longI = [...plan.keys()].filter(i=>plan[i].end-plan[i].start >= 0.9), zn = Math.round(Math.min(1, R.zoomShare)*longI.length);
  longI.sort((a,b)=>(plan[b].end-plan[b].start)-(plan[a].end-plan[a].start)).slice(0, zn).forEach(i=>{ plan[i].efx = (plan[i].end-plan[i].start) > 1.2 ? 'pan' : 'punch-soft'; });
  copyBudget = {}; Object.entries(want).forEach(([k,v])=>{ if(k!=='hard') copyBudget[REF_TR[k]] = v; });
  copyShots();
  // a learned style's effects inside shots (its Reels' RGB splits, mirrors, strobes, light leaks), on its share of shots
  if(R.learned) styleFxShots(plan, R.fx, k => isLocked('fx', k)).forEach(([i, k]) => { plan[i].efx = k; });
}
// The exact copy: each shot does what the reference's shot at the same place did (copyPlan's s.ref), measured shot by
// shot: the transition into it, its camera move (zoom, position, turn and its ease, as keyframes), a shake, a zoom.
// The shares above stay for shots the reference has no reading of (past its 40th shot, or a style without shots).
// A learned style keeps the transition shares (what Reels of its kind have in common, moved by the creator's
// corrections) and takes the rhythm and camera moves of its most typical Reel.
const copyExact = () => mode === 'copy' && !!refProfile && (refProfile.moments || []).length >= 2;
function copyShots(){
  if(!copyExact()) return;
  const M = refProfile.moments, clip = (x, a, b) => Math.min(b, Math.max(a, Number.isFinite(+x) ? +x : a));
  plan.forEach((s,i)=>{
    const m = M[s.ref ?? i]; if(!m) return;
    const len = s.end - s.start;
    if(i > 0 && !refProfile.learned){ const tr = refTrOf(m, REF_TR, k => !isLocked('tr', k)); s.tr = tr; s.trByRef = tr !== 'hard'; }
    s.efx = 'none'; s.ak = []; s.flick = !!m.flick; s.black = !!m.black && copyTimed();   // the black end only where the Reel had it
    if(s.flick || s.black) return;   // a flicker: a new still of the clips on every frame (flickPick), no move of its own
    if(Array.isArray(m.move) && m.move.length >= 2 && len >= 0.3){
      const ez = m.move.length === 2 ? (m.ease || 'inOut') : 'lin';   // more keys: the path's own shape is in them
      s.ak = coverMove(m.move.map(k=>({ t: +(clip(k.f, 0, 1)*len).toFixed(3), s: clip(k.s, 0.4, 2.5), x: clip(k.x, -0.6, 0.6), y: clip(k.y, -0.6, 0.6), r: clip(k.r, -60, 60), o: 1, ez })));
    } else if(m.zoom === 'in' || m.zoom === 'out') s.efx = len > 1.2 ? 'pan' : 'punch-soft';
    if(m.shake && !s.ak.length) s.efx = 'shake';
    // an effect read in the shot itself (RGB split, mirror, strobe): the studio's own, when the plan has it
    if(REF_FX.includes(m.fx) && !isLocked('fx', m.fx)) s.efx = m.fx;
    // a black-and-white shot of the Reel: this one too (the per-shot B&W of the finish, cs.sat -1)
    if(m.mono) s.cs = { ...(s.cs || {}), sat: -1 };
    // a shot held tilted, its corners showing: the same turn
    if(Number.isFinite(m.tilt) && !s.efx.startsWith('shake')) s.ak = tiltMove(s.ak, m.tilt, len, t => ({ t, s: 1, x: 0, y: 0, r: 0, o: 1, ez: 'lin' }));
    // its speed: the reference's ramp (five speeds over the shot) or its freeze (plays, then the picture stops), as a curve
    const cv = Array.isArray(m.spd) && m.spd.length === 5 && len >= 0.6 ? m.spd : m.frz !== undefined && len >= 0.6 ? [0, 0.25, 0.5, 0.75, 1].map(f => f < m.frz ? 1 : 0.2) : null;
    if(cv){ const curve = { a: cv[0], b: cv[1], c: cv[2], d: cv[3], e: cv[4] }; s.cs = { ...(s.cs || {}), curve }; s.sp = curveSpeed(len, curve); s.spByRef = true; }
  });
}
// How close the new Reel is to the one copied, shot by shot (shown under it, and read by the checks): each shot's
// length (half or double the reference's = 0), the transition into it, whether its camera moves, and the colour look
// measured on the rendered edit. The last shot is not counted (the song's end cuts it).
let copyLookScore = null;
function copyMatch(){
  const R = refProfile; if(mode !== 'copy' || !R || !edit.length) return null;
  const M = R.moments || [], P0 = period || 0.5, r = x => Math.round(x*100), timed = copyTimed();
  let pace = 0, pn = 0, tr = 0, tn = 0, mv = 0, mn = 0;
  edit.forEach((e,i)=>{
    const m = M[e.ref ?? i]; if(!m || i === edit.length - 1) return;
    const want = timed ? m.sec : R.medianBeats && m.beats ? m.beats*P0 : m.sec, got = e.end - e.start;
    if(want > 0){ pace += Math.max(0, 1 - Math.abs(Math.log2(got/want))); pn++; }
    if(i > 0 && !R.learned){ tr += e.tr === refTrOf(m, REF_TR, () => true) ? 1 : 0; tn++; }
    const wantMove = !!(m.move && m.move.length >= 2) || m.zoom === 'in' || m.zoom === 'out', gotMove = !!(e.ak && e.ak.length >= 2) || ['pan','punch-soft','pan-soft'].includes(e.efx);
    mv += wantMove === gotMove ? 1 : 0; mn++;
  });
  if(!pn) return null;
  // a learned style: the edit's transition shares against the style's (half the summed difference = 0)
  if(R.learned && edit.length > 2){ const got = {}, n = edit.length - 1; edit.slice(1).forEach(e=>{ got[e.tr] = (got[e.tr]||0) + 1/n; });
    const want = {}; Object.entries(R.trans || {}).forEach(([k,v])=>{ const t = REF_TR[k] || 'hard'; want[t] = (want[t]||0) + v; });
    let l1 = 0; new Set([...Object.keys(got), ...Object.keys(want)]).forEach(k=>{ l1 += Math.abs((got[k]||0) - (want[k]||0)); }); tr = 1 - l1/2; tn = 1; }
  // shots the edit does not have count as misses (an edit with a third of the Reel's cuts is not 90% alike)
  const o0 = (secStart || 0) - (timed ? refSongAt() : 0), inSong = timed ? M.filter(m => m.at - o0 < buf.duration - 0.05 && m.at + m.sec - o0 > 0).length : 0;
  const cover = inSong ? Math.min(1, edit.length/inSong) : 1;
  const parts = { rhythm: cover*pace/pn, transitions: tn ? tr/tn : 1, moves: mn ? mv/mn : 1, look: copyLookScore };
  const w = { rhythm: 0.35, transitions: 0.3, moves: 0.15, look: 0.2 }; let s = 0, ws = 0;
  for(const k of Object.keys(w)) if(parts[k] !== null && parts[k] !== undefined){ s += w[k]*parts[k]; ws += w[k]; }
  return { total: r(s/ws), rhythm: r(parts.rhythm), transitions: r(parts.transitions), moves: r(parts.moves), look: parts.look === null ? null : r(parts.look), shots: pn };
}
// the create flow's "Style found" panel (markup.ts #fstyle): the Reel's cuts, pace, moves, transitions and look as read,
// and, once the Reel is made, how close it came (copyMatch). Hidden for a learned style (not a Reel picked here).
const styleRows = R => refStyleRows(R);   // (video-engine refReader.ts: the Android app shows the same rows)
function showStyleFound(){
  const box = $('fstyle'), R = refProfile; if(!box) return;
  if(!R || R.learned || !R.cuts){ box.hidden = true; return; }
  const rows = styleRows(R).filter(r => r[0] !== 'Speed');
  const dl = $('fstyrows'); dl.textContent = '';
  for(const [k, v] of rows){ const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd'); dt.textContent = k; dd.textContent = v; d.append(dt, dd); dl.append(d); }
  const m = copyMatch(); $('fstym').textContent = m ? m.total + '% match' : 'Read ✓';
  box.hidden = false;
}
function showCopyMatch(){
  showStyleFound();
  const m = copyMatch(), el = $('refmatch'); if(!el) return;
  el.hidden = !m || silentStyle(); if(!m || silentStyle()) return;
  el.textContent = 'Matches the original ' + m.total + '% · rhythm ' + m.rhythm + '% · transitions ' + m.transitions + '% · camera moves ' + m.moves + '%' + (m.look !== null ? ' · look ' + m.look + '%' : '');
}
// The copied look, matched on the edit itself (like a colourist with scopes): render a few frames of the edit, measure
// them exactly as the reference was measured, correct the grade, measure again. The edit's crops, zooms and effects are
// part of what is measured, so the result lands on the reference's numbers, not just near them.
let copyLookKey = '', copyLookBusy = false;
// the reference's looks with their moments, inside this edit's length (at most 16, spread): the copy is measured at the
// same moments, so the same picture is compared (null: an older reading, or too few)
function copyLookPoints(R){
  if(!edit.length || !R || !R.lookAt || R.lookAt.length < 3) return null;
  const len = edit[edit.length-1].end - edit[0].start, ok = R.lookAt.filter(p => p.t > 0.05 && p.t < len - 0.05);
  if(ok.length < 3) return null;
  const n = Math.min(16, ok.length); return Array.from({ length: n }, (_, i) => ok[Math.floor(i*ok.length/n)]);
}
async function renderedLook(pts, each){
  if(!edit.length) return null;
  const sv = showSafe, h = hookText, res = []; showSafe = false; hookText = '';
  try{
    if(pts) for(const p of pts){ const t = edit[0].start + p.t; await prepare(segAt(t), t); drawFrame(t); res.push(lookOfImage(out, out.width, out.height)); }
    else for(const f of [0.06, 0.15, 0.24, 0.33, 0.42, 0.51, 0.6, 0.69, 0.78, 0.87, 0.95]){
      const e = edit[Math.min(edit.length-1, Math.floor(f*edit.length))], L = e.end - e.start, t = e.start + Math.min(L - 0.03, Math.max(0.75, 0.9*L));   // after the shot's own flash / leak
      await prepare(segAt(t), t); drawFrame(t); res.push(lookOfImage(out, out.width, out.height));
    }
  } finally { showSafe = sv; hookText = h; }
  return each ? res : avgLook(res);
}
async function copyLook(){
  const R = refProfile; if(!R || !R.look || copyLookBusy || look !== 'copy') return;
  const pts = copyLookPoints(R), T = pts ? avgLook(pts.map(p => p.look)) : R.look, cl = (x,a,b)=>Math.min(b, Math.max(a, x)), mono = T.sat < 0.05 ? 1 : 0;
  const key = R.name + '|' + R.dur + '|' + sources.map(fpOf).join(';') + '|' + aspect;
  if(key === copyLookKey && GRADES.copy) return;
  const G = { con:1, sat:1, bri:1, warm:0, teal:0, mono, lift:0, vig:0, grain:0 };
  GRADES.copy = { ...G };
  if(!edit.length || !buf || playing || recording) return;
  copyLookBusy = true;
  try{
    for(let pass=0; pass<4; pass++){
      // each of the reference's moments against the copy at that moment (lookStep: the median of what they agree on);
      // an older reading without its moments: the averages, as one pair
      const k = pass === 0 ? 1 : 0.85, Os = pts ? await renderedLook(pts, true) : null, O = Os ? null : await renderedLook(null);
      if(Os ? Os.length < 2 : !O) break;
      Object.assign(G, lookStep(Os ? pts.map(p => p.look) : [T], Os || [O], G, k, pass === 0));
      GRADES.copy = { ...G };
    }
    copyLookKey = key;
    // how close the look came: brightness, contrast, colour and warmth, each within 0.15 of the reference = 100%
    { const O = await renderedLook(pts); if(O) copyLookScore = ['mean','std','sat','warm'].reduce((q,k)=>q + Math.max(0, 1 - Math.abs((O[k]||0) - (T[k]||0))/0.15), 0)/4; showCopyMatch(); }
  } finally { copyLookBusy = false; }
  LOOKS.copy = { name: 'Copied', filter: 'contrast(' + G.con.toFixed(2) + ') saturate(' + (mono ? 0 : G.sat).toFixed(2) + ') brightness(' + G.bri.toFixed(2) + ')', grain: G.grain };
  if(!playing && !recording) captureLoop();
}
$('reffile').addEventListener('change', async e=>{
  const f = e.target.files && e.target.files[0]; e.target.value = ''; if(!f) return;
  if(refUrl) URL.revokeObjectURL(refUrl); refUrl = URL.createObjectURL(f); refFileKept = f; refStage = { p: 0, what: '' }; refFailed = false;   // (the new design's screens play it and say how far the reading is)
  $('refbox').hidden = false; $('refinfo').textContent = 'Reading the Reel…';
  const run = ++refRun;   // another Reel picked while this one is read: that one counts, read after it (one heavy job at a time)
  const before = refJob; let jobDone = () => {}; refJob = new Promise(r => { jobDone = r; });
  refReading = true; root.classList.add('refread');   // the AI and the Reel wait for it: they are the copy's, not an ordinary Reel's
  const mirror = new MutationObserver(() => { $('refwaitp').textContent = $('refinfo').textContent.replace(/^Reading the Reel:?\s*/, ''); });
  mirror.observe($('refinfo'), { childList: true, characterData: true, subtree: true });
  try{
    await before; if(run !== refRun) return;
    const read = await analyzeReference(f, (p, what)=>{ if(run === refRun){ refStage = { p, what }; $('refinfo').textContent = 'Reading the Reel: ' + what + ' ' + Math.round(p*100) + '%'; } });
    if(run !== refRun) return;
    refProfile = read;
    $('refinfo').textContent = '“' + f.name + '”: ' + describeRef(refProfile); showStyleFound(); $('stsaverow').hidden = false; $('ststat').textContent = ''; learnedKind = '';
    suggestRef(f.name);
    // the copied look is on while it is matched (makeEdit then matches it on the new edit)
    GRADES.copy = { con:1, sat:1, bri:1, warm:0, teal:0, mono: refProfile.look && refProfile.look.sat < 0.05 ? 1 : 0, lift:0, vig:0, grain:0 }; copyLookKey = ''; copyLookScore = null;
    const lb = $('look').querySelector('[data-l="copy"]'); lb.hidden = false; look = 'copy'; [...$('look').children].forEach(x=>x.setAttribute('aria-pressed', x===lb));
    setMode('copy');
    refLookRun(f, refProfile);   // its texts, stickers, captions, background: the AI reads them (when it is on)
    refBoxesSoon(refProfile);   // its photo boxes, on the new Reel's long shots
  }catch(err){ console.warn('reference not read:', err); if(run !== refRun) return; refFailed = true; $('refinfo').textContent = 'We could not read that Reel. Please try another video.'; notify('We could not read that Reel. Please try another video.', 'err'); }
  finally{ jobDone(); mirror.disconnect(); if(run !== refRun) return; refReading = false; root.classList.remove('refread'); refWaiters.splice(0).forEach(r => r());
    // the same song as the Reel's, given as its own file: its part is cut again at the Reel's place (useSection makes the edit)
    if(song && song.r && sec.auto && refAlign()) void useSection(); else if(buf && sources.length && !recording) makeEdit(); }   // now the AI may plan (the copy, or the Reel as it is)
});
// ?ref=/api/explore/<id>/file (Explore → "Remix with my clips"): that Reel, as if picked as the Reel to copy (only
// Explore's own Reels: shared with their yes and approved)
{ const ref = new URLSearchParams(location.search).get('ref');
  if(ref && /^\/api\/explore\/[0-9a-f]{24}\/file$/.test(ref)) setTimeout(async () => { try{
    const r = await fetch(ref, { signal: ac.signal }); if(!r.ok) return;
    const blob = await r.blob(), dt = new DataTransfer(); dt.items.add(new File([blob], 'Reel from Explore.mp4', { type: 'video/mp4' }));
    const inp = $('reffile'); inp.files = dt.files; inp.dispatchEvent(new Event('change'));
  }catch(err){ if(!(err && err.name === 'AbortError')) console.warn('Reel from the link not loaded', err); } }, 600); }

$('refchange').addEventListener('click', ()=>$('reffile').click());
/* ---- Copy a Reel, what is written and stuck on it ----
 * The phone measures the reference's cuts, moves and colours itself; what is WRITTEN on it (a hook, a price, "follow for
 * more"), its stickers, its captions' style and a replaced background need eyes. When the administrator turned the
 * studio's AI on, 10 small frames go to /api/studio/ref-look and the answer is put on the new Reel: the texts' places (the words are the creator's own) in
 * the same places, styles, colours and timing (stretched to the new Reel's length), the stickers as emoji, the caption
 * style and highlight colour, and the background. They are ordinary texts once their words are written. */
let refLookBusy = false;
async function refLookRun(file, R){
  if(!aiOn || !R || refLookBusy) return;
  // Shubix AI only after the Reel's gate (Use). The new design asks it once, at Match with Shubix AI: its texts wait for
  // that (no question while the Reel is read, and none at all for a Free edit: owner, 2026-12-14)
  if(!aiReelOk()){ if(root.classList.contains('bnew')){ R.lookWait = true; return; } if(!(await aiGate())) return; }
  refLookBusy = true; const url = URL.createObjectURL(file), note = t => { if(refProfile === R) $('refinfo').textContent = '“' + R.name + '”: ' + describeRef(R) + (t ? ' · ' + t : ''); };
  try{
    note('Shubix is reading its texts and stickers…');
    const N = 10, ts = Array.from({ length: N }, (_, i) => +((i + 0.5)*R.dur/N).toFixed(2));
    const rd = await clipReader({ url, file, name: R.name, dur: R.dur, w: R.w, h: R.h }, 768);
    const sc = Math.min(1, 512/Math.max(R.w, R.h)), w = Math.max(2, Math.round(R.w*sc)), h = Math.max(2, Math.round(R.h*sc));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), frames = [];
    let k = 0;
    try{ for await (const v of rd.frames(ts)){ const t = ts[k++]; if(!v) continue; g.drawImage(v, 0, 0, w, h);
      let q = 0.75, d = c.toDataURL('image/jpeg', q); while(d.length > 150000 && q > 0.35){ q -= 0.15; d = c.toDataURL('image/jpeg', q); }   // under the server's 120 KB
      frames.push({ t, image: d.slice(d.indexOf(',') + 1) }); } } finally { rd.close(); }
    if(frames.length < 2) throw new Error('frames not readable');
    const r = await apiFetch('/api/studio/ref-look', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ac.signal, body: JSON.stringify({ name: R.name.slice(0, 200), dur: R.dur, frames }) });
    const res = await r.json().catch(() => ({}));
    if(!r.ok) throw new Error((res.error && res.error.message) || ('Shubix could not do this step (' + r.status + ').'));
    if(refProfile !== R) return;   // another Reel was picked meanwhile
    R.design = res; R.designDone = false; refLookApplySoon(R);
    aiLog('Shubix AI read the look of "' + R.name + '": its texts, stickers and captions go on your Reel.');
  }catch(err){
    if(err && err.name === 'AbortError') return;
    console.warn('reference texts not read:', err); note('its texts could not be read this time');
  }finally{ refLookBusy = false; setTimeout(() => URL.revokeObjectURL(url), 1000); }
}
// the copied Reel's photo boxes (boxes.ts) on the new Reel, once it has its edit: no AI, no credits
function refBoxesSoon(R){
  clearTimeout(refBoxesSoon.h);
  if(R && layers.some(L => L.boxes === 'ref')){ layers = layers.filter(L => L.boxes !== 'ref'); lyUI(); redrawFrame(); }   // the last Reel's
  if(!R || !(R.boxes || []).length || R.boxesDone) return;
  refBoxesSoon.h = setTimeout(async () => { if(refProfile !== R || R.boxesDone || mode !== 'copy') return;
    if(!edit.length || pending || !reelLen() || layers.some(L => L.boxes)){ if(!layers.some(L => L.boxes)) refBoxesSoon(R); return; }
    R.boxesDone = true; await photoBoxes(0, 'ref', R.boxes); }, 800);
}
// Shubix AI agreed for this Reel (Match with Shubix AI): the texts that waited for it are read now
let refFileKept = null;
function refLookLater(){ const R = refProfile; if(R && R.lookWait && refFileKept && aiReelOk()){ R.lookWait = false; void refLookRun(refFileKept, R); } }
// once the new Reel has its edit (song part and clips in)
function refLookApplySoon(R){
  clearTimeout(refLookApplySoon.h);
  refLookApplySoon.h = setTimeout(() => { if(refProfile !== R || R.designDone || mode !== 'copy') return;
    if(!edit.length || pending || !reelLen()){ refLookApplySoon(R); return; }
    refLookApply(R); }, 600);
}
// "Copy its texts" (Copy a Reel): on unless the creator turned it off; changed after the copy, its texts come or go at once
function refWordsOn(){ try{ return localStorage.getItem('shubix-ref-words') !== '0'; } catch(e){ return true; } }
{ const b = $('refwords'); if(b){ b.checked = refWordsOn();
  b.addEventListener('change', () => { try{ localStorage.setItem('shubix-ref-words', b.checked ? '1' : '0'); } catch(e){}
    if(refProfile && refProfile.designDone && mode === 'copy'){ refProfile.designDone = false; refLookApply(refProfile); } }); } }
function refLookApply(R){
  const D = R.design, L = reelLen(); if(!D || !L) return;
  R.designDone = true;
  const k = L / Math.max(0.5, R.dur), base = Math.min(R.w, R.h*0.5625);
  // its sizes: letters (about 3/4 of the font size) and emoji, measured on the reference, in the studio's own units
  const sizeOf = (hf, emoji) => clip(emoji ? hf*R.h/(base*0.16) : hf*R.h/0.75/(base*0.075), 0.4, 2.6);
  const timing = (ov, x) => { const whole = x.t0 <= 0.05 && x.t1 >= R.dur - 0.05; ov.all = whole; ov.t0 = whole ? 0 : Math.max(0, Math.min(L - 0.5, x.t0*k)); ov.t1 = whole ? L : Math.min(L, Math.max(ov.t0 + 0.5, x.t1*k)); ov.ref = true; };
  overlays = overlays.filter(o => !o.ref);   // an earlier reference's texts go
  // its texts as on the Reel, their words too (the server leaves out Instagram's marks and @names: never a watermark);
  // "Copy its texts" off (2026-11-27, the creator's choice, kept): none of them
  const words = refWordsOn();
  for(const x of words ? D.texts || [] : []){ const ov = addOverlay({ text: x.text || 'YOUR TEXT', style: x.style, color: x.color, anim: x.anim, x: x.x, y: x.y, size: sizeOf(x.h, false) }); if(!x.text) ov.ph = true; timing(ov, x); }
  for(const x of D.stickers || []){ const ov = addOverlay({ text: x.emoji, emoji: true, x: x.x, y: x.y, size: sizeOf(x.h, true) }); timing(ov, x); }
  const said = [];
  if(words && D.texts && D.texts.length) said.push(D.texts.length + ' text' + (D.texts.length > 1 ? 's' : ''));
  if(D.stickers && D.stickers.length) said.push(D.stickers.length + ' sticker' + (D.stickers.length > 1 ? 's' : ''));
  if(D.captions){ press('tstyle', 't', D.captions.style); ACCENT = D.captions.color || ACCENT;
    if(!capsOn && !$('capwrap').hidden){ $('caps').checked = true; capsOn = true; $('caprow').hidden = false; loadCaptions(); }
    said.push($('tstyle').querySelector('[data-t="' + D.captions.style + '"]').textContent.toLowerCase() + ' captions'); }
  if(D.background && D.background.mode !== 'none' && sources.some(s => s.faces && s.faces.some(f => f.n > 0))){
    if(D.background.mode === 'color' && D.background.color) bgColor = D.background.color;
    press('bgmode', 'b', D.background.mode); said.push(D.background.mode === 'blur' ? 'blurred background' : 'colour background'); }
  ovSel = -1; renderOvList(); redraw();
  const msg = said.length ? 'Copied ' + said.join(', ') + (D.texts && D.texts.length ? '. Tap a text and write your own words (empty ones are left out of the Reel).' : '.') : 'Nothing written on it to copy.';
  $('refinfo').textContent = '“' + R.name + '”: ' + describeRef(R) + ' · ' + msg;
  if(said.length) notify(msg, 'ok');
}
/* ---- style library: reference Reels kept as styles, learned styles, and learning from corrections ----
 * A Reel read by "Copy a Reel" can be saved to the creator's style library under a kind (wedding, travel, festival...);
 * only its measured fingerprint goes to the server (never the video). "Use a learned style" asks the server what the
 * Reels of a kind have in common (mine, or with everyone's shared ones) and copies that like a reference Reel. Every
 * change made to a shot's transition, effect or speed is sent too, so the learned styles follow the creator's taste. */
const STYLE_KINDS = { wedding: 'Wedding', travel: 'Travel', festival: 'Festival', dance: 'Dance', talking: 'Talking', product: 'Product', food: 'Food', fitness: 'Fitness', vlog: 'Vlog', birthday: 'Birthday', car: 'Car & bike', shop: 'Shop & opening', event: 'Event & party', other: 'Other' };
let learnedKind = '', editsQ = [], editsT = 0;
const clip = (x, a, b) => Math.min(b, Math.max(a, Number.isFinite(x) ? x : a));
function fingerprintOf(R){
  const tr = {}; for(const [k, v] of Object.entries(R.trans || {})) if(Object.keys(REF_KINDS).includes(k)) tr[k] = clip(v, 0, 1);
  const L = R.look || null, look = L ? Object.fromEntries(['mean','std','sat','warm','p5','p95','vig','grain','split'].filter(k => Number.isFinite(L[k])).map(k => [k, clip(L[k], k === 'warm' || k === 'vig' || k === 'split' ? -1 : 0, k === 'sat' ? 2 : 1)])) : null;
  return { dur: clip(R.dur, 1, 600), bpm: clip(R.bpm || 0, 0, 300), medianBeats: clip(R.medianBeats || 0, 0, 64), medianSec: clip(R.medianSec || 0, 0, 60), hookBeats: clip(R.hookBeats || 0, 0, 64), hookSec: clip(R.hookSec || 0, 0, 60),
    onBeat: clip(R.onBeat || 0, 0, 1), energy: ['steady','rising','falling'].includes(R.energy) ? R.energy : 'steady', zoomShare: clip(R.zoomShare || 0, 0, 1), trans: tr, look,
    // the effects in its shots (share of shots), and a Reel of one take: it teaches its look, moves and speed, not a pace
    fx: Object.fromEntries(Object.entries(R.fx || {}).filter(([k]) => REF_FX.includes(k)).map(([k, v]) => [k, clip(v, 0, 1)])), ...((R.cuts || []).length < 2 ? { oneTake: true } : {}),
    shotBeats: (R.shotBeats || []).slice(0, 300).map(x => clip(x, 0, 64)), shotSec: (R.shotSec || []).slice(0, 300).map(x => clip(x, 0, 60)),
    moments: cleanMoments(R.moments, 200) };
}
// everything the reader measured in a Reel, for the style library (styles.ts Reading): kept beside its fingerprint, so
// the styles are learned again from it without the Reel. Not its sound (refAudio) and never the video.
const READER_VERSION = 'web-2026-12-15';
function readingOf(R){ const { audio, learned, ...rest } = R || {}; return { v: READER_VERSION, ...rest }; }
// a Reel's own key (lib/reelKey.ts): the same Reel under another name is the same Reel
const fileKey = reelKey;
async function api(path, opts){ const r = await fetch(path, { signal: ac.signal, ...opts, headers: { ...(opts && opts.headers) } }); const j = await r.json().catch(() => ({}));
  if(r.status === 401) throw new Error('sign in to keep a style library'); if(!r.ok) throw new Error((j.error && j.error.message) || ('error ' + r.status)); return j; }
// only the administrator teaches the styles (FastStudio.tsx sets the 'admin' class): a creator's copied Reel is offered
// to the administrator (its fingerprint, never the video), who uses it under a kind or removes it (Admin → My trends)
function suggestRef(name){
  if(root.classList.contains('admin') || !refProfile || refProfile.learned) return;
  api('/api/studio/styles/suggest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: (name || 'Reel').replace(/\.[^.]+$/, '').slice(0, 120) || 'Reel', fp: fingerprintOf(refProfile) }) })
    .catch(err => console.info('copied Reel not offered for the styles:', err && err.message));
}
// a button that works for a moment: a spinner in it, no second press (app/globals.css)
async function busyBtn(b, run){ if(b.getAttribute('aria-busy') === 'true') return; b.setAttribute('aria-busy', 'true'); try{ return await run(); } finally{ b.removeAttribute('aria-busy'); } }
$('stsave').addEventListener('click', () => busyBtn($('stsave'), async () => {
  if(!refProfile || refProfile.learned) return;
  $('ststat').textContent = 'Saving…';
  try{ const r = await api('/api/studio/styles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: (refProfile.name || 'Reel').slice(0, 120), category: $('stcat').value, shared: $('stshare').checked, fp: fingerprintOf(refProfile), reading: readingOf(refProfile) }) });
    $('ststat').textContent = 'Saved to your ' + STYLE_KINDS[r.category] + ' styles ✓'; loadKinds(); }
  catch(err){ console.warn('style not saved:', err); $('ststat').textContent = 'Could not save your style. Please try again.'; notify('Could not save your style. Please try again.', 'err'); }
}), SIG);
async function loadKinds(){
  try{ const r = await api('/api/studio/styles'); const sel = $('lcat'), keep = sel.value; sel.innerHTML = '';
    for(const [k, name] of Object.entries(STYLE_KINDS)){ const c = r.categories[k] || { mine: 0, shared: 0 }; const o = new Option(name + ' (' + c.mine + ' mine' + (c.shared ? ', ' + c.shared + ' shared' : '') + ')', k); o.disabled = !c.mine && !c.shared; sel.add(o); }
    if(keep) sel.value = keep; $('learnrow').hidden = false;
    const tc = $('tcat'); if(!tc.options.length) for(const [k, name] of Object.entries(STYLE_KINDS)) tc.add(new Option(name, k));
    autoUse();
    $('stlist').innerHTML = ''; for(const s of r.mine.slice(0, 40)){ const li = document.createElement('li'); li.textContent = STYLE_KINDS[s.category] + ': ' + s.name + ' · ' + s.pace + (s.trans ? ' · ' + s.trans : '') + (s.shared ? ' · shared' : '') + ' ';
      const del = document.createElement('button'); del.className = Button.small; del.textContent = 'Delete'; del.addEventListener('click', () => busyBtn(del, async () => { try{ await api('/api/studio/styles/' + s.id, { method: 'DELETE' }); await loadKinds(); }catch(e){} })); li.appendChild(del); $('stlist').appendChild(li); }
  }catch(err){ $('learnrow').hidden = true; }
}
$('luse').addEventListener('click', () => busyBtn($('luse'), async () => {
  const k = $('lcat').value; if(!k) return; $('linfo').textContent = 'Learning…';
  try{ const scope = $('lscope').querySelector('[aria-pressed="true"]').dataset.s, r = await api('/api/studio/styles/learned?category=' + encodeURIComponent(k) + '&scope=' + scope);
    if(!r.fp){ $('linfo').textContent = 'No Reels of this kind yet.'; return; }
    learnedKind = k;
    refProfile = { ...r.fp, name: 'Learned ' + STYLE_KINDS[k] + ' style', cuts: [], learned: true };
    GRADES.copy = { con:1, sat:1, bri:1, warm:0, teal:0, mono: refProfile.look && refProfile.look.sat < 0.05 ? 1 : 0, lift:0, vig:0, grain:0 }; copyLookKey = ''; copyLookScore = null;
    const lb = $('look').querySelector('[data-l="copy"]'); lb.hidden = false; look = refProfile.look ? 'copy' : look; [...$('look').children].forEach(x=>x.setAttribute('aria-pressed', x.dataset.l === look));
    $('linfo').textContent = 'Learned from ' + r.n + ' Reel' + (r.n > 1 ? 's' : '') + (r.accuracy ? ' · predicts a new ' + STYLE_KINDS[k].toLowerCase() + ' Reel ' + Math.round(r.accuracy.learned*100) + '% (default style ' + Math.round(r.accuracy.baseline*100) + '%)' : '') + (r.corrections ? ' · ' + r.corrections + ' of your changes' : '');
    setMode('copy'); $('refinfo').textContent = refProfile.name + ': ' + describeRef(refProfile); $('stsaverow').hidden = true;
  }catch(err){ console.warn('learned style:', err); $('linfo').textContent = 'Your learned style is not ready yet.'; }
}), SIG);
$('lscope').addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return; [...$('lscope').children].forEach(x => x.setAttribute('aria-pressed', String(x === b))); if($('lauto').checked) autoSave(); }, SIG);
// "Use for my next Reels": the kind and scope are remembered on this device, and the learned style is put on when the studio opens
const AUTO_KEY = 'brs-auto-style';
function autoSave(){ try{ if($('lauto').checked) localStorage.setItem(AUTO_KEY, JSON.stringify({ kind: $('lcat').value, scope: $('lscope').querySelector('[aria-pressed="true"]').dataset.s })); else localStorage.removeItem(AUTO_KEY); }catch(e){} }
function autoRead(){ try{ const a = JSON.parse(localStorage.getItem(AUTO_KEY) || 'null'); return a && STYLE_KINDS[a.kind] ? a : null; }catch(e){ return null; } }
$('lauto').addEventListener('change', autoSave, SIG);
$('lcat').addEventListener('change', () => { if($('lauto').checked) autoSave(); }, SIG);
let autoTried = false;
function autoUse(){
  if(autoTried || !root.classList.contains('admin')) return; autoTried = true;   // the learned-style controls are the administrator's
  const a = autoRead(); if(!a) return;
  const o = [...$('lcat').options].find(x => x.value === a.kind); if(!o || o.disabled) return;
  $('lauto').checked = true; $('lcat').value = a.kind;
  [...$('lscope').children].forEach(x => x.setAttribute('aria-pressed', String(x.dataset.s === a.scope)));
  if(refProfile && !refProfile.learned) return;   // a Reel the creator is copying comes first
  $('luse').click();
}
// teaching from many Reels: each one read like "Copy a Reel" and saved to the kind, one after another
// 400-500 Reels at a time from the administrator: one after another on this computer (the video never leaves it); each
// one's reading goes to the learning log (Admin -> My trends): the transitions known, and what could not be learned. Reels
// of the kind already learned are skipped (taught again after a Stop or a closed tab, it goes on where it was).
let teachStop = false, teaching = false;
$('tpick').addEventListener('click', () => { if(teaching){ teachStop = true; $('tpick').textContent = 'Stopping…'; return; } $('tfiles').click(); }, SIG);
// one teaching run: each Reel read on this device (the video never leaves it), its numbers saved to the kind; the studio's
// own "Choose Reels" and Admin -> My trends -> Learn a new trend (window.shubixTeach, the studio in a hidden frame) use it
// "Shubix decides" (cat 'auto'): a mixed bunch, each Reel's kind decided from 6 small frames and what was measured
// (/api/admin/learning/kind, reelKind.ts); what the AI saw is kept in the Reel's reading
async function reelKindOf(file, R){
  const voices = (R.moments || []).map(m => m.voice).filter(v => Number.isFinite(v)), voice = voices.length ? voices.reduce((a, b) => a + b, 0) / voices.length : undefined;
  const hints = { ...(voice !== undefined ? { voice: Math.min(1, Math.max(0, voice)) } : {}), ...(R.medianSec > 0 ? { medianSec: Math.min(60, R.medianSec) } : {}), ...(R.bpm > 0 ? { bpm: Math.min(300, R.bpm) } : {}) };
  const url = URL.createObjectURL(file), frames = [];
  try{
    const N = 6, ts = Array.from({ length: N }, (_, i) => +((i + 0.5)*R.dur/N).toFixed(2));
    const rd = await clipReader({ url, file, name: R.name, dur: R.dur, w: R.w, h: R.h }, 512);
    const sc = Math.min(1, 384/Math.max(R.w, R.h)), w = Math.max(2, Math.round(R.w*sc)), h = Math.max(2, Math.round(R.h*sc));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d');
    let k = 0;
    try{ for await (const v of rd.frames(ts)){ const t = ts[k++]; if(!v) continue; g.drawImage(v, 0, 0, w, h);
      let q = 0.7, d = c.toDataURL('image/jpeg', q); while(d.length > 150000 && q > 0.35){ q -= 0.15; d = c.toDataURL('image/jpeg', q); }
      frames.push({ t, image: d.slice(d.indexOf(',') + 1) }); } } finally { rd.close(); }
  }catch(err){ console.warn('kind: frames not readable', err); }
  finally { URL.revokeObjectURL(url); }
  // no frames: the numbers alone (a voice most of the time is a talking Reel, else Other)
  if(frames.length < 2) return { kind: voice >= 0.6 ? 'talking' : 'other', sure: 0, by: 'numbers' };
  return api('/api/admin/learning/kind', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: (R.name || '').slice(0, 200), dur: Math.max(0.5, R.dur), frames, hints }) })
    .catch(err => { console.warn('kind not decided:', err); return { kind: voice >= 0.6 ? 'talking' : 'other', sure: 0, by: 'numbers' }; });
}
async function teachMany(files, cat, shared, say, onReel){
  const admin = root.classList.contains('admin'), auto = cat === 'auto', kinds = {};
  const nameOf = f => (f.name || 'Reel').replace(/\.[^.]+$/, '').slice(0, 120);
  let ok = 0, bad = 0, skip = 0, cutsN = 0, oddN = 0, fxN = 0, done = new Set(), doneKeys = new Set();
  // learned already: by the video's key; Reels learned before keys (2026-12-15) by their name
  if(admin){ try{ const l = await api('/api/admin/learning?names=' + encodeURIComponent(cat)); done = new Set(l.names || []); doneKeys = new Set(l.keys || []); }catch(err){ /* no log: all are read */ } }
  const log = d => admin ? api('/api/admin/learning', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category: auto ? 'other' : cat, ...d }) }).catch(() => {}) : null;
  teaching = true; teachStop = false;
  const rest = stayAlive();   // it goes on in another tab and minimized
  try{
    for(const [i, f] of files.entries()){
      if(teachStop) break;
      const head = 'Reel ' + (i+1) + ' of ' + files.length + ': ', name = nameOf(f);
      const key = await fileKey(f);
      if(key ? doneKeys.has(key) || done.has(name) : done.has(name)){ skip++; continue; }
      try{
        const read = () => analyzeReference(f, (p, what) => { say(head + what + ' ' + Math.round(p*100) + '%', (i + p)/files.length); titleProgress('learn', 'Learning Reels', (i + p)/files.length); });
        // the browser took the video decoder back while the page was hidden: the Reel is read again, not counted as bad
        const R = await read().catch(err => { if(!isReclaimed(err)) throw err; return read(); });
        // a Reel of one take (no cut, or one) still teaches its look, its camera move and its speed (2026-11-28: 8 of 48 were
        // "too few cuts" and taught nothing); only a very short one is left out
        if(!R.cuts || (R.cuts.length < 2 && !(R.dur >= 3 && (R.moments || []).length))) throw new Error('too short to learn from');
        let kind = cat;
        if(auto){ say(head + 'seeing what kind of Reel it is', (i + 0.97)/files.length); R.kindRead = await reelKindOf(f, R); kind = STYLE_KINDS[R.kindRead.kind] ? R.kindRead.kind : 'other'; }
        say(head + 'saving' + (auto ? ' as ' + STYLE_KINDS[kind] : ''), (i + 1)/files.length);
        const saved = await api('/api/studio/styles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, category: kind, shared, fp: fingerprintOf(R), ...(key ? { key } : {}), reading: readingOf(R) }) });
        kinds[kind] = (kinds[kind] || 0) + 1;
        // the page's "Just learned" and "not sure" lists (Admin -> Learn a new trend)
        if(onReel) try{ const K = R.kindRead || {}; onReel({ name: f.name, ok: true, id: saved && saved.id, kind, sure: auto ? (Number.isFinite(K.sure) ? K.sure : 0) : 1, by: auto ? (K.by || 'numbers') : 'you',
          subjects: K.subjects || [], cuts: R.cuts.length, oneTake: R.cuts.length < 2 }); }catch(e){}
        // a cut known by its look (a light leak, a zoom out) counts under the studio's name for it
        const known = {}; R.cuts.forEach((c, k) => { if(!(c.kind === 'hard' && R.unread.cuts.some(o => Math.abs(o.at - c.t) < 0.02))){ const m = (R.moments || [])[k + 1], n = (m && m.trx) || c.kind; known[n] = (known[n] || 0) + 1; } });
        await log({ name, category: kind, ok: true, cuts: R.cuts.length, known, unread: R.unread, ...(key ? { key } : {}) });
        ok++; if(key) doneKeys.add(key); else done.add(name); cutsN += R.cuts.length; oddN += R.unread.cuts.length; fxN += R.unread.fx.length;
      }catch(err){ console.warn('not learned from', f.name, err); bad++; await log({ name, ok: false, reason: String(err && err.message || err).slice(0, 200), ...(key ? { key } : {}) });
        if(onReel) try{ onReel({ name: f.name, ok: false, reason: String(err && err.message || err).slice(0, 120) }); }catch(e){} }
    }
  } finally { teaching = false; rest(); titleDone('learn'); }
  void notifyDone('Shubix has learned your Reels', ok + ' of ' + files.length + ' learned', 'shubix-learn');
  return { ok, bad, skip, cuts: cutsN, newCuts: oddN, effects: fxN, stopped: teachStop, kinds };
}
window.shubixTeach = { run: teachMany, stop: () => { teachStop = true; }, busy: () => teaching, kinds: STYLE_KINDS };
$('tfiles').addEventListener('change', async e => {
  const files = [...(e.target.files || [])]; e.target.value = ''; if(!files.length) return;
  const cat = $('tcat').value;
  $('tpick').textContent = 'Stop';
  let r; try{ r = await teachMany(files, cat, $('tshare').checked, text => { $('tstat').textContent = text; }); } finally { $('tpick').textContent = 'Choose Reels'; $('tpick').disabled = false; }
  const { ok, bad, skip, cuts: cutsN, newCuts: oddN, effects: fxN } = r;
  $('tstat').textContent = (r.stopped ? 'Stopped. ' : '') + 'Learned from ' + ok + ' Reel' + (ok === 1 ? '' : 's') + ' (' + STYLE_KINDS[cat] + ')' + (skip ? ' · ' + skip + ' already learned, skipped' : '') +
    (bad ? ' · ' + bad + ' could not be read (too short or no cuts)' : '') + (ok ? ' · ' + (cutsN - oddN) + ' of ' + cutsN + ' transitions known, ' + oddN + ' new' + (fxN ? ', ' + fxN + ' effects not learned' : '') + ' (Admin → My trends → Learning log) ✓' : '');
  if(ok){ await loadKinds(); $('lcat').value = cat; if(learnedKind === cat) $('luse').click(); }
}, SIG);
// Admin -> My trends -> Teach from many Reels opens the studio here: Style, its "Teach Shubix from many Reels" open
if(new URLSearchParams(location.search).get('teach') === '1') setTimeout(() => { const t = $('teach'), s1 = $('s1'); if(!t) return;   // (its panel opens only on a made Reel: brought above the steps)
  if(s1 && s1.parentElement) s1.parentElement.insertBefore(t, s1); t.open = true; t.classList.add('teachtop'); t.scrollIntoView({ block: 'start' }); }, 1200);
/* ---- learning without the creator seeing it ----
 * A template of a kind (Wedding, Travel, a festival, Product, Food, Gym, Birthday, Day in my life) puts on the learned
 * style of that kind (the Reels the administrator taught, with everyone's corrections), when there is one: the edit
 * follows its pace and transitions, nothing about it is shown (silentStyle). A Reel being copied comes first. */
const TPL_STYLE = { wedding: 'wedding', travel: 'travel', tripphotos: 'travel', ganpati: 'festival', diwali: 'festival', navratri: 'festival', holi: 'festival', padwa: 'festival', eid: 'festival',
  christmas: 'festival', newyear: 'festival', product: 'product', sale: 'product', recipe: 'food', gym: 'fitness', birthday: 'birthday', bdayphotos: 'birthday', dayinlife: 'vlog', cardelivery: 'car', opening: 'shop', party: 'event' };
let styleGen = 0;
async function styleForTemplate(name){
  const k = TPL_STYLE[name], g = ++styleGen, shown = mode === 'copy' ? (refProfile && refProfile.shown) || 'auto' : mode;
  tplKind = k || '';
  const drop = () => { if(refProfile && refProfile.learned && !refProfile.cuts.length && learnedKind && refProfile.byTpl){ refProfile = null; learnedKind = ''; if(mode === 'copy') setMode(shown); } };
  if(refProfile && !refProfile.learned) return;
  if(!k || kind === 'talk'){ drop(); return; }
  // Shubix AI on: its brain and the learning combined (the AI reads every kind's trend, this template's first, and fits
  // it to this song); the learned Reel copied as it is only for a Reel made without the AI
  if(aiOn){ drop(); return; }
  try{ const r = await api('/api/studio/styles/learned?category=' + encodeURIComponent(k) + '&scope=all');
    if(g !== styleGen || (refProfile && !refProfile.learned)) return;
    if(!r.fp){ drop(); return; }
    const admin = root.classList.contains('admin');
    learnedKind = k; refProfile = { ...r.fp, name: 'Learned ' + STYLE_KINDS[k] + ' style', cuts: [], learned: true, byTpl: true, silent: !admin, shown };
    if(admin) $('refinfo').textContent = refProfile.name + ': ' + describeRef(refProfile);
    setMode('copy');
  }catch(err){ /* no learned style here (signed out, offline): the template as it is */ }
}
// A Reel the creator made and saved (downloaded, shared, kept in My Reels) is offered to the administrator like a copied
// one: its numbers only (pace, cuts, transitions, camera moves), never the video. The administrator uses it under a
// kind or removes it (Admin -> My trends -> Reels from users). Not for a copy of someone else's Reel (that one was offered).
function offerMade(){
  if(root.classList.contains('admin') || kind === 'talk' || (refProfile && !refProfile.learned) || edit.length < 4 || !(period > 0)) return;
  const P = period, secs = edit.map(e => e.end - e.start), med = a => [...a].sort((x, y) => x - y)[Math.floor(a.length/2)] || 0;
  const inv = {}; for(const [k, t] of Object.entries(REF_TR)) inv[t] = k;
  const trans = {}; edit.slice(1).forEach(e => { const k = inv[e.tr]; if(k) trans[k] = (trans[k] || 0) + 1/(edit.length - 1); });
  const zoomOf = e => { const sc = e.kf && e.kf.scale; if(!sc || sc.length < 2) return 'none'; const d = sc[sc.length-1][1] - sc[0][1]; return d > 0.02 ? 'in' : d < -0.02 ? 'out' : 'none'; };
  const onBeat = edit.slice(1).filter(e => beats.some(b => Math.abs(b - e.start) < 0.07)).length / (edit.length - 1);
  const R = { dur: edit[edit.length-1].end - edit[0].start, bpm: 60/P, medianBeats: med(secs)/P, medianSec: med(secs), hookBeats: secs[0]/P, hookSec: secs[0], onBeat, energy: 'steady',
    zoomShare: edit.filter(e => zoomOf(e) !== 'none').length / edit.length, trans, look: null, shotBeats: secs.map(x => x/P), shotSec: secs,
    moments: edit.map((e, i) => ({ beats: secs[i]/P, sec: secs[i], tr: i ? inv[e.tr] || 'hard' : 'start', zoom: zoomOf(e) })) };
  const name = song && song.name ? song.name.replace(/\.[^.]+$/, '') : sources[0] ? sources[0].name.replace(/\.[^.]+$/, '') : 'Reel';
  api('/api/studio/styles/suggest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: name.slice(0, 120) || 'Reel', fp: fingerprintOf(R), from: 'made' }) })
    .catch(err => console.info('made Reel not offered for the styles:', err && err.message));
}
// corrections: what the creator changes, a few seconds later in one request
function noteEdit(type, field, from, to, byAi){
  if(from === to) return;
  editsQ.push({ type: ['drop','hit','cut','break'].includes(type) ? type : 'cut', field, from: String(from).slice(0, 24), to: String(to).slice(0, 24), ...(byAi ? { ai: true } : {}) });
  clearTimeout(editsT); editsT = setTimeout(() => { const q = editsQ.splice(0, 100); if(!q.length) return;
    api('/api/studio/styles/edits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ category: learnedKind || 'general', edits: q }) }).catch(() => {}); }, 3000);
}
loadKinds();


/* =============== START =============== */
/* ---- voiceover: your voice recorded over the Reel while it plays ----
 * The microphone goes through an AudioWorklet in the same audio clock as the song, so every captured block knows when
 * it was heard; the voice is placed on the Reel at that moment minus the time the sound took to reach the speaker (what
 * you reacted to). While recording the song plays softer; in the Reel it steps back under the voice (80 ms down, 400 ms
 * up). The voice is brought to one loudness; captions, when on, are made from it. Saved with the Reel. */
let vo = null, voRec = null, baseBuf = null, baseNorm = 1;
const VO_WORKLET = `class R extends AudioWorkletProcessor{constructor(){super();this.on=false;this.b=new Float32Array(4096);this.n=0;this.t=0;this.port.onmessage=e=>{this.on=e.data.on;if(!this.on&&this.n){this.port.postMessage({t:this.t,d:this.b.slice(0,this.n)});this.n=0;}};}
process(inp){const ch=inp[0]&&inp[0][0];if(this.on&&ch){if(!this.n)this.t=currentTime;this.b.set(ch,this.n);this.n+=ch.length;if(this.n+128>this.b.length){this.port.postMessage({t:this.t,d:this.b.slice(0,this.n)});this.n=0;}}return true;}}
registerProcessor('vo-rec',R);`;
let voWorkletReady = null;
function voStat(t){ $('vostat').textContent = t; }
/* ---- the Reel's sound: one mix that the preview and the export both play ----
 * the song part (baseBuf, with its loudness from useSection) at the music volume with its fades, the voiceover (through
 * the voice changer; the song steps back while it speaks) and each shot's own sound at its volume (cs.vol). ---- */
// clip: the clips' own sound under the song: mute (the default: no wind, traffic or chatter), voices (only where
// people speak), all (every shot's sound, a little under the song)
// sfx: the automatic sound effects, on by default and few (sfxEvents: a boom on the drop, a whoosh now and then, at most
// one every 6 s); off in one tap (Music → Sound effects), and more can be added by hand
const AU0 = { mvol: 1, mfin: 0, mfout: 0, mfoutManual: false, vfx: 'none', ai: true, clip: 'mute', sfx: true, sfxv: 0.6, mcut: [], moff: [] };   // mcut: where the song was split (s); moff: its parts taken out (silent), [from, to]
const musicOut = () => au.mfoutManual ? au.mfout : (au.ai ? 0.8 : 0);
let au = { ...AU0 }, clipMixKey = '';
const fxCache = new Map();
function voPcm(){ if(!vo) return null; if(au.vfx === 'none') return vo.pcm;
  const k = vo.key + '|' + au.vfx + '|' + denoiseOn; if(!fxCache.has(k)){ fxCache.clear(); fxCache.set(k, voiceFx(vo.pcm, vo.sr, au.vfx)); } return fxCache.get(k); }
// a shot's own sound, decoded once per clip (null: the clip has no sound)
async function clipPcm(si){
  const s = sources[si]; if(!s) return null; if(s.pcm !== undefined) return s.pcm;
  // read piece by piece into one mono line (clipMono: a long clip's sound never whole in stereo in the page)
  // kept for the mix, one line per clip: on a phone all of them together stay under ~240 MB (ten hour-long clips at full
  // rate were 1.5 GB, more than an iPhone gives a tab); a long clip's own sound is then kept at a lower rate
  const most = phoneLike() ? Math.max(4e6, Math.floor(60e6 / Math.max(1, sources.length))) : MONO_MAX;
  try{ s.pcm = await clipMono(s.file, most).catch(e => { if(s.edFile && s.edAudio) return clipMono(new File([s.edFile], 'copy.' + (/webm/.test(s.edFile.type) ? 'webm' : 'mp4'), { type: s.edFile.type })); throw e; }); }catch(e){ s.pcm = null; }
  return s.pcm;
}
const csVoiced = e => !!(e.cs && (e.cs.vol > 0 || (e.cs.kx || []).some(k => k.vol > 0)));   // the shot's own sound plays (its volume, or a volume keyframe)
const clipVoiced = () => kind !== 'talk' && edit.some(e => csVoiced(e));
/* ---- text to speech (the server's AI voices, lib/tts/client.ts): each piece of speech starts at its time and is mixed like the
 * voiceover (the voice changer works on it too; the song steps back while it speaks) ---- */
let ttsClips = [], ttsSeq = 0;
const ttsPcm = (c) => { if(!c.pcm) return null; if(au.vfx === 'none') return c.pcm; const k = 'tts' + c.id + '|' + au.vfx; if(!fxCache.has(k)) fxCache.set(k, voiceFx(c.pcm, c.sr, au.vfx)); return fxCache.get(k); };
async function ttsMake(c, quiet){
  if(c.pcm || !tts) return; const id = 'tts' + c.id;
  if(!quiet) tasks.start(id, 'voice', 'Making the voice', '"' + c.text.slice(0, 40) + (c.text.length > 40 ? '…' : '') + '"');
  try{ const r = await tts.speak(c.text, c.voice, (pr) => { if(!quiet) tasks.update(id, pr.p, pr.stage === 'download' ? 'Getting the voice (once, about 60 MB)' : 'Speaking'); });
    c.pcm = r.pcm; c.sr = r.sr; if(!quiet) tasks.done(id, 'Voice ready'); }
  catch(err){ console.warn('tts', err); if(!quiet) tasks.fail(id, (err && err.message) || 'Could not make the voice. Check the internet and try again.'); throw err; }
}
async function ttsAdd(){
  const text = $('ttstext').value.trim(), voice = $('ttsvoice').value; if(!text || !voice) return;
  if(!tts){ notify('Text to speech is not available here.', 'err'); return; }
  const c = { id: ++ttsSeq, text, voice, at: edit.length ? Math.max(0, Math.min(pos, (buf ? buf.duration : 0) - 0.5)) : 0 };
  $('ttsadd').disabled = true;
  try{ await ttsMake(c); ttsClips.push(c); $('ttstext').value = ''; ttsList(); applyVo(); clipMixKey = ''; if(!playing) redrawFrame(); notify('Speech added at ' + fmt(c.at).replace(/\.\d+$/, '') + '.'); }
  catch(e){} finally{ $('ttsadd').disabled = false; }
}
async function addTtsAtPlayhead(text, voice){
  if(!String(text || '').trim() || !voice) throw new Error('Enter the voice text and choose a voice.');
  const before = ttsClips.length;
  $('ttstext').value = String(text).slice(0, 1200);
  $('ttsvoice').value = String(voice);
  await ttsAdd();
  if(ttsClips.length <= before) throw new Error('The voice could not be generated. Please try another voice or shorter text.');
  saveNow();
  return { id: ttsClips[ttsClips.length - 1].id, at: ttsClips[ttsClips.length - 1].at, duration: ttsClips[ttsClips.length - 1].pcm ? ttsClips[ttsClips.length - 1].pcm.length / ttsClips[ttsClips.length - 1].sr : 0 };
}
function clearTts(){
  if(!ttsClips.length) return false;
  ttsClips = []; ttsList(); applyVo(); clipMixKey = ''; if(!playing) redrawFrame(); saveNow(); return true;
}
async function setCaptions(enabled, language, translation){
  capsOn = !!enabled;
  $('caps').checked = capsOn;
  $('caprow').hidden = !capsOn;
  if(language !== undefined) $('caplang').value = String(language || '');
  if(translation !== undefined) $('captr').value = String(translation || '');
  if(capsOn) await loadCaptions(); else { capStat(''); redraw(); }
  saveNow();
  return { enabled: capsOn, language: $('caplang').value, translation: $('captr').value };
}
function setCaptionStyle(style){
  textStyle = String(style || 'pop'); capAi = false; $('capai').checked = false;   // one style asked for: the AI's design off
  [...$('tstyle').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === textStyle)));
  redraw(); saveNow(); return textStyle;
}
function ttsList(){
  const box = $('ttslist'); box.innerHTML = '';
  for(const c of ttsClips){ const d = document.createElement('div'); d.className = 'ttsitem';
    d.innerHTML = `<span class="tt"></span><span class="tm"></span><button type="button" class="${Button.small}" aria-label="Remove this speech">×</button>`;
    d.querySelector('.tt').textContent = '"' + c.text + '"'; d.querySelector('.tm').textContent = fmt(c.at).replace(/\.\d+$/, '') + ' · ' + ((tts && tts.voices.find(v => v.key === c.voice) || {}).label || c.voice) + (c.pcm ? ' · ' + (c.pcm.length/c.sr).toFixed(1) + ' s' : ' · not made yet');
    d.querySelector('button').addEventListener('click', () => { ttsClips = ttsClips.filter(x => x !== c); ttsList(); applyVo(); clipMixKey = ''; });
    box.appendChild(d); }
}
function voicesPaint(){
  $('ttsbox').hidden = !tts; if(!tts) return;
  $('ttsvoice').innerHTML = tts.voices.map(v => `<option value="${v.key}">${v.label}</option>`).join('');
  $('dubvoice').innerHTML = tts.voices.map(v => `<option value="${v.key}">${v.label}</option>`).join(''); $('dubrow').hidden = false; }
voicesPaint();
$('ttsadd').addEventListener('click', ttsAdd, SIG);
$('dublang').addEventListener('change', e => { dubLang = e.target.value; makeDub(); }, SIG);
$('dubvoice').addEventListener('change', e => { dubVoice = e.target.value; if(dubLang) makeDub(); }, SIG);
// the mix is made again only when something in it changed (called before playing and exporting)
async function ensureMix(){
  if(kind === 'talk' || !baseBuf) return;
  const shots = clipVoiced() ? edit.filter(e => csVoiced(e)) : [];
  for(const e of shots) await clipPcm(e.src);
  for(const c of ttsClips) if(!c.pcm) try{ await ttsMake(c, false); }catch(e){}
  for(const L of layers){ const M = lmedia[L.m]; if(L.vol > 0 && M && M.kind === 'video' && M.pcm === undefined){ try{ M.pcm = await clipMono(M.file); }catch(e){ M.pcm = null; } } }
  const key = JSON.stringify([au, vo && vo.key, ttsClips.map(c => [c.id, c.at, !!c.pcm]), layers.map(L => [L.id, L.t0, L.t1, L.in, L.vol]), denoiseOn, baseBuf.length, shots.map(e => [e.start, e.end, e.src, e.in, e.scaleR, speedKey(e.sp), e.cs.vol, e.cs.fin, e.cs.fout, !!e.cs.enh, e.cs.kx ? JSON.stringify(e.cs.kx.filter(k => 'vol' in k)) : 0])]);
  const key2 = key + JSON.stringify([sfxEvents(), au.sfx, au.sfxv, edit.map(e => e.cs ? [e.cs.mus, e.cs.pitch] : 0)]);
  if(key2 !== clipMixKey){ clipMixKey = key2; applyVo(); }
}
/* ---- sound effects, made on the phone (no files): whoosh, pop, boom, camera click, riser, ding.
 * Automatic ones follow the edit (a whoosh into a push / swipe / whip / zoom / spin, a boom on a flash into a drop, a
 * click on a photo snap or a freeze, a pop when a text or sticker pops in); the creator adds more at the playhead. ---- */
let sfxList = [], sfxSeq = 0;
const SFX_NAMES = { whoosh: 'Whoosh', pop: 'Pop', boom: 'Boom', click: 'Camera click', riser: 'Riser', ding: 'Ding', swish: 'Swish', impact: 'Impact', glitch: 'Glitch', laser: 'Laser', heartbeat: 'Heartbeat', tick: 'Tick', chime: 'Chime', drop: 'Bass drop', rewind: 'Rewind', notify: 'Notification' };
Object.entries(SFX_REC).forEach(([k, v]) => { SFX_NAMES[k] = v.name; });   // and the recorded ones (CC0, core/lib/sfx-recorded)
const sfxCache = new Map();
function sfxSynth(kind, sr){
  const rec = sfxRecorded(kind, sr); if(rec) return rec;
  const key = kind + sr; if(sfxCache.has(key)) return sfxCache.get(key);
  const len = { whoosh: 0.42, pop: 0.09, boom: 0.9, click: 0.09, riser: 1.2, ding: 0.7, swish: 0.22, impact: 0.6, glitch: 0.35, laser: 0.3, heartbeat: 0.8, tick: 0.03, chime: 1.4, drop: 1.4, rewind: 0.7, notify: 0.45 }[kind] || 0.3, n = Math.round(len*sr), y = new Float32Array(n);
  let seed = 7; const rnd = () => { seed = (seed*16807) % 2147483647; return seed/2147483647*2 - 1; };
  let lp = 0, ph = 0;
  for(let i = 0; i < n; i++){ const t = i/sr, f = t/len;
    if(kind === 'whoosh'){ const cut = 400 + 5000*Math.sin(Math.PI*f), a = Math.exp(-2*Math.PI*cut/sr); lp = (1 - a)*rnd() + a*lp; y[i] = lp*Math.sin(Math.PI*f)**1.5*1.6; }
    else if(kind === 'pop'){ ph += 2*Math.PI*(700 - 450*f)/sr; y[i] = Math.sin(ph)*Math.exp(-t/0.025); }
    else if(kind === 'boom'){ ph += 2*Math.PI*(70 - 30*f)/sr; y[i] = Math.sin(ph)*Math.exp(-t/0.28) + rnd()*0.3*Math.exp(-t/0.03); }
    else if(kind === 'click'){ y[i] = rnd()*(Math.exp(-t/0.004) + (t > 0.045 ? 0.7*Math.exp(-(t - 0.045)/0.006) : 0)); }
    else if(kind === 'riser'){ const a = Math.exp(-2*Math.PI*(300 + 6000*f*f)/sr); lp = (1 - a)*rnd() + a*lp; ph += 2*Math.PI*(200 + 900*f*f)/sr; y[i] = (lp*1.4 + Math.sin(ph)*0.25)*f*f; }
    else if(kind === 'ding'){ y[i] = (Math.sin(2*Math.PI*1320*t) + 0.5*Math.sin(2*Math.PI*1980*t))*Math.exp(-t/0.18)*0.7; }
    else if(kind === 'swish'){ const a = Math.exp(-2*Math.PI*(2500 + 6000*f)/sr); lp = (1 - a)*rnd() + a*lp; y[i] = (rnd() - lp)*Math.sin(Math.PI*f)**2; }
    else if(kind === 'impact'){ ph += 2*Math.PI*(55 - 20*f)/sr; y[i] = Math.tanh(2*Math.sin(ph))*Math.exp(-t/0.2) + rnd()*0.6*Math.exp(-t/0.015); }
    else if(kind === 'glitch'){ const blk = Math.floor(t*40); ph += 2*Math.PI*(200 + (blk*397 % 1800))/sr; y[i] = ((blk % 3) ? Math.sign(Math.sin(ph))*0.5 : rnd()*0.7)*(blk % 5 === 4 ? 0 : 1); }
    else if(kind === 'laser'){ ph += 2*Math.PI*(2400*Math.exp(-f*3) + 200)/sr; y[i] = Math.sign(Math.sin(ph))*0.4*Math.exp(-t/0.15); }
    else if(kind === 'heartbeat'){ const b = (x, at) => { const d = x - at; return d < 0 ? 0 : Math.sin(2*Math.PI*55*d)*Math.exp(-d/0.06); }; y[i] = b(t, 0) + 0.8*b(t, 0.22); }
    else if(kind === 'tick'){ y[i] = Math.sin(2*Math.PI*3200*t)*Math.exp(-t/0.004); }
    else if(kind === 'chime'){ y[i] = [1, 1.5, 2, 2.67].reduce((s, m, k) => s + Math.sin(2*Math.PI*880*m*t)*Math.exp(-Math.max(0, t - k*0.08)/0.5)*(t >= k*0.08 ? 1 : 0), 0)*0.3; }
    else if(kind === 'drop'){ ph += 2*Math.PI*(180*Math.exp(-f*4) + 35)/sr; y[i] = Math.sin(ph)*(1 - f)**0.5; }
    else if(kind === 'rewind'){ const a = Math.exp(-2*Math.PI*(800 + 3000*(1 - f))/sr); lp = (1 - a)*rnd() + a*lp; ph += 2*Math.PI*(1400 - 1000*f)/sr; y[i] = (lp + 0.25*Math.sin(ph)*Math.sin(2*Math.PI*18*t))*Math.sin(Math.PI*f); }
    else if(kind === 'notify'){ const tone = t < 0.15 ? 988 : 1319, d = t < 0.15 ? t : t - 0.15; y[i] = Math.sin(2*Math.PI*tone*t)*Math.exp(-d/0.12)*0.6; } }
  let pk = 0; for(const v of y) pk = Math.max(pk, Math.abs(v)); for(let i = 0; i < n; i++) y[i] *= 0.5/Math.max(1e-6, pk);
  sfxCache.set(key, y); return y;
}
const WHOOSH_TR = ['whip','swipeup','slideleft','slideright','slideup','slidedown','zoom','spin','zoomout','dropin'];
function sfxEvents(){
  const out = sfxList.map(x => ({ at: x.at, kind: x.kind }));
  // the automatic sounds, as an editor uses them: a boom on the drop, a whoosh into a whip or a swipe now and then (4 s
  // apart at least), a click on a photo snap or a freeze, a pop on a text that pops in; at most one every 6 s of the
  // Reel in all (a whoosh on every swipe is what made them sound home-made, so they were off until now)
  if(au.sfx && kind !== 'talk' && edit.length){
    const len = edit[edit.length-1].end - edit[0].start, cap = Math.max(2, Math.round(len/6)), t0 = edit[0].start;
    let n = 0, lastW = -9;
    edit.forEach((e, i) => { if(!i || n >= cap) return;
      if(e.type === 'drop'){ out.push({ at: e.start, kind: 'boom' }); n++; lastW = e.start; }
      else if(WHOOSH_TR.includes(e.tr) && e.start - lastW >= 4){ out.push({ at: Math.max(0, e.start - 0.2), kind: 'whoosh' }); lastW = e.start; n++; }
      if(n < cap && (e.efx === 'snap' || (e.sp && e.sp.label === 'Freeze frame'))){ out.push({ at: e.start, kind: 'click' }); n++; } });
    for(const o of overlays) if(n < cap && o.anim === 'pop' && !o.all && o.t0 > 0.05 && o.t0 < t0 + len){ out.push({ at: o.t0, kind: 'pop' }); n++; } }
  return out;
}
function sfxAdd(k){ if(!SFX_NAMES[k] || !buf) return; sfxList.push({ id: ++sfxSeq, at: +(playing ? curTime() : pos).toFixed(2), kind: k }); sfxUI(); clipMixKey = ''; ensureMix(); notify(SFX_NAMES[k] + ' added at ' + (playing ? curTime() : pos).toFixed(1) + ' s'); }
function sfxUI(){ const box = $('sfxlist'); if(!box) return; box.innerHTML = '';
  for(const x of sfxList){ const b = document.createElement('button'); b.type = 'button'; b.className = `${Chip}`; b.textContent = SFX_NAMES[x.kind] + ' · ' + x.at.toFixed(1) + ' s ×'; b.title = 'Remove';
    b.addEventListener('click', () => { sfxList = sfxList.filter(y => y !== x); sfxUI(); clipMixKey = ''; ensureMix(); }); box.appendChild(b); } }
// the Add buttons: one for every sound the studio makes (the list above)
{ const box = $('sfxadd'); if(box){ box.querySelectorAll('[data-sfx]').forEach(b => b.remove()); for(const [k, v] of Object.entries(SFX_NAMES)){ const b = document.createElement('button'); b.type = 'button'; b.className = Button.small; b.dataset.sfx = k; b.textContent = v; box.appendChild(b); } } }
$('sfxadd').addEventListener('click', e => { const b = e.target.closest('[data-sfx]'); if(b) sfxAdd(b.dataset.sfx); }, SIG);
$('sfxon').addEventListener('change', e => { au = { ...au, sfx: e.target.checked }; clipMixKey = ''; ensureMix(); }, SIG);
$('sfxv').addEventListener('input', e => { au = { ...au, sfxv: +e.target.value }; const o = e.target.parentElement.querySelector('output'); if(o) o.textContent = Math.round(au.sfxv*100) + '%'; clipMixKey = ''; }, SIG);
$('sfxv').addEventListener('change', () => ensureMix(), SIG);
function applyVo(){   // (the name stays: everything that changes the sound calls it)
  if(kind === 'talk' || !baseBuf) return;
  const shots = edit.filter(e => csVoiced(e) && sources[e.src] && sources[e.src].pcm);
  const lyVoiced = layers.filter(L => L.vol > 0 && lmedia[L.m] && lmedia[L.m].pcm);
  const speech = ttsClips.filter(c => c.pcm);
  const fxEv = sfxEvents(), musShots = edit.some(e => e.cs && e.cs.mus !== undefined && e.cs.mus !== 1);
  const offs = (au.moff || []).filter(r => r[1] > r[0]);
  const plain = !vo && !shots.length && !speech.length && !lyVoiced.length && au.mvol === 1 && !au.mfin && !musicOut() && !fxEv.length && !musShots && !offs.length;
  if(plain){ buf = baseBuf; normGain = baseNorm; return; }
  const B = baseBuf, sr = B.sampleRate, N = B.length, v = voPcm() || new Float32Array(0), vr = vo ? vo.sr : sr;
  // voice loudness: its speaking parts at about -14 dBFS
  let s2 = 0, n = 0; for(let i=0;i<v.length;i+=4){ const x = v[i]; if(Math.abs(x) > 0.01){ s2 += x*x; n++; } }
  const gv = 0.2/Math.max(0.003, Math.sqrt(s2/Math.max(1, n)));
  const mix = getCtx().createBuffer(2, N, sr), dn = Math.exp(-1/(0.08*sr)), up = Math.exp(-1/(0.4*sr));
  // the music's volume with its fade in / out
  const fi = Math.round(au.mfin*sr), fo = Math.round(musicOut()*sr), mv = (i) => au.mvol * (fi && i < fi ? i/fi : 1) * (fo && i > N - fo ? Math.max(0, (N - i)/fo) : 1);
  // the shots' own sound (mono), placed where each shot plays, at its speed; silent while a shot is frozen
  const cs = new Float32Array(N);
  for(const e of shots){ const P = sources[e.src].pcm, c = csOf(e), a = Math.round(e.start*sr), b = Math.min(N, Math.round(e.end*sr)), L = e.end - e.start;
    // the shot's loudness: about -16 dBFS at volume 100%, short fades at its cuts
    let q2 = 0, qn = 0; const i0 = Math.round(e.in*P.sr), i1 = Math.min(P.x.length, i0 + Math.round(L*P.sr*2)); for(let k=i0;k<i1;k+=8){ q2 += P.x[k]*P.x[k]; qn++; }
    const norm = Math.min(6, 0.16/Math.max(0.002, Math.sqrt(q2/Math.max(1, qn)))), ramp = Math.round(0.012*sr);
    const vk = !!(c.kx && c.kx.some(k => 'vol' in k)); let gain = (vk ? csOf(e, 0).vol : c.vol)*norm;   // volume keyframes: read every 256 samples
    const seg = new Float32Array(Math.max(0, b - a));
    for(let i=a;i<b;i++){ const l = (i - a)/sr; if(vk && !((i - a) & 255)) gain = csOf(e, l).vol*norm; if(rateAt(e, l) <= 0) continue;
      const k = Math.floor(srcPos(e, l)*P.sr); if(k < 0 || k >= P.x.length) continue;
      const edge = Math.min(1, (i - a)/ramp, (b - i)/ramp) * csFade(c, l, L);
      seg[i - a] = P.x[k]*gain*edge; }
    const ps0 = c.pitch ? pitchShift(seg, sr, Math.pow(2, c.pitch/12)) : seg, ps = c.enh ? voiceFx(ps0, sr, 'enhance') : ps0;   // the shot's own pitch (semitones), its voice enhanced
    for(let i=0;i<ps.length;i++) cs[a + i] += ps[i]; }
  for(const L of lyVoiced){ const P = lmedia[L.m].pcm, a = Math.round(L.t0*sr), b = Math.min(N, Math.round(L.t1*sr)), ramp = Math.round(0.02*sr);
    let q2 = 0, qn = 0; for(let k=0;k<P.x.length;k+=16){ q2 += P.x[k]*P.x[k]; qn++; } const g = L.vol*Math.min(6, 0.16/Math.max(0.002, Math.sqrt(q2/Math.max(1, qn))));
    for(let i=a;i<b;i++){ const k = Math.floor((L.in + (i - a)/sr)*P.sr); if(k >= P.x.length) break; cs[i] += P.x[k]*g*Math.min(1, (i - a)/ramp, (b - i)/ramp); } }
  // text to speech: each at its time, at the voiceover's loudness (resampled with a straight line between samples)
  for(const c of speech){ const P = ttsPcm(c), a = Math.round(c.at*sr), r = c.sr/sr; let q2 = 0, qn = 0;
    for(let k=0;k<P.length;k+=4){ if(Math.abs(P[k]) > 0.01){ q2 += P[k]*P[k]; qn++; } } const g = 0.2/Math.max(0.003, Math.sqrt(q2/Math.max(1, qn)));
    for(let i=a;i<N;i++){ const t = (i - a)*r, k = Math.floor(t); if(k + 1 >= P.length) break; cs[i] += (P[k] + (P[k+1] - P[k])*(t - k))*g; } }
  // sound effects: on top of everything (not ducked); the music under a shot: each shot's own music volume, eased
  const fxa = new Float32Array(N);
  for(const ev of fxEv){ const y = sfxSynth(ev.kind, sr), a = Math.round((ev.kind === 'riser' ? ev.at - y.length/sr : ev.at)*sr); for(let i=0;i<y.length;i++){ const j = a + i; if(j >= 0 && j < N) fxa[j] += y[i]*au.sfxv; } }
  let mg = null;
  if(musShots || offs.length){ mg = new Float32Array(N); const k = Math.exp(-1/((offs.length ? 0.02 : 0.12)*sr)); let g = 1;   // a part taken out: a quick 20 ms fade
    let tg = 1; for(let i=0;i<N;i++){ if(!(i & 255)){ const t = i/sr, e = edit[segAt(t)]; tg = offs.some(r => t >= r[0] && t < r[1]) ? 0 : e && e.cs && e.cs.mus !== undefined ? e.cs.mus : 1; } g = tg + (g - tg)*k; mg[i] = g; } }
  let env = 1, lv = 0;
  for(let c=0;c<2;c++){ const src = B.getChannelData(Math.min(c, B.numberOfChannels-1)), d = mix.getChannelData(c); env = 1; lv = 0;
    for(let i=0;i<N;i++){
      const j = Math.floor(i*vr/sr), x = (v[j] || 0)*gv;
      lv = Math.max(Math.abs(x) + Math.abs(cs[i])*0.6, lv*0.9995);           // a follower of the voice (and the shots' sound)
      const target = lv > 0.04 ? 0.22 : 0.75; env = target < env ? target + (env - target)*dn : target + (env - target)*up;
      d[i] = src[i]*baseNorm*mv(i)*(mg ? mg[i] : 1)*env + x + cs[i] + fxa[i];
    } }
  buf = mix; normGain = 1;
}
/* ---- voice changer (on the phone): deep, chipmunk, robot, radio, echo ---- */
// pitch without changing the length: two crossfaded read heads sliding through a short delay line
function pitchShift(x, sr, ratio){
  const W = Math.round(0.05*sr), y = new Float32Array(x.length); let ph = 0; const step = (1 - ratio)/W;
  for(let i=0;i<x.length;i++){
    ph += step; ph -= Math.floor(ph);
    const d1 = ph*W, d2 = ((ph + 0.5) % 1)*W, g1 = 1 - Math.abs(2*ph - 1), g2 = 1 - g1;
    const r = (d) => { const p = i - d, k = Math.floor(p), f = p - k; return k < 0 ? 0 : (x[k] || 0)*(1 - f) + (x[k+1] || 0)*f; };
    y[i] = r(d1)*g1 + r(d2)*g2;
  }
  return y;
}
function voiceFx(x, sr, fx){
  if(fx === 'deep') return pitchShift(x, sr, 0.74);
  if(fx === 'chipmunk') return pitchShift(x, sr, 1.55);
  const y = new Float32Array(x.length);
  if(fx === 'robot'){ const p = pitchShift(x, sr, 0.92); for(let i=0;i<x.length;i++) y[i] = p[i]*(0.55 + 0.45*Math.sin(2*Math.PI*55*i/sr))*1.4; return y; }
  if(fx === 'radio'){ // telephone band (300-3400 Hz) and a little crunch
    let lp = 0, hp = 0, px = 0; const a1 = Math.exp(-2*Math.PI*3400/sr), a2 = Math.exp(-2*Math.PI*300/sr);
    for(let i=0;i<x.length;i++){ lp = (1 - a1)*x[i] + a1*lp; hp = a2*(hp + lp - px); px = lp; y[i] = Math.tanh(hp*3)*0.6; } return y; }
  if(fx === 'enhance'){ // voice enhance (as CapCut's): rumble out (high-pass 90 Hz), the voice's presence (2-5 kHz) up, gently levelled, peaks at -1 dB
    let hp = 0, px = 0, lo = 0, lo2 = 0, env = 0; const ah = Math.exp(-2*Math.PI*90/sr), aL = Math.exp(-2*Math.PI*5000/sr), aH = Math.exp(-2*Math.PI*2000/sr), att = Math.exp(-1/(0.005*sr)), rel = Math.exp(-1/(0.12*sr));
    for(let i=0;i<x.length;i++){ hp = ah*(hp + x[i] - px); px = x[i]; lo = (1 - aL)*hp + aL*lo; lo2 = (1 - aH)*hp + aH*lo2;
      const v = hp + 0.45*(lo - lo2), a = Math.abs(v); env = a > env ? att*env + (1 - att)*a : rel*env + (1 - rel)*a;
      y[i] = v*(env > 0.12 ? Math.pow(0.12/env, 0.5) : 1); }
    let pk = 0; for(let i=0;i<y.length;i++) pk = Math.max(pk, Math.abs(y[i])); if(pk > 0){ const g = Math.min(4, 0.89/pk); for(let i=0;i<y.length;i++) y[i] *= g; } return y; }
  if(fx === 'echo'){ const d = Math.round(0.24*sr); for(let i=0;i<x.length;i++) y[i] = x[i] + (i >= d ? y[i-d]*0.42 : 0); return y; }
  return x;
}

/* ---- AI touch-ups: after the edit is made, the AI uses the same clip tools a person would ----
 * - a clip that would lose most of its picture to the crop (a landscape clip in a Reel) and has no face to follow is
 *   fitted whole on a blurred copy of itself
 * - a dark shot gets brighter (a very bright one a little darker)
 * - a shot where someone speaks keeps its own sound under the music (the music steps back)
 * - one strong hit or drop, past the opening, plays backwards
 * - the last shot fades out with the music
 * What the AI set is listed in cs.auto; anything the creator changes is theirs and stays. Off: au.ai = false. ---- */
// the AI's shot settings, each a known field of the clip tools in its range (the server checked them too)
const AI_CS = c => { const o = {}, n = (k, a, b) => { const v = Number(c[k]); if(Number.isFinite(v) && v) o[k] = Math.min(b, Math.max(a, v)); };
  if([90,180,270].includes(c.rot)) o.rot = c.rot; for(const k of ['fh','fv','fit','enh']) if(c[k] === true) o[k] = true;
  if(o.fit){ if(c.bg === 'blur' || c.bg === 'color' || CANVAS_PATS.includes(c.bg)) o.bg = c.bg; if(/^#[0-9a-f]{6}$/i.test(c.bgc || '')) o.bgc = c.bgc; n('bd', 0, 1); if(/^#[0-9a-f]{6}$/i.test(c.bdc || '')) o.bdc = c.bdc; }
  n('stab', 0, 1); n('smooth', 0, 1); n('bri', -1, 1); n('con', -1, 1); n('sat', -1, 1); n('warm', -1, 1); n('hi', -1, 1); n('sh', -1, 1); n('hue', -1, 1); n('sharp', 0, 1); n('vig', 0, 1); n('beauty', 0, 1); n('fin', 0, 1.5); n('fout', 0, 1.5);
  // reverse, zoom, the clip's sound, and the mask / green screen / curves / HSL objects (the server checked their fields)
  if(c.rev === true) o.rev = true; n('zoom', 1, 3); n('pitch', -12, 12); for(const k of ['vol','mus']) if(Number.isFinite(Number(c[k])) && c[k] !== undefined) o[k] = Math.min(2, Math.max(0, Number(c[k])));
  for(const k of ['mk','ck','cv','hsl','kx']) if(c[k] && typeof c[k] === 'object') o[k] = JSON.parse(JSON.stringify(c[k]));
  return o; };
// the shot's picture as the phone knows it (the ranking AI's frames, the faces, the scan's light): told to the director,
// and its look for the shot fitted to it (Shared/video-engine lookFit.ts)
function shotPic(s, a, b, st){ return pictureOf(aiOn && s.ai ? s.ai.frames : null, s.faces, a, b, st ? st.b : undefined, out.height/out.width); }
function shotPicWords(s, a, b, st){ const w = pictureWords(shotPic(s, a, b, st)); return Object.keys(w).length ? w : {}; }
function dirLookFit(e, look){
  if(!look.mk && !look.ck && !look.cv && !look.hsl && !(look.bri < 0)) return look;
  const s = sources[e.src]; if(!s) return look;
  const need = e.sp.pos(e.end - e.start)*e.scaleR, st = s.samples && s.samples.length ? windowStats(s, e.in, e.in + need) : null;
  return fitLook(look, shotPic(s, e.in, e.in + need, st)).look;
}
function csAutoSet(e, patch){
  e.cs = e.cs || {}; const auto = e.cs.auto || [];
  for(const k in patch){ if(k in e.cs && !auto.includes(k)) continue; e.cs[k] = patch[k]; if(!auto.includes(k)) auto.push(k); }
  if(auto.length) e.cs.auto = auto; if(!Object.keys(e.cs).length) e.cs = undefined;
}
function csAutoClear(e){ if(!e.cs || !e.cs.auto) return; for(const k of e.cs.auto) delete e.cs[k]; delete e.cs.auto; if(!Object.keys(e.cs).length) e.cs = undefined; }
/* a slowed shot glides (Smooth slow-mo, as an editor turns it on in CapCut) whenever its clip has fewer real pictures than
 * the Reel shows: 30 fps footage at half speed showed every picture twice, 60 fps at a quarter four times, and the shot
 * stepped (24 iPhone clips, 43% of the Reel's frames repeated, 2026-12-01). Not a choice of the AI tools: every Reel, AI
 * tools on or off. A shot whose clip fills it (60 fps at half speed under a 30 fps Reel) is left as it is: blending real
 * pictures only ghosts them. A freeze (speed 0) stays a freeze. Smooth set by hand (on or off) is the person's. */
const clipFps = s => s.edFile ? (s.edFps || 30) : (s.facts && s.facts.fps || 30);
function blendNeeded(e, fps, outFps){ const len = e.end - e.start;
  for(let k = 0; k < 24; k++){ const r = rateAt(e, (k + 0.5)/24*len); if(r > 0 && r*fps < outFps*0.9) return true; } return false; }
// the create flow's "Smooth slow motion" switch (on unless turned off, kept on this device): off, slowed shots keep their
// real pictures (no automatic blending; smooth set by hand on a shot stays)
let smoothAuto = (() => { try { return localStorage.getItem('shubix.smoothSlow') !== '0'; } catch { return true; } })();
function setSmoothAuto(on){ smoothAuto = !!on; try { localStorage.setItem('shubix.smoothSlow', on ? '1' : '0'); } catch {} if(edit && edit.length){ smoothSlowShots(); try { redrawFrame(); } catch {} } }
function smoothShot(e, outFps){ const s = sources[e.src]; if(!s) return;
  if(e.cs && e.cs.auto && e.cs.auto.includes('smooth')){ delete e.cs.smooth; e.cs.auto = e.cs.auto.filter(k => k !== 'smooth'); if(!e.cs.auto.length) delete e.cs.auto; if(!Object.keys(e.cs).length) e.cs = undefined; }
  if(!smoothAuto) return;
  if(!e.black && !(e.cs && e.cs.rev) && blendNeeded(e, clipFps(s), outFps)) csAutoSet(e, { smooth: 1 }); }
// every shot again (the Reel made, a speed changed, the export's frame rate chosen)
function smoothSlowShots(){ const outFps = Math.max(30, xq.fps || 30); edit.forEach(e => smoothShot(e, outFps)); }
function speechShare(s, a, b){ const S = s.speech; if(!S) return 0; const i0 = Math.max(0, Math.floor(a/S.hop)), i1 = Math.min(S.p.length, Math.ceil(b/S.hop)); let n = 0; for(let i=i0;i<i1;i++) if(S.p[i] > 0.5) n++; return i1 > i0 ? n/(i1 - i0) : 0; }
function autoTools(){
  if(kind === 'talk' || !edit.length) return;
  edit.forEach(csAutoClear);
  smoothSlowShots();
  if(!au.ai){ if(au.clip === 'all') edit.forEach(e => csAutoSet(e, { vol: 0.7 })); clipMixKey = ''; return; }
  const W = out.width, H = out.height;
  edit.forEach((e) => {
    const s = sources[e.src]; if(!s || !s.w) return;
    const keep = Math.min(W/s.w, H/s.h)/Math.max(W/s.w, H/s.h);   // the share of the picture a filled frame keeps
    if(keep < 0.5 && !(e.face > 0.3)) csAutoSet(e, { fit: true, bg: 'blur' });
    const need = e.sp.pos(e.end - e.start)*e.scaleR, st = s.samples && s.samples.length ? windowStats(s, e.in, e.in + need) : null;
    if(st && st.b < 0.3) csAutoSet(e, { bri: +Math.min(0.4, (0.42 - st.b)*1.4).toFixed(2), con: 0.08 });
    else if(st && st.b > 0.82) csAutoSet(e, { bri: -0.12 });
    // the clips' own sound, as chosen (a shot's own volume set by hand always stays)
    if(au.clip === 'all') csAutoSet(e, { vol: 0.7 });
    // (and the song lowered under the voices: board 28's "Lower under voices")
    else if(au.clip === 'voices' && speechShare(s, e.in, e.in + need) > 0.4) csAutoSet(e, { vol: 0.9, mus: 0.35 });
  });
  // the AI director's own look for a shot (mirror, black and white, a framed photo, a fade...), like a person's clip tools
  // fitted to the shot's picture first (lookFit.ts): a mask round the subject, a key only on a green screen, gentle curves
  edit.forEach((e, i) => { const d = dirSlotOf(i); if(d && d.cs) csAutoSet(e, dirLookFit(e, AI_CS(d.cs))); });
  const cand = edit.map((e, i) => ({ e, i })).filter(({ e, i }) => i > 2 && e.start > 3 && (e.type === 'drop' || e.type === 'hit') && e.end - e.start >= 0.5 && e.end - e.start <= 1.6
    && (e.mot || 0) > 0.45 && e.sp.label === '1×' && e.efx !== 'snap' && !(e.cs && 'rev' in e.cs));
  if(cand.length) csAutoSet(cand[Math.floor(cand.length/2)].e, { rev: true });
  const last = edit[edit.length - 1]; csAutoSet(last, { fout: +Math.min(0.6, (last.end - last.start)*0.5).toFixed(2) });
  clipMixKey = ''; renderEDL(true); if(!playing) redrawFrame();
}
// where people speak in each clip (Silero VAD on the phone): only for "Keep voices only" (the one place it is used,
// autoTools). With the clips' sound muted (the default) or all kept, neither the speech model (1.3 MB) is downloaded nor
// every clip's sound decoded (slow and heavy on an iPhone); choosing "Keep voices only" reads it then.
let speechBusy = false;
async function speechScan(){
  if(speechBusy || !speechProbs || kind === 'talk' || !au.ai || au.clip !== 'voices') return; speechBusy = true; let found = false;
  try{ for(const s of sources){ if(s.speech !== undefined || s.removed) continue;
      const P = await clipPcm(sources.indexOf(s)); if(!P){ s.speech = null; continue; }
      try{ const p = await speechProbs(P.x, P.sr); s.speech = { p, hop: 512/16000 }; found = found || p.some(x => x > 0.5); }catch(e){ s.speech = null; } }
  } finally { speechBusy = false; }
  if(found && edit.length) autoTools();
}

/* =============== STORY -> REEL (on the phone) ===============
 * A written story becomes a narrated Reel: each sentence is spoken by an AI voice (the server's: the whole story in one request, charged once), the
 * narration is the Reel's voiceover (the song, if any, plays quietly under it), each sentence is a scene cut from the
 * creator's clips or photos (a soft zoom or drift on each shot, a dissolve between scenes), and the captions are the
 * story's own words timed to the speech (Text & shapes: an animated card per scene instead, cards.ts, no captions). ---- */
let story = null;   // { scenes: [{ a, b, text }], dur }
const storySentences = (t) => (t.replace(/\s+/g, ' ').match(/[^.!?।]+[.!?।]*/g) || []).map(s => s.trim()).filter(s => s.length > 1);
async function storyVoice(text, voice, onP, speakAll){
  const ss = storySentences(text); if(!ss.length) throw new Error('Write a few sentences first.');
  const parts = []; let sr = 22050;
  // Story Maker: the whole story spoken in one request, charged once (lib/tts/client.ts speakStory); else sentence by sentence
  if(speakAll){ onP && onP(0.1); for(const r of await speakAll(ss)){ parts.push(r.pcm); sr = r.sr; } onP && onP(1); }
  else {
    if(!tts) throw new Error('Text to speech is not available here.');
    for(let k=0;k<ss.length;k++){ const r = await tts.speak(ss[k], voice, (p) => onP && onP((k + (p.stage === 'speak' ? p.p : p.p*0.5))/ss.length, p.stage)); parts.push(r.pcm); sr = r.sr; }
  }
  // the speech of each sentence without its silent ends, then a short pause; a breath before the first and after the last
  const trim = (x) => { let a = 0, b = x.length; while(a < b && Math.abs(x[a]) < 0.01) a++; while(b > a && Math.abs(x[b-1]) < 0.01) b--; return x.subarray(Math.max(0, a - Math.round(0.03*sr)), Math.min(x.length, b + Math.round(0.05*sr))); };
  const lead = Math.round(0.35*sr), gap = Math.round(0.32*sr), tail = Math.round(0.8*sr), cut = parts.map(trim);
  const N = lead + cut.reduce((q, x) => q + x.length, 0) + gap*(cut.length - 1) + tail, pcm = new Float32Array(N), scenes = [], words = [];
  let o = lead;
  cut.forEach((x, k) => { pcm.set(x, o); const a = o/sr, b = (o + x.length)/sr; scenes.push({ a, b, text: ss[k] });
    // each word's time: its share of the sentence's letters (the voice speaks at an even pace)
    const ws = ss[k].split(/\s+/).filter(Boolean), L = ws.reduce((q, w) => q + w.length + 1, 0); let c = 0;
    for(const w of ws){ const s0 = a + (b - a)*c/L; c += w.length + 1; words.push({ text: w, start: s0, end: a + (b - a)*c/L }); }
    o += x.length + gap; });
  return { pcm, sr, scenes, words, dur: N/sr };
}
// a quiet track the length of the story, for a Reel without a song (the edit needs a sound to follow)
function silentWav(sec, name = 'Story.wav'){
  const sr = 22050, n = Math.ceil(sec*sr), b = new ArrayBuffer(44 + n*2), v = new DataView(b), s = (o, t) => { for(let i=0;i<t.length;i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, 'RIFF'); v.setUint32(4, 36 + n*2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr*2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n*2, true);
  return new File([b], name, { type: 'audio/wav', lastModified: Date.now() });
}
// the edit of a story: the scenes cover the whole Reel, each in shots of about 3 s, clips taken in turn
function storyEdit(){
  if(!story || !sources.length || !buf || kind === 'talk') return false;
  const D = buf.duration, n = sources.length, list = [], sc = story.scenes;
  const at = (j) => j ? (sc[j-1].b + sc[j].a)/2 : 0;
  sc.forEach((s, j) => { const a = at(j), b = j < sc.length - 1 ? at(j + 1) : D;
    // Text & shapes: one shot per scene, the card played from where its group of sentences starts (no move: the words stay still to read)
    if(story.cards){ const g = Math.floor(j / (story.per || 1)), first = g*(story.per || 1);
      list.push({ start: a, end: b, type: 'hit', fx: 'Story', tr: j === first ? (j ? 'dissolve' : 'fadein') : 'hard', efx: 'none', sp: 'normal', src: Math.min(n - 1, g), in: a - at(first), scaleR: 1, cx: 0.5, cy: 0.5, face: 0, fs: 0 }); return; }
    const parts = Math.max(1, Math.round((b - a)/3.2));
    for(let k=0;k<parts;k++) list.push({ start: a + (b - a)*k/parts, end: a + (b - a)*(k + 1)/parts, type: k ? 'cut' : 'hit', fx: 'Story', tr: k ? 'hard' : j ? 'dissolve' : 'fadein',
      efx: (j + k) % 2 ? 'pan-soft' : 'punch-soft', sp: 'normal', src: story.per ? Math.min(n - 1, Math.floor(j / story.per)) : (j + k) % n, in: 0, scaleR: 1, cx: 0.5, cy: 0.45, face: 0, fs: 0 }); });
  if(!restoreEdit(list)) return false;
  if(!story.cards) edit.forEach((e, i) => { if(!repick(i, false, e.src)) repick(i, false); });
  assignPlayers(); edit.forEach(e => { e.cam = null; e.kf = keyframesFor(e); camAt(e, 0); }); renderEDL(); autoTools();
  $('s3').classList.remove('locked'); $('s3').classList.add('done'); ['play','remix','export','cover'].forEach(id => $(id).disabled = false);
  captureLoop(); editGen++; return true;
}
// Manual edit (the + sheet's second way, 2026-12-13): the creator's clips whole, in the order picked, each with its own
// sound; no song, no cuts on the beat, no opening text. They cut, add music and texts in the editor themselves.
const MANUAL_MAX = 180;   // the Reel's longest (as the length setting's)
const MANUAL_SOUND = 'No song.wav';
function manualEdit(){
  if(!manual || !sources.length || !buf || kind === 'talk') return false;
  const list = []; let t = 0;
  const most = Math.min(MANUAL_MAX, buf.duration);   // (a song shorter than the clips: the Reel is as long as the song)
  sources.forEach((s, i) => { if(s.removed || !(s.dur > 0.1) || t >= most - 0.1) return;
    const len = Math.min(s.dur, most - t);
    list.push({ start: t, end: t + len, type: list.length ? 'cut' : 'hit', fx: 'Manual', tr: 'hard', efx: 'none', sp: 'normal', src: i, in: 0, scaleR: 1, cx: 0.5, cy: 0.5, face: 0, fs: 0 });
    t += len; });
  if(!list.length || !restoreEdit(list)) return false;
  assignPlayers(); edit.forEach(e => { e.cam = null; e.kf = keyframesFor(e); camAt(e, 0); }); renderEDL();
  $('s3').classList.remove('locked'); $('s3').classList.add('done'); ['play','remix','export','cover'].forEach(id => $(id).disabled = false);
  captureLoop(); editGen++; return true;
}
async function manualRun(clipFiles){
  manual = true; story = null; setKind('music');
  addVideos(clipFiles); await addQueue; root.dispatchEvent(new CustomEvent('open-progress', { detail: { step: 'edit' } }));
  const total = Math.min(MANUAL_MAX, sources.reduce((a, s) => a + (s.removed ? 0 : s.dur || 0), 0));
  if(!(total > 0.1)){ manual = false; throw new Error('These clips could not be read. Try other clips.'); }
  au = { ...au, clip: 'all', mvol: 1 }; auUI();
  { const b = $('look').querySelector('[data-l="natural"]'); if(b) b.click(); }   // the clips' own colours, nearly as shot (not Vivid)
  await loadMusic(silentWav(total, MANUAL_SOUND));
  if(!edit.length || edit[0].fx !== 'Manual') makeEdit();
  return edit.length;
}
// the whole story: voice, sound, clips, captions (Story -> Reel drives it and shows the progress)
// opts.speakAll: the whole story's speech in one request; opts.cards(scenes, onP): Text & shapes, the cards made once the
// voice's timing is known (each as long as its scenes), returned as the clips
async function storyRun(text, voice, songFile, clipFiles, onStage, per, opts = {}){
  onStage && onStage('voice', 0);
  const S = await storyVoice(text, voice, (p, stage) => onStage && onStage('voice', p, stage), opts.speakAll);
  if(opts.cards){ onStage && onStage('cards', 0); clipFiles = await opts.cards(S.scenes, S.dur, (p) => onStage && onStage('cards', p)); }
  story = { scenes: S.scenes, dur: S.dur, per: per || 0, cards: !!opts.cards }; // per: Shubix's pictures (or cards) in order, each covering that many sentences
  vo = { raw: S.pcm, sr: S.sr, key: 'story' + Date.now().toString(36), clean: null };
  Object.defineProperty(vo, 'pcm', { configurable: true, get(){ return this.raw; } });
  capCache.set('vo|' + vo.key + '|0.00|' + $('caplang').value, { from: 0, words: S.words });
  setKind('music'); onStage && onStage('song', 0);
  if(songFile){ await loadMusic(songFile); setLen(Math.max(5, Math.min(180, Math.ceil(S.dur)))); au = { ...au, mvol: Math.min(au.mvol, 0.6) }; }
  else await loadMusic(silentWav(S.dur));
  onStage && onStage('clips', 0); addVideos(clipFiles); await addQueue;
  if(!edit.length || !story) makeEdit();
  // the captions are the story's words; Text & shapes has its words on the cards (the captions stay one tap away)
  if(!opts.cards){ $('caps').checked = true; capsOn = true; $('caprow').hidden = false; await loadCaptions(); }
  afterVo();
}
// No song (Music Reel: "No song? Use my clips' own sound"): clips where people talk make a talking Reel (their voice leads, pauses cut); otherwise the
// loudest clip's own sound becomes the song. 'none': no clip has any sound.
async function autoSound(){
  let talkShare = 0, loud = -1, loudV = 0;
  for(let i=0;i<sources.length;i++){ const P = await clipPcm(i); if(!P) continue;
    let q = 0, n = 0; for(let k=0;k<P.x.length;k+=32){ q += P.x[k]*P.x[k]; n++; } const r = Math.sqrt(q/Math.max(1, n)); if(r > loudV){ loudV = r; loud = i; }
    if(speechProbs){ try{ const p = await speechProbs(P.x, P.sr); sources[i].speech = { p, hop: 512/16000 }; talkShare = Math.max(talkShare, p.filter(x => x > 0.5).length/Math.max(1, p.length)); }catch(e){} } }
  if(talkShare >= 0.3){ setKind('talk'); return 'talk'; }
  if(loud >= 0 && loudV > 0.003){ await extractAudio(loud); return 'extract'; }
  return 'none';
}
// Extract audio: a clip's own sound becomes the Reel's song (its beats lead the cuts, as with any song)
async function extractAudio(si){
  const s = sources[si]; if(!s || !s.file) return;
  const P = await clipPcm(si); if(!P){ notify('That clip has no sound to use.', 'err'); return; }
  const f = new File([s.file], s.name.replace(/\.[^.]+$/, '') + ' (sound).' + (s.name.split('.').pop() || 'mp4'), { type: s.file.type, lastModified: s.file.lastModified });
  notify('Using the sound of ' + s.name.replace(/\.[^.]+$/, '') + ' as the song…'); await loadMusic(f);
}
function auUI(){
  const set = (id, v, t) => { const el = $(id); if(el){ el.value = v; const o = el.parentElement.querySelector('output'); if(o) o.textContent = t; } };
  set('mvol', au.mvol, Math.round(au.mvol*100) + '%'); set('mfin', au.mfin, au.mfin.toFixed(1) + ' s'); set('mfout', au.mfout, au.mfout.toFixed(1) + ' s');
  [...$('vfx').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.f === au.vfx))); $('aitouch').checked = au.ai !== false;
  const ex = $('xclip'); if(ex){ const k = ex.value; ex.innerHTML = '<option value="">Use a clip\'s sound as the song…</option>' + sources.map((s, i) => `<option value="${i}">${s.name.replace(/[<&"]/g, '')}</option>`).join(''); ex.value = k && sources[+k] ? '' : ''; }
}
const auSet = (patch) => { au = { ...au, ...patch, ...(Object.prototype.hasOwnProperty.call(patch, 'mfout') ? { mfoutManual: true } : {}) }; auUI(); applyVo(); if(!playing) redrawFrame(); };
for(const [id, k] of [['mvol','mvol'], ['mfin','mfin'], ['mfout','mfout']]) $(id).addEventListener('input', e => auSet({ [k]: +e.target.value }), SIG);
$('aitouch').addEventListener('change', e => { au = { ...au, ai: e.target.checked }; autoTools(); if(au.ai) speechScan(); applyVo(); clipMixKey = ''; }, SIG);
$('vfx').addEventListener('click', e => { const b = e.target.closest('button'); if(!b) return; if(!vo) notify('Record a voiceover first; the voice changer works on it.'); auSet({ vfx: b.dataset.f }); }, SIG);
$('xclip').addEventListener('focus', auUI, SIG);
$('xclip').addEventListener('change', e => { const v = e.target.value; e.target.value = ''; if(v !== '') extractAudio(+v); }, SIG);
async function recordVoiceover(){
  if(voRec){ voRec.stop(); return; }
  if(!edit.length || kind === 'talk') return;
  const c = getCtx(); await c.resume();
  let stream;
  try{ stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
  catch(err){ voStat('The microphone is not available (' + (err && err.name || err) + '). Allow it for this site and try again.'); return; }
  try{ voWorkletReady ??= c.audioWorklet.addModule(URL.createObjectURL(new Blob([VO_WORKLET], { type: 'text/javascript' }))); await voWorkletReady; }
  catch(err){ voWorkletReady = null; stream.getTracks().forEach(t => t.stop()); voStat('Recording is not supported in this browser.'); return; }
  // record over the song alone (no older voice), softer
  const hadVo = vo; vo = null; applyVo(); const keepNorm = normGain; normGain = keepNorm*0.45;
  const mic = c.createMediaStreamSource(stream), node = new AudioWorkletNode(c, 'vo-rec'), sink = c.createGain(); sink.gain.value = 0;
  mic.connect(node); node.connect(sink); sink.connect(c.destination);
  const blocks = []; node.port.onmessage = e => blocks.push(e.data);
  let done; const finished = new Promise(r => done = r);
  voRec = { stop: () => { if(playing){ pos = curTime(); stopAll(); } done(); } };
  setLabel('vorec', 'Stop recording'); voStat('Recording… speak now (headphones keep the song out of your voice)');
  pos = 0; await startPlayback(0);
  const t0 = startedAt, lat = (c.outputLatency || c.baseLatency || 0) + 0.015;
  node.port.postMessage({ on: true });
  onEnd = () => { onEnd = null; done(); };
  await finished;
  node.port.postMessage({ on: false }); await new Promise(r => setTimeout(r, 120));
  mic.disconnect(); node.disconnect(); sink.disconnect(); stream.getTracks().forEach(t => t.stop());
  normGain = keepNorm; voRec = null; setLabel('vorec', 'Record voiceover');
  const sr = c.sampleRate, L = Math.round(buf.duration*sr), pcm = new Float32Array(L); let got = 0;
  for(const b of blocks){ const at = Math.round((b.t - t0 - lat)*sr); for(let i=0;i<b.d.length;i++){ const k = at + i; if(k >= 0 && k < L){ pcm[k] = b.d[i]; got++; } } }
  if(got < sr*0.5){ vo = hadVo; applyVo(); voStat('Nothing was recorded.'); return; }
  vo = { raw: pcm, sr, key: Date.now().toString(36) }; await cleanVo();
  applyVo(); afterVo();
}
async function cleanVo(){
  if(!vo) return; try{ vo.clean = await denoise(vo.raw, vo.sr); }catch(e){ vo.clean = null; }
  Object.defineProperty(vo, 'pcm', { configurable: true, get(){ return denoiseOn && this.clean ? this.clean : this.raw; } });
}
function afterVo(){
  voStat(vo ? 'Voiceover ✓ ' + fmt(vo.pcm.length/vo.sr).replace(/\.\d+$/, '') + ' · the song steps back while you speak' : '');
  $('vodel').hidden = !vo; capAll = null; capWords = null; capLines = null; if(capsOn) loadCaptions(); redraw();
}
$('vorec').addEventListener('click', () => { if(!recording) recordVoiceover(); }, SIG);
$('vodel').addEventListener('click', () => { if(voRec) return; vo = null; applyVo(); afterVo(); }, SIG);

/* ---- templates: one tap sets a Reel up for its kind ----
 * Each template chooses the kind (music edit / talking), the edit's pace, the look, the length of the song, captions,
 * the background, and places its texts on the edit when there is one: steps at the thirds of a tutorial, BEFORE / AFTER
 * at the halves, the price and a follow card on a product, a greeting on a festival Reel. Everything stays editable. */
// the templates are data (lib/studio-templates.ts; the administrator's list from /api/templates, today's ones)
const TPL_KEY = 'brs-templates';
function tplOf(t){
  const e = t.edit || {}, xs = Array.isArray(e.texts) && e.texts.length ? e.texts : null;
  return { kind: t.kind === 'photo' ? 'music' : t.kind, photo: t.kind === 'photo', name: t.name, look: e.look || 'natural', mode: e.mode, style: e.style, bg: e.bg, hook: e.hook, caps: !!e.caps, len: t.len,
    pace: e.pace || 'natural', music: e.music ?? 0.05,
    texts: xs ? L => xs.map(x => ({ text: x.text, style: x.style, color: x.color, anim: x.anim, y: x.y, size: x.size, all: !!x.all, ...(x.all ? {} : { at: [edgeAt(x.from, L, 0), edgeAt(x.to, L, L)] }) })) : undefined };
}
let TEMPLATES = {};
function tplSet(list){
  TEMPLATES = Object.fromEntries(list.map(t => [t.id, tplOf(t)]));
  const box = $('tpl'); if(!box) return;
  box.replaceChildren(...list.map(t => { const b = document.createElement('button'); b.type = 'button'; b.dataset.t = t.id; b.dataset.kind = t.kind; b.textContent = t.name; b.setAttribute('aria-pressed', String(t.id === tplName)); return b; }));
}
(() => { let c = null; try{ c = JSON.parse(localStorage.getItem(TPL_KEY) || 'null'); }catch(e){} tplSet(liveTemplates(c && Array.isArray(c.templates) ? c.templates : DEFAULT_TEMPLATES)); })();
const tplReady = fetch('/api/templates').then(r => r.ok ? r.json() : null).then(r => {
  if(!r || !Array.isArray(r.templates)) return; tplSet(r.templates);
  try{ localStorage.setItem(TPL_KEY, JSON.stringify({ at: Date.now(), templates: r.templates })); }catch(e){}
}).catch(() => {});
let tplWaiting = null, tplGen = 0, tplNeed = false;
function placeTemplateTexts(t){
  const L = reelLen(); if(!t.texts || !L) return;
  overlays = overlays.filter(o => !o.tpl);   // texts of an earlier template go
  for(const x of t.texts(L)){ const ov = addOverlay({ ...x, all: !!x.all }); ov.tpl = true; if(x.at){ ov.t0 = Math.max(0, x.at[0]); ov.t1 = Math.min(L, x.at[1]); ov.all = false; } }
  ovSel = -1; renderOvList(); redraw();
}
function useTemplate(name){
  const t = TEMPLATES[name]; if(!t || recording) return;
  tplName = name;
  [...$('tpl').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.t === name)));
  setKind(t.kind);
  if(t.look) press('look', 'l', t.look);
  if(t.style) press('tstyle', 't', t.style);
  if(t.mode) press('mode', 'm', t.mode);
  if(t.kind === 'talk'){ press('tpace', 'p', t.pace); press('tmusic', 'v', String(t.music)); }
  if(t.bg) press('bgmode', 'b', t.bg);
  if(t.hook !== undefined){ hookText = t.hook; $('hook').value = t.hook; }
  if(t.caps && !capsOn && !$('capwrap').hidden){ $('caps').checked = true; capsOn = true; $('caprow').hidden = false; loadCaptions(); }
  const gen0 = editGen, kind0 = kind;
  if(t.kind === 'music' && t.len !== undefined && song) setLen(t.len); else if(t.kind === 'music' && t.len !== undefined){ sec.len = t.len; sec.auto = true; }
  tplWaiting = t; tplGen = gen0; tplNeed = sources.length > 0 && (editGen === gen0 ? (t.len !== undefined && !!song) || kind0 !== kind || kind === 'talk' : false);
  $('tplhelp').textContent = edit.length ? '' : 'Now add ' + (t.kind === 'talk' ? 'your talking clips' : t.photo ? 'a song and your photos' : 'a song and your clips') + ': the template is applied to the edit.';
  tplApplySoon();
  styleForTemplate(name);   // its kind's learned style, unseen (above)
}
// the texts go on once the edit has its final length (after the song part and the clips are in)
function tplApplySoon(){
  clearTimeout(tplApplySoon.h);
  tplApplySoon.h = setTimeout(() => { if(!tplWaiting) return; if(!edit.length || pending || (tplNeed && editGen === tplGen) || (kind === 'talk' && /Finding/.test($('s3st').textContent))){ tplApplySoon(); return; }
    placeTemplateTexts(tplWaiting); tplWaiting = null; $('tplhelp').textContent = ''; }, 600);
}
$('tpl').addEventListener('click', e => { const b = e.target.closest('button'); if(b) useTemplate(b.dataset.t); }, SIG);
$('postcapt').addEventListener('input', () => { capEdited = true; $('postcapst').textContent = ''; }, SIG);
$('postcopy').addEventListener('click', () => copyCaption($('postcapt').value.trim()), SIG);

/* =============== SAVED REELS ===============
 * Every Reel is kept on this phone (IndexedDB, which every browser has; nothing is uploaded): its song and clips (each
 * file once, shared between Reels), the settings, the exact edit (every shot's moment, transition, effect, speed), the
 * texts, the part of the song and the captions already transcribed. It is saved a few seconds after anything changes;
 * "Your Reels" opens one again exactly as it was (the page reloads into it). */
const PDB = 'brs-projects';
// the Reel's name: "Shubix 1", "Shubix 2"… for a new one (the next number among this phone's drafts), changed by
// tapping it in the editor's head; it names the draft, the Reel in My Reels and the exported video file
let reelTitle = '';
const fileTitle = () => (reelTitle || 'Reel').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Reel';
async function nextUntitled(){
  let n = 0;
  try{ const all = await idb('meta', 'readonly', st => st.getAll()); for(const m of all || []){ const x = /^Shubix (\d+)$/.exec(m && m.name || ''); if(x) n = Math.max(n, +x[1]); } }catch(e){}
  return 'Shubix ' + (n + 1);
}
function setReelTitle(t){
  const v = String(t || '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if(!v || v === reelTitle) return false;
  reelTitle = v; const el = $('tbname'); if(el) el.textContent = v; return true;
}
let proj = null, lastSig = '', restoring = false, capKeyNow = '';
window.__shubixReelId = () => proj ? proj.id : '';   // this Reel's log (lib/reelLog.ts, Admin → Logs)
// a new Reel in Create has its own id from the start: it is a draft in My Reels from its first song or clip, kept as it
// changes (the address stays the Create steps' until Generate opens the editor)
const projNewId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
if(location.pathname.startsWith('/create') && location.pathname !== '/create/edit' && !new URLSearchParams(location.search).get('p')) proj = { id: projNewId(), created: Date.now() };
// a saved Reel, opened: its edit is kept as it was saved (no new plan, no rebuild when the clips' check or the beats
// finish) until the creator asks for a change that needs one (Change Reel, a style, the chat, clips, the song or its part)
let keepSaved = false;
function remakeOk(){ if(!restoring) keepSaved = false; }
const fileFp = f => f ? [f.name, f.size, f.lastModified].join('|') : '';
let voF = null; const voFile = () => (voF && voF.name === 'voiceover-' + vo.key + '.f32') ? voF : (voF = new File([vo.raw], 'voiceover-' + vo.key + '.f32', { type: 'application/octet-stream', lastModified: parseInt(vo.key, 36) || 1 }));
function pdb(){ return new Promise((res, rej) => { const r = indexedDB.open(PDB, 2);
  r.onupgradeneeded = () => { const d = r.result; if(!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'id' }); if(!d.objectStoreNames.contains('files')) d.createObjectStore('files');
    if(!d.objectStoreNames.contains('songs')) d.createObjectStore('songs', { keyPath: 'fp' }); };
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function idb(store, mode, fn){ return pdb().then(d => new Promise((res, rej) => { const t = d.transaction(store, mode), req = fn(t.objectStore(store));
  t.oncomplete = () => { d.close(); res(req && 'result' in req ? req.result : undefined); }; t.onerror = () => { d.close(); rej(t.error); }; t.onabort = () => { d.close(); rej(t.error || new Error('storage full')); }; })); }
function editOf(){
  return kind === 'talk' ? [] : edit.map(e => ({ start: e.start, end: e.end, type: e.type, fx: e.fx, tr: e.tr, efx: e.efx, sp: speedKey(e.sp), src: e.src, in: e.in, scaleR: e.scaleR, cx: e.cx, cy: e.cy, face: e.face, fs: e.fs, uk: e.uk && e.uk.length ? e.uk : undefined, acc: e.acc && e.acc.length ? e.acc : undefined, ak: e.ak && e.ak.length ? e.ak : undefined, cs: e.cs ? JSON.parse(JSON.stringify(e.cs)) : undefined, flick: e.flick || undefined, trd: e.trd ?? undefined, trRev: e.trRev || undefined, black: e.black || undefined, lock: e.lock || undefined }));
}
function stateOf(){
  return { kind, song: song && song.file ? { fp: fileFp(song.file), name: song.name } : null, sec: { len: sec.len, auto: sec.auto, start: sec.start, fit: fitOn() },
    clips: sources.map(s => ({ fp: fileFp(s.file), name: s.name, ...(keepable(s.file) ? {} : { big: true }) })),
    settings: { au, tts: ttsClips.map(c => ({ id: c.id, text: c.text, voice: c.voice, at: c.at })), dub: dubLang ? { lang: dubLang, voice: dubVoice } : null, trTo, trOnly, tr: trTo ? [...trCache].filter(([k]) => k.startsWith(trTo + '|')).slice(0, 200) : [], denoise: denoiseOn, mode: mode === 'copy' ? 'auto' : mode, look: look === 'copy' ? 'vivid' : look, aspect, textStyle, hookText, capsOn, caplang: $('caplang').value, capAi, capPlan, capPlanKey, talkPace, talkMusic, bgMode, bgColor, marks: userMarks.slice(0, 200), sfx: sfxList.map(x => ({ at: x.at, kind: x.kind })), capColor: ACCENT, seed, bg: bgFile ? fileFp(bgFile) : '', seq: seqOn, title: reelTitle, chat: chatMsgs.slice(-CHAT_KEEP), vers: chatVers, rv: rvSaved(), manual: manual || undefined, reelId, aiOk: !!reelId && aiReel === reelId, free: !!reelId && aiReel === 'no:' + reelId || undefined, chatUsed },
    overlays: overlays.map(o => { const c = { ...o }; delete c.box; return c; }),
    lmedia: lmedia.map(M => FILLS.includes(M.kind) ? { fill: M.kind, name: M.name } : ({ fp: fileFp(M.file), name: M.name })), layers: lyOf(),
    edit: editOf(),
    // made = the editor was reached (Free edit or Shubix AI chosen): the draft edit made while reading the clips is saved too,
    // but a Reel never made opens in its steps again, where Make Reel asks (it opened in the editor, nothing asked)
    // the editor reached once (this Reel): stays so when the person goes back to its clips (a Reel saved from its clips
    // reopened there: "Keep old Reel" opened the clips, not the Reel, QA 2026-11-28)
    made: !!(proj && (proj.made = proj.made || (root.classList.contains('made') && !root.classList.contains('fopen')))),
    kfs: kind === 'talk' && edit.some(e => e.uk && e.uk.length) ? edit.map(e => e.uk && e.uk.length ? e.uk : null) : undefined,
    caps: capAll && capKeyNow ? { key: capKeyNow, all: capAll } : null, vo: vo ? { key: vo.key, sr: vo.sr, fp: fileFp(voFile()) } : null,
    ai: aiSaved() };
}
// what Shubix AI already decided for this Reel (its pace, its plan): saved with it, so opening it again never asks again
// (with what it saw in each clip: the browser's own copy, brs-ai:, may be gone, and the clips were then sent to it again)
function aiSaved(){
  try{ return JSON.parse(JSON.stringify({ pace: [...paceCache].slice(-6), song: [...songPace].slice(-4),
    dir: [...dirCache].slice(-6).map(([k, v]) => [k, { key: v.key, slots: v.slots, story: v.story || '' }]),
    clips: sources.filter(s => s.ai && !s.removed).map(s => [fpOf(s), s.ai]),
    // the Reel itself, as the server knows it: its id (its Shubix AI paid once, its free Ask Shubix changes counted on it),
    // the person's choice for it and whether Shubix AI planned it. Without them a reopened Reel was a new Reel to the
    // server: its first Ask Shubix message counted as making it (free, and its free changes started again), QA 2026-11-29
    reel: reelId ? { id: reelId, yes: aiReel === reelId ? 1 : aiReel === 'no:' + reelId ? -1 : 0, planned: dirPlannedReel === reelId, used: chatUsed } : null })); }
  catch(e){ return null; }
}
// (its own name: as a second aiRestore it replaced the clips' one above, so no clip's labels ever came back and every
// opened draft had Shubix AI look at its clips again)
function aiRestoreSaved(a, made){
  if(!a) return;
  // the same Reel again (its id always: what it paid stays paid); its Shubix AI choice and plan only when it reached the
  // editor: a Reel left before it asks Free edit / Shubix AI again at Make Reel (the person's rule, 2026-11-28)
  const R = a.reel;
  if(R && typeof R.id === 'string' && /^[A-Za-z0-9_-]{4,40}$/.test(R.id)){
    reelId = R.id; chatUsed = Math.max(0, +R.used || 0);
    if(made){ if(R.yes === 1) aiReel = reelId; else if(R.yes === -1){ aiReel = 'no:' + reelId; gateNo = reelId; } if(R.planned) dirPlannedReel = reelId; }
  }
  for(const [k, v] of a.clips || []) if(v && Array.isArray(v.frames)) aiCache.set(k, v);
  for(const [k, v] of a.pace || []) paceCache.set(k, v);
  for(const [k, v] of a.song || []) songPace.set(k, v);
  for(const [k, v] of a.dir || []) dirCache.set(k, v);
}
async function putFile(f){ if(!keepable(f)) return; const k = 'f:' + fileFp(f); if(await idb('files', 'readonly', s => s.getKey(k)) === undefined) await idb('files', 'readwrite', s => s.put(f, k)); }
function thumbOf(){ if(!edit.length) return ''; const c = document.createElement('canvas'), H = 240, W = Math.round(H*out.width/out.height); c.width = W; c.height = H; c.getContext('2d').drawImage(out, 0, 0, W, H); try{ return c.toDataURL('image/jpeg', 0.7); }catch(e){ return ''; } }
let saving = false;
async function saveProject(st, sig){
  if(saving) return; saving = true;
  try{
    life({ saving: 1 });   // the stage stays what the studio is doing (a save every few seconds would hide it)
    if(!proj){ proj = { id: projNewId(), created: Date.now() }; try{ navigator.storage && navigator.storage.persist && navigator.storage.persist(); }catch(e){} }
    if(song && song.file) await putFile(song.file);
    for(const s of sources) if(s.file) await putFile(s.file);
    if(bgFile) await putFile(bgFile);
    for(const M of lmedia) if(M.file) await putFile(M.file);
    if(vo) await putFile(voFile());
    if(!reelTitle){ reelTitle = await nextUntitled(); st = { ...st, settings: { ...st.settings, title: reelTitle } }; sig = JSON.stringify(st); }
    const name = reelTitle;
    await idb('meta', 'readwrite', s => s.put({ id: proj.id, created: proj.created, updated: Date.now(), name, kind, dur: buf ? buf.duration : 0, shots: edit.length, thumb: thumbOf(), state: st }));
    life({ saving: 0, proj: proj.id });
    // a made Reel has its own address (/editor?p=…): a reload, a shared link or Back to it opens this Reel, not a new one
    // (only once the editor is open: still in the Create steps the address stays /create/music?step=…; flow.ts sets it on Generate)
    if(!IN_APP && edit.length && root.classList.contains('made') && !root.classList.contains('fopen') && new URLSearchParams(location.search).get('p') !== proj.id) history.replaceState(history.state, '', '/editor?p=' + proj.id);
    // still in the Create steps: a reload of this tab offers this Reel back (resumeOffer)
    if(location.pathname.startsWith('/create')){ try{ sessionStorage.setItem('brs-resume:' + location.pathname, proj.id); }catch(e){} }
    lastSig = sig; $('psaved').textContent = 'Saved on this phone ✓ ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }catch(err){ console.warn('project not saved:', err); $('psaved').textContent = 'Not saved'; notify('Could not save this Reel on your phone. It may be low on space.', 'err'); }
  finally{ saving = false; if(lifeNote.saving) life({ saving: 0 }); }
}
async function saveNow(){
  while(saving) await new Promise(resolve => setTimeout(resolve, 40));
  const st = stateOf(), sig = JSON.stringify(st);
  if(sig !== lastSig) await saveProject(st, sig);
  while(saving) await new Promise(resolve => setTimeout(resolve, 40));
  return proj ? proj.id : '';
}
setInterval(() => {
  if(restoring || recording || exporting || pending || aiDoneSig && inputSig() !== aiDoneSig || (!song && !sources.length) || typeof indexedDB === 'undefined') return;
  // an iPhone: copying big clip files into the phone's storage is not done while the preview plays (memory)
  if(IOS && (playing || starting)) return;
  const st = stateOf(), sig = JSON.stringify(st); if(sig !== lastSig) saveProject(st, sig);
}, 3000);
// the sound mix (the clips' own sound, effects, voice, music volume) made while nobody touches the editor: made at Play it
// held the page 0.2 s on a laptop and 1-2 s on a phone just as the Reel started (2026-11-12). Play then finds it ready.
let touchedAt = 0;
['pointerdown', 'keydown', 'wheel'].forEach(t => addEventListener(t, () => { touchedAt = Date.now(); }, { ...SIG, passive: true, capture: true }));
{ const t = setInterval(() => {
  if(playing || starting || recording || exporting || exportBusy || pending || aiBusy || document.hidden || !edit.length || Date.now() - touchedAt < 1500) return;
  ensureMix().catch(() => {});
}, 2000); ac.signal.addEventListener('abort', () => clearInterval(t)); }
// leaving or reloading while Shubix is still working, or before the last change is kept: the browser asks first
window.addEventListener('beforeunload', e => {
  // the person chose to leave (Keep old Reel, Discard Reel, Continue editing): nothing to warn about, and no crash note
  // left behind (it said "Your phone ran short of memory" over the Reel opened by Continue editing, 2026-11-28)
  if(leavingOk){ try{ sessionStorage.removeItem(LIFE_KEY); }catch(err){} return; }
  if(pending || exporting || recording){ e.preventDefault(); e.returnValue = ''; return; }
  if((song || sources.length) && !restoring){ try{ const sig = JSON.stringify(stateOf()); if(sig !== lastSig){ e.preventDefault(); e.returnValue = ''; return; } }catch(err){} }
  // left normally (nothing to ask): the crash note goes now. pagehide did not always come (Chrome, a new address typed
  // in the editor), so the next page said "Your phone ran short of memory" on a computer (2026-11-28). A page the phone
  // kills gets no beforeunload, so a real crash still leaves the note; the next step's life() writes it again if one stays.
  try{ sessionStorage.removeItem(LIFE_KEY); }catch(err){}
});
// back from Pricing with the browser's Back, the page kept in its memory: loaded again, from the saved Reel's address
window.addEventListener('pageshow', e => { if(e.persisted && root.dataset.leaving) location.reload(); });
// the page was reloaded in the middle of the Create steps: the Reel so far is a draft on this phone; offer it back
async function resumeOffer(){
  let id = ''; try{ id = sessionStorage.getItem('brs-resume:' + location.pathname) || ''; }catch(e){}
  const qs = new URLSearchParams(location.search);
  // a video just handed over from Vlog / Talking video is a new Reel: the old draft is not offered over it (it stopped the
  // Reel being made by itself, 2026-11-27)
  if(qs.get('from') === 'clips'){ try{ sessionStorage.removeItem('brs-resume:' + location.pathname); }catch(e){} return; }
  if(!id || qs.get('p')) return;
  const p = await idb('meta', 'readonly', st => st.get(id)).catch(() => null); if(!p) return;
  // a new Reel already begun on this page (its song or clips added while this was looked up): not asked over it
  // (begun = a song or clips in it: a new page always has a new id of its own, and comparing ids hid this offer always)
  if(song || sources.length) return;
  // what is waiting, in plain words: its name, its clips and length, when it was saved
  const n = (p.state && Array.isArray(p.state.clips)) ? p.state.clips.length : 0, mins = Math.max(0, Math.round((Date.now() - (p.updated || Date.now()))/60000));
  const ago = mins < 1 ? 'just now' : mins < 60 ? mins + ' min ago' : mins < 1440 ? Math.round(mins/60) + ' h ago' : new Date(p.updated).toLocaleDateString([], { day: 'numeric', month: 'short' });
  const v = await askCredits({ title: 'Pick up where you left off?', text: '“' + (p.name || 'Your Reel') + '” is saved on this device with its song, clips and edits.',
    list: [n ? n + (n === 1 ? ' clip' : ' clips') + (p.dur ? ' · ' + fmt(p.dur).replace(/\.\d+$/, '') : '') : '', 'Saved ' + ago].filter(Boolean), bal: null, ok: 'Continue editing', no: 'Start a new Reel', skip: () => !!(song || sources.length) || root.classList.contains('made') });
  if(v === undefined) return;   // a new Reel was begun meanwhile: not asked (and the old one is still in My Reels)
  // Continue: where it was left: the editor for a made Reel, its steps (the clips) for one not made yet
  const made = !!(p.state && Array.isArray(p.state.edit) && p.state.edit.length && p.state.made !== false);
  if(v === true){ leavingOk = true; location.assign(made ? '/editor?p=' + encodeURIComponent(id) : location.pathname + '?p=' + encodeURIComponent(id) + '&step=clips'); }
  else try{ sessionStorage.removeItem('brs-resume:' + location.pathname); }catch(e){}
}
const press = (seg, attr, val) => { const b = $(seg).querySelector(`[data-${attr}="${val}"]`); if(b && b.getAttribute('aria-pressed') !== 'true') b.click(); };
async function openProject(id){
  // "Opening your Reel…" over the page until the edit is back (flow.ts shows it from the first paint); its line follows say()
  restoring = true; root.classList.add('opening'); const say = t => { $('psaved').textContent = t; $('openstep').textContent = t.replace(/…$/, ''); };
  // the Opening your Reel page (components/beat/OpeningScreen.tsx) follows these: the step, the Reel's name, clips, length
  const prog = (step, more) => root.dispatchEvent(new CustomEvent('open-progress', { detail: { step, ...more } }));
  let expectedClips = 0, savedMade = true, backOut = false;
  try{
    const p = await idb('meta', 'readonly', s => s.get(id)); if(!p){ say('That Reel is no longer on this phone.'); root.classList.add('openfail'); return; }
    const st = p.state; expectedClips = (st.clips || []).length; savedMade = st.made !== false; const getF = async (fp, name) => { const b = fp ? await idb('files', 'readonly', s => s.get('f:' + fp)) : null; return b ? new File([b], name || b.name || 'file', { type: b.type, lastModified: +fp.split('|').pop() || Date.now() }) : null; };
    say('Opening "' + p.name + '"…'); prog('find', { name: p.name || '', n: expectedClips, dur: p.dur || 0 }); proj = { id: p.id, created: p.created, made: savedMade && !!(st.edit && st.edit.length) };
    reelTitle = (st.settings && st.settings.title) || p.name || '';
    const S = st.settings || {};
    keepSaved = st.kind !== 'talk' && !!(st.edit && st.edit.length);   // no plan / rebuild while it opens: its own edit comes back
    talkKfs = st.kind === 'talk' && st.kfs ? st.kfs : null;
    if(st.kind === 'talk') setKind('talk');
    press('aspect', 'a', S.aspect); press('look', 'l', S.look); press('tstyle', 't', S.textStyle); if(S.mode && S.mode !== 'auto') press('mode', 'm', S.mode);
    press('tpace', 'p', S.talkPace); press('tmusic', 'v', String(S.talkMusic));
    if(S.au) au = { ...AU0, ...S.au }; auUI();
    if(S.tts && S.tts.length){ ttsClips = S.tts.map(c => ({ ...c })); ttsSeq = ttsClips.reduce((q, c) => Math.max(q, c.id), 0); ttsList(); }
    if(S.dub && S.dub.lang){ dubLang = S.dub.lang; dubVoice = S.dub.voice || ''; $('dublang').value = dubLang; if(dubVoice && tts) $('dubvoice').value = dubVoice; }   // (the voices may come later: toolsAgain)   // made again once the talk is built (buildTalk)
    hookText = S.hookText || ''; $('hook').value = hookText; seed = S.seed || 1; chatRestore(S.chat); rvRestore(S.rv); manual = !!S.manual; chatVers = Array.isArray(S.vers) ? S.vers.filter(v => v && v.snap && Array.isArray(v.snap.ed)).slice(-VERS_MAX) : []; versOpen = false; reviewDone(); if(typeof S.reelId === 'string' && S.reelId){ reelId = S.reelId; if(S.aiOk) aiReel = reelId; if(S.free){ aiReel = 'no:' + reelId; root.dataset.how = 'free'; }   /* (a Free edit says so again when opened: QA 2026-12-14) */ chatUsed = Number(S.chatUsed) || 0; } if(S.denoise === false){ denoiseOn = false; $('dn1').checked = false; $('dn2').checked = false; }
    if(S.caplang !== undefined) $('caplang').value = S.caplang;
    capAi = S.capAi !== false; $('capai').checked = capAi; capPlan = S.capPlan && Array.isArray(S.capPlan.lines) ? S.capPlan : null; capPlanKey = S.capPlanKey || '';
    if(S.trTo){ for(const [k, v] of S.tr || []) trCache.set(k, v); trTo = S.trTo; trOnly = !!S.trOnly; $('captr').value = trTo; $('tronly').checked = trOnly; $('trwrap').hidden = false; }
    if(st.caps && st.caps.key) capCache.set(st.caps.key, st.caps.all);
    if(st.vo && st.vo.fp){ const vf = await getF(st.vo.fp, 'voiceover-' + st.vo.key + '.f32'); if(vf){ vo = { raw: new Float32Array(await vf.arrayBuffer()), sr: st.vo.sr, key: st.vo.key }; await cleanVo(); } }
    if(S.bg){ const bf = await getF(S.bg, 'background'); if(bf){ bgFile = bf; const im = new Image(); im.onload = () => { bgImg = im; redrawFrame(); }; im.src = URL.createObjectURL(bf); } }
    if(S.capColor) ACCENT = S.capColor;
    if(S.seq === false) setSeq(false, false);
    if(Array.isArray(S.marks)) userMarks = S.marks.filter(Number.isFinite);
    if(Array.isArray(S.sfx)){ sfxList = S.sfx.filter(x => SFX_NAMES[x.kind] && Number.isFinite(x.at)).map(x => ({ ...x, id: ++sfxSeq })); sfxUI(); }
    bgColor = S.bgColor || bgColor; if(S.bgMode && S.bgMode !== 'none') press('bgmode', 'b', S.bgMode);
    overlays = (st.overlays || []).map(o => ({ ...o })); ovSeq = overlays.reduce((q, o) => Math.max(q, o.id || 0), 0); renderOvList();
    if(st.sec){ sec.len = st.sec.len; sec.auto = st.sec.auto; sec.start = st.sec.start;
      /* the length's Auto as it was made: a 15 s Reel opened again came back 27 s, as long as its clips (QA 2026-12-14) */
      if(typeof st.sec.fit === 'boolean'){ $('fitclips').checked = st.sec.fit; lenLock(); }
      [...$('slen').children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.l === (!sec.len ? '0' : [15,30,60].includes(sec.len) ? String(sec.len) : 'c'))));
      if(sec.len && ![15,30,60].includes(sec.len)){ $('slenc').value = sec.len; $('slencw').hidden = false; } $('sauto').hidden = !sec.len; $('lenhint').hidden = !sec.len; $('mwave').classList.toggle('drag', !!sec.len); }
    aiRestoreSaved(st.ai, savedMade && !!(st.edit && st.edit.length));
    const slots = []; for(const [i, c] of (st.clips || []).entries()){ prog('find', { i: i + 1, n: expectedClips }); slots.push(await getF(c.fp, c.name)); }
    // clips no longer on this phone: the page asks (Add them again: they go back in their places; Open without them;
    // Back to My Reels). With no page to ask (the phone app's engine): opened without them
    const gone = slots.filter(f => !f).length;
    if(gone && slots.length > gone){
      const ans = await new Promise(res => { const ev = new CustomEvent('open-ask', { cancelable: true, detail: { n: gone, res } }); root.dispatchEvent(ev); if(!ev.defaultPrevented) res(null); });
      if(ans === 'back'){ backOut = leavingOk = true; location.assign('/reels'); return; }
      if(Array.isArray(ans)){ let k = 0; slots.forEach((f, i) => { if(!f && k < ans.length) slots[i] = ans[k++]; }); }
    }
    const clips = slots.filter(Boolean);
    prog('song');
    const sf = st.song ? await getF(st.song.fp, st.song.name) : null;
    if(sf){ let cs = null; try{ cs = await idb('songs', 'readonly', s => s.get(st.song.fp)); }catch(e){} await loadMusic(sf, cs && cs.r ? { r: cs.r, aiDone: cs.aiDone, parts: cs.v === songAnaVer() ? cs.parts : null } : null); }
    prog('clips');
    if(clips.length){ addVideos(clips, true); await addQueue; }
    prog('edit');
    if(st.kind !== 'talk' && st.edit && st.edit.length && clips.length === (st.clips || []).length && restoreEdit(st.edit)){ keepSaved = true;
      // the editor opens on it, as after making a Reel (the step, Play / Change Reel / Export)
      $('s3').classList.remove('locked'); $('s3').classList.add('done'); $('s3st').textContent = edit.length + ' shots · ' + fmt(buf ? buf.duration : 0);
      ['play','remix','export','cover'].forEach(id => $(id).disabled = false); }
    else if(keepSaved){ keepSaved = false; if(buf && sources.length) makeEdit(); }   // the saved edit does not fit (a clip is missing): a new one
    if(st.layers && st.layers.length){ const ms = []; for(const c of st.lmedia || []){ if(c.fill){ ms.push(fillMedia(c.fill)); continue; } const f = await getF(c.fp, c.name); try{ ms.push(f ? await addLayerMedia(f) : null); }catch(e){ ms.push(null); } }
      lmedia = ms.filter(Boolean); const idx = ms.map((m, i) => m ? ms.slice(0, i).filter(Boolean).length : -1);
      layers = st.layers.filter(L => idx[L.m] >= 0).map(L => ({ ...L, m: idx[L.m] })); lySeq = layers.reduce((q, L) => Math.max(q, L.id), 0); lyUI(); }
    if(S.capsOn && !capsOn){ $('caps').checked = true; capsOn = true; $('caprow').hidden = false; loadCaptions(); }
    if(vo) afterVo();
    redrawFrame();
    const missing = (st.clips || []).length - clips.length + (st.song && !sf ? 1 : 0);
    const unreadable = (st.clips || []).length - sources.length;
    // opened as it was left (board BS-Phone 10): the message; a Reel not made yet: on its steps, where it was left
    if(!missing && !unreadable) notify(edit.length && savedMade ? 'Opened "' + p.name + '" · saved on this device' : 'Picked up where you left off', 'ok');
    say(missing ? missing + ' file(s) of this Reel are no longer on this phone' + ((st.clips || []).some(c => c.big) ? ' (clips over 1.5 GB are not kept with drafts: add them again)' : '') : unreadable ? unreadable + ' clip(s) could not be read on this device' : 'Opened "' + p.name + '" · saved on this phone');
  }catch(err){ console.warn('project not opened:', err); say('This Reel could not be opened.'); notify('This Reel could not be opened.', 'err'); }
  // (decided = made: a draft never made asks again on Make Reel, Free edit or Shubix AI)
  finally{ if(keepSaved && edit.length && savedMade) aiDoneSig = inputSig(); lastSig = JSON.stringify(stateOf()); restoring = false; root.classList.remove('opening');
    // nothing to show (gone, or its files are not on this phone): say so, not a blank page
    if(backOut){ /* on its way to My Reels */ }
    else if(!edit.length && !sources.length && expectedClips){ root.classList.add('openfail'); $('openh').textContent = 'This Reel could not be opened'; }
    // a Reel left in the Create steps (a song, no clips yet; or its clips, never made: Pricing was opened from Make Reel to buy
    // credits): not an empty editor, but its steps again, where it was left. Make Reel there asks Shubix AI or the Free edit
    // again, with the credits now on the account (a draft opened from Home or My Reels is /editor?p=…)
    else if((!edit.length || !savedMade) && (!sources.length || kind !== 'talk') && proj && /^\/(editor|create\/edit)$/.test(location.pathname)){
      const slug = { talk: 'talking', photo: 'photo', copy: 'copy' }[kind] || 'music';
      location.replace('/create/' + slug + '?p=' + encodeURIComponent(proj.id) + '&step=' + (song ? 'clips' : 'choose'));
    } }
}
function restoreEdit(list){
  if(!list.every(x => sources[x.src])) return false;
  stopAll(); const uc = sources.map(() => 0);
  edit = list.map(x => { const e = { ...x, el: sources[x.src].els[(uc[x.src]++) % 3], dirWhy: '', why: '' }; e.sp = speedFor(x.sp, e); e.kf = keyframesFor(e); e.beatsIn = beats.filter(b => b > e.start + 0.12 && b < e.end - 0.05).map(b => b - e.start); return e; });
  plan = edit.map(e => ({ start: e.start, end: e.end, type: e.type, fx: e.fx, sp: e.sp, tr: e.tr, efx: e.efx, acc: e.acc, ak: e.ak, ref: e.ref, flick: e.flick, trd: e.trd, trRev: e.trRev, black: e.black }));
  setCanvas(); edit.forEach(e => camAt(e, 0)); renderEDL(); drawMusic(); captureLoop(); editGen++;
  flickBuild();   // a saved flicker montage: its stills again
  return true;
}
{ const q = new URLSearchParams(location.search).get('p'); if(q && typeof indexedDB !== 'undefined') openProject(q); else { keptSweep(); if(new URLSearchParams(location.search).get('from') !== 'manual') resumeOffer(); } }

/* ---- My music: the songs used lately, on this phone, picked again in one tap ----
 * Each song is kept once (with the saved Reels' files) together with its finished analysis (beats, drops, AI check), so
 * picking it again is instant. Up to 12; the oldest go (their file too, unless a saved Reel uses it). */
const RECENT_MAX = 12;
// the analysis kept with a song is from this beat tracker (a hash of songAnalysis' own code): when song.ts changes, a song
// picked again is read again, not shown with the old beats (QA 2026-11-19: a song kept from before the 44.1 kHz fix still
// had a beat every 0.8 s, its beat is 0.33 s)
let anaVer = '';
const songAnaVer = () => { if(!anaVer){ const t = songAnalysis.toString(); let h = 2166136261; for(let i=0;i<t.length;i++){ h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); } anaVer = (h >>> 0).toString(36); } return anaVer; };
async function rememberSong(file, r, aiDone){
  if(typeof indexedDB === 'undefined' || !file) return;
  try{ await putFile(file); const fp = fileFp(file);
    await idb('songs', 'readwrite', s => s.put({ fp, name: file.name, type: file.type, dur: song ? song.buf.duration : 0, usedAt: Date.now(), r, aiDone: !!aiDone, v: songAnaVer(),
      parts: song && song.file === file ? song.partR || {} : {} }));
    const all = (await idb('songs', 'readonly', s => s.getAll()) || []).sort((a, b) => b.usedAt - a.usedAt);
    for(const old of all.slice(RECENT_MAX)) await forgetSong(old.fp, true);
    listRecent();
  }catch(e){ console.info('recent song not kept:', e && e.message); }
}
// the song's parts read so far (useSection), kept on its record: the last 4
async function keepSongParts(sg){
  if(typeof indexedDB === 'undefined' || !sg || !sg.file) return;
  try{ const fp = fileFp(sg.file), rec = await idb('songs', 'readonly', s => s.get(fp)); if(!rec) return;
    const keys = Object.keys(sg.partR || {}).slice(-4), parts = {}; for(const k of keys) parts[k] = sg.partR[k];
    sg.partR = parts; await idb('songs', 'readwrite', s => s.put({ ...rec, parts })); }catch(e){ console.info('song part not kept:', e && e.message); }
}
async function forgetSong(fp, quiet){
  await idb('songs', 'readwrite', s => s.delete(fp));
  const metas = await idb('meta', 'readonly', s => s.getAll()) || [];
  const used = metas.some(p => p.state && ((p.state.song && p.state.song.fp === fp) || (p.state.clips || []).some(c => c.fp === fp)));
  if(!used) await idb('files', 'readwrite', s => s.delete('f:' + fp));
  if(!quiet) listRecent();
}
// a recent song heard before it is chosen: its play button (one at a time; choosing a song, leaving or the list
// drawn again stops it)
let preview = null, previewFp = '', previewUrl = '', previewRaf = 0;
function stopPreview(){
  if(preview){ preview.pause(); preview.removeAttribute('src'); }
  cancelAnimationFrame(previewRaf); document.querySelectorAll('#rlist .rprog').forEach(x => { x.hidden = true; });
  if(previewUrl) URL.revokeObjectURL(previewUrl);
  preview = null; previewFp = ''; previewUrl = '';
  document.querySelectorAll('#rlist .rplay.on').forEach(b => { b.classList.remove('on'); b.innerHTML = PLAY_SVG; b.setAttribute('aria-label', 'Play ' + (b.dataset.name || 'song')); });
}
async function togglePreview(fp, btn){
  const again = previewFp === fp; stopPreview(); if(again) return;   // its own button again: pause
  const b = await idb('files', 'readonly', s => s.get('f:' + fp)).catch(() => null);
  if(!b){ await forgetSong(fp); return; }
  previewUrl = URL.createObjectURL(b); preview = new Audio(previewUrl); previewFp = fp;
  preview.onended = stopPreview;
  btn.classList.add('on'); btn.innerHTML = PAUSE_SVG; btn.setAttribute('aria-label', 'Pause ' + (btn.dataset.name || 'song'));
  // how far it is: a line under its row, which can be tapped or dragged along
  const line = btn.parentElement.querySelector('.rprog'), a = preview;
  const step = () => { if(preview !== a) return; line.firstElementChild.style.width = (a.duration > 0 ? Math.min(100, a.currentTime / a.duration * 100) : 0).toFixed(2) + '%'; previewRaf = requestAnimationFrame(step); };
  line.hidden = false; step();
  line.onpointerdown = line.onpointermove = e => { if(e.type === 'pointermove' && !e.buttons || preview !== a || !(a.duration > 0)) return; const r = line.getBoundingClientRect(); a.currentTime = Math.max(0, Math.min(0.999, (e.clientX - r.left) / r.width)) * a.duration; };
  try{ await preview.play(); }catch(e){ stopPreview(); }
}
ac.signal.addEventListener('abort', stopPreview);
async function listRecent(){
  let all = []; try{ all = (await idb('songs', 'readonly', s => s.getAll()) || []).sort((a, b) => b.usedAt - a.usedAt); }catch(e){ $('rwait').hidden = true; return; }
  stopPreview();
  const box = $('rlist'); box.innerHTML = '';
  for(const sg of all){
    const d = document.createElement('div'); d.className = 'rsong' + (song && song.file && fileFp(song.file) === sg.fp ? ' cur' : '');
    d.innerHTML = '<button class="rplay" type="button">' + PLAY_SVG + '</button><button class="rpick" type="button"><span class="rn"></span><span class="rd"></span></button><button class="rdel" type="button" aria-label="Remove from recent songs" title="Remove"><svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button><span class="rprog" hidden aria-hidden="true"><i></i></span>';
    d.querySelector('.rn').textContent = sg.name.replace(/\.[^.]+$/, ''); // the note is the card's picture (::before)
    d.querySelector('.rd').textContent = fmt(sg.dur || 0).replace(/\.\d+$/, '');
    const name = sg.name.replace(/\.[^.]+$/, ''), play = d.querySelector('.rplay');
    play.dataset.name = name; play.setAttribute('aria-label', 'Play ' + name); play.title = 'Listen';
    play.addEventListener('click', () => togglePreview(sg.fp, play));
    d.querySelector('.rpick').addEventListener('click', () => { stopPreview(); pickRecent(sg.fp); });
    d.querySelector('.rdel').addEventListener('click', () => forgetSong(sg.fp));
    box.appendChild(d);
  }
  // the last 3 (board Phone-1 screen 2: a short list, not every song ever used), the rest one tap away
  if(all.length > 3){ [...box.children].slice(3).forEach(x => { x.hidden = true; });
    const more = document.createElement('button'); more.type = 'button'; more.className = 'rmore'; more.textContent = 'All recent songs (' + all.length + ')';
    more.addEventListener('click', () => { [...box.children].forEach(x => { x.hidden = false; }); more.remove(); }); box.appendChild(more); }
  $('recent').hidden = !all.length; $('rwait').hidden = true;
  try{ localStorage.setItem('shubix-songs', String(all.length)); }catch(e){}   // (flow.ts: whether to say they are coming, next time)
}
async function pickRecent(fp){
  if(recording) return;
  const sg = await idb('songs', 'readonly', s => s.get(fp)), b = sg && await idb('files', 'readonly', s => s.get('f:' + fp));
  if(!sg || !b){ await forgetSong(fp); return; }
  const f = new File([b], sg.name, { type: sg.type || b.type, lastModified: +fp.split('|').pop() || Date.now() });
  loadMusic(f, sg.r && sg.v === songAnaVer() ? { r: sg.r, aiDone: sg.aiDone } : null);
}
listRecent();

const aiPrice = () => ({ on: !!aiOn && !aiLocked, cost: aiCostOf('reel'), chat: aiCostOf('small'), balance: aiBal(), low: !!aiOn && !aiLocked && (IN_APP || planNow !== 'free') && !!aiCostOf('reel') && aiBal() !== null && aiBal() < aiCostOf('reel') && lowAsked !== reelIdNow() });
root.__studio = {
  // a Talking Reel: what Shubix did to the talk (null for any other Reel)
  get talkDone(){ if(kind !== 'talk' || !talkStat) return null; const sel = $('caplang'), o = sel && sel.selectedOptions && sel.selectedOptions[0];
    return { ...talkStat, lines: capsOn && capLines ? capLines.length : 0, lang: o && o.value ? o.textContent.trim() : '' }; },
  // the chosen photo on top, for the editor's photo panel (board Desk-11): its size, opacity, fades, mask; a value set; a new
  // picture in its place (same time, place and size)
  lyNow: () => { const L = layers[lySel]; return L ? { s: L.s, op: L.op ?? 1, fin: L.fin || 0, fout: L.fout || 0, mask: L.mask || 'none' } : null; },
  lyPut: (k, v) => { if(!layers[lySel]) return; if(k === 's') layers[lySel].s = Math.max(0.05, Math.min(2, v)); else lySet(k, v); lyUI(); redrawFrame(); },
  lyReplace: async (f) => { const L = layers[lySel]; if(!L || !f) return; let M; try{ M = await addLayerMedia(f); }catch(err){ notify(String(err.message || err), 'err'); return; }
    lmedia.push(M); L.m = lmedia.length - 1; L.in = 0; lyUI(); await prepLayers(pos); redrawFrame(); },
  // split where the playhead is: a text, a photo (its second part goes on in its video), the song (into parts)
  ovSplit: (i) => { const o = overlays[i], at = pos || 0, D = buf ? buf.duration : 0; if(!o) return false;
    const a = o.all ? 0 : o.t0, b = o.all ? D : o.t1; if(at <= a + 0.1 || at >= b - 0.1){ notify('Move the playhead inside the text to split it.'); return false; }
    const A = { ...o, all: false, t0: a, t1: at }, B = { ...o, all: false, t0: at, t1: b }; delete A.box; delete B.box;
    overlays.splice(i, 1, A, B); ovSel = i + 1; renderOvList(); redrawFrame(); notify('Text split in two.'); return true; },
  layerSplit: (i) => { const L = layers[i], at = pos || 0; if(!L) return false;
    if(at <= L.t0 + 0.1 || at >= L.t1 - 0.1){ notify('Move the playhead inside the photo to split it.'); return false; }
    const B = { ...JSON.parse(JSON.stringify({ ...L, _box: undefined, fc: undefined })), id: ++lySeq, t0: at, in: (L.in || 0) + (at - L.t0) };
    L.t1 = at; layers.splice(i + 1, 0, B); lySel = i + 1; lyUI(); clipMixKey = ''; applyVo(); redrawFrame(); notify('Photo split in two.'); return true; },
  get songCuts(){ return [...(au.mcut || [])]; }, get songOff(){ return (au.moff || []).map(r => [...r]); },
  songSplit: () => { const at = +(pos || 0).toFixed(2), D = buf ? buf.duration : 0, c = au.mcut || [];
    if(!song || at < 0.2 || at > D - 0.2 || c.some(x => Math.abs(x - at) < 0.2)){ notify('Move the playhead to where the song should be split.'); return false; }
    const parts = [0, ...c, D], k = parts.findIndex((x, j) => j && at < x) - 1, off = (au.moff || []).some(r => Math.abs(r[0] - parts[k]) < 0.01);
    // a part taken out stays out on both sides of the new cut
    au = { ...au, mcut: [...c, at].sort((x, y) => x - y), moff: off ? [...(au.moff || []).filter(r => Math.abs(r[0] - parts[k]) >= 0.01), [parts[k], at], [at, parts[k + 1]]] : [...(au.moff || [])] };
    applyVo(); redrawFrame(); notify('Song split. Right-click a part to take it out.'); return true; },
  songPart: (k, out) => { const D = buf ? buf.duration : 0, parts = [0, ...(au.mcut || []), D]; if(k < 0 || k >= parts.length - 1) return false;
    const a = parts[k], b = parts[k + 1], rest = (au.moff || []).filter(r => Math.abs(r[0] - a) >= 0.01);
    au = { ...au, moff: out ? [...rest, [a, b]] : rest }; stopAll(); applyVo(); redrawFrame(); notify(out ? 'That part of the song is off.' : 'That part of the song is back.'); return true; },
  songJoin: () => { au = { ...au, mcut: [], moff: [] }; applyVo(); redrawFrame(); notify('The song is whole again.'); return true; },
  moveOff: (i) => { const e = edit[i]; if(!e || !e.ak || !e.ak.length || lockedSay(i)) return false; stopAll(); e.ak = []; e.cam = null; e.kf = keyframesFor(e); renderEDL(true); editGen++; redrawFrame(); notify('Camera move removed from shot ' + (i + 1) + '.'); return true; }, get layerSel(){ return lySel; }, layerTimes: () => { lyUI(); redrawFrame(); }, shotLock, get shotLocked(){ return !!(edit.length && edit[segAt(pos)] && edit[segAt(pos)].lock); }, get previewStats(){ return previewStats; }, aiPrice, askShort, askLow: () => aiGate(true), get songR(){ return song && song.r; }, get now(){ return playing ? Math.max(0, curTime()) : (pos || 0); }, get playing(){ return playing; }, get dur(){ return buf ? buf.duration : 0; }, get manual(){ return manual; }, get songName(){ return song && song.name && song.name !== MANUAL_SOUND ? song.name.replace(/\.[^.]+$/, '') : ''; }, get title(){ return reelTitle; }, get hook(){ return hookText; }, get capsOn(){ return capsOn; }, segAt, drawTimeline, state: () => stateOf(), get pos(){ return pos; }, get playing(){ return playing; }, kfSet, kfTarget: () => kfTarget(), kfSeek, uAt, emph: emphAt, get capLines(){ return capLines; }, get editGen(){ return editGen; }, get vo(){ return vo; }, get base(){ return { buf: baseBuf, norm: baseNorm }; }, get overlays(){ return overlays; }, setOverlays: setOverlaysFromNative, get bg(){ return { mode: bgMode, mask: !!bgMask, err: bgErr }; }, get faceHow(){ return sources.map(s => s.faceHow); }, seek: t => { pos = t; const i = segAt(t); return prepare(i, t).then(()=>drawFrame(t)); }, get talk(){ return talk; }, get audio(){ return buf; }, get kind(){ return kind; }, get section(){ return { start: secStart, asked: sec.start, len: buf ? buf.duration : 0, auto: sec.auto, whole: song ? song.buf.duration : 0, words: capWords }; }, get wakeLockHeld(){ return !!wakeLock; }, get layers(){ return layers; }, subjectPop, finishSet, brandSave, get brandLayers(){ return layers.filter(L => L.brand || L.finish).map(L => ({ kind: (lmedia[L.m] || {}).kind, role: L.role, finish: L.finish, t0: L.t0, t1: L.t1 })); }, loseGL: () => GL && GL.gl.getExtension('WEBGL_lose_context'), renderedLook, get capLines(){ return capLines; }, faceYOnScreen, get edit(){ return edit; }, setEdit: list => restoreEdit(list), get plan(){ return plan; }, sources, gl: !!GL, get beats(){ return beats; }, get beatAccents(){ return beatAccents; }, get drumHits(){ return drumHits; }, get parts(){ return songPartsRel; }, get mode(){ return mode; }, get recipe(){ return recipeNow().name; }, planNow: () => adaptPlan().map(x => +x.start.toFixed(2)), get beatInfo(){ return beatInfo; }, get ref(){ return refProfile; }, fingerprint: () => refProfile ? fingerprintOf(refProfile) : null, copyMatch, get grade(){ return GRADES[look]; },
  ...rvApi, get rv(){ return rvNow(); },
  useLibSong, snap: histSnap, unsnap: snapRestore, upsell, changeGate, keepOldReel, askNotDone, aiRetry,
  // Make Reel waits for Shubix's plan and nothing is running (flow.ts): its next step is tried again, then it is said (Retry / Close)
  // the preview has no picture yet where the playhead stands (a clip loading, back after time away): the editor says
  // "Preview loading…" and holds Play until it is there (owner, 2026-12-12). Worked out each time it is asked, so it
  // cannot stay on; still on after 2 s, that picture is asked for again.
  get pvLoading(){
    if(playing || exporting || recording || !edit.length) return false;
    const on = notReady(pos);
    if(on && Date.now() - (pvAsked || 0) > 2000){ pvAsked = Date.now(); const i = segAt(pos); prepare(i, pos).then(() => { if(!playing){ try{ drawFrame(pos); }catch(e){} } }).catch(() => {}); }
    return on;
  },
  // the Making screen waits for this before the editor opens (owner, 2026-12-12: "open the preview only once everything is
  // ready"): the smooth copies made behind, the clips' sound mix, and the first two shots' pictures decoded where they start.
  // At most `ms`: many heavy clips never hold Making for ever (the preview then keeps its last picture until one is ready).
  previewReady: async (ms = 30000) => {
    const work = (async () => {
      try{ await copiesReady(); }catch(e){}
      try{ await ensureMix(); }catch(e){}
      if(edit.length){ try{ await prepare(0, 0); }catch(e){} if(edit[1]){ try{ await prepare(1, edit[1].start, false, PREROLL); }catch(e){} } }
      try{ if(!playing) drawFrame(pos); }catch(e){}
    })();
    await Promise.race([work, new Promise(r => setTimeout(r, ms))]);
  },
  aiKick: () => { if(sources.some(s => !s.ai && !s.aiFailed && !s.removed)) aiRun(); else if(buf && sources.length && !recording){ paceMaybe(); directorMaybe(); } }, aiStalled: () => { dirFailedKey = dirKey(); aiDown(); }, cancelled: () => ({ song: songCancelled, clips: clipsStopped }), guard: on => tasks.setGuard(on ? flowGuard : null), projId: () => proj ? proj.id : '', saveNow, shotOp, shotMove: shotReorder, ovSelect: i => { ovSel = overlays[i] ? i : -1; renderOvList(); redraw(); }, ovRefresh: () => { renderOvList(); redraw(); }, get ovSel(){ return ovSel; }, shotCs, shotSet, shotSlip, shotTrim, shotRipple, shotTrimIn, shotReverse, addMark, clearMarks, setTlZoom, sfxAdd, sfxEvents, ensureMix, setLook: k => { const b = $('look').querySelector('[data-l="' + k + '"]'); if(b) b.click(); return look; }, get marks(){ return userMarks; }, autoExport, extractAudio, autoSound, storyRun, manualRun, setPart: t => { remakeOk(); sec.start = Math.max(0, +t || 0); sec.auto = false; return useSection(); }, saveLast: () => lastVideo && saveFile(lastVideo, lastName || 'reel.mp4'),
  wantPaint: clipWantPaint,
  get work(){ return { song: !!song || kind === 'talk', songReady: kind === 'talk' || !!(song && buf && song.r), beats: beatsBusy, pending, clips: sources.length, shots: edit.length, ai: aiBusy, dir: dirBusy, pace: paceBusy,
    // Shubix AI is on for this Reel and its plan has not come yet (nor failed): the Reel is not final (the phone app waits)
    aiWait: !!(aiOn && !planIsFinal() && !aiHeldBack() && aiReelOk() && aiGaveUp !== reelIdNow() && edit.length && !(director && director.key === dirKey() && !director.interim) && dirFailedKey !== dirKey()), speech: speechBusy, exporting: exportBusy, exportP }; }, shotExtract: () => edit.length && extractAudio(edit[segAt(pos)].src), get au(){ return au; }, setAudioMix: async patch => { auSet(patch); clipMixKey = ''; await ensureMix(); return au; }, remix: remixNow, ensureMix, get canUndo(){ return hist.u.length > 0; }, get layers(){ return layers; }, get lmedia(){ return lmedia; }, layerAdd, subjectPop, layerSelect: lySelect, layerSet: lySet, layerDelete: lyDelete, get ttsVoices(){ return tts ? tts.voices : []; }, addTts: addTtsAtPlayhead, clearTts, setCaptions, setCaptionStyle, setTalkPrefs, get canRedo(){ return hist.r.length > 0; },
  frameAt: async t => { const i = segAt(t); await prepare(i, t); drawFrame(t); return i; }, camAt,
  // the phone app (bridge.ts): the account known after the start, Ask Shubix, the clips' smooth copies
  account, chatApp, get aiOn(){ return aiOn; },
  // the export's plan check (what the plan does not include, as the website's Export button asks) and the post's caption
  exportLocked: () => lockedUsed().map(x => ({ name: x.name, need: PLAN_NAME[x.need] })),
  exportFix: () => { lockedUsed().forEach(x => x.fix()); renderEDL(true); renderOvList(); sheetPaint(); }, caption: () => captionOf(),
  copies: () => sources.map((s, i) => ({ i, name: s.name, blob: s.edFile || null, w: s.edW || 0, h: s.edH || 0 })) };   // read by tests
// the preview stops (the page or the screen is left); an export going on is never stopped by it
// the editor's plan tools (views.ts): Pricing the same way as Make Reel's, the Reel saved and Back opens it again (2026-11-28)
root.__studio.toPricing = where => toPricing(where);
// the song's part for Beat Sync's Your song (components/beat): Play this part, Start − / +, where the drops are (whole song)
root.__studio.part = {
  play(){ if(!song || !song.r) return; if(partSrc){ stopPart(true); return; } if(playing) stopAll(); playPart(partPos); },
  get on(){ return !!partSrc; },
  nudge(d){ if(!song || !song.r || recording || !sec.len) return; stopPart(); remakeOk(); const from = buf && buf !== song.buf ? sec.start : secStart;   // (the start asked for: presses while the part is still read counted from the old start and were lost, QA 2026-12-14)
    sec.start = Math.max(0, Math.min(song.buf.duration - secLenNow(), from + d)); sec.auto = false; useSection(); },
  /** where the part being heard is (seconds in the song), or null */
  get at(){ return partSrc ? partNow() : partPos; },
  /** the song's loudness in n bars (0..1, the loudest is 1), for Beat Sync's own waveform; kept for the song */
  peaks(n){ if(!song || !song.buf) return []; if(song.peaksN === n && song.peaks) return song.peaks;
    const d = song.buf.getChannelData(0), step = Math.max(1, Math.floor(d.length / n)), out = new Array(n).fill(0); let top = 1e-9;
    for(let i = 0; i < n; i++){ let m = 0; const a = i * step, b = Math.min(d.length, a + step); for(let j = a; j < b; j += 16){ const v = Math.abs(d[j]); if(v > m) m = v; } out[i] = m; if(m > top) top = m; }
    song.peaks = out.map(v => v / top); song.peaksN = n; return song.peaks; },
  get drops(){ if(!song || !song.r) return []; const r = song.r, pt = partsOfSong(); return pt && pt.length ? pt.filter(x => x.ty === 'drop').map(x => x.t) : (r.cuts || []).filter((c, k) => r.cutType[k] === 'drop'); },
};
// the Reel to match, for the new design's Match a Reel screens (components/beat/MatchStyle.tsx): what was read and how far
root.__studio.copy = {
  get now(){ const R = refProfile && !refProfile.learned ? refProfile : null, D = R && R.design, m = R ? copyMatch() : null;
    return { reading: refReading, failed: refFailed && !refReading, p: refStage.p, what: refStage.what, url: refUrl, name: R ? R.name.replace(/\.[^.]+$/, '') : '',
      dur: R ? R.dur : 0, shots: R ? R.cuts.length + 1 : 0, bpm: R && R.bpm ? Math.round(R.bpm) : 0, onBeat: R ? R.onBeat || 0 : 0, sound: !!(R && R.audio),
      rows: R ? styleRows(R) : [], texts: D ? (D.texts || []).map(x => ({ text: x.text || "", t0: x.t0, t1: x.t1 })) : null,
      stickers: D ? (D.stickers || []).length : 0, textsBusy: refLookBusy, textsLater: !!(R && R.lookWait), words: refWordsOn(),
      match: m && !silentStyle() ? m : null }; },
};
root.__studio.stopPreview = () => { if(!recording && !exporting && !exportBusy && (playing || starting)) stopAll(); };
// another page of the website (a link, Back): nothing of the Reel goes on playing there
{ const off = () => root.__studio.stopPreview(); addEventListener('pagehide', off, SIG); }

  return () => {
    try{ stopAll(); }catch(err){}
    ac.abort(); tasks.dispose();
    sources.forEach(s=>{ (s.els||[]).forEach(v=>{ v.pause(); v.removeAttribute('src'); v.load(); }); URL.revokeObjectURL(s.url); });
    try{ ctx && ctx.close(); }catch(err){}
  };
}
