// The small rules of the phone's engine.
// Its rules are ONE copy with the website since 2026-12-17: Shared/video-engine/src/partsBrain.ts (createSmallBrain). Here only
// what is the app's own.
// @ts-nocheck
import { createSmallBrain as createSharedPart } from '@mobile/video-engine';
import { avgLook } from '@mobile/video-engine';


export function createSmallBrain(ES, EH){
const S = createSharedPart(ES, EH);
  // what the person chose, not what the engine worked out from it (the website's inputSig: better beats moved the best
  // part's start after Shubix AI made the Reel, and it said "You changed your Reel")
  const inputSig = () => { const S0 = EH.sec, S = S0 && typeof S0 === 'object' ? S0 : null; return [ES.song && ES.song.file ? S.fileFp(ES.song.file) : '', ...(S ? [(+S.len || 0).toFixed(2), S.auto ? 'auto' : (+S.start || 0).toFixed(2)] : [(+ES.secStart || 0).toFixed(2), ES.buf ? ES.buf.duration.toFixed(2) : '']), ...EH.clipNames()].join(';'); };

return { ...S, avgLook, inputSig };
}
