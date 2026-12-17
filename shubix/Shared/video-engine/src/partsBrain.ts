// The brain's other parts: the small rules (credits, a shot's colour, the speeds), the values and keys both apps share,
// Shubix AI's steps (asking for the song's feel, the pace, the plan's variants, the texts), Ask Shubix's answers and
// Talking's keys. ONE copy for the website's studio (components/studio/engine.ts) and the Android brain
// (engine/brain/small.ts, shared.ts, ai.ts, chat.ts, talk.ts): a fix here is a fix on both. What is each app's own (its
// screens and dialogs, how it reads the clips for Shubix AI, how it hears a voice) stays in it and comes through EH.
// @ts-nocheck
import { songSample, toSlots, momentsFound, compareMoments, applyCompared, keepOneComparison, keyframesFor, splitPoint, rmsOf, findRetakes, wordsWithout, activity, avgLook } from './index';

/** every effect's name (the editor's timeline shows them too) */
export const FX_NAME = {jump:'Punch-in (jump cut)', 'punch-soft':'Soft zoom', 'pan-soft':'Ken Burns (soft)', snap:'Photo snap (freeze + flash)', hook:'Hook zoom + RGB', none:'—', pan:'Ken Burns + beat bounce', zoomburst:'Zoom burst + RGB', drift:'Slow drift + vignette', punch:'Zoom punch', tilt:'Tilt punch', shake:'Shake', bounce:'Beat bounce',
  boxgrow:'Shape: box grows on the beat', grid:'Shape: grid opens on the beat', strips:'Shape: strips on the beat', circle:'Shape: circle pulse', heartbeat:'Shape: heart pulse', starbeat:'Shape: star pulse',
  frame:'Frame in frame', mirror:'Mirror', kaleido:'Kaleidoscope', triple:'Triple split', vhs:'VHS retro', strobe:'Strobe on the beat', rgbpulse:'RGB split on the beat', blurpulse:'Blur pulse on the beat',
  grain:'Film grain', leak:'Light leak', rainbow:'Rainbow', negative:'Negative', halftone:'Halftone', pixel8:'8-bit pixels', crt:'CRT screen', fisheye:'Fisheye', swirl:'Swirl', sketch:'Sketch', duotone:'Duotone', zoom3d:'3D zoom',
  glow:'Soft glow', shine:'Light sweep', chromatic:'Chromatic', glitchfx:'Digital glitch', sparkle:'Sparkles', bokeh:'Bokeh lights', snow:'Snow', rain:'Rain', tiltshift:'Tilt-shift', thermal:'Thermal', xray:'X-ray', comic:'Comic', radialblur:'Radial blur', quad:'Four split'};

/** the words both apps say, and Talking's voice level */
export const TEAM_MSG = 'Our team is working on it. Please try again in a little while. No credits were used.';
export const CHAT_SAME = 'Sorry, I didn\'t get that, or your Reel is already that way. Tell me how it should feel, for example "faster cuts" or "more of the beach". No credit was used for this.';
export const VOICE_RMS = 0.12;

