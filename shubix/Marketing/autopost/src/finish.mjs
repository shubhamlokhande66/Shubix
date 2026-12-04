// The finished video, with FFmpeg: upright 1080x1920 at 30 fps, H.264 and AAC (what Instagram, Facebook and YouTube all
// take), the hook on screen for the first seconds, and for a "before-after" the raw clips first (BEFORE) then the Reel
// (AFTER). The words go through text files, so no caption can break the filter.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// the Reels look: a heavy rounded sans (Poppins, already in the app's fonts) when the repository is there, else DejaVu
const APP_FONT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "../../../FE/mobile-app/modules/shubix-video/android/src/main/assets/fonts/poppins.ttf");
export const FONT = process.env.AUTOPOST_FONT || [APP_FONT, "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"].find((f) => fs.existsSync(f)) || APP_FONT;
const ACCENT = "0xFFD60A";   // the second line of a block, the way trending Reels mark the words that matter
const FIT = "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,setsar=1";

export const run = (bin, args, timeoutMs = 900000) => new Promise((ok, bad) => execFile(bin, args, { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 }, (e, out, err) => (e ? bad(new Error(`${bin}: ${String(err || e.message).slice(-600)}`)) : ok(String(out)))));
export const seconds = async (file) => Number((await run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file])).trim()) || 0;

/** a line broken into lines of at most `n` characters (drawtext does not wrap) */
export function wrap(text, n = 22) {
  const out = []; let line = "";
  for (const w of String(text).split(/\s+/).filter(Boolean)) { if ((line + " " + w).trim().length > n && line) { out.push(line); line = w; } else line = (line + " " + w).trim(); }
  if (line) out.push(line); return out.join("\n");
}
// FFmpeg filter values: a path's ':' and '\' and quotes escaped
const esc = (s) => String(s).replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
/** a text block in the trending Reels style: big bold white letters with a thick black outline and a soft shadow (no
 * box), the second line in yellow, each line fading in fast (0.15 s, a little later than the one above) and out. Each
 * line is its own drawtext: some FFmpeg builds draw a line break inside a text as a box (□). */
const text = (file, { size = 78, y = "h*0.16", from = 0, until = 2.8, color = "white", accent = ACCENT, native = false } = {}) => {
  const lines = fs.readFileSync(file, "utf8").split(String.fromCharCode(10)).map((l) => l.trim()).filter(Boolean), step = Math.round(size * 1.22);
  const stroke = Math.max(4, Math.round(size * 0.085)), end = Number(until);
  return (lines.length ? lines : [""]).map((l, i) => {
    const f = lines.length > 1 ? `${file}.${i}` : file;
    if (lines.length > 1) fs.writeFileSync(f, l);
    const a = (Number(from) + i * 0.12).toFixed(2), fade = `if(lt(t,${a}+0.15),(t-${a})/0.15,if(gt(t,${end}-0.15),(${end}-t)/0.15,1))`;
    if (native) return `drawtext=fontfile='${esc(FONT)}':textfile='${esc(f)}':fontsize=${size}:fontcolor=white:box=1:boxcolor=black@0.85:boxborderw=16:x=(w-text_w)/2:y=(${y})+${i * Math.round(size * 1.62)}:alpha='${fade}':enable='between(t,${a},${end})'`;
    return `drawtext=fontfile='${esc(FONT)}':textfile='${esc(f)}':fontsize=${size}:fontcolor=${i === 1 && accent ? accent : color}:borderw=${stroke}:bordercolor=black:` +
      `shadowcolor=black@0.45:shadowx=0:shadowy=${Math.round(size * 0.07)}:x=(w-text_w)/2:y=(${y})+${i * step}:alpha='${fade}':enable='between(t,${a},${end})'`;
  }).join(",");
};
// short lines (16 letters) read like Reels captions: two or three punchy lines rather than one long one
const words = (tmp, name, s) => { const f = path.join(tmp, name); fs.writeFileSync(f, wrap(s, 16)); return f; };
const AUD = "aresample=44100,aformat=channel_layouts=stereo";

/** the song cut to `len` seconds (from a quarter in when it is long), faded out at the end */
export async function cutSong(src, out, len) {
  const dur = await seconds(src), start = dur > len + 20 ? Math.min(30, dur * 0.25) : 0, take = Math.min(len, Math.max(5, dur - start));
  await run("ffmpeg", ["-y", "-v", "error", "-ss", String(start), "-t", String(take), "-i", src, "-map", "0:a:0", "-vn", "-af", `afade=t=out:st=${Math.max(0, take - 1.2)}:d=1.2`, "-c:a", "aac", "-b:a", "192k", out]);
  return take;
}

