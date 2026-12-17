// The engine's core is ONE copy with the website: Shared/video-engine/src/coreBrain.ts (reading the song and the clips,
// Shubix AI's plans and chat, the shot tools, undo, the finishing touches, Copy a Reel's look, drafts). Here: what only the
// app can do (a picture cut by the phone, the logo file, the phone's voices, its own disk), which the shared brain asks
// for through EH.
// @ts-nocheck
import { createCoreBrain as createSharedCoreBrain } from '@mobile/video-engine';
import { safeMessage } from '@mobile/utils';
import { srcPos, whatClip, velocitySpeed, rampSpeed, keyframesFor, crossesScene, srcPosF, TAIL, buildCapLines, panClamp, shotBeats, windowStats } from './pure';
import { parseDirectorVisualIntent } from '../components/studio/visualIntent';
import { TR_DUR } from '@mobile/core/lib/shaders';
import { autoHook } from '@mobile/core/lib/text-templates';
import { boxShots, boxShotsAt, boxSources, boxCrop, boxLayers, BOX_ASPECT, POP_SIDE, popScore, popAlpha, popShots, popWindow, popLayer, popSteady, handleOf, endCardTime, MARK, END_LOGO, tintPulses, bwShots, clearOfFaces, textBoxEstimate, pictureOf, fitLook } from '@mobile/video-engine';
import { budgetEffects, budgetLiftFrom } from '@mobile/video-engine';

