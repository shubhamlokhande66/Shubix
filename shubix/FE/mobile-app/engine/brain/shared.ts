// The values and small helpers the brain shares (speeds, recipes, the plan's key...). Moved from components/studio/engine.ts.
// Its rules are ONE copy with the website since 2026-12-17: Shared/video-engine/src/partsBrain.ts (createCommonBrain). Here only
// what is the app's own.
// @ts-nocheck
import { createCommonBrain as createSharedPart, FX_NAME } from '@mobile/video-engine';
export { FX_NAME };   // (the editor's timeline reads it from here)
import { planRank } from '@mobile/core/lib/plan-locks';

export function createSharedBrain(ES, EH){
const S = createSharedPart(ES, EH, { planRank });


return { ...S, FX_NAME, get out(){ const [width, height] = S.SIZES[ES.aspect] || S.SIZES['9:16']; return { width, height }; } };
}