/** the speeds, sizes, recipes and other values: one object each for both apps (a shot's speed is compared by identity) */
export const SIZES = {'9:16':[1080,1920], '4:5':[1080,1350], '1:1':[1080,1080], '16:9':[1920,1080], '3:4':[1080,1440], '4:3':[1440,1080], '2:1':[1920,960], '2.35:1':[1920,816]};
export const SPEED = {
  normal: {label:'1×', at:()=>1, pos:l=>l},
  slow:   {label:'Slow 0.5×', at:()=>0.5, pos:l=>0.5*l},
  fast:   {label:'Fast 1.6×', at:()=>1.6, pos:l=>1.6*l},
};
export const SNAP_T = 0.32;
export const snapSpeed = {label:'Freeze → 1×', at:l=> l<SNAP_T ? 0 : 1, pos:l=> l<SNAP_T ? 0 : l-SNAP_T};
export const ACCENTS = ['punch','shake','flash','pulse'];
export const TR_STYLE = { smooth: ['dissolve', 'dip'], fast: ['whip', 'flash'], auto: ['flash', 'dissolve'] };
export const RECIPES = [
  { name: 'Clean cut', drop: 'flash', zoom: 'punch', brk: 'dip' },
  { name: 'Drop punch', drop: 'whip', zoom: 'zoomburst', brk: 'dissolve' },
  { name: 'Zoom in', drop: 'zoom', zoom: 'punch', brk: 'blur' },
  { name: 'Cinematic', drop: 'dissolve', zoom: 'zoomburst', brk: 'dip' },
  { name: 'Flash beat', drop: 'flash', zoom: 'zoomburst', brk: 'luma' },
];
export const SEQ_FAST = 0.5;
export const SEQ_MAX = 40;
export const SPEED_KEYS = {normal:'1×', slow:'Slow 0.5×', fast:'Fast 1.6×', velocity:'Velocity (beat)', ramp:'Ramp 1.8×→0.6×', freeze:'Freeze → 1×', hold:'Freeze frame'};
export const holdSpeed = {label:'Freeze frame', at:()=>0, pos:()=>0};
export const REF_TR = { hard:'hard', dissolve:'dissolve', fade:'dip', flash:'flash', whip:'whip', zoom:'zoom', glitch:'glitch', spin:'spin', iris:'iris', diamond:'diamond', heart:'heart', star:'star', wipe:'wipe', bars:'bars', blur:'blur',
  burn:'burn', zoomblur:'zoomblur', doors:'doors', wave:'wave', flashblur:'flashblur', stretch:'stretch', zoomout:'zoomout', slideleft:'slideleft', slideright:'slideright', panels:'panels', hpanels:'hpanels', vpanels:'vpanels' };

export function createSmallBrain(ES, EH, deps = {}){
const { planRank, sectionsOf, TEXT_TEMPLATES, STICKERS } = deps;

  const aiBal = () => ES.aiInfo && typeof ES.aiInfo.balance === 'number' ? ES.aiInfo.balance : null;

  const aiCostOf = k => (ES.aiInfo && ES.aiInfo.costs && Number(ES.aiInfo.costs[k])) || 0;

  const creditWord = n => n + ' credit' + (n === 1 ? '' : 's');

  const aiHeldBack = () => !!ES.aiDoneSig && !ES.regenOk && EH.inputSig() !== ES.aiDoneSig;

  const planIsFinal = () => !!ES.aiDoneSig && !ES.regenOk && !ES.chatWaiting;

  const csFade = (c, local, L) => Math.min(c.fin > 0 ? Math.min(1, local/c.fin) : 1, c.fout > 0 ? Math.min(1, Math.max(0, (L-local)/c.fout)) : 1);

  const csOf = (e, l) => e && e.cs ? EH.kxAt({ ...EH.CS0, ...e.cs }, l) : EH.CS0;

  const csVoiced = e => !!(e.cs && (e.cs.vol > 0 || (e.cs.kx || []).some(k => k.vol > 0)));
   // the shot's own sound plays (its volume, or a volume keyframe)
  const clipVoiced = () => ES.kind !== 'talk' && ES.edit.some(e => csVoiced(e));

  const musicOut = () => ES.au.mfoutManual ? ES.au.mfout : (ES.au.ai ? 0.8 : 0);

  const hexRgb = h => { const n = parseInt(String(h).replace('#',''), 16) || 0; return [(n>>16&255)/255, (n>>8&255)/255, (n&255)/255]; };

  const lyOn = (L, t) => t >= L.t0 && t < L.t1;

  const rateAt = (e, l) => { const r = e.sp.at(l)*e.scaleR; return r<=0 ? 0 : Math.max(0.0625, Math.min(16, r)); };

  const reelLen = () => (ES.buf ? ES.buf.duration : 0);

  const partOn = () => !!ES.song && ES.buf !== ES.song.buf;

  const storySentences = (t) => (t.replace(/\s+/g, ' ').match(/[^.!?।]+[.!?।]*/g) || []).map(s => s.trim()).filter(s => s.length > 1);

  const clip = (x, a, b) => Math.min(b, Math.max(a, Number.isFinite(x) ? x : a));

  const fileFp = f => f ? [f.name, f.size, f.lastModified].join('|') : '';

  const ttsPcm = (c) => { if(!c.pcm) return null; if(ES.au.vfx === 'none') return c.pcm; const k = 'tts' + c.id + '|' + ES.au.vfx; if(!EH.fxCache.has(k)) EH.fxCache.set(k, EH.voiceFx(c.pcm, c.sr, ES.au.vfx)); return EH.fxCache.get(k); };

  const paceKey = () => [ES.wish, ES.tplKind, ES.musicKey, ES.mode, ES.mode === 'copy' && ES.refProfile ? ES.refProfile.name + '|' + ES.refProfile.dur : '', EH.isPhotoMode() ? 'p' : 'v', ES.sources.length, Math.round(ES.sources.reduce((a,s)=>a+(s.removed?0:s.dur||0),0))].join('#');

  const paceSongKey = () => ES.song ? [ES.song.key, ES.mode, ES.mode === 'copy' && ES.refProfile ? ES.refProfile.name + '|' + ES.refProfile.dur : '', EH.isPhotoMode() ? 'p' : 'v', ES.sources.length, Math.round(ES.sources.reduce((a,s)=>a+(s.removed?0:s.dur||0),0))].join('#') : '';

return { aiBal, aiCostOf, creditWord, aiHeldBack, planIsFinal, csFade, csOf, csVoiced, clipVoiced, musicOut, hexRgb, lyOn, rateAt, reelLen, partOn, storySentences, clip, fileFp, ttsPcm, paceKey, paceSongKey };
}

