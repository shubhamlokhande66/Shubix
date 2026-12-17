# Heavy footage (4K / HDR 10-bit HEVC / 60 fps / many clips) without freezes or reloads: iPhone Safari, Android Chrome (WebCodecs + mediabunny) and native iOS

Research date: 2026-12-07. About 20 tool calls. Lines marked [older] are from before 2024. Lines marked [inference] are my reasoning or general engineering knowledge, not something a source states.

## 1. iOS Safari / WKWebView memory limits and the "reloaded because it was using significant memory" message

### Takeaway
On iPhone each tab runs in a WebContent process with a **soft limit of about 1.5 GB**. When the device is under memory pressure, jetsam kills a process that is over this limit, and Safari shows "This webpage was reloaded…". On lightly loaded or newer devices the limit can go up to about 3 GB. Devices with less RAM get lower limits. WebKit's advice is to design for about 1.5 GB, and JavaScript gets no warning before the kill.

### Cited Findings
- WebKit engineer Simon Fraser, 2024: WebContent processes on iPhone have a soft limit of about 1.5 GB. A process above it is killed by jetsam only when other processes need memory. After a reboot pressure is low, so the higher limit applies. Devices with less RAM have a lower limit. His advice is to design web content to stay under 1.5 GB. The bug was closed as INVALID on 2024-08-09. — [WebKit bug 277848](https://bugs.webkit.org/show_bug.cgi?id=277848)
- Reporter measurements from the same bug: iPhone 12 Pro (iOS 17.5.1) about 1.5 GB, about 3 GB right after a hard reset, back to about 1.5 GB after 2-3 days. iPhone 15 Pro / 15 Pro Max consistently about 3 GB. — [WebKit bug 277848](https://bugs.webkit.org/show_bug.cgi?id=277848)
- A kernel log on an iPhone SE showed the limit as "InactiveSoft 1536 MB", marked non-fatal. This comes from a search summary of WebKit bugs; I did not open the log itself. — [WebKit Bugzilla search results](https://bugs.webkit.org/show_bug.cgi?id=227625)
- [older, 2023] iPhone 14 (6 GB RAM) case: the memory-pressure warning logged `javascript_gc_heap_capacity_mb: 963`, `phys_footprint_mb: 1183`. WebKit engineer Ben Nham said the page "can't use all 6GB of RAM", the allowance is "much more than a gigabyte", and the OS caps each process "to make multitasking work well". He called it most likely a site bug, to be fixed by the website. — [WebKit bug 249527](https://bugs.webkit.org/show_bug.cgi?id=249527)
- Oct 2025, iOS 18: WebGL- and texture-heavy pages are killed under memory pressure and reloaded, which can loop until Safari shows "a problem repeatedly occurred". No OOM error reaches JavaScript and no `webglcontextlost` fires before the kill. It is easier to trigger on low-RAM devices. A commenter suggests that garbage not yet collected counts toward the limit and pages cannot force a GC. Status in 2026-03: NEW, P2/Major, rdar://163178758. — [WebKit bug 300782](https://bugs.webkit.org/show_bug.cgi?id=300782)
- WKWebView apps: when the content process dies, `webViewWebContentProcessDidTerminate` is called with no reason. The internal `webContentProcessDidTerminateWithReason` is not public, and the memory limits cannot be changed from Safari or WKWebView. Developers asked Apple for both in Oct-Dec 2024 and got no Apple reply. — [Apple Developer Forums 766309](https://developer.apple.com/forums/thread/766309)
- iOS does not swap tabs to disk the way desktops do. When a tab goes over its budget, iOS kills the web content process. iOS Safari gives no crash dump; the advice is to profile with Safari Web Inspector on a real iPhone over USB. — summarised from [dev.to: iPhone Safari crashes or reloads](https://dev.to/alki/iphone-safari-crashes-or-reloads-on-my-scroll-animation-why-and-how-to-fix-it-3l6b) and [Medium: How we stopped iOS Safari from crashing](https://medium.com/@shilpecsaxena9098/how-we-stopped-ios-safari-from-crashing-our-e-commerce-site-beeb948ded34)
- The same kind of report for a video player: "iOS Safari WebKit frequently runs out of memory and force-reloads the page when using Video.js". — [GitHub TypeType issue #425](https://github.com/TypeType-Video/TypeType/issues/425)

### Inferences
- [inference] Plan for **about 1.0-1.2 GB peak** in the tab, which leaves room under the 1.5 GB soft limit for WebKit itself. On older or 3-4 GB iPhones (SE, 11, 12 mini) assume less. Usage over the limit is only "safe" while the phone has free memory, which is why the bug looks random to users: it depends on what else is open.
- [inference] What counts: the WebContent process's phys_footprint. That includes the JS heap, Wasm linear memory (it only grows, never shrinks, so one big file load stays reserved), Blob/ArrayBuffer bytes held in the page, decoded VideoFrames and ImageBitmaps (IOSurface / GPU memory attributed to the process), and canvas backing stores. A 2D canvas at 1080x1920 RGBA is about 8 MB; with WebGL double buffering it is more. Since Safari 17 or 18, WebGL and media decoding run partly in the GPU process. How Apple splits that memory between the GPU process and the WebContent process is **not documented** (see Gaps).
- [inference] Frame sizes: 3840x2160 NV12 8-bit is about 12.4 MB a frame. 10-bit P010 is about 24.9 MB. As RGBA it is about 33 MB. 960x540 NV12 is about 0.78 MB. 30 frames of 4K 10-bit held at once is about 750 MB, half the budget. This matches the freeCodeCamp estimate below.
- [inference] The page cannot see that it is near the limit: there is no `performance.memory` on Safari and no event before the kill. So the page must enforce budgets itself: count open frames and bitmaps, cap canvases, and save progress (IndexedDB/OPFS) so a reload can resume.

### Gaps
- No official per-model table of WebContent limits. Only the 1.5 GB "soft" figure from a WebKit engineer and user measurements (1.5-3 GB).
- No source says exactly how GPU-process memory (video decode surfaces, WebGL textures) is counted against the WebContent jetsam limit.

## 2. WebCodecs support in Safari (iOS) and Chrome Android: versions, HEVC, HDR, limits, codec reclamation

### Takeaway
On iOS, Safari has had VideoDecoder/VideoEncoder since 16.4, HEVC in WebCodecs since 17.4 (March 2024), and AudioDecoder/AudioEncoder only since Safari 26 (2025). On Chrome Android, HEVC goes through hardware only, with no software fallback, and 10-bit support depends on the device. Both browsers can reclaim decoders, closing them with `QuotaExceededError`, when a decoder is idle for 10 s or its tab is hidden. `isConfigSupported()` can say yes for HEVC and decoding still fails.

### Cited Findings
- Safari 17.4 release notes (released 2024-03-05): "Added WebCodecs HEVC support." — [Safari 17.4 release notes](https://developer.apple.com/tutorials/data/documentation/safari-release-notes/safari-17_4-release-notes.md)
- Safari 26.0 added WebCodecs `AudioEncoder` and `AudioDecoder` (bug 142916087). Before that (16.4-18.x) only video codecs existed. caniuse marks Safari 16.4-18.7 as partial support and 26.0+ (including iOS) as full. — [Safari 26 release notes](https://developer.apple.com/documentation/safari-release-notes/safari-26-release-notes.md); [caniuse WebCodecs](https://caniuse.com/webcodecs)
- [older, 2023] Safari 16.4 rejected HEVC decoder configs as invalid. In a WebKit report, `isConfigSupported` returned true for an HEVC string, and decoding then failed with a decoder error. — [Apple forum 729464](https://developer.apple.com/forums/thread/729464); [WebKit bug 262950](https://bugs.webkit.org/show_bug.cgi?id=262950)
- The W3C HEVC registration says implementers do not have to support HEVC. The Chromium team has said HEVC in WebCodecs uses the hardware decoder only, with no software fallback. — [W3C HEVC WebCodecs registration](https://www.w3.org/TR/webcodecs-hevc-codec-registration/); [blink-dev thread](https://www.mail-archive.com/blink-dev@chromium.org/msg12920.html)
- Android MediaCodec 10-bit HEVC (Main10, HDR10/HDR10+) depends on the device. Mozilla had to check that a 10-bit decoder exists before reporting support. — [Mozilla bug 1946553](https://bugzilla.mozilla.org/show_bug.cgi?id=1946553); [AOSP HDR playback](https://source.android.com/docs/core/display/hdr)
- Known WebCodecs bugs (Remotion/mediabunny list, current as of late 2026):
  - Chrome Android: VideoFrames from a VideoDecoder can be drawn only once; later draws show the previous frame. Open: [crbug 579043455](https://issues.chromium.org/issues/579043455).
  - Chrome: an HDR HEVC VideoFrame drew fully transparent on a canvas (regression), fixed in 148: [crbug 504680933](https://issues.chromium.org/issues/504680933).
  - Chrome: HEVC key-frame detection was too strict, fixed in 149.
  - Chrome: drawing a YUV VideoFrame resized on a canvas was 5-10x slower, fixed in 145.
  - Chrome: VideoDecoder slows 5-10x on 144 Hz+ displays. Open.
  - Chrome: hardware decoder failed on interlaced content, fixed in 144.
  - Chrome: VideoEncoder slows a lot when the page re-renders. Open.
  - Safari: VideoDecoder put frames out of order (fixed, [WebKit 287516](https://bugs.webkit.org/show_bug.cgi?id=287516)).
  - Safari: `AudioData.copyTo()` crashed the tab (fixed).
  - Safari: an ArrayBuffer YUV frame with visibleRect had its chroma offset (fixed).
  - Safari: the AAC AudioEncoder treats the first 1024 samples as silence. Open.
  - Source: [Remotion: WebCodecs bugs](https://www.remotion.dev/docs/mediabunny/webcodecs-bugs)
- W3C spec, Resource Reclamation (§11):
  - The browser MAY reclaim codecs when resources are short, especially hardware codecs. It does this by closing the codec with `QuotaExceededError`.
  - **Active** = the codec made progress on its work queue in the past **10 seconds**; an `output()` callback counts as progress. **Background** = the document's `hidden` is true.
  - The browser may reclaim only inactive or background codecs, never one that is active and in the foreground.
  - An active background codec is protected if it is an encoder, if it is a decoder with an active encoder of the same type in the same global (transcoding), or if it is an AudioDecoder while the tab is audibly playing.
  - Source: [W3C WebCodecs spec](https://www.w3.org/TR/webcodecs/)
- Chromium announced it would reclaim codecs "more aggressively" following these rules from M96 (old notice), including some active codecs in background tabs. The flag `ReclaimInactiveWebCodecs` turns it off locally. A W3C issue reports decoders reclaimed after a tab sat in the background; keeping an active encoder was the only way the poster found to keep them alive. — [blink-dev notice](https://groups.google.com/a/chromium.org/g/blink-dev/c/6knQoJRpje4); [w3c/webcodecs issue 889 mirror](https://github-users.yhajoa.workers.dev/w3c/webcodecs/issues/889)
- Android hardware decoder instances are limited. Chromium stopped using the hardware decoder for low-resolution VP content to save hardware codec instances and because of stability problems with many MediaCodec instances at once. A Firefox bug cites an Android emulator H.264 decoder that allows only **4 instances**; decoders that were abandoned but not closed held them until GC. — [Chromium codereview 2334223009](https://codereview.chromium.org/2334223009); [Mozilla bug 2087195](https://bugzilla.mozilla.org/show_bug.cgi?id=2087195)
- Spec note: authors should `close()` output VideoFrames as soon as possible. The decoder owns the underlying media resources, so holding frames or relying on GC "can stall decoding". `decodeQueueSize` counts pending decode requests, and a `dequeue` event fires when it goes down. — [W3C WebCodecs spec](https://www.w3.org/TR/webcodecs/)

### Inferences
- [inference] "Preview gets stuck" on Android probably comes from one of these:
  - (a) Too many VideoDecoders open at once. Hardware MediaCodec instances run out (often about 2-16 depending on the SoC, and fewer for 4K/10-bit), so `configure` errors or hangs.
  - (b) VideoFrames are not closed, so the decoder stalls and no error is raised.
  - (c) A decoder is reclaimed after 10 s idle or a tab switch, and the code doesn't handle the `QuotaExceededError` error callback.
  - (d) The Chrome Android "draw-once" bug (crbug 579043455), when the same frame is redrawn on pause or scrub.
- [inference] Every decoder needs an `error` handler that treats `QuotaExceededError` or the "closed" state as "rebuild on next use": re-configure, then seek to the previous key frame.
- [inference] For HDR 10-bit HEVC from iPhones (Dolby Vision 8.4 / HLG), keep only one or two 4K decoders alive at a time across the whole app. Make the 960p SDR light copy once, then do every later preview and analysis from the light copy (H.264 8-bit, plenty of hardware instances, about 16x fewer pixels).

### Gaps
- No public number for the most WebCodecs VideoDecoders Safari on iOS allows at once. VideoToolbox has a hardware session limit, but Apple does not publish it (the forum thread on concurrent VT sessions returned HTTP 429).
- No official Chromium document on per-device MediaCodec instance limits for WebCodecs on Android.
- Not confirmed whether Safari iOS WebCodecs returns 10-bit (P010/I420P10) frames or tone-maps to 8-bit for iPhone Dolby Vision HEVC. Test on a device.

## 3. Best practices for decode, preview and memory in the browser

### Takeaway
Treat decoded frames as a scarce GPU resource:
- Close each frame right away and keep a small fixed number open.
- Throttle on `decodeQueueSize`, and keep one long-lived decoder per visible source.
- Scale down on the GPU (canvas pool, never `getImageData` at 4K).
- Rebuild state when the page is hidden or shown.

### Cited Findings
- Garbage collection does not free VideoFrames, so call `close()` yourself; not doing so "will result in browser crashes, especially on mobile". A 4K frame is about 25 MB (3 bytes/px; RGBA would be more). On an 8 GB machine with about 2 GB VRAM, more than **67 4K frames** (about 2 s) in memory crashes. Streams with `highWaterMark: 10` keep at most 10 frames in flight. VideoFrame/ImageBitmap live on the GPU side; EncodedVideoChunk/ArrayBuffer on the CPU side, and moving data between them costs time. Reading the whole file into memory to demux is flagged "don't do this in practice". — [freeCodeCamp WebCodecs Handbook (Sam Bhattacharyya, Katana)](https://www.freecodecamp.org/news/the-webcodecs-handbook-native-video-processing-in-the-browser/)
- Reading whole files is a bug on mobile even when it doesn't crash today. Stream with lazy reads instead. — summarised from [search results incl. velocaption / dev.to](https://velocaption.com/blog/webcodecs-browser-video-editing/)
- Spec: frames that are not closed stall decoding. `decodeQueueSize` and the `dequeue` event are the backpressure signals. — [W3C WebCodecs](https://www.w3.org/TR/webcodecs/)
- Codecs in hidden tabs may be reclaimed (see section 2). — [W3C WebCodecs §11](https://www.w3.org/TR/webcodecs/)

### Inferences (concrete techniques)
- [inference] **Decode loop:**
  - Only call `decode()` while `decoder.decodeQueueSize < 2-4`. Otherwise wait for `dequeue`.
  - Keep at most N output frames open (N about 3-6 for preview).
  - Downscale each frame at once, by drawing to a pooled 960p canvas or `createImageBitmap(frame, {resizeWidth, resizeHeight})`, then `frame.close()` in the same tick.
- [inference] **Analysis:**
  - Sample at low resolution (about 160-320 px wide) on a small OffscreenCanvas in a Worker.
  - `getImageData` / `copyTo` only on that small surface, never on 4K. On Safari, use `willReadFrequently: true` on a 2D context that is read back.
  - Use key-frame-only decode where possible (mediabunny's `getNextKeyPacket` pattern) to sample shots fast.
- [inference] **Preview:**
  - For plain playback of one clip, an `<video>` element with the light copy is the cheapest and steadiest path on iOS. The media stack is tuned for it and frames never enter JS.
  - Use `requestVideoFrameCallback` to sync overlays.
  - Use WebCodecs only for frame-exact compositing, scrubbing and export.
  - Keep at most 2 `<video>` elements (current + next clip) and preload the next. Don't make one `<video>` per clip: each one on iOS can keep a decoder and buffers.
- [inference] **Workers:** run demux, decode and analysis in a Worker with OffscreenCanvas (`transferControlToOffscreen`) so the main thread never janks. VideoFrames are transferable; pass them with transfer to avoid copies, and close them on the receiving side.
- [inference] **Lifecycle:**
  - On `visibilitychange` → hidden: pause, `flush()` / `close()` decoders, and free big canvases (set width = height = 0) and ImageBitmaps (`.close()`).
  - On visible: rebuild lazily.
  - Save analysis results to IndexedDB/OPFS often, so that after a jetsam reload work resumes instead of restarting.
  - The Screen Wake Lock API (`navigator.wakeLock.request('screen')`) stops the screen sleeping during long work. It exists in Safari 16.4+ (general knowledge, not fetched here), but it does not keep a hidden tab running.
- [inference] **Light-copy generation on phones** is the riskiest step: a 4K decode plus a 960p encode run at the same time.
  - Do one clip at a time (serial queue).
  - Use one decoder and one encoder, closing both between clips.
  - Avoid Blob-concatenating the whole output in memory. Write to OPFS with a streaming target, and drop references to the source `File` slices.
- [inference] Watch Wasm memory: an ffmpeg.wasm-style 2-4 GB linear memory is fatal on iPhone. mediabunny is pure TS plus WebCodecs, so it avoids this.

### Gaps
- I found no published engineering post from Clipchamp, Kapwing, Veed, CapCut web or Descript about iPhone Safari memory with WebCodecs.
- No measured comparison of `<video>` versus WebCodecs preview memory on iOS.

## 4. mediabunny specifics

### Takeaway
mediabunny is a zero-dependency TypeScript library on top of WebCodecs. It reads files lazily and in a pipeline. Memory control is left to the caller: close every `VideoSample`, reuse one sink per track, and use `CanvasSink` with `width`/`height` + `poolSize` so frames are scaled on the GPU into a fixed set of reused canvases.

### Cited Findings
- Features:
  - Lazy, on-demand file reading; input and output streaming; arbitrary file size.
  - A pipelined design with automatic backpressure.
  - Conversion that keeps reading and writing in lockstep and uses the Canvas API for video processing.
  - Decoding and encoding through WebCodecs (hardware where available).
  - No published benchmarks.
  - Source: [mediabunny introduction](https://mediabunny.dev/guide/introduction)
- `VideoSampleSink`: `getSample(t)` returns the last sample at or before t. `samples(start, end)` iterates a range. `samplesAtTimestamps(iterable)` beats repeated `getSample` because it avoids decoding the same packet twice. Takes `hardwareAcceleration` (e.g. `'prefer-software'`). You must call `sample.close()` on each sample. — [mediabunny media sinks](https://mediabunny.dev/guide/media-sinks)
- `CanvasSink`:
  - Options: `width`/`height` (aspect kept if only one is set), `fit` ('fill' | 'contain' | 'cover'), rotation, flip, crop, `alpha`, `decoderOptions`.
  - It costs extra VRAM for canvas framebuffers.
  - `poolSize: n` reuses canvases round-robin, so "VRAM usage stays constant" and canvases aren't allocated over and over. `poolSize: 1` is enough when each canvas is used before the next one.
  - Without a pool, it makes a **new canvas per frame**.
  - Source: [mediabunny media sinks](https://mediabunny.dev/guide/media-sinks)
- Performance tips:
  - Reuse one sink per track.
  - Use iterators or `samplesAtTimestamps` instead of single calls.
  - For key frames, feed an async generator built on `EncodedPacketSink.getNextKeyPacket`.
  - Use `metadataOnly` packets when only timestamps are needed.
  - Close samples and use a canvas pool.
  - Source: [mediabunny media sinks](https://mediabunny.dev/guide/media-sinks)
- Remotion keeps a live list of WebCodecs browser bugs that affect mediabunny (section 2). — [Remotion WebCodecs bugs](https://www.remotion.dev/docs/mediabunny/webcodecs-bugs)

### Inferences
- [inference] Check the Shubix code for: (1) `CanvasSink` created **without `poolSize`**, which leaks one canvas per frame until GC and on iOS reaches the limit fast; (2) `VideoSample`s that are never closed on early exit (`break` out of `for await`, which also needs `iterator.return()`); (3) a new sink or Input made per seek; (4) Conversion runs started for several clips at once; (5) `hardwareAcceleration: 'prefer-software'` on 4K HEVC, which is slow or may fail. On Chrome, HEVC has no software path.

### Gaps
- mediabunny docs say nothing on the internal decode-queue depth, decoder reuse across seeks, or Safari/iOS memory behaviour of Conversion.

## 5. Native iOS: AVFoundation / VideoToolbox, memory entitlement, background work, HDR, how pro apps do it

### Takeaway
A native app decodes on the media engine through AVAssetReader/VideoToolbox, which applies backpressure for you. It can ask for more memory with the `increased-memory-limit` entitlement (amount not stated, only on some devices; check at runtime with `os_proc_available_memory()`). The app still gets jetsam limits, but with far more control than a web page has.

### Cited Findings
- `com.apple.developer.kernel.increased-memory-limit`: a Boolean saying the app may perform better above the default limit. It is "only available on some device models", and the app must still work when the extra memory isn't granted. — [Apple entitlement doc](https://developer.apple.com/tutorials/data/documentation/bundleresources/entitlements/com.apple.developer.kernel.increased-memory-limit.md)
- [older, 2021] iOS 15 launch coverage: the extra amount is unclear and per-app limits vary by device. It cited a standard per-app limit of 5 GB on an M1 iPad Pro with 16 GB RAM. — [9to5Mac](https://9to5mac.com/2021/06/25/apps-can-request-access-to-more-ram-with-ios-15-entitlement-exceeding-normal-system-memory-limits)
- [older, 2022] On an iPhone 8 / iOS 15.2 the entitlement did not change `os_proc_available_memory()`. Apple DTS: behaviour depends on device type, OS version and device state. — [Apple forum 740831](https://developer.apple.com/forums/thread/740831)
- `os_proc_available_memory()` returns the current dirty-memory limit minus the current dirty footprint (iOS 13+). — [XNU proc.h](https://git.saurik.com/apple/xnu.git/blob/HEAD:/libsyscall/os/proc.h)
- [older, WWDC20 10090] AVAssetReader reads samples and decodes them, in a sandboxed process for ProRes, handing the app CVPixelBuffers in the format it asked for. — [WWDC20 "Decode ProRes with AVFoundation and VideoToolbox"](https://developer.apple.com/videos/play/wwdc2020/10090/)
- An Apple engineer says VideoToolbox encode/decode calls block at a back-pressure threshold. The exact concurrent-session limit can't be queried; this is from the thread title and search snippet only, since the page returned 429. — [Apple forum 831532](https://developer.apple.com/forums/thread/831532)
- iPhone 16 Pro developers report trouble getting 4K 120 fps encode throughput. — [Apple forum 773071](https://developer.apple.com/forums/thread/773071)
- [older] FFmpeg with VideoToolbox decoded 4K HEVC 10-bit at about 17 fps on a desktop path, a tool-specific result. — [FFmpeg ticket 8731](https://trac.ffmpeg.org/ticket/8731)
- LumaFusion claims 6 video/audio/graphic tracks with "smooth handling of 4K ProRes and HDR media", and now needs iOS 26+. A user on iPhone 12 Pro still reports 4K preview lag and black frames. — [LumaFusion App Store](https://apps.apple.com/app/id1062022008)

### Inferences
- [inference] Native pipeline (well-known AVFoundation patterns, not fetched here):
  - Use `AVAssetImageGenerator` (`maximumSize` set to e.g. 320 px, `requestedTimeToleranceBefore/After` loose so it snaps to key frames) for thumbnails and analysis sampling.
  - Use `AVAssetReader` with `AVAssetReaderTrackOutput` and `outputSettings` asking for a small 8-bit BGRA or 420v pixel buffer, plus `alwaysCopiesSampleData = false`, for full scans.
  - Use `AVAssetExportSession` with `AVAssetExportPreset960x540` / `1280x720` / `HEVC1920x1080`, or `AVAssetWriter`, for light copies. These run on the hardware media engine at many times real time.
  - Use `AVPlayer` + `AVVideoComposition` (custom compositor or `CIFilter` handler) for preview. Apple handles HDR → SDR tone mapping and EDR display.
  - Use `BGProcessingTask` / `beginBackgroundTask` to finish an export after the app is backgrounded (minutes at most for `beginBackgroundTask`).
- [inference] CapCut and LumaFusion on iOS are native apps on AVFoundation/Metal: per-clip proxies, a hardware decoder per visible layer, Metal compositing. Neither runs in a web view for the editor core.

### Gaps
- No Apple-published decode throughput (fps) for 4K HEVC 10-bit per iPhone chip, and no public limit on concurrent VTDecompressionSessions.
- No primary source found on CapCut iOS internals.

## 6. Is a native iOS app (Expo/React Native + native modules) the realistic way? PWA limits on iOS

### Takeaway
Yes, for heavy footage on iPhone. A PWA or Safari page is capped at about 1.5 GB per tab with no warning, no background execution, and no way to raise the limit. A WKWebView inside a native app has the **same** WebContent limits. The gain comes only from moving decode, analysis, light-copy and export into native modules (AVFoundation), with React Native/Expo as the UI. Shubix already does this on Android (own brain + Kotlin renderer).

### Cited Findings
- Storage (Safari 17+, iOS 17):
  - Browser apps and Home Screen web apps get up to **60%** of disk per origin and **80%** overall. Other apps, e.g. WKWebView-based, get 15% / 20%.
  - Exceeding the quota → `QuotaExceededError`, and eviction of the least-recently-used origins.
  - `persist()` is granted by heuristics, e.g. when the page is opened as a Home Screen web app.
  - Source: [WebKit blog "Updates to Storage Policy" (2023-08-10)](https://webkit.org/blog/14403/updates-to-storage-policy/)
- iOS Safari has no Background Sync, Periodic Background Sync or Background Fetch. iOS kills a backgrounded PWA's process almost immediately, so long exports/uploads fail if the user leaves the app. These are third-party sources. — [MagicBell PWA iOS guide](https://www.magicbell.com/blog/pwa-ios-limitations-safari-support-complete-guide); [bswen 2026-03 Safari PWA limitations](https://docs.bswen.com/blog/2026-03-12-safari-pwa-limitations-ios)
- WKWebView cannot adjust its memory limits and is not told why it was killed. — [Apple forum 766309](https://developer.apple.com/forums/thread/766309)
- A native app can request `increased-memory-limit`. A web page cannot. — [Apple entitlement doc](https://developer.apple.com/tutorials/data/documentation/bundleresources/entitlements/com.apple.developer.kernel.increased-memory-limit.md)

### Inferences
- [inference] Practical path for Shubix: an Expo iOS build reusing `FE/mobile-app/engine/brain/*` (TS logic) plus a Swift native module:
  1. `makeLightCopy(uri) → 960p H.264` with AVAssetExportSession or AVAssetWriter (HDR → SDR is handled by AVFoundation).
  2. `sampleFrames(uri, times, 320px)` with AVAssetImageGenerator or AVAssetReader, returning small buffers or analysis numbers instead of images over the JS bridge.
  3. `renderReel(plan)` with AVMutableComposition + AVVideoComposition / Metal.
  - Expo modules (Swift) and `expo-video` exist for this. Libraries like `react-native-video` / `ffmpeg-kit` are alternatives; ffmpeg-kit was archived in 2025 (general knowledge, not verified here).
- [inference] Until an iOS app exists, the web studio on iPhone should:
  - Make light copies strictly one at a time.
  - Never keep 4K frames or decoders open past their use.
  - Preview from light copies through one or two `<video>` elements.
  - Treat a reload as a normal event: save progress, resume, and use `pageshow` / `sessionStorage` to notice "we were killed" and degrade to a lighter mode (fewer clips at once, smaller preview).

### Gaps
- No primary source quantifies how much higher a native iOS app's jetsam limit is than a WebContent tab on the same iPhone. App limits are commonly reported at about 50-70% of RAM, but I did not verify that from a source here.
