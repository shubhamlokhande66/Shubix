// Making a Reel (makeEditNow, the story's edit, the review) is ONE copy for the website and the Android app since
// 2026-12-17: Shared/video-engine/src/reelBrain.ts (the app links it as @mobile/video-engine: no copy). This file gives it what lives
// in the app's own packages; the app's own parts (its screen, logs) come through EH as before.
// @ts-nocheck
import { createReelBrain as createSharedReelBrain } from '@mobile/video-engine';
import { repace } from '../components/studio/soundmap';
import { TR_DUR } from '@mobile/core/lib/shaders';

export function createReelBrain(ES, EH){ return createSharedReelBrain(ES, EH, { repace, TR_DUR }); }
