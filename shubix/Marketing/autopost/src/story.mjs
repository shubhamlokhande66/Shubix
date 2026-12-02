// Story videos (kinds "story", "series", "comedy"): the server's AI writes and judges the script (BE/api
// server/autopostStory.ts), each line is spoken by an Indian AI voice, each scene gets its picture (a classic painting
// from Wikimedia Commons, else drawn by Cloudflare's AI), and the video is put together here: the pictures moving
// slowly (in, out, across), captions in the language's own letters (libass shapes Devanagari right), the hook on screen
// in the first seconds, a quiet song under the voice and an end card that brings people to Shubix. A comedy skit is a
// 2D cartoon instead (cartoon.mjs). The day's AI spending is capped on the server (₹50 a day in all).
import fs from "node:fs";
import path from "node:path";
import { run, seconds as durationOf } from "./finish.mjs";
import { chooseSong } from "./make.mjs";
import { STYLES, accentOf, captionEvents, lookCaptions, sentenceEvents, endEvents, followEvents, followAt } from "./overlay.mjs";

export const STORY_KINDS = ["story", "series", "comedy"];
const VOICE_LANG = { hindi: "hi", hinglish: "hi", marathi: "mr", english: "en" };
const MOOD_SONG = { calm: "calm", tense: "cinematic", sad: "emotional", happy: "happy", funny: "happy", epic: "cinematic" };
const FPS = 30, W = 1080, H = 1920, GAP = 0.25;
const FONT_DIRS = ["/usr/share/fonts/truetype/noto", "/usr/share/fonts/opentype/noto", "C:/Windows/Fonts"];
const fontDir = () => FONT_DIRS.find((d) => fs.existsSync(d)) || "";

/** the lines spoken, in order: the hook over the first picture, each scene, the ending over the last picture */
export function linesOf(script) {
  const sc = script.scenes, last = sc.length - 1;
  return [
    { say: script.hook.say, speaker: "narrator", mood: sc[0].mood, pic: 0, screen: script.hook.screen, hook: true },
    ...sc.map((s, i) => ({ say: s.say, speaker: s.speaker, mood: s.mood, pic: i })),
    { say: script.ending.say, speaker: "narrator", mood: "epic", pic: last, screen: script.ending.screen, end: true },
  ].filter((l) => String(l.say || "").trim());
}

/** a line cut into caption pieces of a few words, each timed by its share of the letters */
export function captionPieces(text, start, dur, words = 4) {
  const w = String(text).trim().split(/\s+/).filter(Boolean), parts = [];
  for (let i = 0; i < w.length; i += words) parts.push(w.slice(i, i + words).join(" "));
  const total = parts.reduce((a, p) => a + p.length, 0) || 1;
  let t = start;
  return parts.map((p) => { const d = dur * p.length / total, o = { text: p, from: t, to: t + d }; t += d; return o; });
}

const ts = (s) => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, x = (s % 60).toFixed(2).padStart(5, "0"); return `${h}:${String(m).padStart(2, "0")}:${x}`; };
const assText = (s) => String(s).replace(/[{}]/g, "").replace(/\n/g, "\\N");

