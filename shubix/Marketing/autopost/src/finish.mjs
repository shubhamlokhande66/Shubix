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
export async function finish({ reel, out, hook, kind, raw = [], tmp, recording = null, marks = {}, song = null, ref = null, tips = [] }) {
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
    const L = words(tmp, "orig.txt", "ORIGINAL"), R = words(tmp, "copy.txt", "SHUBIX COPY"), side = "scale=540:960:force_original_aspect_ratio=increase,crop=540:960,fps=30,setsar=1";
    const len = Math.min(await seconds(reel), await seconds(ref), 40);
    const fc = `[1:v]${side},trim=0:${len},setpts=PTS-STARTPTS[l];[0:v]${side},trim=0:${len},setpts=PTS-STARTPTS[r];[l][r]hstack=2,pad=1080:1920:0:480:black,` +
      `${text(hookFile, { ...HOOK, y: "h*0.08" })},drawtext=fontfile='${esc(FONT)}':textfile='${esc(L)}':fontsize=40:fontcolor=white:x=270-text_w/2:y=420,drawtext=fontfile='${esc(FONT)}':textfile='${esc(R)}':fontsize=40:fontcolor=0xE8B04A:x=810-text_w/2:y=420[v];` +
      `[0:a]${AUD},atrim=0:${len}[a]`;
    await run("ffmpeg", ["-y", "-v", "error", "-i", reel, "-i", ref, "-filter_complex", fc, "-map", "[v]", "-map", "[a]", ...enc, out]);
  } else if ((kind === "tip" || kind === "why-shubix") && tips.length) {
    // "why-shubix": its reasons shown like tips
    // the tips end before the end card (its last 1.8 s)
    const len = await seconds(reel), each = Math.max(1.6, Math.min(4, (len - 2.5 - 2) / tips.length));
    const chain = tips.map((t, i) => text(words(tmp, `tip${i}.txt`, t), { y: "h*0.60", from: (2.5 + i * each).toFixed(2), until: (2.5 + (i + 1) * each - 0.15).toFixed(2), size: 70 })).join(",");
    await run("ffmpeg", ["-y", "-v", "error", "-i", reel, "-filter_complex", `[0:v]${FIT},${text(hookFile, HOOK)},${chain}[v]`, "-map", "[v]", "-map", "0:a?", ...enc, out]);
  } else {
    await run("ffmpeg", ["-y", "-v", "error", "-i", reel, "-filter_complex", `[0:v]${FIT},${text(hookFile, HOOK)}[v]`, "-map", "[v]", "-map", "0:a?", ...enc, out]);
  }
  return seconds(out);
}

/** the last touch: the spoken hook over the first seconds (the song quieter under it) and the end card ("Free on
 * shubix.in") over the last 1.8 s. Either can be missing. */
export async function polish({ video, out, voice = null, end = "", tmp }) {
  if (!voice && !end) { fs.copyFileSync(video, out); return seconds(out); }
  fs.mkdirSync(tmp, { recursive: true });
  const len = await seconds(video), vlen = voice ? await seconds(voice) : 0, at = 0.25;
  const endFile = end ? words(tmp, "end.txt", end) : null;
  const v = endFile ? `[0:v]${text(endFile, { y: "h*0.80", from: Math.max(0, len - 1.8).toFixed(2), until: (len + 1).toFixed(2), size: 80, color: "white", accent: ACCENT })}[v]` : "[0:v]null[v]";
  const a = voice
    ? `[0:a]${AUD},volume=volume='if(between(t,${at},${(at + vlen + 0.2).toFixed(2)}),0.3,1)':eval=frame[s];[1:a]${AUD},adelay=${Math.round(at * 1000)}|${Math.round(at * 1000)},volume=1.6[h];[s][h]amix=inputs=2:duration=first:normalize=0[a]`
    : `[0:a]${AUD}[a]`;
  await run("ffmpeg", ["-y", "-v", "error", "-i", video, ...(voice ? ["-i", voice] : []), "-filter_complex", `${v};${a}`, "-map", "[v]", "-map", "[a]",
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-movflags", "+faststart", out]);
  return seconds(out);
}

/** the same video with its song silenced (the track kept, so the voice can still be laid over it) */
export async function muted(video, out) {
  await run("ffmpeg", ["-y", "-v", "error", "-i", video, "-map", "0:v", "-map", "0:a", "-c:v", "copy", "-af", "volume=0", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", out]);
  return out;
}
