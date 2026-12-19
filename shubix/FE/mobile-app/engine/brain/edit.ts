// The edit's core (how a Reel's shots are chosen and placed) is ONE copy for the website and the Android app since
// 2026-12-17: Shared/video-engine/src/editBrain.ts (the app links it as @mobile/video-engine: no copy). This file gives it what lives
// in the app's own packages; the app's own parts come through EH as before.
// @ts-nocheck
import { createEditBrain as createSharedEditBrain } from '@mobile/video-engine';
import { TR_DUR } from '@mobile/core/lib/shaders';
import { sfxRecorded } from '@mobile/core/lib/sfx-recorded';
import { describeCut, soundMap, sectionsOf } from '../components/studio/soundmap';

export function createEditBrain(ES, EH){ return createSharedEditBrain(ES, EH, { TR_DUR, sfxRecorded, describeCut, soundMap, sectionsOf }); }
