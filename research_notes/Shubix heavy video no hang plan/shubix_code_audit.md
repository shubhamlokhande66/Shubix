# Shubix code audit: where heavy video work happens (Android app vs website)

Read-only audit, 2026-12-07, branch `feat/android-web-parity`. Paths are relative to `shubix/`.
Time figures are **estimates** from the code paths and typical mid-range phone throughput (nothing was run).
Section 9 lists what to log on a real phone to replace them with measurements.

---

## 0. Summary

Why "Copy a Reel" and "Beat Reel with Shubix AI" take about 2 min on desktop web but about 30 min on Android:

1. **Each clip is read one at a time, and the steps inside a clip run one after another.**
   `nativeEngine.clips()` awaits `readClip` for each clip in turn (`FE/mobile-app/lib/nativeEngine.ts:590-597`).
   For a heavy 4K HDR clip, `readClip` does:
   - full transcode 4K HDR to 1080p (with tone mapping),
   - then a second full transcode 1080p to 960p,
   - then a full decode for the scan,
   - then another full decode for faces,
   - then the audio decode.

   Nothing overlaps. That is roughly 30-70 s per heavy clip, and 20-28 clips come to **10-30+ min**.
   The website reads 2-3 clips at a time. On desktop it decodes the original once, with motion and faces in the same pass, and makes the copy in the background.
2. **Bug in `readFrames` (`FrameReader.kt:16-66`): the first frame of each request is decoded from the start of the file.** The seek only happens when `lastPts >= 0`. Every single-frame request at time t therefore decodes every frame in 0..t. This hits:
   - `ClipScan.grabHist` scene bisection: one new decoder per step;
   - Copy a Reel `looks()`: 24 requests, each one frame at 1080 px;
   - `copyAfterEdit` framesOf: up to 16;
   - `popMask` / `popCut` (subject pop): up to 6 on every new edit;
   - the first chunk of each 150-frame `small()` request.

   On a 30 s reference Reel this costs tens of thousands of wasted frame decodes, roughly 1-3 extra minutes.
3. **The AI phase on Android uses the older, serial `aiRun`** (`engine/brain/ai.ts:69-115`):
   - one clip's AI frames at a time, then rank batches one at a time;
   - `hearSong()` is awaited inside `paceRun` and `directorRun`.

   The website's `aiRun` (`web engine.ts:2770-2830`) frames 2-3 clips at a time, sends up to 3 rank requests at once and hears the song in parallel. This adds about 30-90 s on Android and breaks the "two engines alike" rule.
4. **Preview freezes**, in the Android app and on phone web. The main causes:
   - beat cuts on files that are not the 960p copy;
   - per-shot item and effect-chain churn in `CompositionPlayer`;
   - background `MediaMetadataRetriever` per-frame work (smooth copies, video layers, person mask) competing with the player;
   - full composition reloads each time a smooth copy finishes;
   - on phone web: up to 4 `<video>` decoders plus 2 clip readers plus WebCodecs copy encoders at once.

---

## 1. Android pipeline map: Create, Make Reel, editor

All JS runs on the Hermes JS thread. Heavy work goes over HTTP to `127.0.0.1` (`FileServer.kt`). There is one thread per connection, guarded by the semaphores `decoders=3` and `copies=1` (`FileServer.kt:43-44`).

### 1.1 Song (both modes), started when the song is picked (`[kind].tsx:135-147` `hear()`)

| Step | Where | Blocking? | What crosses Kotlin to JS |
|---|---|---|---|
| decode the whole song to float PCM | `nativeEngine.ts:313`, `/sound` in `FileServer.kt:207-215`, `SoundReader.kt:15` | awaited | all samples as float32 (a 3 min stereo 44.1 kHz song is about **63 MB**) |
| `pcmOf` deinterleave, phase check, mono mix | `nativeEngine.ts:67-91` | JS loops over every sample (3 passes) | – |
| `instaCardStart` (JS) | `nativeEngine.ts:317` | | |
| beat analysis | `analyse()` at `nativeEngine.ts:301-308` POSTs the mono floats back to Kotlin `/song` (`SongAnalysis.kt`) | awaited, **no semaphore** | mono goes JS to Kotlin (~32 MB), JSON comes back |
| `useSection` with a part chosen runs `analyse` again on the part | `host.ts:166-194` (line 180) | awaited | |