export function createCommonBrain(ES, EH, deps = {}){
const { planRank, sectionsOf, TEXT_TEMPLATES, STICKERS } = deps;

const lockNeed = (cat, key) => ES.LOCKS[cat + ':' + key] || 'free';

const isLocked = (cat, key) => cat === 'export' && !EH.allOpen() && planRank(lockNeed(cat, key)) > planRank(EH.asFree() ? 'free' : ES.planNow);

const isPartStart = t => ES.songPartsRel.some(x => Math.abs(x.t - t) < 0.08);

const aiReelOk = () => ES.aiOn && !!ES.reelId && ES.aiReel === ES.reelId;

const fpOf = src => [src.name, src.file ? src.file.size : 0, src.file ? src.file.lastModified : 0].join('|');

const aiTrusted = () => ES.aiOn && !!ES.director && ES.director.key === dirKey();

const dirKey = () => [ES.wish, ES.tplKind, ES.mode, ES.mode === 'copy' && ES.refProfile ? ES.refProfile.name + '|' + ES.refProfile.dur : '', ES.mixNo, ES.plan.length, ES.plan.map(s=>s.start.toFixed(2)).join(','), ES.sources.map(fpOf).join(';')].join('#');

const dirSlotOf = i => { const d = (ES.aiOn && ES.director && ES.director.key===dirKey() && ES.director.slots[i]) || null; return d && !d.auto ? d : null; };

const dirShot = i => { const d = dirSlotOf(i); return d && d.cand ? d.cand : null; };

const dirBase = () => [ES.wish, ES.mode, ES.mode === 'copy' && ES.refProfile ? ES.refProfile.name + '|' + ES.refProfile.dur : '', ES.sources.map(fpOf).join(';'), ES.song ? ES.song.key : ''].join('#');

const planSig = () => ES.plan.length + ':' + ES.plan.map(s=>s.start.toFixed(2)).join(',');

const paceUsable = () => ES.aiOn && ES.kind !== 'talk' && ES.buf && ES.beats.length >= 8 && ES.sources.length && !ES.recording && !(ES.mode === 'copy' && ES.refProfile);

const paceNow = () => (paceUsable() && ES.pacing && ES.pacing.key === EH.paceKey()) ? ES.pacing : null;

const paceWanted = () => paceUsable() && !paceNow() && ES.paceFailedKey !== EH.paceKey();

const speedKey = sp => (Object.keys(SPEED_KEYS).find(k=>SPEED_KEYS[k]===sp.label) || (sp.label.startsWith('Ramp') ? 'ramp' : 'normal'));

const lyOf = () => ES.layers.map(L => { const c = JSON.parse(JSON.stringify({ ...L, fc: undefined, _box: undefined })); return c; });

const refKeyOf = f => f ? f.name + '|' + f.size + '|' + (f.lastModified || 0) : '';

const copyTimed = () => ES.mode === 'copy' && !!ES.refProfile && !ES.refProfile.learned && !!ES.song && !!ES.song.file && (ES.refProfile.moments || []).some(m => m.at !== undefined)
  && ((!!ES.refProfile.key && refKeyOf(ES.song.file) === ES.refProfile.key) || EH.refAlign() != null);   // (an app that cannot find it: no answer, never a found one)

const copyExact = () => ES.mode === 'copy' && !!ES.refProfile && (ES.refProfile.moments || []).length >= 2;

const AI_CS = c => { const o = {}, n = (k, a, b) => { const v = Number(c[k]); if(Number.isFinite(v) && v) o[k] = Math.min(b, Math.max(a, v)); };
  if([90,180,270].includes(c.rot)) o.rot = c.rot; for(const k of ['fh','fv','fit','enh']) if(c[k] === true) o[k] = true;
  if(o.fit){ if(c.bg === 'blur' || c.bg === 'color' || EH.CANVAS_PATS.includes(c.bg)) o.bg = c.bg; if(/^#[0-9a-f]{6}$/i.test(c.bgc || '')) o.bgc = c.bgc; n('bd', 0, 1); if(/^#[0-9a-f]{6}$/i.test(c.bdc || '')) o.bdc = c.bdc; }
  n('stab', 0, 1); n('smooth', 0, 1); n('bri', -1, 1); n('con', -1, 1); n('sat', -1, 1); n('warm', -1, 1); n('hi', -1, 1); n('sh', -1, 1); n('hue', -1, 1); n('sharp', 0, 1); n('vig', 0, 1); n('beauty', 0, 1); n('fin', 0, 1.5); n('fout', 0, 1.5);
  // reverse, zoom, the clip's sound, and the mask / green screen / curves / HSL objects (the server checked their fields)
  if(c.rev === true) o.rev = true; n('zoom', 1, 3); n('pitch', -12, 12); for(const k of ['vol','mus']) if(Number.isFinite(Number(c[k])) && c[k] !== undefined) o[k] = Math.min(2, Math.max(0, Number(c[k])));
  for(const k of ['mk','ck','cv','hsl','kx']) if(c[k] && typeof c[k] === 'object') o[k] = JSON.parse(JSON.stringify(c[k]));
  return o; };

return { lockNeed, isLocked, isPartStart, SIZES, SPEED, SNAP_T, snapSpeed, ACCENTS, aiReelOk, fpOf, aiTrusted, dirKey, dirSlotOf, dirShot, TR_STYLE, RECIPES, dirBase, planSig, paceUsable, paceNow, paceWanted, SEQ_FAST, SEQ_MAX, SPEED_KEYS, holdSpeed, speedKey, lyOf, refKeyOf, copyTimed, REF_TR, copyExact, AI_CS };
}

export function createAiBrain(ES, EH, deps = {}){
const { planRank, sectionsOf, TEXT_TEMPLATES, STICKERS } = deps;

async function aiCompare(stop){
  const list = ES.sources.filter(s=>!s.removed), want = compareMoments(list); if(want.length < 3) return;
  const cut = new AbortController(), end = () => cut.abort(), timer = setTimeout(end, 30000); stop.addEventListener('abort', end);
  try{
    EH.aiStat('Shubix is comparing your best moments…');
    for(const s of list) if(s.ai && !EH.aiPics.has(s)){ if(cut.signal.aborted) return; EH.aiPics.set(s, await EH.aiFrames(s)); }   // (seen in an earlier Reel)
    const moments = want.map(([i, k]) => ({ id: i + '_' + k, image: (EH.aiPics.get(list[i]).find(f => Math.abs(f.t - list[i].ai.frames[k].t) < 0.02) || {}).image })).filter(m => m.image);
    if(cut.signal.aborted || moments.length < 3) return;
    const r = await EH.apiFetch('/api/studio/compare-shots', { method:'POST', headers:{'Content-Type':'application/json'}, signal: cut.signal, body: JSON.stringify({ moments }) });
    if(!r.ok) return;
    const res = await r.json(); if(cut.signal.aborted) return;
    if(applyCompared(list, res.moments)) for(const s of list) if(s.ai){ const fp = EH.fpOf(s); EH.aiCache.set(fp, s.ai); try{ EH.keepAiPick(fp, s.ai); }catch(e){} }
  }catch(e){ console.info('moments not compared:', e && e.message); }
  finally{ clearTimeout(timer); stop.removeEventListener('abort', end); list.forEach(s => EH.aiPics.delete(s)); keepOneComparison(list); }
}

// New mix: the AI's other plans for these cuts, all in one call (the input is sent once)
async function variantsRun(st){
  st.asked = true; st.busy = true;
  EH.aiStat('Shubix is making ' + EH.VARIANTS + ' more versions for Change Reel…');
  const tm = timeoutSignal(90000);
  let n = 0;
  try{
    const cands = EH.directorCandidates(), { req, ctx } = EH.dirRequest(cands), sig = EH.planSig();
    const r = await EH.apiFetch('/api/studio/direct', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ ...req, variants: EH.VARIANTS }), signal: tm.signal });
    const res = await r.json().catch(()=>({}));
    if(!r.ok) throw new Error((res.error && res.error.message) || ('Shubix could not make the mixes (' + r.status + ').'));
    let k = 1;
    for(const pl of res.plans || []){ while(st.plans[k]) k++; st.plans[k] = { slots: toSlots(pl.slots, cands), ctx, sig, story: pl.story || '' }; n++; }
    EH.aiStat('Shubix made ' + n + ' more version' + (n === 1 ? '' : 's') + ' · press Change Reel to see each.');
    if(n) EH.aiLog('Shubix AI made ' + n + ' more version' + (n === 1 ? '' : 's') + ' of your Reel (Change Reel shows each).');
  }catch(e){
    if(!(e && e.name==='AbortError') || tm.timedOut()) console.warn('AI mixes not used:', e);
    EH.aiStat('Change Reel uses the phone\'s own versions in Shubix\'s style.');
  }finally{ st.busy = false; tm.done(); }
  if(ES.mixNo > 0 && ES.buf && ES.sources.length && !ES.recording) EH.makeEdit();
}