/** the captions, the hook and the end card as one ASS file (libass: right shaping for Devanagari, outlines, boxes) */
export function assOf(timeline, { brandLine = "shubix.in", capTop = false, handle = "", cta, look = null } = {}) {
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Noto Sans Devanagari,72,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,1,0,0,0,100,100,0,0,1,6,2,${capTop ? "8,70,70,520" : "2,70,70,470"},1
Style: Hook,Noto Sans Devanagari,84,&H0000D6FF,&H0000D6FF,&H00000000,&HB4000000,1,0,0,0,100,100,0,0,3,18,0,8,60,60,230,1
Style: End,Noto Sans Devanagari,76,&H00FFFFFF,&H00FFFFFF,&H00000000,&HB4000000,1,0,0,0,100,100,0,0,3,20,0,${capTop ? "8,60,60,330" : "5,60,60,0"},1
Style: Brand,Noto Sans Devanagari,60,&H0000D6FF,&H0000D6FF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,4,0,2,60,60,300,1
${STYLES}

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const ev = [];
  for (const l of timeline) {
    if (l.hook && l.screen) ev.push(`Dialogue: 1,${ts(l.start)},${ts(l.start + l.dur)},Hook,,0,0,0,,{\\fad(120,200)}${assText(l.screen)}`);
    // with the brand's handle: the end is Like · Share · Follow (endEvents, below) under the ending's own line
    if (l.end && handle) { ev.push(`Dialogue: 1,${ts(l.start)},${ts(l.start + l.dur + 0.6)},Hook,,0,0,0,,{\\fad(120,0)}${assText(l.screen || "Made with Shubix")}`); continue; }
    if (l.end) {
      ev.push(`Dialogue: 1,${ts(l.start)},${ts(l.start + l.dur + 0.6)},End,,0,0,0,,{\\fad(200,0)}${assText(l.screen || "Made with Shubix")}`);
      ev.push(`Dialogue: 1,${ts(l.start)},${ts(l.start + l.dur + 0.6)},Brand,,0,0,0,,{\\fad(200,0)}${assText(brandLine)}`);
      continue;
    }
    // a story: the sentence as said, white, 2 lines in the middle (the big Hindi story Reels); a skit: talking captions
    ev.push(...(look ? lookCaptions(l.say, l.start, l.dur - GAP, look, { y: capTop ? 560 : null })   // the AI's look for this video
      : capTop ? captionEvents(l.say, l.start, l.dur - GAP, { y: 560, accent: accentOf(l.mood) }) : sentenceEvents(l.say, l.start, l.dur - GAP)));
  }
  const last = timeline[timeline.length - 1], total = last ? last.start + last.dur + 0.6 : 0, f = handle ? followAt(total) : null;
  if (f != null) ev.push(...followEvents(f, handle, { y: capTop ? 1300 : 760 }));
  if (handle && total >= 6) ev.push(...endEvents(total, { handle, cta, free: brandLine }));
  return head + ev.join("\n") + "\n";
}

/** each line spoken (the narrator's or a character's voice), its length measured; a line without a voice fails the video */
export async function voiceLines({ lines, script, lang, api, tmp, narrator = "male" }) {
  const gender = Object.fromEntries((script.characters || []).map((c) => [c.id, c.voice]));
  let t = 0;
  const out = [];
  for (const [i, l] of lines.entries()) {
    const wav = await api.voice(l.say, VOICE_LANG[lang] || "hi", path.join(tmp, `line${i}.wav`), { gender: l.speaker === "narrator" ? narrator : gender[l.speaker] || "male", mood: l.mood, pace: script.look?.pace, tone: script.look?.tone });
    const d = (await durationOf(wav)) + GAP;
    out.push({ ...l, wav, start: t, dur: d }); t += d;
  }
  return out;
}

/** the voice track: every line at its place, one WAV */
export async function voiceTrack(timeline, out, tmp) {
  const parts = [];
  for (const [i, l] of timeline.entries()) {
    const p = path.join(tmp, `pad${i}.wav`);
    await run("ffmpeg", ["-y", "-v", "error", "-i", l.wav, "-af", `aresample=44100,aformat=channel_layouts=stereo,apad=whole_dur=${l.dur.toFixed(3)}`, "-t", l.dur.toFixed(3), p]);
    parts.push(p);
  }
  const list = path.join(tmp, "voices.txt");
  fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n"));
  await run("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-c:a", "pcm_s16le", out]);
  return out;
}

/** a picture moving for `dur` seconds: in, out, or across (taking turns), at 30 fps */
export async function moving(pic, dur, out, i) {
  const n = Math.max(1, Math.round(dur * FPS)), k = (n - 1) || 1;
  const z = i % 3 === 1 ? `1.16-0.16*on/${k}` : `1+0.16*on/${k}`;
  const x = i % 3 === 2 ? `(iw-iw/zoom)*on/${k}` : "iw/2-(iw/zoom/2)", y = "ih/2-(ih/zoom/2)";
  await run("ffmpeg", ["-y", "-v", "error", "-loop", "1", "-i", pic, "-vf",
    `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=z='${z}':x='${x}':y='${y}':d=${n}:s=${W}x${H}:fps=${FPS},fade=t=in:st=0:d=0.2,setsar=1,format=yuv420p`,
    "-frames:v", String(n), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out]);
  return out;
}

/** the sound effects of a cut and of a reveal, made here (no files needed): a soft whoosh (filtered noise swelling and
 * falling) and a deep boom (a low sine with a quick hit, ringing out) */
