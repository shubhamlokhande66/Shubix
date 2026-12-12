// Ask Shubix: what the person says, asked and charged, planned and applied. The page and the phone's own engine share it; what is drawn is theirs.
// @ts-nocheck
export function createChatBrain(ES, EH){
// the last chatSend changed the Reel itself, with no Shubix AI plan: chatApp hands the phone the new shots (engine.ts alike)
let localDone = false;
async function chatApp(text){
  const before = ES.chatMsgs.length;
  localDone = false;
  await chatSend(text);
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
  if(!applied && localDone && ES.edit.length) return { applied: true, answer: said || 'Done ✓' };
  return { applied, answer: applied ? 'Done ✓ Your Reel is edited the way you asked' + (ES.director && ES.director.story ? ': ' + ES.director.story : '.') : said || (ES.chatWaiting ? 'Shubix is still working on it. Ask again in a moment.' : 'OK') };
}
// what the Reel is now, sent with an Ask Shubix change: the server says when its answer is that same Reel and changes
// nothing (chat.unchanged), and the chat says so instead of offering a plan that is the Reel as it is (the website's, 2026-11-23)
const chatCurrent = () => ES.edit.slice(0, 150).map((e, i) => ({ i, clip: 'c' + (e.src + 1), at: +e.in.toFixed(2), transition: e.tr || 'hard', effect: e.efx || 'none', speed: EH.speedKey(e.sp) }));
const CHAT_SAME = 'Sorry, I didn\'t get that, or your Reel is already that way. Tell me how it should feel, for example "faster cuts" or "more of the beach". No credit was used for this.';   // (boards Desk-3 / Phone-2: the server gave the credit back: nothing changed)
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
async function chatSend(text){
  EH.remakeOk();
  text = String(text || '').trim().slice(0, 300); if(!text || ES.chatWaiting) return;
  if(EH.aiHeldBack()){ EH.chatSay('me', text); ES.chatMsgs.push({ at: Date.now(), who: 'me', text }); chatAnswer('Your song or clips changed. Go on with Next to make a new Reel first.'); return; }
  EH.chatSay('me', text); ES.chatMsgs.push({ at: Date.now(), who: 'me', text });
  EH.chatInputClear();
  const ready = ES.buf && ES.sources.length && ES.edit.length && !ES.recording;
  // Explicit, deterministic visual edits are applied locally on every plan. They do not need
  // a model round-trip, a credit check or a server upload; verify the full scope before replying.
  // slow motion asked for in words: done here at once, for everyone, with no Shubix AI and no credits. The Reel's
  // length is the create flow's on the phone, so it stays as it is (the website makes it longer where the clips allow)
  const slow = EH.slowWish(text);
  if(ready && ES.kind !== 'talk' && ES.mode !== 'copy' && slow !== null){
    if(slow === !!ES.slowAll){ chatAnswer(slow ? 'Your Reel is already in slow motion. Say "normal speed" to take it back.' : 'Your Reel already plays at normal speed.'); return; }
    if(ES.playing) EH.stopAll();
    ES.slowAll = slow; EH.makeEdit();
    const n = ES.edit.filter(e => e.sp === EH.SPEED.slow).length;
    if(slow && !n){ ES.slowAll = false; chatAnswer('I could not put this Reel in slow motion.'); return; }
    EH.saveNow(); localDone = true;
    chatAnswer(slow ? 'Done ✓ ' + (n === ES.edit.length ? 'Every shot' : n + ' of ' + ES.edit.length + ' shots') + ' now plays in slow motion (half speed). Your Reel stays as long as it was. No Shubix AI credits used. Say "normal speed" to take it back.'
      : 'Done ✓ Your Reel plays at normal speed again. No Shubix AI credits used.');
    return;
  }
  const localVisualIntent = EH.parseDirectorVisualIntent(text);
  const hasLocalVisualIntent = !!(localVisualIntent.openingText || localVisualIntent.squareFrameAll
    || localVisualIntent.transitionAll || localVisualIntent.effectsAll);
  // photo boxes asked in words: made on this device, no credits (the website's)
  if(ready && localVisualIntent.photoBoxes && ES.kind !== 'talk'){
    const before = EH.histSnap(); if(ES.playing) EH.stopAll();
    const r = await EH.photoBoxes();
    if(r && r.shots.length){ EH.hist.u.push(before); if(EH.hist.u.length > EH.HIST_MAX) EH.hist.u.shift(); EH.hist.r = []; EH.hist.cur = EH.histSnap(); EH.hist.cand = ''; EH.histUI(); localDone = true;
      chatAnswer('Done ✓ Photo boxes on shot' + (r.shots.length > 1 ? 's ' : ' ') + r.shots.map(i => i + 1).join(', ') + ': five boxes with pictures from your other clips pop in on the beat. No Shubix AI credits used.'); }
    else chatAnswer(r ? 'This Reel has no shot long enough for photo boxes (about 1.2 s). A longer song part or longer clips help.' : 'I could not make the photo boxes this time. Please try again.');
    return;
  }
  if(ready && hasLocalVisualIntent){
    try{
      const before = EH.histSnap();
      const localSlots = ES.edit.map(shot => ({ tr: shot.tr || 'hard', fx: shot.efx || 'none', effect: shot.efx || 'none' }));
      if(ES.playing) EH.stopAll();
      const applied = EH.applyChatVisualIntent(localVisualIntent, localSlots);
      if(!applied) throw new Error('No supported visual change was detected.');
      EH.hist.u.push(before); if(EH.hist.u.length > EH.HIST_MAX) EH.hist.u.shift();
      EH.hist.r = []; EH.hist.cur = EH.histSnap(); EH.hist.cand = ''; EH.histUI();
      EH.saveNow();
      localDone = true;
      chatAnswer('Done ✓ Applied ' + applied + ' to the current Reel on this device. No Shubix AI credits used.');
    }catch(error){
      chatAnswer('I could not verify that every requested change was applied. ' + String(error && error.message || error));
    }
    return;
  }
  // no Shubix AI in this plan (Free): the phone's own changes, and the way to get the AI
  if(!ES.aiOn){
    const did = EH.chatLocal(text);
    if(ready && did.length){ EH.makeEdit(); localDone = true; }
    chatAnswer((did.length ? 'Done ✓ I used ' + did.join(' and ') + ' (on your phone). ' : '') + (EH.aiLocked() && EH.IN_APP ? 'Changing the Reel from your words is Shubix AI, which is not on your plan.' : EH.aiLocked() ? 'Changing the Reel from your words is Shubix AI: it is in the Editor and Pro plans.' : 'Shubix AI is off for this Reel, so I can only switch the style (say "faster" or "calmer") or make a new version.'));
    if(EH.aiLocked() && !EH.IN_APP) EH.chatLink('See Editor & Pro');
    return;
  }
  if(!ready){ ES.wish = ES.chatMsgs.filter(m => m.who === 'me').map(m => m.text).join(' · ').slice(-800); chatAnswer('Got it! I\'ll edit your Reel this way as soon as it is made.'); return; }
  // Shubix AI's question for this Reel answered ✕ (or too few credits): said plainly, and how to go on (the website's, 2026-11-26).
  // Asked again on each message here (the app has no "waits for Shubix AI" bar), so sending it again is the way back
  if(!EH.aiReelOk() && !(await EH.aiGate(true))){
    const cost = EH.aiCostOf('reel'), bal = EH.aiBal();
    if(cost && bal !== null && bal < cost){ chatAnswer('Shubix AI needs ' + EH.creditWord(cost) + ' for this Reel and you have ' + EH.creditWord(bal) + '. Your Reel stays as your phone made it: I can still switch its style (say "faster" or "calmer").'); return; }
    chatAnswer('Paused, as you asked: Shubix AI has not changed this Reel and no credits were used. To let Shubix AI do it, send your message again and tap Use.'); return;
  }
  // the Reel has no Shubix AI plan yet: this message is how Shubix AI makes it (the Reel's credits, agreed just above), not a
  // change of it: no second question, no second charge (the server: direct route), the whole Reel planned with it (the website's)
  const firstPlan = ES.dirPlannedReel !== EH.reelIdNow() && !ES.dirBusy;   // a plan on its way: that one pays the Reel, this message is a change
  // what this change costs, asked first: a few named shots or the whole Reel
  const size = firstPlan ? 'big' : EH.chatSize(text), freeN = EH.aiFreeChats(), free = bal0 => bal0 !== null && (ES.chatUsed || 0) < freeN, bal = EH.aiBal();
  const cost = firstPlan || free(bal) ? 0 : EH.aiCostOf(size === 'small' ? 'small' : 'big');
  if(firstPlan){ /* part of the Reel's own plan */ }
  else if(free(bal)){
    const left = freeN - (ES.chatUsed || 0) - 1;
    const ok = await EH.askCredits({ title: size === 'small' ? 'A small change · free' : 'Change the whole Reel · free', text: (size === 'small' ? 'Shubix changes only the shots you named; the rest stays as it is. ' : 'Shubix plans the whole Reel again with what you asked. ') + 'Your plan has ' + freeN + ' free changes per Reel: this one is free, ' + (left ? left + ' more free after it.' : 'after it each change uses credits.'), bal, ok: 'Make the change', no: 'Cancel' });
    if(!ok){ chatAnswer('OK, nothing changed.'); return; }
  } else if(!cost || bal === null){
    const ok = await EH.askCredits({ title: size === 'small' ? 'A small change' : 'Change the whole Reel', text: (size === 'small' ? 'Shubix changes only the shots you named; the rest stays as it is. ' : 'Shubix plans the whole Reel again with what you asked. ') + (cost ? 'It uses ' + EH.creditWord(cost) + '. If it fails, no credits are used.' : 'Included in your plan.'), bal, ok: 'Make the change', no: 'Cancel' });
    if(!ok){ chatAnswer('OK, nothing changed.'); return; }
  } else if(cost && bal !== null){
    if(bal < cost){ chatAnswer('This change needs ' + EH.creditWord(cost) + ' and you have ' + EH.creditWord(bal) + '.'); if(!EH.IN_APP) EH.chatLink('Top up'); return; }
    const ok = await EH.askCredits({ title: size === 'small' ? 'A small change' : 'Change the whole Reel', text: (size === 'small' ? 'Shubix changes only the shots you named; the rest stays as it is. ' : 'Shubix plans the whole Reel again with what you asked. ') + (freeN ? 'The ' + freeN + ' free changes for this Reel are used, so this' : 'It') + ' uses ' + EH.creditWord(cost) + '. If it fails, no credits are used; Undo is free but does not give them back.', bal, after: bal - cost, ok: 'Use ' + EH.creditWord(cost), no: 'Cancel' });
    if(!ok){ chatAnswer('OK, nothing changed and no credits used.'); return; }
  }
  ES.chatCost = cost; const n = ++ES.chatN, id = EH.newId();
  if(size === 'small') return chatPatch(text, n, id);
  EH.chatLocal(text);
  ES.wish = ES.chatMsgs.filter(m => m.who === 'me').map(m => m.text).join(' · ').slice(-800);
  ES.chatAsk = { n, id, text, current: ready ? chatCurrent() : null };
  ES.chatWaiting = true; ES.chatPending = null; EH.chatUiBusy(true); EH.chatSay('ai', 'Planning your Reel: checking every clip', true);
  ES.dirFailedKey = ''; ES.paceFailedKey = '';
  const asked = ES.chatMsgs.length;
  EH.makeEdit();
  // the plan comes after the AI has looked at the clips: if it has not yet (it was only agreed to just now), it looks now
  if(ES.sources.some(s => !s.ai && !s.aiFailed && !s.removed)) EH.aiRun();
  // an answer that never comes: not a spinner for ever. While the clips are still being looked at, nothing else can start: wait for them
  const noAnswer = () => { if(!ES.chatWaiting || ES.chatMsgs.length !== asked) return; if(ES.aiBusy) return void setTimeout(noAnswer, 15000);
    EH.chatFail(ES.dirBusy || ES.paceBusy ? 'Still working on it… it is taking longer than usual. I\'ll keep going; you can ask again in a moment.' : ES.director && ES.director.key === EH.dirKey() ? 'Your Reel is updated.' : 'Shubix could not change the Reel right now. Try again in a moment.'); };
  setTimeout(noAnswer, 120000);
}
function chatAnswer(text){ EH.chatClearWait(); EH.chatSay('ai', text); ES.chatMsgs.push({ at: Date.now(), who: 'ai', text }); ES.chatWaiting = false; EH.chatUiBusy(false); }
/* Shubix AI's history: what it did to this Reel (looked at the clips, chose the pace, planned the shots, could not and left
 * the phone's edit), kept with the Reel and shown in Ask Shubix (the website's aiLog) */
function aiLog(text){ const last = ES.chatMsgs[ES.chatMsgs.length - 1]; if(last && last.text === text) return; ES.chatMsgs.push({ at: Date.now(), who: 'ai', text, log: true }); }
  return { chatApp, chatPatch, chatSend, chatAnswer, aiLog, chatCurrent, CHAT_SAME };
}
