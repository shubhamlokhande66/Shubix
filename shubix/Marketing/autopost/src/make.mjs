// Making the day's video: the plan's song (the brand's own, its mood suiting the topic, the least used), its clips (the
// brand's own first, least used; then free stock for the topic), the brand's maker (for Shubix: its studio), then the
// finish (hook, before/after) and the video kept at a public address, ready to approve. Nothing here knows the brand.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { cutSong, finish, muted, polish } from "./finish.mjs";
import { downloadTo, stockClips } from "./stock.mjs";
import { lengthOf, wordsFor } from "./words.mjs";

/** the song for this video: royalty-free first when YouTube is posted to, then the freshest (the least used: every use
 * counts against it, so all the songs take turns), its mood a small push only (a strong one made two "happy" songs
 * play on every video), and never one of the last videos' songs while others are left */
export function chooseSong(songs, { mood, youtube, recent = [], rand = Math.random }) {
  const all = songs.filter((s) => s.on !== false), fresh = all.filter((s) => !recent.includes(s.id));
  const pool = fresh.length ? fresh : all;
  if (!pool.length) return null;
  const score = (s) => ((s.moods || []).includes(mood) ? 0.6 : 0) + (youtube && s.royaltyFree ? 3 : 0) - (s.uses || 0) * 0.5;
  return pool.map((s) => [score(s) + rand() * 0.8, s]).sort((a, b) => b[0] - a[0])[0][1];
}

