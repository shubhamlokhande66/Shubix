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
import { motionBackground, cardEvents, cardPops, decorEvents, MOTION_STYLES } from "./motion.mjs";
import { STYLES, accentOf, captionEvents, popEvents, lookCaptions, sentenceEvents, endEvents, followEvents, followAt } from "./overlay.mjs";

export const STORY_KINDS = ["story", "series", "comedy", "podcast", "motion"];
const VOICE_LANG = { hindi: "hi", hinglish: "hi", marathi: "mr", english: "en" };
const MOOD_SONG = { calm: "calm", tense: "cinematic", sad: "emotional", happy: "happy", funny: "happy", epic: "cinematic" };
const FPS = 30, W = 1080, H = 1920, GAP = 0.25;
const FONT_DIRS = ["/usr/share/fonts/truetype/noto", "/usr/share/fonts/opentype/noto", "C:/Windows/Fonts"];
const fontDir = () => FONT_DIRS.find((d) => fs.existsSync(d)) || "";

/** the lines spoken, in order: the hook over the first picture, each scene, the ending over the last picture */
// only the words said aloud: a stage direction the AI left in ("टीचर (हँसते हुए): ...") is never read out
export const spoken = (s) => String(s || "").replace(/\s*[—–]\s*/g, ", ").replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(/^\s*[^\s:।]{1,24}\s*:\s*/, "").replace(/["“”]/g, "").replace(/\s+/g, " ").trim();
/** said at the end of every Autopost video, after the story's own ending (the owner, 2026-12-03: "ha video Shubix vr
 * banavala ahe, attach Shubix la visit kara ani tumche video aajach banava"); shown on screen in English */
export const SHUBIX_CTA = {
  hindi: "ये वीडियो शुबिक्स पर बना है। अभी शुबिक्स डॉट इन पर जाइए, और अपने वीडियो आज ही बनाइए।",
  marathi: "हा व्हिडिओ शुबिक्स वर बनवला आहे. आत्ताच शुबिक्स डॉट इन ला भेट द्या, आणि तुमचे व्हिडिओ आजच बनवा.",
  english: "This video was made on Shubix. Visit shubix dot in now, and make your own videos today.",
};
export const SHUBIX_CTA_SCREEN = "Made on Shubix\nMake yours today at shubix.in";
export function linesOf(script, lang = "") {
  const sc = script.scenes, last = sc.length - 1;
  const cta = lang ? SHUBIX_CTA[lang] || SHUBIX_CTA[lang === "hinglish" ? "hindi" : "english"] : "";
  return [
    // the hook over its own picture (the video's most gripping moment, shown first) when the script has one
    { say: script.hook.say, speaker: "narrator", mood: sc[0].mood, pic: script.hook.visual ? sc.length : 0, screen: script.hook.screen, hook: true, caption: script.hook.caption, card: script.hook.card },
    // the caption shown is the line's English one when the script has it (captions in English, voice Hindi/Marathi),
    // placed and styled as the AI chose for that scene
    ...sc.map((s, i) => ({ say: spoken(s.say), speaker: s.speaker, mood: s.mood, pic: i, action: s.action || "talk", caption: s.caption, capPlace: s.capPlace, capStyle: s.capStyle, card: s.card })),
    { say: script.ending.say, speaker: "narrator", mood: "epic", pic: last, screen: script.ending.screen, end: !cta, caption: script.ending.caption, card: script.ending.card },
    // then "made on Shubix, make yours today" in the voice, the end card over it
    ...(cta ? [{ say: cta, speaker: "narrator", mood: "happy", pic: last, screen: SHUBIX_CTA_SCREEN, end: true }] : []),
  ].filter((l) => String(l.say || "").trim());
}

/** when each cutaway's word is said in a line (by its share of the letters before it, as the captions time words):
 * at least 0.8 s of the scene's own picture first and 0.9 s for each cutaway; a word not found sits in the middle */
export function cutawayTimes(say, cutaways, dur) {
  const text = String(say || ""), len = text.length || 1, out = [];
  for (const [k, c] of cutaways.entries()) {
    const at0 = text.indexOf(String(c.word || "").trim());
    let at = (at0 >= 0 ? at0 / len : 0.5) * dur;
    at = Math.max(at, 0.8, out.length ? out[out.length - 1].at + 0.9 : 0);
    if (at <= dur - 0.9) out.push({ k, at: Math.round(at * 100) / 100 });
  }
  return out;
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
/** an on-screen line's parts: "Made with Shubix · Follow for more" is two lines, never one wrapped with a "·" starting
 * the second (2026-12-03) */
export const screenParts = (s) => String(s || "").split(/\s*(?:[·•|]|\n)\s*/).map((x) => x.trim()).filter(Boolean);
const screenText = (s) => assText(screenParts(s).join("\n"));
/** a motion video's colours: the AI's own palette for it (learned from the trend videos), on its named theme */
export const motionTheme = (script) => (script.palette?.bg?.length ? { ...script.palette, name: script.theme } : script.theme || "violet");

/** the captions, the hook and the end card as one ASS file (libass: right shaping for Devanagari, outlines, boxes) */
export function assOf(timeline, { brandLine = "shubix.in", capTop = false, handle = "", cta, look = null, motion = null } = {}) {
  const head = `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Noto Sans Devanagari,72,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,1,0,0,0,100,100,0,0,1,6,2,${capTop ? "8,70,70,520" : "2,70,70,470"},1
Style: Hook,Noto Sans Devanagari,84,&H0000D6FF,&H0000D6FF,&H00000000,&HB4000000,1,0,0,0,100,100,0,0,3,18,0,8,60,60,230,1
Style: HookBig,Noto Sans Devanagari,112,&H0000D6FF,&H0000D6FF,&H00000000,&HC8000000,1,0,0,0,100,100,0,0,3,22,0,5,70,70,0,1
Style: End,Noto Sans Devanagari,76,&H00FFFFFF,&H00FFFFFF,&H00000000,&HB4000000,1,0,0,0,100,100,0,0,3,20,0,${capTop ? "8,60,60,330" : "5,60,60,0"},1
Style: Brand,Noto Sans Devanagari,60,&H0000D6FF,&H0000D6FF,&H00000000,&H00000000,1,0,0,0,100,100,0,0,1,4,0,2,60,60,300,1
${STYLES}
${motion ? `${MOTION_STYLES}
` : ""}
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const ev = [];
  for (const l of timeline) {
    // the hook big in the middle of the screen, popping in (what stops the scroll in the first second)
    if (l.hook && l.screen && !motion) ev.push(`Dialogue: 1,${ts(l.start)},${ts(l.start + l.dur)},HookBig,,0,0,0,,{\\fad(60,200)\\fscx30\\fscy30\\t(0,220,\\fscx108\\fscy108)\\t(220,340,\\fscx100\\fscy100)}${assText(l.screen)}`);
    // with the brand's handle: the end is Like · Share · Follow (endEvents, below) under the ending's own line
    if (l.end && handle) { ev.push(`Dialogue: 1,${ts(l.start)},${ts(l.start + l.dur + 0.6)},Hook,,0,0,0,,{\\fad(120,0)}${screenText(l.screen || "Made with Shubix")}`); continue; }
    if (l.end) {
      ev.push(`Dialogue: 1,${ts(l.start)},${ts(l.start + l.dur + 0.6)},End,,0,0,0,,{\\fad(200,0)}${screenText(l.screen || "Made with Shubix")}`);
      ev.push(`Dialogue: 1,${ts(l.start)},${ts(l.start + l.dur + 0.6)},Brand,,0,0,0,,{\\fad(200,0)}${assText(brandLine)}`);
      continue;
    }
    // a story: the sentence as said, white, 2 lines in the middle (the big Hindi story Reels); a skit: talking captions
    // a motion-graphics video: the line's animated card is its text (motion.mjs), no captions over it
    if (motion && !l.end) {
      // the AI's own design of the card first; else the hook or a screen line big (its parts on two lines), else the layout card
      const sp = screenParts(l.screen || l.caption);
      // a designed card with no words on it still shows its line (the hook came as an empty panel, laptop 2026-12-03)
      const worded = (l.card?.parts || []).some((p) => String(p.text || "").trim() && ["text", "pill", "checkbox", "check", "number", "icon"].includes(p.kind));
      const own = l.card?.parts?.length ? (worded ? l.card : { ...l.card, parts: [...l.card.parts, { kind: "text", text: sp[0] || l.caption || "", x: 50, y: 48, size: l.hook ? 150 : 110, enter: "pop", at: 0 }] }) : null;
      const card = own ? own : l.hook || (l.screen && !l.card) ? { layout: "big", top: "", main: sp[0] || "", bottom: sp.slice(1).join(", ") } : l.card || { layout: "statement", main: l.caption || l.say };
      ev.push(...cardEvents(card, l.start, l.start + l.dur, { theme: motion.theme, keyword: (look?.keywords || [])[0] })); continue;
    }
    if (l.hook && l.screen) continue;   // the hook's big text is its caption (a caption over it overlapped, 2026-12-03)
    const text = l.caption || l.say, lk = look ? { ...look, place: l.capPlace || look.place, captions: l.capStyle || look.captions } : null;
    ev.push(...(lk ? lookCaptions(text, l.start, l.dur - GAP, lk, { y: capTop ? 560 : null })   // the AI's look for this line
      : capTop ? popEvents(text, l.start, l.dur - GAP, { y: 560 }) : sentenceEvents(text, l.start, l.dur - GAP)));
  }
  const last = timeline[timeline.length - 1], total = last ? last.start + last.dur + 0.6 : 0, f = handle && !motion ? followAt(total) : null;
  if (motion) ev.push(...decorEvents(timeline, total, { theme: motion.theme, handle, ...(motion.decor?.length ? { decor: motion.decor } : {}) }));
  if (f != null) ev.push(...followEvents(f, handle, { y: capTop ? 330 : 760 }));   // a cartoon: above its talking captions, never on the characters
  if (handle && total >= 6) ev.push(...endEvents(total, { handle, cta, free: brandLine }));
  return head + ev.join("\n") + "\n";
}

/** each line spoken (the narrator's or a character's voice), its length measured; a line without a voice fails the video */
export async function voiceLines({ lines, script, lang, api, tmp, narrator = "male" }) {
  const gender = Object.fromEntries((script.characters || []).map((c) => [c.id, c.voice]));
  // each speaker's own voice, as the AI chose it (the narrator's is the look's)
  const own = { narrator: script.look?.narrator, ...Object.fromEntries((script.characters || []).map((c) => [c.id, c.speaker])) };
  let t = 0;
  const out = [];
  for (const [i, l] of lines.entries()) {
    const wav = await api.voice(l.say, VOICE_LANG[lang] || "hi", path.join(tmp, `line${i}.wav`), { gender: l.speaker === "narrator" ? narrator : gender[l.speaker] || "male", mood: l.mood, voice: own[l.speaker] || undefined, pace: script.look?.pace, tone: script.look?.tone });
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

// How a still picture is brought to life for free (FFmpeg only, no AI video): the AI chooses for each shot its camera
// move, a moving effect over it and its colour grade (BE/api autopostStory.ts Scene: move, fx, grade).
const MOVES = ["push-in", "pull-out", "pan-left", "pan-right", "tilt-up", "tilt-down", "shake", "still"];
/** the zoompan of a move over n frames (the picture is 2x the frame, so it can move without showing an edge) */
export function moveOf(move, n) {
  const k = (n - 1) || 1, cx = "iw/2-(iw/zoom/2)", cy = "ih/2-(ih/zoom/2)", p = `on/${k}`;
  switch (move) {
    case "pull-out": return { z: `1.18-0.18*${p}`, x: cx, y: cy };
    case "pan-left": return { z: "1.15", x: `(iw-iw/zoom)*(1-${p})`, y: cy };
    case "pan-right": return { z: "1.15", x: `(iw-iw/zoom)*${p}`, y: cy };
    case "tilt-up": return { z: "1.15", x: cx, y: `(ih-ih/zoom)*(1-${p})` };
    case "tilt-down": return { z: "1.15", x: cx, y: `(ih-ih/zoom)*${p}` };
    case "shake": return { z: "1.12", x: `${cx}+26*sin(on*2.1)`, y: `${cy}+18*cos(on*2.7)` };
    case "still": return { z: `1+0.04*${p}`, x: cx, y: cy };
    default: return { z: `1+0.18*${p}`, x: cx, y: cy };   // push-in
  }
}
/** the colour grade of a mood (after the move, on the 1080x1920 frame) */
export const GRADES = {
  "warm-gold": "colorbalance=rs=.08:gs=.03:bs=-.08:rm=.05:bm=-.05,eq=saturation=1.12",
  "cool-blue": "colorbalance=rs=-.08:bs=.1:rm=-.05:bm=.08,eq=saturation=0.9",
  "dark-red": "colorbalance=rs=.12:gs=-.04:bs=-.04,eq=contrast=1.1:brightness=-0.03,vignette=PI/4",
  night: "colorbalance=rs=-.06:bs=.12,eq=brightness=-0.06:saturation=0.8,vignette=PI/4",
  sepia: "colorchannelmixer=.393:.769:.189:0:.349:.686:.168:0:.272:.534:.131",
};
/** a moving effect over the picture: particles made from still noise, scrolled (falling snow and rain, rising embers,
 * drifting dust and mist), or a soft glow; [b] is the moved picture, the result [v] */
export function fxGraph(fx, dur) {
  const d = (dur + 0.5).toFixed(2);
  // one still frame of random dots (how many: `share` of the pixels), held for the whole shot and then scrolled
  const dots = (w, h, share) => `color=c=black:s=${w}x${h}:r=${FPS}:d=0.04,format=gray,geq=lum='if(lt(random(1),${share}),255,0)',loop=loop=-1:size=1,trim=duration=${d},setpts=N/${FPS}/TB`;
  const lift = (k) => `lutyuv=y='min(255,val*${k})'`, tint = (r, g, b) => `format=gbrp,colorchannelmixer=rr=${r}:rg=0:rb=0:gr=0:gg=${g}:gb=0:br=0:bg=0:bb=${b}`;
  const screen = (layer, o) => `${layer},format=gbrp[p];[b]format=gbrp[bb];[bb][p]blend=all_mode=screen:all_opacity=${o},format=yuv420p[v]`;
  switch (fx) {
    case "snow": return screen(`${dots(540, 1920, 0.0016)},scale=${W}:${H * 2},gblur=sigma=3.2,${lift(4)},crop=${W}:${H}:0:'mod(${H}-t*170,${H})'`, 0.9);
    case "embers": return screen(`${dots(540, 1920, 0.0012)},scale=${W}:${H * 2},gblur=sigma=2.6,${lift(4)},${tint(1, 0.5, 0.12)},crop=${W}:${H}:0:'mod(t*140,${H})'`, 0.95);
    case "dust": return screen(`${dots(540, 1920, 0.001)},scale=${W}:${H * 2},gblur=sigma=2,${lift(3)},${tint(1, 0.9, 0.7)},crop=${W}:${H}:0:'mod(t*30,${H})'`, 0.7);
    case "rain": return screen(`${dots(540, 960, 0.0025)},scale=${W}:${H * 4},gblur=sigma=1:sigmaV=10,${lift(5)},crop=${W}:${H}:0:'mod(${H * 3}-t*1900,${H * 3})'`, 0.45);
    case "mist": return screen(`color=c=black:s=68x120:r=${FPS}:d=0.04,format=gray,geq=lum='random(1)*255',loop=loop=-1:size=1,trim=duration=${d},setpts=N/${FPS}/TB,scale=${W * 2}:${H},gblur=sigma=40,eq=contrast=1.6:brightness=-0.1,crop=${W}:${H}:'mod(t*45,${W})':0`, 0.35);
    case "glow": case "light-rays": return `[b]format=gbrp,split[b1][b2];[b2]gblur=sigma=28[g];[b1][g]blend=all_mode=screen:all_opacity=0.35,format=yuv420p[v]`;
    default: return "[b]null[v]";
  }
}

/** a picture brought to life for `dur` seconds at 30 fps: the AI's camera move, effect and grade for the shot (with
 * none given: in, out or across, taking turns) */
export async function moving(pic, dur, out, i, shot = {}) {
  const n = Math.max(1, Math.round(dur * FPS));
  const move = MOVES.includes(shot.move) ? shot.move : ["push-in", "pull-out", "pan-right"][i % 3], m = moveOf(move, n);
  const grade = GRADES[shot.grade] ? `,${GRADES[shot.grade]}` : "";
  const base = `[0:v]scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=z='${m.z}':x='${m.x}':y='${m.y}':d=${n}:s=${W}x${H}:fps=${FPS}${grade},fade=t=in:st=0:d=0.2,setsar=1,format=yuv420p[b]`;
  const graph = `${base};${fxGraph(shot.fx, dur)}`;
  try {
    await run("ffmpeg", ["-y", "-v", "error", "-loop", "1", "-i", pic, "-filter_complex", graph, "-map", "[v]",
      "-frames:v", String(n), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out]);
  } catch {   // an effect FFmpeg cannot make here: the move alone
    await run("ffmpeg", ["-y", "-v", "error", "-loop", "1", "-i", pic, "-filter_complex", `${base};[b]null[v]`, "-map", "[v]",
      "-frames:v", String(n), "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", out]);
  }
  return out;
}

/** the sound effects of a cut and of a reveal, made here (no files needed): a soft whoosh (filtered noise swelling and
 * falling) and a deep boom (a low sine with a quick hit, ringing out) */
export async function sfxFiles(tmp) {
  const whoosh = path.join(tmp, "whoosh.wav"), boom = path.join(tmp, "boom.wav"), pop = path.join(tmp, "pop.wav");
  // a soft pop: a short high note falling fast (a motion card's label, list point or number landing)
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "sine=f=1250:d=0.09", "-af", "afade=t=in:d=0.004,afade=t=out:st=0.01:d=0.08,volume=0.35,aformat=channel_layouts=stereo", "-ar", "44100", pop]);
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "anoisesrc=d=0.5:c=pink:a=0.7", "-af", "highpass=f=500,lowpass=f=6000,afade=t=in:d=0.28,afade=t=out:st=0.28:d=0.22,volume=0.45,aformat=channel_layouts=stereo", "-ar", "44100", whoosh]);
  await run("ffmpeg", ["-y", "-v", "error", "-f", "lavfi", "-i", "sine=f=46:d=1.6", "-f", "lavfi", "-i", "anoisesrc=d=0.12:c=brown:a=0.9", "-filter_complex",
    "[0:a]afade=t=out:st=0.05:d=1.5,volume=2.4[s];[1:a]lowpass=f=300,volume=1.5[n];[s][n]amix=inputs=2:duration=longest:normalize=0,aformat=channel_layouts=stereo", "-ar", "44100", boom]);
  return { whoosh, boom, pop };
}

/** the song under the voice (epic, clearly heard), faded out at the end; a whoosh on every cut and a boom on the hook
 * and the cliffhanger (the sound viral story Shorts have); the captions and cards burnt in */
export async function finishStory({ video, voice, song, ass, out, total, cuts = [], booms = [], pops = [], sfx = null }) {
  const fd = fontDir(), subs = `subtitles='${ass.replace(/\\/g, "/").replace(/:/g, "\\:")}'${fd ? `:fontsdir='${fd.replace(/:/g, "\\:")}'` : ""}`;
  const args = ["-y", "-v", "error", "-i", video, "-i", voice];
  let n = 2;
  const songAt = song ? n++ : -1; if (song) args.push("-stream_loop", "-1", "-i", song);
  const W_ = sfx && cuts.length ? n++ : -1; if (W_ > 0) args.push("-i", sfx.whoosh);
  const B_ = sfx && booms.length ? n++ : -1; if (B_ > 0) args.push("-i", sfx.boom);
  const P_ = sfx?.pop && pops.length ? n++ : -1; if (P_ > 0) args.push("-i", sfx.pop);
  const parts = ["[1:a]aresample=44100,aformat=channel_layouts=stereo,volume=1.0[v]"], mixIn = ["[v]"];
  if (songAt > 0) { parts.push(`[${songAt}:a]aresample=44100,aformat=channel_layouts=stereo,volume=0.2,afade=t=out:st=${Math.max(0, total - 2).toFixed(2)}:d=2[m]`); mixIn.push("[m]"); }
  const place = (input, times, tag) => {
    if (input < 0) return;
    parts.push(`[${input}:a]asplit=${times.length}${times.map((_, i) => `[${tag}${i}]`).join("")}`);
    times.forEach((t, i) => { const ms = Math.max(0, Math.round(t * 1000)); parts.push(`[${tag}${i}]adelay=${ms}|${ms}[${tag}d${i}]`); mixIn.push(`[${tag}d${i}]`); });
  };
  place(W_, cuts, "w"); place(B_, booms, "b"); place(P_, pops, "p");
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
  // a comedy skit is drawn as full 3D film frames with its characters in them, the way the most-liked Indian AI comedy
  // Reels are (cut-out characters moved over empty places looked amateur, laptop check 2026-12-03); the cut-out
  // cartoon only when the brand asks for it (stories.cutoutCartoon)
  if (!S.cutoutCartoon) renderCartoon = null;
  const lang = plan.lang === "marathi" ? "marathi" : plan.lang === "english" ? "english" : plan.lang === "hinglish" ? "hinglish" : "hindi";
  if (plan.kind === "series" && !plan.series && S.series) plan.series = S.series;   // else the server: the series not finished yet
  const { script, score, part, series } = await api.story({ kind: plan.kind, lang, series: plan.series, topic: plan.storyTopic,
    idea: plan.idea, seconds: plan.seconds && !plan.script ? Math.max(20, Math.min(300, plan.seconds)) : undefined, note: plan.note, before: job.remakes?.slice(-1)[0]?.title, ...(plan.script ? { script: plan.script } : {}) });
  if (part) plan.part = part; if (series) plan.series = series;
  log(`story: "${script.title}" (${plan.kind}${part ? ` part ${part}` : ""}), scored ${score}/10`);

  const lines = linesOf(script, lang), timeline = await voiceLines({ lines, script, lang, api, tmp, narrator: S.narrator || "male" });
  const total = timeline.reduce((a, l) => a + l.dur, 0) + 0.6;
  log(`voice: ${timeline.length} lines, ${total.toFixed(1)} s`);
  const voice = await voiceTrack(timeline, path.join(tmp, "voice.wav"), tmp);

  // the pictures' look: the AI's choice for this video (a cartoon skit keeps its comic look: its characters are cut out)
  // a story and a podcast look REAL (a film still or a photo: the owner, 2026-12-03, "story real lagani chahiye, user ko
  // samajh mein aani chahiye"); a comedy is 3D animated; a series keeps the AI's choice
  const real = ["photo", "cinematic"].includes(script.look?.pictures) ? script.look.pictures : "cinematic";
  const style = plan.kind === "comedy" ? "3d" : plan.kind === "story" || plan.kind === "podcast" ? real : script.look?.pictures || (plan.kind === "series" ? (S.seriesStyle || "classical") : (S.storyStyle || "cinematic"));
  const credits = new Set(), cutAt = [];
  let silent;
  if (plan.kind === "motion") {
    // a motion-graphics video: a moving gradient; its cards are drawn with the captions (assOf)
    silent = await motionBackground(total + 0.6, path.join(tmp, "silent.mp4"), motionTheme(script));
  } else if (plan.kind === "comedy" && renderCartoon) {
    silent = await renderCartoon({ script, timeline, api, tmp, total, log, credits });
  } else {
    const pics = [], skip = [];
    for (const [i, s] of script.scenes.entries()) {
      const p = await api.picture({ visual: s.visual, search: s.search || "", style, characters: (script.characters || []).map((c) => ({ name: c.name, look: c.look })), world: script.world || "", skip }, path.join(tmp, `pic${i}.jpg`));
      if (p.source === "commons" && p.credit) { credits.add(p.credit); skip.push(p.credit); }
      pics.push(p.file);
    }
    // the hook's own picture: the most gripping moment, shown first (index after the scenes, as linesOf gives it)
    if (script.hook.visual) pics.push((await api.picture({ visual: script.hook.visual, search: "", style, characters: (script.characters || []).map((c) => ({ name: c.name, look: c.look })), world: script.world || "", skip }, path.join(tmp, "pic-hook.jpg"))).file);
    // the cutaways: a picture of what a line names, shown when the word is said (a clock on "ghante", a lion on "sher")
    const cut = new Map();
    for (const [i, s] of script.scenes.entries()) {
      for (const [k, c] of (s.cutaways || []).slice(0, 2).entries()) {
        try { cut.set(`${i}-${k}`, (await api.picture({ visual: c.visual, search: "", style, characters: [], world: script.world || "", skip }, path.join(tmp, `cut${i}-${k}.jpg`))).file); } catch (e) { log(`no cutaway: ${e.message}`); }
      }
    }
    log(`pictures: ${pics.length} + ${cut.size} cutaways (${credits.size} paintings or photos from Wikimedia Commons)`);
    // one moving shot per line (the hook and the ending over their scene's picture), joined
    const parts = [];
    for (const [i, l] of timeline.entries()) {
      // the AI's move, effect and grade for the shot; the hook pushes in fast on the first picture, the end pulls out
      const sc = script.scenes[l.pic] || script.scenes[0] || {}, shot = l.hook ? { move: "push-in", fx: sc.fx, grade: sc.grade } : l.end ? { move: "pull-out", fx: sc.fx, grade: sc.grade } : sc;
      const dur = l.dur + (i === timeline.length - 1 ? 0.6 : 0);
      const segs = l.hook || l.end ? [] : cutawayTimes(l.say, (script.scenes[l.pic]?.cutaways || []).slice(0, 2), l.dur - GAP).filter((x) => cut.has(`${l.pic}-${x.k}`));
      if (!segs.length) { parts.push(await moving(pics[l.pic], dur, path.join(tmp, `shot${i}.mp4`), i, shot)); continue; }
      // the scene's picture, then each cutaway from its word on (the cuts sum to the line's time: the voice stays in sync)
      const marks = [0, ...segs.map((x) => x.at), dur], files = [pics[l.pic], ...segs.map((x) => cut.get(`${l.pic}-${x.k}`))];
      for (let j = 0; j < files.length; j++) {
        parts.push(await moving(files[j], marks[j + 1] - marks[j], path.join(tmp, `shot${i}-${j}.mp4`), i + j, j ? { move: "push-in", grade: sc.grade } : shot));
        if (j) cutAt.push(l.start + marks[j]);
      }
    }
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
  fs.writeFileSync(ass, assOf(timeline, { brandLine: "Free on shubix.in", capTop: plan.kind === "comedy" && !!renderCartoon, handle: config.handle || "", cta: config.cta?.[plan.lang], look: script.look || null, motion: plan.kind === "motion" ? { theme: motionTheme(script), decor: script.decor } : null }));   // a cartoon: above the characters
  const final = path.join(tmp, "final.mp4");
  // a whoosh where the picture changes (a story; a cartoon makes its own moves), a boom on the hook and the ending
  let sfx = null; try { sfx = await sfxFiles(tmp); } catch (e) { log(`no sound effects: ${e.message}`); }
  const cartoon = plan.kind === "comedy" && !!renderCartoon, endLine = timeline.find((l) => l.end);
  await finishStory({ video: silent, voice, song: songFile, ass, out: final, total, sfx,
    pops: plan.kind === "motion" ? timeline.filter((l) => l.card && !l.end && (!l.hook || l.card.parts?.length)).flatMap((l) => cardPops(l.card).map((t) => l.start + t)).slice(0, 60) : [],
    cuts: cartoon ? [] : [...timeline.slice(1).filter((l) => !l.end).map((l) => Math.max(0, l.start - 0.15)), ...cutAt.map((t) => Math.max(0, t - 0.15))].sort((a, b) => a - b), booms: [0.02, ...(endLine ? [endLine.start] : [])] });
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