Hermes memory: channels plus mono plus the raw buffer is about 130-170 MB for a 3-4 min song. This risks GC pauses on low-RAM phones.

### 1.2 Copy a Reel only: reading the reference Reel (`nativeEngine.ts:452-492` `ref()`), after `song()`

Order, all sequential:

1. `/probe`.
2. `readSound(path)`: the reference's PCM into JS (`:465`).
3. `analyse` (Kotlin), then `onsetCurve` and `soundMap` (JS, `:468-471`).
4. `/scan` on the **reference file itself** (`:475`). Its frames are decoded at 128x72 (`FrameReader.kt:83-92`):
   - `scanTimes(dur)`: 1/30 s steps for dur ≤ 12 s, 1/12 s for a 30 s Reel (`ClipScan.kt:111-116`);
   - plus `findScenes` bisection: for every cut, up to 8 `grabHist` calls, each `readFrames` with **one time** (`ClipScan.kt:48-57`, `FrameReader.kt:89`). Each call means a new `MediaMetadataRetriever`, `MediaExtractor` and `MediaCodec`, then a **decode from frame 0 to t** (bug in §3).
5. `readReel` (`Shared/video-engine/src/refReader.ts:331+`) calls back into `framesOf` (`nativeEngine.ts:331-341`). Each call is an HTTP POST `/frames` that sends **raw RGBA** back:
   - letterbox: 12 frames at 64xSH (`refReader.ts:338`);
   - `frameCuts`: **every frame at 30 fps** at 64x114, in 150-frame requests (`refReader.ts:231-235`). For 30 s that is 900 frames in 6 requests, ~26 MB RGBA into JS, and JS pixel loops per frame (greyOf, colourGrid, histogram, 16x28 cells, blend check).
   - cut frames: 15 per cut (`CUT_K=7`, `refReader.ts:17`, `:365-366`). One request, sorted, chunked by 150;
   - zoom/move frames: up to 9 per shot (`:426-432`);
   - **`looks`: up to 24 frames, each its own request, at `LW = min(w,1080)`** (`nativeEngine.ts:479`):
     - ~8.3 MB RGBA each at 1080x1920 (up to ~200 MB through HTTP into JS);
     - each decoded from frame 0 to t;
     - `lookOfPic` (`nativeEngine.ts:388-399`) then shrinks it in JS to 96 px plus a 96x96 crop.
6. `readRefLook` (`:404-423`) runs in the background after `ref()` returns: 10 frames as JPEGs at 512 px (`/aiframes`), then `/api/studio/ref-look`. `ready` waits for it, up to 60 s (`:632`).

`[kind].tsx:104-107,141`: `readRef` is awaited inside `hear()`, so the clips step's reading queue waits behind it.

### 1.3 Clips: `readClips` (`[kind].tsx:162-209`) runs in the background `queue` as soon as clips are picked

1. `keepPickedAssets` (`lib/projects.ts:31-40`) **copies every picked file** into `documents/projects/<draft>/`, all at once (`Promise.all`). With 28 4K clips that is several GB of file I/O. expo-image-picker already cached a copy, so this is the second copy.
   - The copy cache in `/copy` is keyed on `path + length + lastModified` (`FileServer.kt:187`).
   - A new draft therefore gets new paths and redoes **every transcode** for the same clips.
2. `engine.choose(...)`, then `engine.clips()`, which is `nativeEngine.clips` (`:580-606`): **a `for` loop, one clip at a time** (`:590-597`). `readClip` (`:542-579`) does:

| # | Step | Code | Resolution | Pass |
|---|---|---|---|---|
| a | `/probe` | `FileServer.kt:64-76`; `VideoFacts.kt:13` reads ≤240 + ≤3000 samples from the container | – | demux only |
| b | **edit copy** if `editCopyOf` says heavy (HDR, 10-bit, 4:2:2, VFR, >31 fps, >4K, or >1080p at >20 Mbps) | `nativeEngine.ts:57-64`, `:559-562`; `/copy` `FileServer.kt:179-194`; `EditCopy.kt:29-60` (Media3 Transformer, `HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL`, Presentation ≤1920 long side, FrameDrop to 30, 0.5 s GOP, ≤10 Mbps) | decode **4K HDR 10-bit (60 fps)**, GL tone map + scale, encode **1080p30 H.264** | full transcode, **blocking**, `copies` semaphore = 1 |
| c | **preview/small copy** whenever the long side is >1104 px | `previewCopyOf` `:49-55`; `smallCopy` `:176-186`, **awaited** at `:564`. The input is the edit copy from (b) when one was made. | decode 1080p, encode **960x540 30 fps, 3 Mbps, GOP 0.25 s** | second full transcode, **blocking** |
| d | `/scan` on the 960 copy | `:566`; `FileServer.kt:132-140`; `FrameReader.kt:83-92`; `ClipScan.kt:119-134` | decode **all** frames of the 960 copy (gaps < 2 s mean no seek, so every frame is decoded). Frames used: at 1/30 s for ≤12 s clips, 1/12 s at 30 s. Each is converted by `toRgba` to 128x72, then shrunk to 48x27 in Kotlin. Plus `grabHist` for each detected cut (§3 bug). | full decode #1 |
| e | `/faces` on the 960 copy | `:568`; `FileServer.kt:100-109`; `FrameReader.kt:110-119`; `ClipFaces.kt` | decode all frames again. One face frame every max(0.4, dur/60) s (60 frames for 30 s) at ≤480 px. BlazeFace (ONNX, CPU) runs on 1 region, or **4 regions** for frames with an aspect ratio over 1.3 (`ClipFaces.kt:62-64`). | full decode #2 |
| f | `readSound(from)`: **original** file audio to float PCM into JS, then `reactionsOf` in JS | `:576`; `reactions.ts:19` | a 30 s stereo 48 kHz clip is ~11.5 MB into JS | audio decode |

   - `host.ES.sources` holds `path` = the edit copy for heavy clips, the **original** otherwise. `soundPath` is the original.
   - `values.clipPcm` (`host.ts:27-29`) decodes the clip audio **again** later for the mix, because `readClip` threw the PCM away.
3. `engine.copies()` makes `sources[].uri` the edit copy (`[kind].tsx:197-199`).

**Passes for one 30 s 4K60 HDR iPhone clip before the Reel is shown:**

| Pass | What | Size and frame count |
|---|---|---|
| 1 | transcode: decode 4K HDR, tone map, encode | 3840x2160 10-bit, ~1800 frames decoded and tone-mapped on the GPU; FrameDrop runs after Presentation, so all 1800 are scaled before half are dropped. Encode 1080p30, 900 frames. |
| 2 | transcode: decode 1080p, encode 960p | 900 + 900 frames |
| 3 | decode 960p for scan | 900 frames; 360 of them converted to 128x72 RGBA in Kotlin |
| 4 | decode 960p for faces | 900 frames; 60 converted at 480x270, 60-240 BlazeFace runs |
| 5 | AAC audio decode | about 11.5 MB of floats sent into JS |
| 6 | (later, AI) `/aiframes` from the 960 copy | 3-5 frames as 384 px JPEG. The first time is decoded from 0 to t; the next ones seek, since the gaps are > 2 s. |
| 7 | (later, auto subject pop on each new edit ≥ 8 s) `/popmask` on `src.path` | the **1080p edit copy** (or the original for non-heavy clips). Up to 3 shots x 2 frames, each **decoded from 0 to t** at 320x320 output. |
| 8 | (Copy a Reel, `copyAfterEdit` on each new edit) `framesOf(src.path, 240, ...)` | up to 16 single-frame requests on the 1080p copy or **4K original**, each decoded from 0 to t |

So, before the editor opens: **2 full transcodes and 2 full decodes of the clip**, plus up to ~8 partial decode-from-zero passes.
The website (phone) does: 1 transcode (to 960p), 1 decode of the copy (motion and faces in one pass), then AI frames from the copy.
The website (desktop) does: 1 decode of the original (motion and faces in one pass) plus a background copy.

### 1.4 Make Reel (`[kind].tsx:274-379`)

1. `await queue.current` (`:304`): waits for all clip reading.
2. `engine.ai()` → `host.runAi()` (`host.ts:141-148`) → `brain.aiRun()` (`ai.ts:69-115`):
   - **frames for each clip in turn** (`ai.ts:80`): `aiFrames` (`nativeEngine.ts:220-229`) sends one `/aiframes` request per clip;
   - **rank-shots in batches of 12, one at a time** (`ai.ts:82-98`);
   - compare-shots, ≤30 s (`ai.ts:54-68`);
   - after that `aiDone` → `makeEdit` → `paceMaybe` → `paceRun`: **awaits `hearSong()`** (≤45 s, `ai.ts:164`), then `/pace` (≤25 s);
   - then `directorRun`: `await hearSong()` again (cached), then `/direct` (≤240 s, `ai.ts:206-209`).

   `runAi` polls `aiBusy` every 100 ms for up to 240 s (`host.ts:146`).