// a request that gives up after ms (the phone's own edit is already on screen, so nobody waits for a slow AI)
function timeoutSignal(ms){
  const c = new AbortController(); let late = false;
  const t = setTimeout(()=>{ late = true; c.abort(); }, ms), stop = () => c.abort();
  ES.aiStopper?.signal.addEventListener('abort', stop);
  EH.ac.signal.addEventListener('abort', stop);
  return { signal: c.signal, timedOut: () => late, done: () => { clearTimeout(t); EH.ac.signal.removeEventListener('abort', stop); } };
}

// Shubix AI hears 30 s of the part the Reel uses, once per song and part; a failure never stands in the way of the Reel
function hearSong(){
  if(!ES.song || !ES.song.mono || ES.kind === 'talk') return Promise.resolve();
  const key = ES.song.key + '|' + Math.round(ES.secStart || 0); if(ES.songHeard === key) return ES.songHearing;
  const body = songSample(ES.song.mono, ES.song.buf.sampleRate, ES.secStart || 0, 30); if(!body) return Promise.resolve();
  ES.songHeard = key; ES.songFeel = null;
  return ES.songHearing = (async () => {
    const tm = timeoutSignal(45000);   // the AI hears the song with retries on the server (20 s was cut short on QA, 2026-11-18)
    try{ const r = await EH.apiFetch('/api/studio/song?reel=' + encodeURIComponent(EH.reelIdNow()), { method:'POST', headers:{'Content-Type':'audio/wav'}, body, signal: tm.signal });
      if(!r.ok) throw new Error('song ' + r.status); const feel = await r.json(); if(ES.songHeard === key) ES.songFeel = feel; }
    catch(e){ if(ES.songHeard === key) ES.songHeard = ''; console.warn('The song was not heard:', e); }
    finally{ tm.done(); }
  })();
}