/** a different set each time: the least used first, then a random share of them (5-6 of 7, not always all) */
function someOf(list, count, rand) {
  const take = Math.min(count, list.length > 4 ? Math.max(4, Math.ceil(list.length * (0.6 + rand() * 0.25))) : list.length);
  const fewest = list.slice(0, Math.min(list.length, take + 2)).map((c) => [rand(), c]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  return fewest.slice(0, take);
}


/** the clips a video is made from and the topic they really show. The plan's topic is only a wish: said over clips
 * that show something else it makes a wrong caption and teaches the learning a lie. So: 3 or more clips tagged with it
 * -> those; else free stock can find it -> its tagged ones and stock; else the least used clips, and the topic is
 * theirs when they all have the same one, none ("") otherwise (the words then never name one). */
export function pickClips(clips, { topic, count, stock = false, rand = Math.random }) {
  const on = clips.filter((c) => c.on !== false), t = String(topic || "").toLowerCase(), tag = (c) => String(c.topic || "").toLowerCase();
  const least = (a, b) => (a.uses || 0) - (b.uses || 0) || String(a.lastUsed || "").localeCompare(String(b.lastUsed || ""));
  const tagged = on.filter((c) => t && tag(c) === t).sort(least);
  if (tagged.length >= 3) return { own: someOf(tagged, count, rand), topic: t, stock: false };
  if (stock && t) return { own: tagged.slice(0, count), topic: t, stock: true };
  const own = someOf([...on].sort(least), count, rand), tags = [...new Set(own.map(tag))];
  return { own, topic: tags.length === 1 ? tags[0] : "", stock: false };
}

/** the brand's maker: a command given the song, the file to write and the clips; its last line is JSON ({ ok, ... }) */
export function runMakerCommand(cmd, cwd, env = process.env) {
  return (song, out, clips, opts = {}) => new Promise((ok) => {
    const [bin, ...args] = cmd.split(" "), flags = Object.entries(opts).filter(([, v]) => v).map(([k, v]) => `--${k}=${v}`);
    const child = execFile(bin, [...args, ...flags, song, out, ...clips], { cwd, env, timeout: 60 * 60000, maxBuffer: 256 * 1024 * 1024 }, (e, stdout) => {
      const last = String(stdout).trim().split("\n").pop() || "";
      try { ok(JSON.parse(last)); } catch { ok({ ok: false, failure: e ? String(e.message).slice(0, 300) : "the maker said nothing" }); }
    });
    child.stdout?.on("data", (d) => process.stdout.write(String(d).split("\n").filter((l) => l && !l.startsWith("{")).map((l) => l + "\n").join("")));
  });
}

/** one video's words from the brand server's AI, shaped like wordsFor's; null when there is none or it failed */
export async function aiWords(api, plan, { seconds, clips, song, credit = "", log = () => {} }) {
  if (!api.words) return null;
  try {
    const { words: w } = await api.words({ plan: { kind: plan.kind, lang: plan.lang, hook: plan.hook, topic: plan.topic || "", length: plan.length, idea: plan.idea, planHook: plan.planHook, note: plan.note }, seconds, clips, song });
    if (!w?.title || !w?.hook?.screen) return null;
    const voice = plan.lang === "hinglish" ? "hi" : plan.lang === "marathi" ? "mr" : "en", end = plan.lang === "english" ? "Free on shubix.in" : "Free: shubix.in";
    log(`words by AI: "${w.title}"`);
    return { hook: w.hook.screen.slice(0, 90), say: (w.hook.say || w.hook.screen).slice(0, 200), voice, end, tips: (w.points || []).slice(0, 4), title: w.title.slice(0, 100),
      caption: [w.caption, credit].filter(Boolean).join("\n"), hashtags: w.hashtags || [] };
  } catch (e) { log(`words: brand.json's (${e.message})`); return null; }
}

/** the video for a planned job, made and kept: what the state needs to be told ({ videoUrl, seconds, title, caption, ... }) */
export async function makeVideo({ job, config, api, env = process.env, tmp, runMaker, rand = Math.random, log = console.log, stockUsed = new Set(), fetchImpl, refUrl = null, recentSongs = [] }) {
  fs.mkdirSync(tmp, { recursive: true });
  // a story, a series part or a comedy cartoon: written by the server's AI, voiced, pictured and put together (story.mjs)
  let noPictures = false;
  if (["story", "series", "comedy"].includes(job.plan?.kind) && api.story) {
    const [{ makeStory }, { renderCartoon }] = await Promise.all([import("./story.mjs"), import("./cartoon.mjs")]);
    try { return await makeStory({ job: { ...job, plan: { ...job.plan, note: job.remakeNote || undefined } }, config, api, tmp, log, rand, recentSongs, renderCartoon }); }
    catch (e) {
      // the server cannot draw pictures (no AI keys there): the day still gets a video, a reel of the clips
      if (!/STORY_NO_AI/.test(String(e?.message || e))) throw e;
      log(`${job.plan.kind} needs AI pictures the server cannot draw: made as a reel instead`); noPictures = true;
    }
  }
  const plan = { ...job.plan, ...(noPictures ? { kind: "reel" } : {}), note: job.remakeNote || undefined };
  // the "trend" hook says the day's researched words; on a day without them the video says a question (and is learnt so)
  if (plan.hook === "trend" && !config.trendWords?.[plan.lang]) plan.hook = "question";
  // copy-style copies one of the brand's own earlier videos (never someone else's Reel: it is shown in the post)
  let refFile = null;
  if (plan.kind === "copy-style") {
    if (refUrl) try { refFile = await downloadTo(refUrl, path.join(tmp, "ref.mp4"), fetchImpl); } catch (e) { log(`no reference: ${e.message}`); }
    if (!refFile) { plan.kind = "reel"; log("copy-style needs an earlier video of the brand's: made as a reel instead"); }
  }
  const S = config.stock || {}, want = S.clips || 8, canStock = !!(env.PIXABAY_API_KEY || env.PEXELS_API_KEY);
  const pick = pickClips(await api.clips(), { topic: plan.topic, count: want, stock: canStock, rand });
  if (pick.topic !== String(plan.topic || "").toLowerCase()) log(`topic: ${pick.topic || "none"} (the clips show that, not "${plan.topic}")`);
  plan.topic = pick.topic;
  const topic = pick.topic, mood = config.moodOf?.[topic] || "happy";
  const youtube = (config.platforms || []).includes("youtube");

  const song = chooseSong(await api.songs(), { mood, youtube, recent: recentSongs, rand });
  if (!song) throw new Error("no songs: add some in Admin → Autopost → Songs");
  const songFile = await api.download(song.url, path.join(tmp, "song.src"));
  const len = lengthOf(plan.seconds || plan.length, rand), cut = path.join(tmp, "song.m4a");
  const songSec = await cutSong(songFile, cut, len);
  log(`song: ${song.name} (${song.royaltyFree ? "royalty-free" : "not on YouTube"}), ${songSec.toFixed(1)} s`);

  const own = pick.own, files = [], used = { own: [], stock: [] };
  for (const [i, c] of own.entries()) { files.push(await api.download(c.url, path.join(tmp, `own${i}.mp4`))); used.own.push(c.id); }
  if (pick.stock && files.length < want) {
    const stock = await stockClips({ query: topic, count: want - files.length, used: stockUsed, minSec: S.minSec ?? 4, maxSec: S.maxSec ?? 30, env, rand, log, fetchImpl });
    for (const [i, c] of stock.entries()) { try { files.push(await downloadTo(c.url, path.join(tmp, `stock${i}.mp4`), fetchImpl)); used.stock.push(c.id); } catch (e) { log(`stock clip skipped: ${e.message}`); } }
  }
  if (files.length < 3) throw new Error(`only ${files.length} clips (own ${used.own.length}, stock ${used.stock.length}): add clips, or set PIXABAY_API_KEY / PEXELS_API_KEY`);
  log(`clips: ${used.own.length} own, ${used.stock.length} stock`);

  const reel = path.join(tmp, "reel.mp4"), made = await runMaker(cut, reel, files, { record: plan.kind === "app-demo" ? path.join(tmp, "film") : null, ref: refFile });
  if (!made.ok) throw new Error(`the maker failed: ${made.failure}`);
  // the words: the AI's, written for this video (and unlike our earlier ones); brand.json's when it cannot answer
  const words = await aiWords(api, plan, { seconds: songSec, clips: files.length, song: song.name, credit: song.credit || "", log }) || wordsFor(config, plan, { clips: files.length, credit: song.credit || "", rand });
  const shaped = path.join(tmp, "shaped.mp4");
  await finish({ reel, out: shaped, hook: words.hook, kind: plan.kind, raw: files, tmp, recording: made.recording, marks: made.marks, song: cut, ref: refFile, tips: words.tips });
  // the hook spoken (an Indian voice in the plan's language): without a voice the video still goes, silent of it
  let voice = null;
  if (api.voice && words.say) try { voice = await api.voice(words.say, words.voice, path.join(tmp, "voice.wav")); } catch (e) { log(`no voice: ${e.message}`); }
  const final = path.join(tmp, "final.mp4");
  const seconds = await polish({ video: shaped, out: final, voice, end: words.end, tmp });
  const videoUrl = await api.uploadVideo(job.jobId, final);
  // the copy without the song (the voice and end card kept): posted by hand on Instagram with a trending sound
  let noMusicUrl = "";
  try { const q = path.join(tmp, "quiet.mp4"), nm = path.join(tmp, "nomusic.mp4"); await muted(shaped, q); await polish({ video: q, out: nm, voice, end: words.end, tmp }); noMusicUrl = await api.uploadVideo(`${job.jobId}-nomusic`, nm); }
  catch (e) { log(`no copy without the song: ${e.message}`); }
  await api.usedSong(song.id).catch(() => {});
  for (const id of used.own) await api.usedClip(id).catch(() => {});
  log(`made ${job.jobId}: ${seconds.toFixed(1)} s, ${videoUrl}`);
  delete plan.note;
  return { plan, videoUrl, noMusicUrl, seconds: Math.round(seconds * 10) / 10, title: words.title, caption: words.caption, hashtags: words.hashtags || [], hook: words.hook,
    say: voice ? words.say : "", song: { id: song.id, name: song.name, royaltyFree: !!song.royaltyFree, credit: song.credit || "" }, noYoutube: !song.royaltyFree, clips: used, maker: made };
}