/** the Reel finished, by the kind of video:
 *  - "before-after": up to 4 raw clips (0.6 s each, BEFORE) then the Reel (AFTER)
 *  - "app-demo": the studio filmed at work (sped up to ~6 s, on its own blurred copy), then the Reel; the song all along
 *  - "copy-style": the Reel copied (ref) beside Shubix's copy of it, ORIGINAL / SHUBIX COPY
 *  - "tip": the Reel with the brand's tips on screen one after another ("why-shubix": its reasons, the same way)
 *  - otherwise ("reel"): the Reel with its hook */
/** an app demo's steps: the marks (studio.cjs) a step's film runs between, and the tap shown */
export const STEP_WINDOW = { start: ["start", "song", "start"], song: ["song", "songReady", "song"], clips: ["clipsAdd", "clips", "clips"],
  generate: ["generate", "made", "generate"], play: ["play", "played", "play"], export: ["export", "exported", "export"] };

export async function finish({ reel, out, hook, kind, raw = [], tmp, recording = null, marks = {}, song = null, ref = null, tips = [], demo = null }) {
  fs.mkdirSync(tmp, { recursive: true });
  const hookFile = path.join(tmp, "hook.txt"); fs.writeFileSync(hookFile, wrap(hook, 26));
  const HOOK = { native: true, size: 52, y: "h*0.17", until: 99 };
  const enc = ["-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-movflags", "+faststart"];
  if (kind === "before-after" && raw.length) {
    const before = path.join(tmp, "before.txt"), after = path.join(tmp, "after.txt"), clips = raw.slice(0, 4), seg = 0.6, monty = clips.length * seg;
    fs.writeFileSync(before, "BEFORE\nraw clips"); fs.writeFileSync(after, "AFTER\none tap");
    const parts = clips.map((_, i) => `[${i + 1}:v]trim=0:${seg},setpts=PTS-STARTPTS,${FIT}[r${i}]`).join(";");
    const fc = `${parts};${clips.map((_, i) => `[r${i}]`).join("")}concat=n=${clips.length}:v=1:a=0,${text(before, { y: "h*0.42", until: 99, size: 80 })},${text(hookFile, HOOK)}[mv];` +
      `anullsrc=r=44100:cl=stereo,atrim=0:${monty}[sa];[0:v]${FIT},${text(after, { y: "h*0.42", until: 1.2, size: 80, color: "0xE8B04A" })}[rv];[0:a]aresample=44100,aformat=channel_layouts=stereo[ra];` +
      `[mv][sa][rv][ra]concat=n=2:v=1:a=1[v][a]`;
    await run("ffmpeg", ["-y", "-v", "error", "-i", reel, ...clips.flatMap((c) => ["-i", c]), "-filter_complex", fc, "-map", "[v]", "-map", "[a]", ...enc, out]);
  } else if (kind === "app-demo" && recording && song && demo?.steps?.length) {
    // a tutorial: the hook over the studio's first screen, then each step as long as its spoken line (the filmed part
    // sped up or held to fit), the phone screen big in the middle on its own blurred copy; then the Reel it made
    const view = demo.view || { width: 1300, height: 1000 }, ph = view.phone, PH = 1400, pw = Math.round(PH * view.width / view.height / 2) * 2;
    const sc = ph ? PH / view.height : 1080 / view.width, x0 = ph ? (1080 - pw) / 2 : 0, y0 = ph ? 330 : Math.round((1920 - view.height * sc) / 2);
    const segs = [], M = marks;
    segs.push({ a: M.open ?? 0, b: (M.open ?? 0) + 0.1, d: Math.max(2.4, (demo.introDur || 2) + 0.45) });
    for (const s of demo.steps) {
      const w = STEP_WINDOW[s.key]; if (!w || M[w[0]] == null) continue;
      const a = M[w[0]], b = Math.max(a + 0.1, M[w[1]] ?? a + 2), t = demo.taps?.[w[2]];
      segs.push({ a, b, d: Math.max(2.2, (s.dur || 1.5) + 0.4), label: s.label, say: s.say, wav: s.wav, tap: t ? { x: x0 + t.x * sc, y: y0 + t.y * sc } : null });
    }
    let at = 0; for (const s of segs) { s.start = at; at += s.d; }
    const demoLen = at, resultLen = Math.min(await seconds(reel), 12);
    const result = words(tmp, "result.txt", "THE RESULT");
    const parts = segs.map((s, i) => { const len = s.b - s.a, speed = len > s.d ? `,setpts=PTS*${(s.d / len).toFixed(5)}` : "";
      return `[s${i}]trim=start=${s.a.toFixed(3)}:end=${s.b.toFixed(3)},setpts=PTS-STARTPTS${speed},fps=30,tpad=stop_mode=clone:stop_duration=${s.d.toFixed(3)},trim=duration=${s.d.toFixed(3)},setpts=PTS-STARTPTS[c${i}]`; }).join(";");
    const fc = `[1:v]split=${segs.length}${segs.map((_, i) => `[s${i}]`).join("")};${parts};${segs.map((_, i) => `[c${i}]`).join("")}concat=n=${segs.length}:v=1:a=0,split[k1][k2];` +
      `[k1]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=28:2,eq=brightness=-0.3[bg];[k2]${ph ? `scale=${pw}:${PH}` : "scale=1080:-2"}[fg];` +
      `[bg][fg]overlay=${ph ? x0 : 0}:${y0},setsar=1,${text(hookFile, { ...HOOK, y: "70", until: segs[0].d.toFixed(2) })},format=yuv420p[dv];` +
      `[0:v]${FIT},trim=duration=${resultLen.toFixed(3)},setpts=PTS-STARTPTS,${text(result, { until: 1.5 })}[rv];` +
      `[2:a]${AUD},volume=0.35,apad,atrim=0:${demoLen.toFixed(3)},asetpts=PTS-STARTPTS[da];[0:a]${AUD},atrim=0:${resultLen.toFixed(3)},asetpts=PTS-STARTPTS,afade=t=out:st=${Math.max(0, resultLen - 1).toFixed(2)}:d=1[ra];` +
      `[dv][da][rv][ra]concat=n=2:v=1:a=1[v][a]`;
    await run("ffmpeg", ["-y", "-v", "error", "-i", reel, "-i", recording, "-i", song, "-filter_complex", fc, "-map", "[v]", "-map", "[a]", ...enc, out]);
    // for polish: the steps' times (labels, taps, the lines spoken) and the best moment (the result) for the FOLLOW pop-up
    demo.timeline = segs.slice(1).map((s) => ({ start: s.start, dur: s.d, label: s.label, say: s.say, wav: s.wav, tap: s.tap }));
    demo.best = demoLen;
  } else if (kind === "app-demo" && recording && song) {
    // the studio from open to the Reel made, sped to ~6 s; then its play in the editor at real speed (up to 6 s)
    const a = marks.open ?? 0, m = marks.made ?? a + 10, b = Math.min(marks.played ?? m, m + 6), speed = Math.max(1, (m - a) / 6), demo = (m - a) / speed + (b - m);
    const steps = words(tmp, "steps.txt", "Song + clips = 1 TAP"), result = words(tmp, "result.txt", "THE RESULT");
    const fc = `[1:v]trim=${a}:${m},setpts=(PTS-STARTPTS)/${speed}[f];[1:v]trim=${m}:${b},setpts=PTS-STARTPTS[g];[f][g]concat=n=2:v=1:a=0,fps=30,split[s1][s2];` +
      `[s1]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,boxblur=24:2,eq=brightness=-0.25[bg];[s2]scale=1080:-2[fg];` +
      `[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1,${text(hookFile, HOOK)},${text(steps, { y: "h*0.78", until: 99, size: 54, color: "0xE8B04A" })}[dv];` +
      `[0:v]${FIT},${text(result, { until: 1.5 })}[rv];[2:a]${AUD},atrim=0:${demo.toFixed(3)},asetpts=PTS-STARTPTS[da];[0:a]${AUD}[ra];[dv][da][rv][ra]concat=n=2:v=1:a=1[v][a]`;
    await run("ffmpeg", ["-y", "-v", "error", "-i", reel, "-i", recording, "-i", song, "-filter_complex", fc, "-map", "[v]", "-map", "[a]", ...enc, out]);
  } else if (kind === "copy-style" && ref) {
    // full screen, one after the other (two halves side by side were too small on a phone): the Reel copied for 3 s
    // ("ORIGINAL"), then Shubix's copy of it ("SHUBIX COPY") to the end
    const L = words(tmp, "orig.txt", "ORIGINAL"), R = words(tmp, "copy.txt", "SHUBIX COPY");
    const first = Math.min(3, await seconds(ref)), len = Math.min(await seconds(reel), 40);
    const tag = (file, color) => `drawtext=fontfile='${esc(FONT)}':textfile='${esc(file)}':fontsize=52:fontcolor=${color}:box=1:boxcolor=black@0.55:boxborderw=18:x=(w-text_w)/2:y=h*0.78`;
    const fc = `[1:v]${FIT},trim=0:${first},setpts=PTS-STARTPTS,${text(hookFile, HOOK)},${tag(L, "white")}[l];[0:v]${FIT},trim=0:${len},setpts=PTS-STARTPTS,${tag(R, "0xE8B04A")}[r];` +
      `[1:a]${AUD},atrim=0:${first},asetpts=PTS-STARTPTS[la];[0:a]${AUD},atrim=0:${len},asetpts=PTS-STARTPTS[ra];[l][la][r][ra]concat=n=2:v=1:a=1[v][a]`;
    await run("ffmpeg", ["-y", "-v", "error", "-i", reel, "-i", ref, "-filter_complex", fc, "-map", "[v]", "-map", "[a]", ...enc, out]);
  } else if ((kind === "tip" || kind === "why-shubix") && tips.length) {
    // "why-shubix": its reasons shown like tips
    // the tips end before the end card (its last 1.8 s)
    const len = await seconds(reel), each = Math.max(1.6, Math.min(4, (len - 2.5 - 2) / tips.length));
    const chain = tips.map((t, i) => text(words(tmp, `tip${i}.txt`, t), { from: (2.5 + i * each).toFixed(2), until: (2.5 + (i + 1) * each - 0.15).toFixed(2), size: 70, y: "h*0.40" })).join(",");
    await run("ffmpeg", ["-y", "-v", "error", "-i", reel, "-filter_complex", `[0:v]${FIT},${text(hookFile, HOOK)},${chain}[v]`, "-map", "[v]", "-map", "0:a?", ...enc, out]);
  } else {
    await run("ffmpeg", ["-y", "-v", "error", "-i", reel, "-filter_complex", `[0:v]${FIT},${text(hookFile, HOOK)}[v]`, "-map", "[v]", "-map", "0:a?", ...enc, out]);
  }
  return seconds(out);
}