async function paceRun(key){
  const sm = EH.getSoundMap(); if(!sm){ ES.paceFailedKey = key; return; }
  const whole = EH.wholeSections(), songKey = EH.paceSongKey();
  const secs = whole || sectionsOf(sm, ES.basePlan, ES.beats, ES.period, ES.buf.duration).slice(0, 24);
  if(!secs.length){ ES.paceFailedKey = key; return; }
  ES.paceBusy = true; EH.aiStat('Shubix is listening to the song and choosing the pace…');
  await hearSong();
  const tm = timeoutSignal(25000);
  try{
    const req = { mode: ES.mode, reelId: EH.reelIdNow(), ...(ES.tplKind ? { reelKind: ES.tplKind } : {}), wish: ES.wish.slice(-800), duration: +(whole ? ES.song.buf.duration : ES.buf.duration).toFixed(2), bpm: +(60/(whole ? ES.song.r.period : ES.period)).toFixed(1), clips: ES.sources.filter(s=>!s.removed).length,
      footage: +ES.sources.reduce((a,s)=>a+(s.removed?0:s.dur||0),0).toFixed(1), kind: EH.isPhotoMode() ? 'photo' : 'music', sections: secs, reference: EH.refContext(), ...(ES.songFeel ? { song: ES.songFeel } : {}), about: ES.sources.map(s=>!s.removed && s.ai && s.ai.about).filter(Boolean).join('; ').slice(0, 400),
      ...(whole ? { reel: +ES.buf.duration.toFixed(2) } : {}) };
    const r = await EH.apiFetch('/api/studio/pace', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(req), signal: tm.signal });
    const res = await r.json().catch(()=>({}));
    if(!r.ok) throw new Error((res.error && res.error.message) || ('Shubix could not choose the pace (' + r.status + ').'));
    EH.aiSpent();   // charged: the app's own step (the website keeps its tasks running, the phone tells the screen)
    const every = new Map((res.sections || []).map(x=>[x.i, x.every]));
    const answer = secs.map(s=>({ t: s.t, len: s.len, every: every.get(s.i) || s.now }));
    if(whole) ES.songPace.set(songKey, { secs: answer, story: res.story || '' });   // kept even if the part moved meanwhile
    if(EH.paceKey() !== key){ ES.paceBusy = false; if(ES.buf && ES.sources.length && !ES.recording) EH.paceMaybe(); return; }
    if(whole){ const p = EH.paceFromSong(ES.songPace.get(songKey)); ES.pacing = p ? { key, ...p, why: res.sections || [] } : null; }
    else ES.pacing = { key, story: res.story || '', secs: answer, why: res.sections || [] };
    if(!ES.pacing){ ES.paceFailedKey = key; ES.paceBusy = false; return; }
    ES.paceCache.set(key, ES.pacing);
    EH.aiStat('Shubix chose the pace' + (ES.pacing.story ? ': ' + ES.pacing.story : '') + '. Now planning the shots…');
    EH.aiLog('Shubix AI chose the pace' + (ES.pacing.story ? ': ' + ES.pacing.story : '.'));
    ES.paceBusy = false; EH.makeEdit();
  }catch(e){
    ES.paceFailedKey = key;
    if(!(e && e.name==='AbortError') || tm.timedOut()) console.warn('AI pace not used:', e);
    ES.paceBusy = false; if(ES.buf && ES.sources.length && !ES.recording) EH.directorMaybe();
    // the director did not start (already planned, or no edit yet): the line must not stay on "choosing the pace…"
    if(!ES.dirBusy && /…$/.test(EH.aiStatText())) EH.aiStat('Your Reel keeps the song\'s own pace.');
  }finally{ ES.paceBusy = false; tm.done(); EH.aiSettle(); }
}