3. `withPreviews` (`[kind].tsx:331-335`): `engine.previews()` waits up to 180 s. The previews were already made in `readClip`, because `smallCopy` was awaited, so this returns at once.
4. `engine.ready()` (`nativeEngine.ts:632`):
   - waits up to 60 s for `refLook` (Copy a Reel);
   - `applyRefLook`;
   - `refBoxes`.
5. Each `makeEditNow` ends in `reel.ts:366-369`, which calls `paceMaybe`, `directorMaybe` and **`copyLookSoon`**, which fires `copyAfterEdit` (§1.3 #8).
   `autoFinish` → `subjectPop(true)` (`core.ts:387`, `682-703`) runs `popMask` decode-from-zero requests on every new `editGen`.

The website runs this phase with parallel framing (READ_AT_ONCE = 2-3 workers), 3 rank requests at once, and `void hearSong()` in parallel (web `engine.ts:2783-2814`).

### 1.5 Editor preview (Android app)

- `app/editor.tsx:72-77` builds `previewSpec`, which loads `ShubixPreviewView` (`ShubixVideoModule.kt:248-254`, `ShubixPreviewView.kt:77-83`).
  - This is a Media3 `CompositionPlayer` on a 540-wide composition.
  - Each shot is its own `EditedMediaItem` with clipping and **its own effect list**: keyframes, shaders, look, overlays, texts (`ShubixVideoModule.kt:420-511`, sequence at `:548`).
- Files used: `previewUri(c)`, the 960 copy if present (`lib/video.ts:153-158`). Otherwise `c.uri`: the 1080p edit copy, or the **original** for non-heavy clips.
- Smooth slow-mo preview: `smoothPreviewOf` (`video.ts:168-179`) queues `makeSmoothCopy` at 960 (`SmoothCopy.kt:23-110`), one at a time. Each finished copy fires `smoothReady`, which bumps `smoothN`, which rebuilds the spec and **reloads the whole composition** (`editor.tsx:72-77`).
- `makeSmoothCopy` reads **every source frame with `MediaMetadataRetriever.getScaledFrameAtTime(OPTION_CLOSEST)`** (`SmoothCopy.kt:54`). Each call seeks to the previous sync frame, decodes up to the target, and does a Bitmap `getPixels` and a JS-free CPU blend.
- Overlays during preview:
  - "behind" texts use `PersonMask` with MMR at 320, plus ML Kit selfie segmentation on a worker (`PersonMask.kt:43-66`);
  - video layers use `VideoFeed` with MMR `OPTION_CLOSEST` **per frame** (`StudioLayers.kt:258-286`).

### 1.6 Export (Android app)

- `lib/video.ts:47-104`:
  - reverse copies: MMR per frame (`ReverseCopy.kt`);
  - smooth copies at 1920 from the export uri, one at a time, awaited, MMR per frame (`video.ts:82-90`);
  - then Transformer on `buildComposition` (`ShubixVideoModule.kt:290-330`). It reads `uri` (the 1080p edit copy, or the original) per shot and re-opens and seeks for each item.
- With video layers: `ExactFeed` MMR `OPTION_CLOSEST` per output frame (`StudioLayers.kt:240-251`).
- With "behind" texts: `PersonMask(exact=true)` per frame.
- Afterwards, `checkExport` runs `/scan` on the exported file, a full decode (`nativeEngine.ts:637-654`).

---

## 2. Website pipeline (for comparison)

- `engine.ts:1338` `READ_AT_ONCE` is 2 on phones and 3 on desktop.
- `compressHighResolutionPreview` (`engine.ts:1671-1693`):
  - heavy clip on desktop with a working decoder: read the original now, `bgCopy` the edit copy (one at a time, in the background);
  - phone: copy first (`makeEditCopy`), then read from the 960p copy;
  - non-heavy clip that needs a light copy: on a phone with a fast encoder, `await lightCopy` (960p); otherwise `bgCopy`.
- `clipReader` (`engine.ts:990-1014`): mediabunny WebCodecs; `light` reads the 960 copy when `maxSide ≤ 960`.
- `scanMotion` (`engine.ts:1016`) runs **motion and faces in one decode** on phones and for 4K (`engine.ts:1795-1800`). On desktop below 4K it runs 2 decoders in parallel.
- `aiFrames` (`engine.ts:2721-2733`): 768 px reader on the light copy, 384 px JPEG through a canvas.
- `aiRun` (`engine.ts:2770-2830`): parallel framing workers, 3 rank requests in flight, `void hearSong()`.
- Reference Reel: mediabunny `fs.small` / `fs.looks` (`engine.ts:8311-8325`). Looks are read "one big frame at a time" from one open decoder. There is no decode-from-zero per frame.
- Preview: 2D canvas at half size (540x960, `PREVIEW_SCALE` `engine.ts:5293-5295`). 3 lazy `<video>` per clip, at most `PLAYERS_MAX` = 4 loaded on phones and 8 on desktop (`engine.ts:5313-5323`). `prepare` waits for a frame and a seek (`:5326-5337`).

---

## 3. Kotlin per-request behaviour

Every `/frames`, `/aiframes`, `/faces`, `/scan`, `/popmask`, `/popcut` request calls `readFrames` (`FrameReader.kt:16-66`), which does this each time:

- a new `MediaMetadataRetriever` (only to read the rotation) (`:17-19`);
- a new `MediaExtractor` and a new **`MediaCodec` created and configured with ByteBuffer output (no Surface)** (`:20-31`).

That is about 30-150 ms of setup per request, plus HW codec instance limits: the semaphore allows 3, and the preview and export use more.

- **Seek logic** (`:38-40`): it seeks only when `lastPts >= 0 && (want < lastPts || want - lastPts > 2 s)`.
  - For the **first** time asked, `lastPts == -1`, so there is **no seek**: it decodes from the first sample up to `want`.
  - For a single-frame request at t = 20 s on a 30 fps file, that is about 600 frame decodes to output one frame.
  - Fix: `source.seekTo(want, SEEK_TO_PREVIOUS_SYNC)` before the loop when `want > first + ~0.5 s`.
- Gaps under 2 s are decoded through, so the whole clip is decoded for scan and faces. That is fine for dense sampling, but scan and faces decode the same file twice, back to back (§1.3 d/e).
- Output conversion: `getOutputImage` then `toRgba` (`:122-146`), a per-pixel absolute `ByteBuffer.get` x3 with nearest-neighbour sampling, only for the frames kept.
  - Cheap at 128x72; ~50-100 ms at 1080x1920 (the Copy a Reel `looks`).
  - Decoding 4K 10-bit in ByteBuffer mode costs extra copies, and 10-bit output that is not YUV_420_888 **throws** (`:123`). That only matters when an original 4K HDR file is read (popMask / framesOf on non-copied paths).
- `jpegsOfFile` (`:95-107`): RGBA to IntArray to Bitmap, then JPEG q72, then base64, then JSON. Small: 3-5 frames per clip, 10 for the reference.
- `facesOfFile` (`:110-119`): `models.fetch` (a download the first time), then BlazeFace on 1 or 4 regions per frame, on CPU ONNX.
- `/copy` (`FileServer.kt:179-194`): one Transformer at a time (`copies` semaphore), each with a new HandlerThread. It **blocks the HTTP request until done** (10 min timeout). The JS await keeps the whole clip loop waiting.
- `/song` and `/speech` read the whole body into a `ByteArray` (up to 230 MB) with no semaphore (`FileServer.kt:141-169`).

## 4. Data crossing Kotlin to JS (Hermes) and JS pixel/sample loops

| What | Size | JS work |
|---|---|---|
| song PCM (`/sound`) | 3-4 min stereo: 60-90 MB float32 | `pcmOf` 3 passes; `soundMap` / `onsetCurve` for the reference; `useSection` slices; `limitStereo` / `wavOf` at export |
| clip PCM (`/sound`, per clip, **twice**: `readClip` `:576` and `clipPcm` `host.ts:27`) | 11.5 MB per 30 s clip | `pcmOf`, `reactionsOf` |
| reference frameCuts (`/frames` 64x114) | ~26 MB per 30 s | per-frame JS loops (`refReader.ts:236-252`) |
| reference cut frames | 15 x cuts x 29 KB | `cutFramesOf`, `motionBetween` |
| reference `looks` | **≤24 x 8.3 MB ≈ 200 MB** (1080 wide) | `lookOfPic` (~0.5 M samples each) |
| `copyAfterEdit` | ≤16 x 240x427x4 ≈ 0.4 MB each | `lookOfPic` |
| `popMask` | 320x320x5 = 512 KB per call, up to 6 per edit | `popScore`, `popSteady` |
| AI frames | base64 JPEG ~20-40 KB per frame | none |
| `/speech` | clip PCM back into Kotlin (talk only) | |

The Hermes cost is modest per item, about 0.1-1 s. The real risks are GC pauses and the 200 MB `looks` transfer. Brain work (`makeEdit`, `buildPlan`, `trackFaces`) runs on the JS thread too, and blocks JS-driven UI while it runs.

## 5. What waits for what (and what could overlap)

```
pick song  -> hear(): /sound -> pcmOf -> /song -> setSong [-> Copy: ref(): /sound,/song,/scan(+grabHist), readReel(/frames x N, looks x24)] -> choose(30s) -> /song(part)
pick clips -> queue: keepPickedAssets(all files, parallel copy) -> for each clip (serial):
                 probe -> /copy edit(1080) -> /copy small(960) -> /scan -> /faces -> /sound
Make Reel  -> await queue -> footage/fit -> ai(): for each clip(serial) /aiframes -> rank x12 (serial batches) -> compare
                 -> pace: await hearSong(/api/studio/song) -> /pace -> director: /direct
           -> previews() (already done) -> ready(): await refLook(<=60s) -> editor
editor     -> copyAfterEdit (frames from 0), subjectPop (popmask from 0), smooth preview copies (MMR) -> each reloads the player
```

What could overlap, without changing results:

- Clip i+1's `/copy` (encoder) with clip i's `/scan` and `/faces` (decoder).
- `/scan` and `/faces` in one decode pass. `scanFile` already streams frames; feed the face sampler from the same `FrameSink`, as the website's `scanMotion(..., faceScanner)` does.
- `/aiframes` for clip i as soon as clip i is read, before Make Reel. Rank-shots only needs it after the gate, and the frames are free.
- `hearSong` in parallel with rank-shots (port the website's `void hearSong()`).
- The reference `/scan` and `readReel` in parallel with `readClips`. Today `readRef` is awaited inside `hear()`, and the clips queue follows it.
- The 1080p edit copy is only needed for **export**, and only for the **ranges used**. It could be made after the Reel is shown, or at export, as a trimmed copy of the used ranges. The analysis and preview need only the 960p copy, which could be made straight from the original with tone mapping in one pass.

## 6. Ranked hot spots, with a cost model

Assumptions: a mid-range Android phone (Snapdragon 7-class), HW HEVC Main10 4K60 decode ~60-120 fps, HW H.264 1080p decode ~300-600 fps, 960p ~500-900 fps (ByteBuffer mode is slower than Surface). `N` is the number of clips; `D` is the clip length (30 s).

| Rank | Hot spot | Code | Cost per unit | Example (N=20 heavy clips, D=30 s) |
|---|---|---|---|---|
| 1 | Serial per-clip reading with 2 transcodes + 2 decodes | `nativeEngine.ts:542-597` | heavy clip: copy1 20-45 s + copy2 5-10 s + scan 3-6 s + faces 3-8 s + sound ~1 s ≈ **32-70 s**. Normal 1080p clip: ≈ 11-22 s | **11-23 min** (heavy); 4-7 min (1080p). It runs in the background from pick time, but Make Reel waits for it. |
| 1b | No HW decoder for Dolby Vision / 10-bit 4K60 on the phone | `EditCopy.kt` | software decode 5-15 fps, so **2-6 min per 30 s clip** | can explain 30+ min by itself; measure per device |
| 2 | readFrames decode-from-zero for single-time requests | `FrameReader.kt:28,38` | ≈ t x fps decoded frames + codec setup per request | Reference (30 s, 25 cuts): grabHist ~25-75 requests x ~450 frames, plus looks 24 x ~450, plus frameCuts chunks +2250 ≈ **25-50 k wasted decodes ≈ 1-3 min**. Each edit: popMask ≤6 + copyAfterEdit ≤16 on 1080p/4K files ≈ 10-60 s of background decoder load per edit |
| 3 | Serial AI phase | `ai.ts:80-98,164,206` | per clip `/aiframes` ~0.5-1 s; 2 rank batches in series; hearSong in series before pace | +30-90 s against the website |
| 4 | Copy a Reel `looks` at 1080 px RGBA, one request each | `nativeEngine.ts:479` | 24 x (codec setup + decode-from-zero + 8.3 MB HTTP + `toRgba` 2 Mpx) | 30-90 s, ~200 MB JS allocations |
| 5 | `keepPickedAssets` copies every original again (a new path per draft also defeats the `/copy` cache) | `projects.ts:31-40`, `FileServer.kt:187` | file copy at ~150-400 MB/s, all at once | 28 x 300 MB ≈ 8 GB, **20-60 s** of I/O plus storage; repeated work for every new Reel from the same clips |
| 6 | Song PCM into JS and back | `nativeEngine.ts:313-323`, `host.ts:180` | 60-90 MB of floats, 3-4 passes in JS | 2-5 s, risk of GC/OOM on low-RAM phones |
| 7 | Clip audio decoded twice | `nativeEngine.ts:576`, `host.ts:27-29` | 11.5 MB per clip each time | 10-20 s across 20 clips |
| 8 | Smooth slow-mo copies via MMR per frame (preview at 960 in the background; export at 1920, awaited) | `SmoothCopy.kt:54`, `video.ts:82-90,168-179` | ~50-300 ms per source frame (decoder per call + seek from sync) | 46 s slowed (Anil case) ≈ 700 source frames → **1-3 min** at export, plus as many preview reloads |
| 9 | Video layers / "behind" texts in export: MMR CLOSEST per output frame | `StudioLayers.kt:240-251`, `PersonMask.kt` | 50-300 ms per frame | a 30 s Reel at 30 fps is 900 frames: **1-4 min** extra export time |

## 7. Preview freeze causes

### Android app (`CompositionPlayer`)

1. **Clips playing without a 960 copy.** `previewUri` falls back to the edit copy (1080p, 0.5 s GOP) or the **original**. A non-heavy 4K SDR file under 20 Mbps gets no edit copy. Long-GOP iPhone files take ~1 s per sync frame.
   - A beat Reel opens a new decoder and seeks for each shot (each shot is a clipped `MediaItem`).
   - At 0.3-0.5 s shots, the decoder cannot keep up.
   - The preview copy is skipped when its plan is null, the copy fails, or `previews()` timed out (180 s).
2. **Per-shot effect lists.** Each item builds new `Effect` objects (`ShubixVideoModule.kt:420-511`). Media3 may rebuild the GL shader programs and overlays when the effects change between items. This needs on-device verification (systrace of `VideoFrameProcessor`).
3. **Whole composition reloads.**
   - Every `smoothReady` (one per slowed shot copy) and every spec change calls `setComposition` and `prepare` (`ShubixPreviewView.kt:77-83`, `editor.tsx:72-77`).
   - 46 slowed shots means 46 reloads while the person watches.
4. **Background decoder contention** while the preview plays:
   - smooth preview copies (MMR, one decoder per frame call);
   - `copyAfterEdit` and `subjectPop` (`/frames` and `/popmask` decode-from-zero, up to 3 at once by semaphore);
   - `checkExport` `/scan`;
   - the HW decoder budget is shared with the player (each `MediaCodec` instance counts).
5. **Overlays doing synchronous CPU work.**
   - Video layers (`VideoFeed`, MMR per frame) and "behind" texts (`PersonMask`) use worker threads, so the picture lags rather than the player stalling.
   - The `exact` export mode sleeps waiting for each frame.
6. **The JS thread is busy** (brain `makeEdit`, `pcmOf`, `lookOfPic`), so controls and timeline UI updates stutter. The player itself runs on the main thread in Kotlin.

### Website on phones (iPhone Safari, Android Chrome)

1. **Decoder budget.** Up to `PLAYERS_MAX` = 4 loaded `<video>`, plus `READ_AT_ONCE` = 2 clip readers (WebCodecs), plus light-copy encode/decode (`lightCopy` / `bgCopy`) all at once.
   - Android Chrome has only a few HW decoders, and a starved player "stayed on its first frame" (comment at `engine.ts:5311`).
   - iPhone: a loaded 4K HEVC player costs ~100-200 MB.
2. **Originals played before their copy exists.**
   - The `bgCopy` path is used when the phone has no fast encoder (`engine.ts:1689-1693`): the copy is "recorded in real time" while the preview plays the original.
   - The desktop-style `bgCopy` for heavy clips is gated by `!phoneLike()`. A tablet or desktop-mode browser would hit it.
3. **`prepare` waits per cut.** For `readyState` up to 6 s and for `seeked` up to 4 s when not in `quick` mode (`engine.ts:5326-5337`). With cold decoders on beat cuts this looks like freezes.
4. **`smoothPic`** (`engine.ts:193-202`) keeps 3 canvases at the video's native size per slowed shot (`e.smo`) and draws them every frame. That means memory and fill rate on iPhone.
5. **`copyLook` / `renderedLook`** (web `core` port, `engine/brain/core.ts:1038-1076` mirrors it): about 55 prepare + draw + `getImageData` calls. Each prepare seeks the shared players; it runs when not playing but holds them.
6. **Hidden tab or app switch** reclaims decoders (see the `bgSeq` retries in `makeEditCopy`).

## 8. Quick-win list (for the plan; not implemented)

1. `FrameReader.readFrames`: seek on the first time asked. Reuse one extractor and codec for a sequence of single-frame asks, for example batched `grabHist`.
2. `readClip`: one combined `/read` op that decodes the 960 copy **once** for scan, faces and the first AI frames.
   - Make the 960 copy straight from the original (tone-mapped) and **defer the 1080p edit copy** to export, trimmed to the used ranges.
3. Pipeline the clips: encoder on clip i+1 while the decoder reads clip i. Keep at most one 4K decode at a time.
4. Port the website's parallel `aiRun` (framing workers, 3 rank requests at once, `void hearSong()`) to `engine/brain/ai.ts`, as AGENTS.md requires. Pre-fetch AI frames during reading.
5. Copy a Reel:
   - `looks` as one `/frames` request with all times, at 192 px plus a Kotlin-side 96x96 centre crop (or compute `lookStats` in Kotlin);
   - run the reference reading in parallel with the clips.
6. Copy cache key by content (size + mtime of the **source asset** + a sample hash), not the kept path. Avoid the second full file copy in `keepPickedAssets` (hard-link or keep the picker cache).
7. Smooth copy and reverse copy: replace MMR per frame with one sequential `MediaCodec` decode of the range (Surface to GL blend). Batch the preview reloads.
8. Decode clip audio once and keep mono 16 kHz for reactions and the mix. Avoid sending the song's float PCM back and forth: do the analysis in Kotlin from the file.

## 9. Telemetry that exists, and what to add to measure on a real phone

What exists:

- **Website:**
  - `life()` stage notes (`engine.ts:79`) in sessionStorage;
  - `rlog` → `window.__shubixReelLog` (`engine.ts:77`, `FE/web-app/lib/reelLog.ts:86`);
  - per-clip `src.readMs` and the "Clip reading speed" perf report via `__shubixReport('perf', ...)` (`engine.ts:1782-1806`, Admin → Errors);
  - `makeEditCopy` logs copy time (`copyT0`, `engine.ts:1587`).
- **Android:**
  - `mobileApi.reelLog(reelId, {step,msg,data})` → `/api/public/reel-log` (`lib/api.ts:105-106`), used only for export (`editor.tsx:1046`, `ExportScreen.tsx:72`);
  - `ShubixVideo.lastExits(since)` → ApplicationExitInfo for ANR, low-memory and crash (`lib/errors.ts:12-15`, `ShubixVideoModule.kt:181`);
  - task popup progress events (`io.task`).
  - **No per-step timings for reading, copying or AI on Android.**

To add (cheap, on Android):

- `Date.now()` around each `readClip` step: probe, copy-edit, copy-small, scan, faces, sound. Also record `ref()` steps and `aiRun` stages (frames, rank, compare, hearSong, pace, direct).
  - Send them once per Reel through `mobileApi.reelLog(id, {step:"read", data:{clip, w,h,fps,hdr,codec, ms:{...}}})`.
- Kotlin side, returned in the JSON of `/copy`, `/scan` and `/faces`:
  - the decoder name (`codec.name`: c2.qti.* versus c2.android.*, which shows a software fallback);
  - frames decoded and wall ms;
  - for `/frames`, frames decoded per frame returned (this shows the decode-from-zero cost).
- Preview: count `onPlayerError` retries, `STATE_BUFFERING` time between shots, and composition loads per minute in `ShubixPreviewView`.