/** the last touch, the same on every video (overlay.mjs): the spoken lines (the hook; an app demo's steps too) laid at
 * their times with the song quieter under them, their words as captions word by word, a FOLLOW pop-up with a ringing
 * bell in the middle (just before `best`, the best moment, when it is known), an app demo's step labels and taps, and
 * the end: Like · Share · Follow, the handle and the free line (`end`). `voice` + `say`: one line at 0.25 s. */
// an app demo: the captions stay under the phone (the phone fills the middle); everything else is the AI's look
const demoLook = (look, steps) => (look && steps?.length ? { ...look, place: null } : look);
export async function polish({ video, out, voice = null, say = "", voices = null, end = "", tmp, handle = "", cta, steps = [], best = null, capY = 1560, accent, look = null }) {
  fs.mkdirSync(tmp, { recursive: true });
  const { overlayAss, assFilter, followAt } = await import("./overlay.mjs");
  const len = await seconds(video);
  const list = [];
  for (const v of voices || (voice ? [{ wav: voice, at: 0.25, text: say }] : [])) if (v?.wav) list.push({ ...v, dur: await seconds(v.wav) });
  const ass = path.join(tmp, `overlay-${path.basename(out, ".mp4")}.ass`);
  fs.writeFileSync(ass, overlayAss({ len, lines: list.map((v) => ({ text: v.text || "", start: v.at, dur: v.dur })), follow: handle ? followAt(len, best) : null,
    handle: handle || "", cta, free: end, steps, capY, accent, look: demoLook(look, steps) }));
  const vf = `[0:v]${assFilter(ass)}[v]`;
  const duck = list.map((v) => `between(t,${v.at.toFixed(2)},${(v.at + v.dur + 0.2).toFixed(2)})`).join("+");
  const a = list.length
    ? `[0:a]${AUD},volume=volume='if(${duck},0.3,1)':eval=frame[s];${list.map((v, i) => `[${i + 1}:a]${AUD},adelay=${Math.round(v.at * 1000)}|${Math.round(v.at * 1000)},volume=1.6[h${i}]`).join(";")};` +
      `[s]${list.map((_, i) => `[h${i}]`).join("")}amix=inputs=${list.length + 1}:duration=first:normalize=0[a]`
    : `[0:a]${AUD}[a]`;
  await run("ffmpeg", ["-y", "-v", "error", "-i", video, ...list.flatMap((v) => ["-i", v.wav]), "-filter_complex", `${vf};${a}`, "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-movflags", "+faststart", out]);
  return seconds(out);
}

/** the same video with its song silenced (the track kept, so the voice can still be laid over it) */
export async function muted(video, out) {
  await run("ffmpeg", ["-y", "-v", "error", "-i", video, "-map", "0:v", "-map", "0:a", "-c:v", "copy", "-af", "volume=0", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", out]);
  return out;
}