/* Shubix AI could not do this Reel after a minute of asking (the server down): no Reel from the phone's own edit. Make Reel
 * says so (nativeEngine "ai" fails with TEAM_MSG); the server gives back any credits taken. */

/* ---- Shubix AI as the editor: what a person does with the tools (texts and their keyframes, video boxes, the look, captions,
 * the song's sound, the voice), the AI does with the same tools; its steps are used as it gave them ---- */
function aiTexts(list){
  if(!Array.isArray(list) || !list.length) return 0;
  const D = EH.reelLen();
  ES.overlays = ES.overlays.filter(o => o.aiIntent !== 'ai').concat(list.map(x => ({ id: ++ES.ovSeq, aiIntent: 'ai', text: x.text, emoji: !!x.emoji || !!STICKERS[x.stk], ...(STICKERS[x.stk] ? { stk: x.stk } : {}), style: x.style, color: x.color, anim: x.anim,
    loop: x.loop === 'none' ? undefined : x.loop, out: x.out === 'none' ? undefined : x.out, font: x.font || undefined, behind: !!x.behind, track: !!x.track, x: x.x, y: x.y, size: x.size, all: false, ...(Number.isFinite(x.focus) ? { focus: x.focus } : {}),
    t0: Math.max(0, Math.min(D - 0.1, x.start)), t1: Math.max(0.1, Math.min(D, x.end)), uk: (x.keys || []).map(k => ({ t: k.at, x: k.x, y: k.y, s: k.s, r: k.r, o: k.o, ez: k.ez })) })));
  ES.overlays.filter(o => o.font).forEach(o => EH.loadFont(o.font).then(EH.redraw));
  ES.ovSel = -1; EH.renderOvList(); EH.redraw(); return list.length;
}