export async function sfxFiles(tmp) {
  const whoosh = path.join(tmp, "whoosh.wav"), boom = path.join(tmp, "boom.wav");
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "anoisesrc=d=0.5:c=pink:a=0.7", "-af", "highpass=f=500,lowpass=f=6000,afade=t=in:d=0.28,afade=t=out:st=0.28:d=0.22,volume=0.45,aformat=channel_layouts=stereo", "-ar", "44100", whoosh]);
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "sine=f=46:d=1.6", "-f", "lavfi", "-i", "anoisesrc=d=0.12:c=brown:a=0.9", "-filter_complex",
    "[0:a]afade=t=out:st=0.05:d=1.5,volume=2.4[s];[1:a]lowpass=f=300,volume=1.5[n];[s][n]amix=inputs=2:duration=longest:normalize=0,aformat=channel_layouts=stereo", "-ar", "44100", boom]);
  return { whoosh, boom };
}

/** the song under the voice (epic, clearly heard), faded out at the end; a whoosh on every cut and a boom on the hook
 * and the cliffhanger (the sound viral story Shorts have); the captions and cards burnt in */
export async function finishStory({ video, voice, song, ass, out, total, cuts = [], booms = [], sfx = null }) {
  const fd = fontDir(), subs = `subtitles='${ass.replace(/\\/g, "/").replace(/:/g, "\\:")}'${fd ? `:fontsdir='${fd.replace(/:/g, "\\:")}'` : ""}`;
  const args = ["-y", "-v", "error", "-i", video, "-i", voice];
  let n = 2;
  const songAt = song ? n++ : -1; if (song) args.push("-stream_loop", "-1", "-i", song);
  const W_ = sfx && cuts.length ? n++ : -1; if (W_ > 0) args.push("-i", sfx.whoosh);
  const B_ = sfx && booms.length ? n++ : -1; if (B_ > 0) args.push("-i", sfx.boom);
  const parts = ["[1:a]aresample=44100,aformat=channel_layouts=stereo,volume=1.0[v]"], mixIn = ["[v]"];
  if (songAt > 0) { parts.push(`[${songAt}:a]aresample=44100,aformat=channel_layouts=stereo,volume=0.2,afade=t=out:st=${Math.max(0, total - 2).toFixed(2)}:d=2[m]`); mixIn.push("[m]"); }
  const place = (input, times, tag) => {
    if (input < 0) return;
    parts.push(`[${input}:a]asplit=${times.length}${times.map((_, i) => `[${tag}${i}]`).join("")}`);
    times.forEach((t, i) => { const ms = Math.max(0, Math.round(t * 1000)); parts.push(`[${tag}${i}]adelay=${ms}|${ms}[${tag}d${i}]`); mixIn.push(`[${tag}d${i}]`); });
  };
  place(W_, cuts, "w"); place(B_, booms, "b");
  const mix = mixIn.length > 1 ? `${parts.join(";")};${mixIn.join("")}amix=inputs=${mixIn.length}:duration=first:normalize=0[a]` : `${parts[0]};[v]anull[a]`;
  args.push("-filter_complex", `[0:v]${subs}[vv];${mix}`, "-map", "[vv]", "-map", "[a]", "-t", total.toFixed(2),
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", out);
  await run("ffmpeg", args);
  return out;
}

/** a story, series part or comedy skit made into a finished video and kept: the same fields as makeVideo's */
export async function makeStory({ job, config, api, tmp, log = console.log, rand = Math.random, recentSongs = [], renderCartoon = null }) {
  fs.mkdirSync(tmp, { recursive: true });
  const plan = { ...job.plan }, S = config.stories || {};
  const lang = plan.lang === "marathi" ? "marathi" : plan.lang === "english" ? "english" : plan.lang === "hinglish" ? "hinglish" : "hindi";
  if (plan.kind === "series" && !plan.series && S.series) plan.series = S.series;   // else the server: the series not finished yet
  const { script, score, part, series } = await api.story({ kind: plan.kind, lang, series: plan.series, topic: plan.storyTopic,
    idea: plan.idea, seconds: plan.seconds ? Math.max(20, Math.min(300, plan.seconds)) : undefined, note: plan.note, before: job.remakes?.slice(-1)[0]?.title });
  if (part) plan.part = part; if (series) plan.series = series;
  log(`story: "${script.title}" (${plan.kind}${part ? ` part ${part}` : ""}), scored ${score}/10`);

  const lines = linesOf(script), timeline = await voiceLines({ lines, script, lang, api, tmp, narrator: S.narrator || "male" });
  const total = timeline.reduce((a, l) => a + l.dur, 0) + 0.6;
  log(`voice: ${timeline.length} lines, ${total.toFixed(1)} s`);
  const voice = await voiceTrack(timeline, path.join(tmp, "voice.wav"), tmp);

  // the pictures' look: the AI's choice for this video (a cartoon skit keeps its comic look: its characters are cut out)
  const style = plan.kind === "comedy" ? "comic" : script.look?.pictures || (plan.kind === "series" ? (S.seriesStyle || "classical") : (S.storyStyle || "cinematic"));
  const credits = new Set();
  let silent;
  if (plan.kind === "comedy" && renderCartoon) {
    silent = await renderCartoon({ script, timeline, api, tmp, total, log, credits });
  } else {
    const pics = [], skip = [];
    for (const [i, s] of script.scenes.entries()) {
      const p = await api.picture({ visual: s.visual, search: s.search || "", style, characters: (script.characters || []).map((c) => ({ name: c.name, look: c.look })), skip }, path.join(tmp, `pic${i}.jpg`));
      if (p.source === "commons" && p.credit) { credits.add(p.credit); skip.push(p.credit); }
      pics.push(p.file);
    }
    log(`pictures: ${pics.length} (${credits.size} paintings or photos from Wikimedia Commons)`);
    // one moving shot per line (the hook and the ending over their scene's picture), joined
    const parts = [];
    for (const [i, l] of timeline.entries()) parts.push(await moving(pics[l.pic], l.dur + (i === timeline.length - 1 ? 0.6 : 0), path.join(tmp, `shot${i}.mp4`), i));
    const list = path.join(tmp, "shots.txt");
    fs.writeFileSync(list, parts.map((p) => `file '${p.replace(/\\/g, "/")}'`).join("\n"));
    silent = path.join(tmp, "silent.mp4");
    await run("ffmpeg", ["-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", silent]);
  }

  // a quiet song of the story's mood (royalty-free first: stories go to YouTube too)
  let song = null, songFile = null;
  try {
    const moods = timeline.map((l) => l.mood), main = moods.sort((a, b) => moods.filter((m) => m === b).length - moods.filter((m) => m === a).length)[0];
    song = chooseSong(await api.songs(), { mood: plan.kind === "series" && (S.devotional ?? true) ? "devotional" : MOOD_SONG[main] || "calm", youtube: true, recent: recentSongs, rand });
    if (song) songFile = await api.download(song.url, path.join(tmp, "song.src"));
  } catch (e) { log(`no song under the story: ${e.message}`); }

  const ass = path.join(tmp, "captions.ass");
  fs.writeFileSync(ass, assOf(timeline, { brandLine: "Free on shubix.in", capTop: plan.kind === "comedy" && !!renderCartoon, handle: config.handle || "", cta: config.cta?.[plan.lang], look: script.look || null }));   // a cartoon: above the characters
  const final = path.join(tmp, "final.mp4");
  // a whoosh where the picture changes (a story; a cartoon makes its own moves), a boom on the hook and the ending
  let sfx = null; try { sfx = await sfxFiles(tmp); } catch (e) { log(`no sound effects: ${e.message}`); }
  const cartoon = plan.kind === "comedy" && !!renderCartoon, endLine = timeline.find((l) => l.end);
  await finishStory({ video: silent, voice, song: songFile, ass, out: final, total, sfx,
    cuts: cartoon ? [] : timeline.slice(1).filter((l) => !l.end).map((l) => Math.max(0, l.start - 0.15)), booms: [0.02, ...(endLine ? [endLine.start] : [])] });
  const secs = await durationOf(final);
  const videoUrl = await api.uploadVideo(job.jobId, final);
  if (song) await api.usedSong(song.id).catch(() => {});
  const credit = [credits.size ? `Pictures: ${[...credits].slice(0, 4).join("; ")} (Wikimedia Commons)` : "", song?.credit || ""].filter(Boolean).join("\n");
  log(`made ${job.jobId}: ${secs.toFixed(1)} s, ${videoUrl}`);
  delete plan.note;
  return { plan, videoUrl, noMusicUrl: "", seconds: Math.round(secs * 10) / 10, title: script.title, caption: script.caption, credit,
    hashtags: script.hashtags || [], hook: script.hook.screen, say: script.hook.say,
    song: song ? { id: song.id, name: song.name, royaltyFree: !!song.royaltyFree, credit: song.credit || "" } : null, noYoutube: !!song && !song.royaltyFree,
    clips: { own: [], stock: [] }, maker: { ok: true, score, part: part || null } };
}