export function createCoreBrain(ES, EH){
const C = createSharedCoreBrain(ES, EH, { parseDirectorVisualIntent, TR_DUR, autoHook, safeMessage });
async function subjectPop(auto = false){
  if(!EH.popMask){ if(!auto) EH.notify('Pop out is not available here.', 'err'); return null; }
  if(!ES.edit.length || ES.kind === 'talk' || ES.popBusy){ if(!auto && !ES.edit.length) EH.notify('Make the Reel first, then Pop out.'); return null; }
  const gen = ES.editGen, shots = popShots(ES.edit, ES.period, auto ? 3 : 5);
  if(!shots.length){ if(!auto) EH.notify('This Reel has no shot long enough for a pop. A longer song part or longer clips help.'); return null; }
  ES.popBusy = true; if(!auto) EH.tasks.start('pop', 'clips', 'Pop out', 'Finding the subject…');
  try{
    let best = null;
    for(const i of shots){
      if(ES.editGen !== gen) break;   // the Reel was made again meanwhile: its shots are not these
      const e = ES.edit[i]; if(!e) continue;
      const src = ES.sources[e.src], c0 = EH.csOf(e, 0); if(!src || c0.rot || c0.fh || c0.fv || e.flick || e.black || crossesScene(src, srcPos(e, 0) - 0.05, srcPos(e, 0) + 0.6)) continue;   // a turned or mirrored picture, or a scene change at the shot's start: its cut-out would not line up
      let r = null; try{ r = await EH.popMask(src.path, srcPos(e, 0)); }catch(err){ continue; }
      if(!r || ES.editGen !== gen) continue;
      const f = popScore(r.mask, r.rgba);
      if(f.score < (auto ? 0.45 : 0.2) || (best && f.score <= best.f.score)) continue;
      // the picture a moment later must be the same one (a cut inside the clip there would show something else)
      let later = null; try{ later = await EH.popMask(src.path, srcPos(e, Math.min(0.3, (e.end - e.start)/3))); }catch(err){ later = null; }
      if(!later || !popSteady(r.rgba, later.rgba)) continue;
      best = { i, f, mask: r.mask };
      if(f.score >= 0.7) break;   // clear enough: no need to look further
    }
    if(ES.editGen !== gen) return null;   // a new edit meanwhile: its own pop comes with it
    if(!best || best.f.score < (auto ? 0.45 : 0.2)){ if(!auto) EH.tasks.fail('pop', 'No shot has one clear subject (a car, a person, a sign) whole in its picture.'); return null; }
    const e = ES.edit[best.i], src = ES.sources[e.src], b = best.f.box, m = 0.015;
    const box = [Math.max(0, b[0] - m), Math.max(0, b[1] - m), Math.min(1, b[2] + m), Math.min(1, b[3] + m)];
    const k = Math.min(1, 1440/Math.max(src.w, src.h)), W = Math.max(2, Math.round(src.w*k/2)*2), H = Math.max(2, Math.round(src.h*k/2)*2);
    const cut = await EH.popCut(src.path, srcPos(e, 0), W, H, popAlpha(best.mask), box); if(!cut || ES.editGen !== gen) return null;
    const M = await EH.addLayerMedia({ kind: 'photo', path: cut.path, name: 'Subject pop.png', w: cut.w, h: cut.h });
    ES.layers = ES.layers.filter(L => !C.isPop(L));   // one pop at a time: a new one replaces the last
    ES.lmedia.push(M);
    const win = popWindow(ES.edit, best.i, ES.period), P = popLayer(box, C.layerOf(e, 0, { noFx: true }).rect, { w: EH.out.width, h: EH.out.height }, win);
    ES.layers.push({ id: ++ES.lySeq, m: ES.lmedia.length - 1, in: 0, ...JSON.parse(JSON.stringify(EH.LY0)), ...P, pop: auto ? 'auto' : 'mine' });
    e.tr = 'hard';   // the cut from the pop to its shot is a plain cut: the subject is already where the shot shows it
    if(!auto) ES.lySel = ES.layers.length - 1;
    ES.popKey = String(gen); EH.lyUI(); await EH.prepLayers(ES.pos); EH.redrawFrame(); if(EH.saveNow) EH.saveNow();
    if(!auto) EH.tasks.done('pop', 'The subject of shot ' + (best.i + 1) + ' pops out at ' + win.t0.toFixed(1) + ' s');
    return { shot: best.i, t0: win.t0, t1: win.t1, score: best.f.score };
  }catch(err){ console.warn('subject pop', err); if(!auto) EH.tasks.fail('pop', 'The subject could not be cut out. Please try again.'); return null; }
  finally{ ES.popBusy = false; }
}

async function photoBoxes(from = 1, by = 'mine', at = null){   // at: a copied Reel's box moments (where and how many)
  if(!ES.edit.length || ES.kind === 'talk' || ES.boxBusy || !EH.popCut) return null;
  const gen = ES.editGen, where = at && at.length ? boxShotsAt(ES.edit, at, ES.period, from) : boxShots(ES.edit, ES.period, 3, from).map(i => ({ i, n: 5 }));
  const shots = where.map(w => w.i), many = new Map(where.map(w => [w.i, w.n]));
  if(!shots.length) return { shots: [] };
  ES.boxBusy = true;
  try{
    const made = [], pics = new Map(), whole = new Uint8Array(POP_SIDE*POP_SIDE).fill(255);
    for(const i of shots){
      const srcs = boxSources(ES.edit, i, many.get(i)), plan = boxLayers(ES.edit[i], ES.period, many.get(i));
      for(let k = 0; k < plan.length; k++){
        const q = srcs[k]; if(!q) continue;
        const e = ES.edit[q.shot], src = ES.sources[e.src]; if(!src) continue;
        const key = q.shot + ':' + q.local.toFixed(2);
        let at = pics.get(key);
        if(at === undefined){
          const c = boxCrop(src.w, src.h, BOX_ASPECT), sc = Math.min(1, 1440/Math.max(src.w, src.h)), W = Math.max(2, Math.round(src.w*sc/2)*2), H = Math.max(2, Math.round(src.h*sc/2)*2);
          let cut = null; try{ cut = await EH.popCut(src.path, srcPos(e, q.local), W, H, whole, [c.l, c.t, 1 - c.r, 1 - c.b]); }catch(err){ cut = null; }
          if(!cut || ES.editGen !== gen) continue;
          const M = await EH.addLayerMedia({ kind: 'photo', path: cut.path, name: 'Photo box ' + (q.shot + 1) + '.png', w: cut.w, h: cut.h });
          ES.lmedia.push(M); at = ES.lmedia.length - 1; pics.set(key, at);
        }
        made.push({ m: at, in: 0, ...JSON.parse(JSON.stringify(EH.LY0)), ...plan[k], boxes: by });
      }
    }
    if(ES.editGen !== gen || !made.length) return null;
    ES.layers = ES.layers.filter(L => !C.isBox(L)).concat(made.map(L => ({ ...L, id: ++ES.lySeq })));   // a new set replaces the last
    EH.lyUI(); await EH.prepLayers(ES.pos); EH.redrawFrame(); if(EH.saveNow) EH.saveNow();
    return { shots };
  }catch(err){ console.warn('photo boxes', err); return null; }
  finally{ ES.boxBusy = false; }
}

async function brandFinish(){
  if(!ES.edit.length || ES.mode === 'copy' || ES.keepSaved) return;
  // (a later run, or a new edit while the logo was read, wins: two runs both added their logo; the website's guard)
  const gen = ES.editGen, run = ES.brandBusy = (ES.brandBusy || 0) + 1, D = ES.buf ? ES.buf.duration : 0; if(!D) return;
  const off = ES.brandOff || (ES.brandOff = { mark: false, end: false });
  const B = ES.brand, h = B ? handleOf(B.handle) : '', end = B && B.end && !off.end && (h || B.logoPath) ? endCardTime(D, (ES.beats || []).map(b => b - ES.edit[0].start)) : null;
  const M = B && B.logoPath && ((B.mark && !off.mark) || end) ? (ES.brandLogo && ES.brandLogo.path === B.logoPath ? ES.brandLogo : (ES.brandLogo = await EH.addLayerMedia({ kind: 'photo', path: B.logoPath, name: 'My logo', w: B.logoW || 512, h: B.logoH || 512 }))) : null;
  if(ES.editGen !== gen || run !== ES.brandBusy) return;
  ES.layers = ES.layers.filter(L => L.brand !== 'auto'); ES.overlays = ES.overlays.filter(o => o.brand !== 'auto');
  if(M && B.mark && !off.mark) ES.layers.push({ id: ++ES.lySeq, m: C.mediaIndex(M), in: 0, ...JSON.parse(JSON.stringify(EH.LY0)), t0: 0, t1: end ? end.t0 : D, x: MARK.x, y: MARK.y, s: MARK.s, op: MARK.op, brand: 'auto', role: 'mark' });
  if(end){
    ES.layers.push({ id: ++ES.lySeq, m: C.mediaIndex(C.fillMedia('shade')), in: 0, ...JSON.parse(JSON.stringify(EH.LY0)), t0: end.t0, t1: end.t1, shade: 0.9, fin: 0.35, brand: 'auto', role: 'end' });
    if(M) ES.layers.push({ id: ++ES.lySeq, m: C.mediaIndex(M), in: 0, ...JSON.parse(JSON.stringify(EH.LY0)), t0: end.t0 + 0.15, t1: end.t1, x: END_LOGO.x, y: END_LOGO.y, s: END_LOGO.s, grow: { ...END_LOGO.grow }, fin: 0.35, brand: 'auto', role: 'end' });
    const n = EH.addTemplate(M ? 'endcard' : 'endtext', [h, h ? 'Follow for more' : ''], end.t0, end.t1 - end.t0, false);
    ES.overlays.slice(-n).forEach(o => { o.brand = 'auto'; });
    ES.ovSel = -1;
  }
  EH.lyUI(); EH.renderOvList(); EH.redrawFrame();
}

// results whose file is gone (its Reels deleted from Fast Studio or from My Reels): removed now and then
async function keptSweep(){
  try{ const keys = await C.idb('files', 'readonly', s => s.getAllKeys()) || [], have = new Set(keys.filter(k => String(k).startsWith('f:')).map(k => String(k).slice(2)));
    const old = keys.filter(k => /^[avp]:/.test(String(k)) && !have.has(String(k).slice(2)));
    if(old.length) await C.idb('files', 'readwrite', s => { old.forEach(k => s.delete(k)); });
  }catch(e){}
}

async function putFile(f){ const k = 'f:' + EH.fileFp(f); if(await C.idb('files', 'readonly', s => s.getKey(k)) === undefined) await C.idb('files', 'readwrite', s => s.put(f, k)); }

async function ttsMake(c, quiet){
  if(c.pcm || !EH.tts) return; const id = 'tts' + c.id;
  if(!quiet) EH.tasks.start(id, 'voice', 'Making the voice', '"' + c.text.slice(0, 40) + (c.text.length > 40 ? '…' : '') + '"');
  try{ const r = await EH.tts.speak(c.text, c.voice, (pr) => { if(!quiet) EH.tasks.update(id, pr.p, 'Speaking'); });
    c.pcm = r.pcm; c.sr = r.sr; if(!quiet) EH.tasks.done(id, 'Voice ready'); }
  catch(err){ console.warn('tts', err); if(!quiet) EH.tasks.fail(id, String(c.voice).includes(':') ? ((err && err.message) || 'The AI voice could not be made. Please try again.') : 'Could not make the voice. Add this language in the phone\'s Settings, under Text-to-speech, and try again.'); throw err; }
}

function drawCaptions(t){
  if(!ES.capsOn || !ES.capLines) return;
  const line = ES.capLines.find(l => t >= l.a && t < l.b); if(!line) return;
  const W=EH.out.width, H=EH.out.height, fs = Math.round(Math.min(W,H*0.5625)*(ES.textStyle === 'clean' ? 0.06 : 0.072));
  const hookUp = ES.hookText && t < 2.6, fy = C.faceYOnScreen(t);
  let cy = H*(H>W ? 0.70 : 0.78);                                                  // above Instagram's caption / username
  if(fy !== null && fy > 0.52 && fy < 0.86 && !hookUp) cy = H*(H>W ? 0.36 : 0.3);  // a face is there: move up
  const lineIn = Math.min(1, (t - line.a)/0.12), lineOut = Math.max(0, (t - (line.b - 0.15))/0.15), la = lineIn*(1-lineOut);
  const tr = EH.trOf(line);
  if(tr && ES.trOnly){   // only the translation: the whole line, as one block
    const TL = EH.layoutWords(EH.og, tr.split(/\s+/).filter(Boolean).map(x => ({t: x})), fs, W*0.8, cy, fs*1.25);
    TL.forEach(w => EH.drawWord(EH.og, w, fs, ES.textStyle === 'karaoke' ? 'pop' : ES.textStyle, 2, la, 1)); return;
  }
  const L = EH.layoutWords(EH.og, line.words.map(w=>({t: w.key && w.emoji ? w.text + ' ' + w.emoji : w.text, s:w.start, e:w.end, key: w.key})), fs, W*0.78, cy, fs*1.25);
  if(tr){   // both: the translation under the line, smaller and calm
    const fs2 = Math.round(fs*0.74), y0 = Math.max(...L.map(w => w.y)) + fs*0.62 + fs2*0.62, TL = EH.layoutWords(EH.og, tr.split(/\s+/).filter(Boolean).map(x => ({t: x})), fs2, W*0.84, 0, fs2*1.2);
    const top = Math.min(...TL.map(w => w.y)); TL.forEach(w => EH.drawWord(EH.og, { ...w, y: w.y - top + y0 }, fs2, 'clean', 2, la, 1));
  }
  L.forEach(w=>{
    const sung = t >= w.s, cur = sung && t < Math.max(w.e, w.s + 0.12), state = w.key && sung ? 1 : cur ? 1 : sung ? 2 : 0;
    let a = la, sc = w.key && sung ? 1.16 : 1;
    if(ES.textStyle === 'pop'){ if(!sung) return; const since = t - w.s; a *= Math.min(1, since/0.06); sc = 0.7 + 0.3*EH.EASE.outBack(Math.min(1, since/0.16)); }
    else if(ES.textStyle === 'karaoke' && cur) sc = 1.08;
    EH.drawWord(EH.og, w, fs, ES.textStyle, state, a, sc);
  });
}

/** the subject tools are here (the phone cuts the picture) */
const popReady = () => !!EH.popMask;

return { ...C, subjectPop, photoBoxes, brandFinish, keptSweep, putFile, ttsMake, drawCaptions, popReady };
}