return { aiCompare, variantsRun, timeoutSignal, hearSong, paceRun, TEAM_MSG, aiTexts };
}

export function createChatBrain(ES, EH, deps = {}){
const { planRank, sectionsOf, TEXT_TEMPLATES, STICKERS } = deps;

// the last chatSend changed the Reel itself, with no Shubix AI plan: chatApp hands the phone the new shots (engine.ts alike)
async function chatApp(text){
  const before = ES.chatMsgs.length;
  ES.chatLocalDone = false;
  await EH.chatSend(text);
  const t0 = Date.now(), wait = ms => new Promise(r => setTimeout(r, ms));
  while((ES.chatWaiting || ES.aiBusy || ES.dirBusy || ES.paceBusy) && Date.now() - t0 < 240000) await wait(300);
  let applied = false;
  if(ES.chatPending && ES.chatPending.key === EH.dirKey()){
    const pd = ES.chatPending; ES.chatPending = null; ES.chatReported = pd.key;
    ES.director = { key: pd.key, slots: pd.slots, story: pd.story }; ES.dirCache.set(pd.key, ES.director);
    EH.makeEdit(); await EH.aiApply(pd); try{ EH.applyChatVisualIntent(pd.intent, pd.slots); }catch(e){}
    applied = !!ES.edit.length; if(applied){ ES.chatMsgs.push({ at: Date.now(), who: 'ai', text: 'Done ✓' }); EH.saveNow(); }
  }
  const said = ES.chatMsgs.slice(before).filter(m => m.who === 'ai').map(m => m.text).filter(t => t !== 'Done ✓').pop() || '';
  if(!applied && ES.chatLocalDone && ES.edit.length) return { applied: true, answer: said || 'Done ✓' };
  return { applied, answer: applied ? 'Done ✓ Your Reel is edited the way you asked' + (ES.director && ES.director.story ? ': ' + ES.director.story : '.') : said || (ES.chatWaiting ? 'Shubix is still working on it. Ask again in a moment.' : 'OK') };
}

// what the Reel is now, sent with an Ask Shubix change: the server says when its answer is that same Reel and changes
// nothing (chat.unchanged), and the chat says so instead of offering a plan that is the Reel as it is (the website's, 2026-11-23)
const chatCurrent = () => ES.edit.slice(0, 150).map((e, i) => ({ i, clip: 'c' + (e.src + 1), at: +e.in.toFixed(2), transition: e.tr || 'hard', effect: e.efx || 'none', speed: EH.speedKey(e.sp) }));

   // (boards Desk-3 / Phone-2: the server gave the credit back: nothing changed)
async function chatPatch(text, n, id){
  ES.chatWaiting = true; ES.chatPending = null; EH.chatUiBusy(true); EH.chatSay('ai', 'Changing just that part', true);
  const tm = EH.timeoutSignal(45000);
  try{
    const cands = EH.directorCandidates(); ES.dirCands = cands;
    const { req } = EH.dirRequest(cands), key = EH.dirKey(), len = i => ES.edit[i].end - ES.edit[i].start;
    req.patch = { ask: text, current: chatCurrent() };
    req.chat = { n, id, text };
    const r = await EH.apiFetch('/api/studio/direct', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(req), signal: tm.signal });
    const res = await r.json().catch(() => ({}));
    if(!r.ok) throw new Error((res.error && res.error.message) || ('Shubix could not change it (' + r.status + ').'));
    EH.chatSync(res); if(typeof res.balance === 'number' && ES.aiInfo){ ES.aiInfo.balance = res.balance; EH.creditsChanged(); }
    if(res.chat && res.chat.unchanged){ chatAnswer(CHAT_SAME); return; }
    const base = ES.director && ES.director.key === key ? ES.director.slots.slice() : ES.edit.map((e, i) => ({ cand: { src: e.src, in: e.in }, tr: e.tr, fx: e.efx, sp: EH.speedKey(e.sp),
      keys: (e.acc || []).map(q => ({ at: q.at, do: q.do })), move: (e.ak || []).map(q => ({ at: q.t / Math.max(0.05, len(i)), s: q.s, x: q.x, y: q.y, r: q.r, ez: q.ez })), cs: e.cs || null, why: '' }));
    const got = EH.toSlots(res.slots, cands), changed = new Set();
    got.forEach((x, i) => { if(x && base[i] !== undefined){ base[i] = { ...x, cand: x.cand || base[i].cand }; changed.add(i); } });
    const intent = EH.parseDirectorVisualIntent(text);
    if(intent.transitionAll || intent.effectsAll) ES.edit.forEach((_, i) => changed.add(i));
    if(!changed.size && !intent.openingText && !intent.squareFrameAll && !intent.transitionAll && !intent.effectsAll){ chatAnswer('I could not tell which shot to change. Name it, e.g. "shot 3: slow-mo" or "the first clip: the dance".'); return; }
    ES.chatPending = { key, slots: base, story: res.story || '', texts: res.texts, actions: res.actions, changed, cost: ES.chatCost, intent };
    EH.chatProposal(ES.chatPending);
  }catch(e){ EH.chatFail(tm.timedOut() ? 'Shubix took too long this time. Try again in a moment.' : String(e && e.message || 'Shubix could not change it right now.')); }
  finally{ tm.done(); }
}

function chatAnswer(text){ EH.chatClearWait(); EH.chatSay('ai', text); ES.chatMsgs.push({ at: Date.now(), who: 'ai', text }); ES.chatWaiting = false; EH.chatUiBusy(false); }

return { chatApp, chatCurrent, CHAT_SAME, chatPatch, chatAnswer };
}

export function createTalkBrain(ES, EH, deps = {}){
const { planRank, sectionsOf, TEXT_TEMPLATES, STICKERS } = deps;


// Retakes (Shared/video-engine retakes.ts): a line the creator stopped and said again soon after is left out, the last
// take kept, as an editor does. Found from the captions' words once they are heard (no second transcription: the words
// move with their parts), for the clips and pace they were heard with; not for a saved Reel.
const talkBase0 = () => ES.sources.map(s => EH.fpOf(s)).join(',') + '|' + ES.talkPace + '|' + (ES.denoiseOn ? 'clean' : 'raw');

const partKey = p => p.si + ':' + p.a.toFixed(2);

return { VOICE_RMS, talkBase0, partKey };
}
