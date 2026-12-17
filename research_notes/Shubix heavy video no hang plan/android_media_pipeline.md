# Android media pipeline for heavy phone footage (MediaCodec / Media3)

Context: the Shubix Kotlin engine currently runs, for each heavy clip and one clip at a time, (1) a full transcode to a 1080p H.264 "edit copy", (2) a second full transcode of that copy to a 960p "preview copy", then (3) a frame scan, face detection and audio read. A typical Reel takes about 30 minutes on a phone. These notes collect sourced facts and the techniques they support. Anything not backed by a source is marked as an inference or a gap.

## 1. MediaCodec instance limits, throughput, and whether parallel jobs help

### Takeaway
The OS reports only a "hint for an upper bound" on concurrent codec instances, plus standard PerformancePoints (for example UHD_60 and FHD_120) that a codec claims to cover. Google's own measurements say the **hardware encoder's throughput is the limiting factor** for transcoding without heavy effects. Running two transcodes at once mostly splits one encoder's capacity between them, so the big gain comes from **encoding fewer frames**, not from parallel jobs. I found no trustworthy public per-chip fps tables.

### Cited Findings
- `CodecCapabilities.getMaxSupportedInstances()` "Returns the max number of the supported concurrent codec instances. This is a hint for an upper bound. Applications should not expect to successfully operate more instances than the returned value, but the actual number of concurrently operable instances may be less as it depends on the available resources at time of use." — [MediaCodecInfo.CodecCapabilities](https://developer.android.com/reference/android/media/MediaCodecInfo.CodecCapabilities)
- `VideoCapabilities.PerformancePoint` is a standard set of points defined by pixel count, pixel rate and frame rate. Constants run from SD_24 to UHD_240 (for example `UHD_30`, `UHD_60`, `UHD_120`, `FHD_60`, `FHD_120`, `FHD_240`). A point "represents an upper bound", and `covers(MediaFormat)` / `covers(PerformancePoint)` check whether a codec's advertised point covers a required format. — [PerformancePoint reference](https://developer.android.com/reference/android/media/MediaCodecInfo.VideoCapabilities.PerformancePoint)
- Google: "Transformer relies on MediaCodec for hardware-accelerated decoding and encoding, and OpenGL for processing video frames. Based on our measurements on typical devices, the limiting factor in Transformer's throughput is hardware MediaCodec encoder throughput for use cases without heavyweight effects processing. This is likely to impact other implementations in the same way. For example, the platform compatible transcoding feature has similar performance to Transformer." — [Transformer troubleshooting](https://developer.android.com/media/media3/transformer/troubleshooting)
- Same page: "The demo app's debug preview significantly reduces throughput". Rendering a live preview during an export slows the export. — [Transformer troubleshooting](https://developer.android.com/media/media3/transformer/troubleshooting)
- Same page, on 8K: "even on devices that can capture 8k, it might not be possible to decode and re-encode an 8k video due to exceeding the available hardware codec or RAM resources." — [Transformer troubleshooting](https://developer.android.com/media/media3/transformer/troubleshooting)
- Rough Transformer timings from Google on a **Pixel 9 Pro XL** ("rough estimates"):
  - 10 s 720p H.264 input: transcode to H.265 about 1300 ms; trim 3-8 s about 2300 ms; mute about 200 ms; half-size resize about 1200 ms.
  - 4 s **8K** H.265 input: transcode about 2300 ms; trim about 1800 ms; resize about 3700 ms.

  — [Android Developers Blog, Mar 2025](https://android-developers.googleblog.com/2025/03/media-processing-performance-jetpack-media3-transformer.html)
- FFmpeg's MediaCodec `operating_rate` patch (Tencent engineer, Nov 2024) on an H.264 transcode, device not named: 148 fps with no operating rate set, **239 fps** with it set on the decoder only, **254 fps** with it set on both decoder and encoder. — [FFmpeg-devel patch 2/4](https://ffmpeg.org/pipermail/ffmpeg-devel/2024-November/335683.html); [patch 1/4](https://ffmpeg.org/pipermail/ffmpeg-devel/2024-October/335527.html)
- One device report says its H.264/H.265 hardware encoder is vendor-capped at 1920x1088 and 489,600 macroblocks/s. By the formula 489600 / (ceil(w/16)*ceil(h/16)), that is about **60 fps at 1080p**. This is a single device and not a general benchmark. — reported in [Screen-Recorder issue #70](https://github.com/muhammadhaseebiqbal-dev/Screen-Recorder/issues/70) (single anecdote; low confidence)
- Encapp (Meta/Google engineers' open tool) benchmarks Android encoders at scale. On Pixel 8/9 the hardware H.264 encoder is `c2.exynos.h264.encoder`. — [encapp](https://github.com/JohanBlome/encapp)
- Media3 1.8.0 added `DefaultEncoderFactory.Builder().setEnableCodecDbLite(true)`. It picks the codec and B-frame setting per chipset "using benchmark data from production devices". — [Media3 1.8.0 blog](https://android-developers.googleblog.com/2025/08/media3-180-whats-new.html)

### Inferences
- With the encoder as the bottleneck, the two-pass design (4K to 1080p, then 1080p to 960p) puts every frame of every clip through the encoder **twice**. Making the 960p preview copy in the **same decode pass**, or not making it at all (preview directly from the 1080p copy, or from the original with a scaled decoder Surface), roughly halves encode work. Encoding only the used segments (section 3) removes far more.
- Two parallel transcodes on one SoC share the same encoder block. Expect total throughput to stay flat or rise only a little, with more memory, heat and risk of `MediaCodec.CodecException` / insufficient-resource errors. A sensible policy is **one encode job, plus at most one light decode-only analysis job**, checked against `getMaxSupportedInstances()` and real failures, with a fallback to serial work. (Inference; I found no published A/B measurement.)
- Use `PerformancePoint.covers()` at startup to classify the phone, for example "can decode UHD_60 10-bit HEVC" versus "only FHD_60". Then choose analysis resolution and whether to do work in parallel.
- Back-of-envelope (inference, unverified): a 60 s 4K60 clip has 3600 frames. Even at about 240 fps end-to-end, one full pass takes about 15 s, and two passes over 20+ clips run to many minutes. Throttling and 10-bit HEVC decode make real numbers worse.

### Gaps
- I found no reliable, sourced fps table for 4K HEVC 10-bit decode or 1080p H.264 encode on specific Snapdragon, Exynos, Dimensity or Tensor chips. Measure on target phones with Encapp or a small in-app benchmark, and log results per device model.
- I found no published measurement of 2 parallel MediaCodec jobs versus 1 on a phone.
- Typical `getMaxSupportedInstances()` values per chip were not found (reported values vary by vendor; unverified).

## 2. Fast analysis without full decode (keyframes, scaled frames, operating rate)

### Takeaway
For scanning, faces and choosing shots, decode only what is needed: sync frames, or a scaled frame every N ms, into a small surface. Do not transcode first. `getScaledFrameAtTime` with a SYNC option is Google's recommended thumbnail path. Media3 now ships a `FrameExtractor`. `KEY_OPERATING_RATE` tells the codec to run faster than real time.

### Cited Findings
- `OPTION_CLOSEST` returns "a frame (not necessarily a key frame) ... closest to or at the given time". To reach a non-keyframe, the decoder must decode from the previous sync frame, which makes it slower. `OPTION_CLOSEST_SYNC` / `OPTION_PREVIOUS_SYNC` return only key frames. — [MediaMetadataRetriever reference](https://developer.android.com/reference/android/media/MediaMetadataRetriever); a developer report that CLOSEST_SYNC returns the same keyframe for nearby times: [Expo forum](https://forums.expo.dev/t/videothumbnails-getthumbnailasync-return-only-key-frames-on-android/26292)
- Android docs say to use `getScaledFrameAtTime()` for thumbnails instead of `getFrameAtTime()`. The official media-thumbnails guide uses `getScaledFrameAtTime(..., OPTION_PREVIOUS_SYNC, w, h)` on API 28+. — [Generate media thumbnails](https://developer.android.com/social-and-messaging/guides/media-thumbnails)
- Media3 has a `FrameExtractor`. In Media3 1.10 (30 Mar 2026) it moved to a new module, `media3-inspector-frame` (`androidx.media3.inspector.frame.FrameExtractor`). — [Media3 1.10 blog](https://android-developers.googleblog.com/2026/03/media3-110-is-out.html)
- `KEY_OPERATING_RATE`: the codec needs to know whether the use is real-time playback or full-speed transcoding, and it runs faster when the operating rate is above the frame rate. Measured gain: 148 rising to 254 fps (see section 1). — [FFmpeg-devel patch 1/4](https://ffmpeg.org/pipermail/ffmpeg-devel/2024-October/335527.html)
- Android's low-latency media guidance: set `KEY_OPERATING_RATE` to frame rate times speed, for example 60 fps at 2x gives 120. If it is set too low, "the codec might not decode frames fast enough". — [AOSP low-latency media](https://source.android.com/docs/core/media/low-latency-media)

### Inferences
- **Analysis pipeline proposal:**
  - Run `MediaExtractor` on the **original** file, then `seekTo(t, SEEK_TO_PREVIOUS_SYNC)`.
  - Feed samples to a hardware decoder that outputs to an `ImageReader` / `SurfaceTexture` at about 256-480 px. Scale on the GPU and never make full-size Bitmaps.
  - Set `KEY_OPERATING_RATE` high (many apps pass `Short.MAX_VALUE`, which I could not confirm in docs; otherwise use 2-4x the clip fps) and `KEY_PRIORITY` = 1 (non-realtime).
  - Sample 2-4 frames/s for motion and faces, or keyframes only for a first coarse pass.
  - This avoids encoding entirely, and phone footage usually has a keyframe every 1-2 s. (Inference; the GOP length of phone cameras was not sourced here.)
- Audio for beats and speech can be read with `MediaExtractor` plus an AAC decoder (or copied as-is) **independently of video**. Do not wait for a video transcode before reading it.
- Face detection (ML Kit or similar) should run on these small frames on a background thread pool, with at most one frame in flight per detector.

### Gaps
- I found no sourced per-frame ms cost for `getScaledFrameAtTime` versus a MediaCodec-plus-ImageReader loop. Benchmark locally. (From experience, without a source: MediaMetadataRetriever creates or seeks a decoder per call and is commonly tens to hundreds of ms per 4K frame, while a continuous decoder loop is much cheaper per frame.)
- The cost of skipping non-reference frames (decode only I-frames) was not measured in sources.

## 3. Trimming: transcode only what is used; copy without re-encode

### Takeaway
Transformer **transmuxes** (copies samples with no decode or encode) when the input already matches the output format. It has two experimental fast-trim paths: **trim optimization**, which re-encodes only the first GOP and copies the rest, and **MP4 edit-list trim**. Google Photos cut trim save latency by **64%** with trim optimization. For Shubix this means: pick shots from the light analysis first, then cut and convert only those seconds.

### Cited Findings
- "If the input media format already matches the configurations for audio or video, Transformer automatically switches to transmuxing ... copying the compressed samples ... without modification." — [Transformer transformations](https://developer.android.com/media/media3/transformer/transformations)
- `MediaItem.ClippingConfiguration.Builder().setStartPositionMs(..).setEndPositionMs(..)` removes media outside the range. — [same](https://developer.android.com/media/media3/transformer/transformations)
- `Transformer.Builder.experimentalSetTrimOptimizationEnabled(true)`:
  - It decodes and re-encodes "as little of the video as possible, then stitching the re-encoded data with the rest of the original video".
  - The encoder's level and profile must be compatible with the input. "If the file was originally produced on a device with a different encoder implementation then it's likely that it won't be possible to apply the optimization."
  - It works only for "single-asset MP4 input with no effects except no op video effects and rotations divisible by 90 degrees".
  - On failure it falls back to normal export and reports `ExportResult.OptimizationResult`.

  — [same](https://developer.android.com/media/media3/transformer/transformations)
- In trim optimization only the GOP between the trim start and the next keyframe is re-encoded, so "the encoding latency is roughly constant, regardless of what the input video duration is". — [Android Developers Blog, Mar 2025](https://android-developers.googleblog.com/2025/03/media-processing-performance-jetpack-media3-transformer.html)
- `experimentalSetMp4EditListTrimEnabled(true)` (Media3 1.8.0) makes trim-only edits "significantly faster" by using the existing samples and a pre-roll in the edit list.
  - Some players ignore the pre-roll and play from the earlier keyframe.
  - It is a privacy risk: the "deleted" part is still in the file.

  — [Transformer transformations](https://developer.android.com/media/media3/transformer/transformations); [Media3 1.8.0 blog](https://android-developers.googleblog.com/2025/08/media3-180-whats-new.html)
- Google Photos results:
  - Trim optimization cut save latency by **64%**.
  - The rotation API cut median save latency by **79%**.
  - Memory-video creation latency fell 41% on high-end and 27% on mid-range devices.
  - 1 Second Everyday reported encoding "up to 5x faster" after moving to Transformer.
  - BandLab moved from raw MediaCodec to Transformer in 12 working days and removed native crashes.

  — [Android Developers Blog, Jan 2025](https://android-developers.googleblog.com/2025/01/apps-adopt-transformer-to-support-more-reliable-media-editing-use-cases.html)

### Inferences
- **Biggest win for Shubix:** reorder to analyse (light) → choose shots → convert only the chosen ranges, plus a margin of about ±1 s for later nudges. A 60 s clip that gives 3 s to the Reel then encodes about 5 s instead of 60 s twice, which is **~20x+ less encode work**.
- For the edit copy of a range, scale 4K to 1080p in one Transformer export using `ClippingConfiguration` and `Presentation.createForHeight(1080)`. Keep the 960p preview as a scaled decode of that file at play time, or produce both outputs in one pass with a custom pipeline. Do not chain two transcodes.
- Trim optimization or transmux helps only when the output is the same codec and size as the original. A 4K HEVC 10-bit source going to a 1080p H.264 SDR edit copy must be re-encoded. Use copy or trim optimization only for footage that is already 1080p H.264 SDR (and audio tracks).

### Gaps
- I found no published success rate for trim optimization on non-Google phones' camera files.

## 4. Media3 Transformer performance features (2024-2026), HDR modes, frame-rate cap, pitfalls

### Takeaway
Use Transformer's built-in HDR handling. `HDR_MODE_KEEP_HDR` is the default; OpenGL tone-mapping (API 29+) is the broad fallback; MediaCodec tone-mapping is the best quality but only on some API 31+ devices and HDR-capture devices on API 33+. Media3 1.10 (Mar 2026) adds `setFrameRate()` as a **maximum output frame rate**, which helps with 60/120 fps sources. Codec-reuse fixes landed in 1.10.x.

### Cited Findings
- HDR modes:
  - `HDR_MODE_KEEP_HDR` works on API 31+ when the device has an encoder with `FEATURE_HdrEditing`. If it is not supported, Transformer falls back to OpenGL tone-mapping.
  - `HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL` works on API 29+. If it is not supported, Transformer throws `ExportException`.

  — [Build a video editing app](https://developer.android.com/media/implement/editing-app)
- MediaCodec tone-mapping (`HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_MEDIACODEC`) is "highest quality" but limited to some devices on API 31+, and to all API 33+ devices that can capture HDR. OpenGL works from API 29, on more devices and with more consistent output. — [Tone mapping](https://developer.android.com/media/media3/transformer/tone-mapping); [Supported formats](https://developer.android.com/media/media3/transformer/supported-formats)
- Transformer can rescale with `Presentation.createForHeight(480)` or `ScaleAndRotateTransformation`, which is "useful to save on processing resources ... when dealing with very high resolution input, such as 4k or 8k video". Consecutive matrix effects are merged into one shader. — [Transformer transformations](https://developer.android.com/media/media3/transformer/transformations)
- Media3 1.10.0 (30 Mar 2026): `EditedMediaItem.Builder.setFrameRate()` "can now set a maximum output frame rate for video", helpful for "maintaining performance when increasing media speed with setSpeed()". — [Media3 1.10 blog](https://android-developers.googleblog.com/2026/03/media3-110-is-out.html)
- Media3 1.9.0 (Dec 2025) brought new speed APIs (`setSpeed(SpeedProvider)`). Media3 1.10.x changed codec reuse at frame-rate changes on API < 30 to avoid stutter (#2941, #3120). — [Media3 release notes](https://developer.android.com/jetpack/androidx/releases/media3); [Media3 1.9.0 blog](https://developer.android.com/blog/posts/media3-whats-new)
- Media3 1.8.0 added CodecDbLite (per-chipset codec and B-frame choice). — [Media3 1.8.0 blog](https://android-developers.googleblog.com/2025/08/media3-180-whats-new.html)
- `CompositionPlayer` previews a multi-asset `Composition`, including effects, clipping and sequences, "in real time before exporting". — [Build a video editing app](https://developer.android.com/media/implement/editing-app)
- Pitfalls:
  - The muxer has a stuck-pipeline watchdog, `setMaxDelayBetweenMuxerSamplesMs`. Google warns that "on chipsets where MediaCodec can get stuck you may want to set a larger non-zero timeout" rather than `C.TIME_UNSET`.
  - Device-specific failures should be reported to github.com/androidx/media/issues, and workarounds get added to the library.

  — [Transformer troubleshooting](https://developer.android.com/media/media3/transformer/troubleshooting)
- The current docs reference artifact version `1.11.1`. — [Build a video editing app](https://developer.android.com/media/implement/editing-app)

### Inferences
- Moving the custom Kotlin MediaCodec pipeline to Transformer gets several things for free: HDR fallbacks, device workarounds, codec-reuse fixes and a stuck-codec watchdog. BandLab's crash removal and 1SE's 5x speedup support this, though their baselines are unknown.
- For 60/120 fps sources, cap the output to 30 fps with `setFrameRate(30)` (Media3 1.10+) unless the shot is used as slow motion. This halves or quarters encoder frames. For slow-mo shots, keep the high rate only for the chosen range.
- Use `CompositionPlayer` for the preview from originals plus clipping, so the app may need no 960p preview transcode at all. The device must decode 4K 10-bit in real time, which PerformancePoint can check. If it cannot, preview from the 1080p edit copies.

### Gaps
- I found no sourced speed comparison of OpenGL versus MediaCodec tone-mapping in fps.
- I found no 2024-2026 list of specific phones where Transformer HDR export fails (search the androidx/media issues by device when problems appear).
- The VFR (variable frame rate) handling specifics in Transformer were not found in the docs reviewed.

## 5. HDR 10-bit to SDR cost and avoiding freezes; thermal, foreground services, memory and UI

### Takeaway
Long media work belongs in a **`mediaProcessing` foreground service** (Android 15+). It gets 6 hours per 24 and an `onTimeout` callback, and must stop itself or the app gets an ANR. Watch heat with `PowerManager.getThermalHeadroom` and the thermal status listener, and slow down before the phone throttles. Keep all decode, encode and analysis off the main thread and the JS thread, and never hold full-size 4K Bitmaps.

### Cited Findings
- `mediaProcessing` foreground service type:
  - Requires permission `FOREGROUND_SERVICE_MEDIA_PROCESSING` and constant `FOREGROUND_SERVICE_TYPE_MEDIA_PROCESSING`. It has no runtime prerequisite.
  - It is for "time-consuming operations on media assets, like converting media to different formats".
  - Time limit is "6 hours out of every 24", shared by all of the app's mediaProcessing services.
  - At timeout, `Service.onTimeout(int,int)` is called and the service has "a few seconds" to call `stopSelf()`, or an ANR follows.
  - On Android 14 and lower `onTimeout` does not exist, and "the system immediately caches the app", so stop as soon as the work ends.

  — [Foreground service types](https://developer.android.com/develop/background-work/services/fgs/service-types)
- `dataSync` covers "local file processing" and import/export. Android 15+ apps cannot start it from `BOOT_COMPLETED`, and Google points to alternatives such as migration away from dataSync. Since Android 14, every FGS must declare a type, and Play Console needs the FGS type declared. — [Foreground service types](https://developer.android.com/develop/background-work/services/fgs/service-types)
- `shortService` lasts about 3 minutes only, so it is not suitable. — [same](https://developer.android.com/develop/background-work/services/fgs/service-types)
- Thermal API (Android 11 / API 30; NDK in Android 12):
  - `getThermalHeadroom(forecastSeconds)`: a headroom of 1.0 or more means severe throttling or worse, so cut work immediately. A value of 0.85 or more with status NONE probably means the status is stale.
  - `addThermalStatusListener` gives callbacks.
  - `getThermalHeadroomThresholds()` arrived in Android 15.
  - Recommended mitigation is to lower the workload to a sustainable level (smaller cores, lower frame rate, lower fidelity).

  — [ADPF Thermal API](https://developer.android.com/games/optimize/adpf/thermal)

### Inferences
- **Freezes from 10-bit decode** most likely come from three causes: (a) running 4K 10-bit decode, a second transcode and the UI player at the same time, which exhausts codec instances and memory bandwidth; (b) CPU-side YUV-to-RGB conversion or Bitmap creation of 4K frames on the main or JS thread; (c) thermal throttling over a 30-minute run. Mitigations:
  - Keep frames on the GPU (Surface, OES texture). Tone-map once, inside the same Transformer pass that scales.
  - Analyse on small decoded images.
  - Pause or slow analysis when headroom is above about 0.8.
  - Keep a single decoder pipeline when a preview is visible.
- **Memory (computed, not sourced):** one ARGB_8888 3840x2160 Bitmap is 3840 x 2160 x 4 = about **33 MB**; 1080p is about 8.3 MB; a 256x144 analysis frame is about 0.15 MB. Holding a few 4K Bitmaps for 20+ clips leads quickly to OOM.
- **Scheduling like pro apps** (inference; CapCut and VN internals were not found in sources):
  - Phase A (seconds): metadata, keyframe thumbnails, audio.
  - Phase B (fast): low-res analysis while the user waits.
  - Phase C: convert only the chosen segments, one encode at a time in a `mediaProcessing` FGS, with a progress notification.
  - Phase D: final export.
  - Pause or resume on thermal status. Use WorkManager only for deferrable work such as caching, because expedited jobs are short.
- In a React Native / Expo app, the Kotlin engine must post progress to JS with throttling (for example ≤ 4 updates/s), and never do media work on the JS (Hermes) thread or the UI thread.

### Gaps
- I found no sourced fps cost of 10-bit HLG/HDR10/Dolby Vision decode versus 8-bit on specific chips.
- WorkManager long-running worker limits on Android 14/15 (setForeground with mediaProcessing type) were not verified in this session.
- I found no published engineering write-ups from CapCut, VN, InShot or Instagram Edits on their Android scheduling.
