// Making the day's video: the plan's song (the brand's own, its mood suiting the topic, the least used), its clips (the
// brand's own first, least used; then free stock for the topic), the brand's maker (for Shubix: its studio), then the
// finish (hook, before/after) and the video kept at a public address, ready to approve. Nothing here knows the brand.
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { cutSong, finish, muted, polish } from "./finish.mjs";
import { downloadTo, stockClips } from "./stock.mjs";
import { lengthOf, wordsFor } from "./words.mjs";

/** the song for this video: its mood first, royalty-free first when YouTube is posted to, then the least used */
export function chooseSong(songs, { mood, youtube, rand = Math.random }) {
  const pool = songs.filter((s) => s.on !== false);
  if (!pool.length) return null;
  const score = (s) => ((s.moods || []).includes(mood) ? 2 : 0) + (youtube && s.royaltyFree ? 3 : 0) - Math.min(1.5, (s.uses || 0) * 0.25);
  return pool.map((s) => [score(s) + rand() * 0.4, s]).sort((a, b) => b[0] - a[0])[0][1];
}

/** the brand's own clips for this topic (one without a topic suits any), least used first */
export function chooseOwnClips(clips, { topic, count }) {
  const fits = clips.filter((c) => c.on !== false && (!c.topic || c.topic.toLowerCase() === String(topic).toLowerCase()));
  return fits.sort((a, b) => (a.uses || 0) - (b.uses || 0) || String(a.lastUsed || "").localeCompare(String(b.lastUsed || ""))).slice(0, count);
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

/** the video for a planned job, made and kept: what the state needs to be told ({ videoUrl, seconds, title, caption, ... }) */
export async function makeVideo({ job, config, api, env = process.env, tmp, runMaker, rand = Math.random, log = console.log, stockUsed = new Set(), fetchImpl, refUrl = null }) {
  fs.mkdirSync(tmp, { recursive: true });
  const plan = { ...job.plan };
  // copy-style copies one of the brand's own earlier videos (never someone else's Reel: it is shown in the post)
  let refFile = null;
  if (plan.kind === "copy-style") {
    if (refUrl) try { refFile = await downloadTo(refUrl, path.join(tmp, "ref.mp4"), fetchImpl); } catch (e) { log(`no reference: ${e.message}`); }
    if (!refFile) { plan.kind = "reel"; log("copy-style needs an earlier video of the brand's: made as a reel instead"); }
  }
  const topic = plan.topic || "lifestyle", mood = config.moodOf?.[topic] || "happy", S = config.stock || {}, want = S.clips || 8;
  const youtube = (config.platforms || []).includes("youtube");

  const song = chooseSong(await api.songs(), { mood, youtube, rand });
  if (!song) throw new Error("no songs: add some in Admin → Autopost → Songs");
  const songFile = await api.download(song.url, path.join(tmp, "song.src"));
  const len = lengthOf(plan.length, rand), cut = path.join(tmp, "song.m4a");
  const songSec = await cutSong(songFile, cut, len);
  log(`song: ${song.name} (${song.royaltyFree ? "royalty-free" : "not on YouTube"}), ${songSec.toFixed(1)} s`);

  const own = chooseOwnClips(await api.clips(), { topic, count: want }), files = [], used = { own: [], stock: [] };
  for (const [i, c] of own.entries()) { files.push(await api.download(c.url, path.join(tmp, `own${i}.mp4`))); used.own.push(c.id); }
  if (files.length < want) {
    const stock = await stockClips({ query: topic, count: want - files.length, used: stockUsed, minSec: S.minSec ?? 4, maxSec: S.maxSec ?? 30, env, rand, log, fetchImpl });
    for (const [i, c] of stock.entries()) { try { files.push(await downloadTo(c.url, path.join(tmp, `stock${i}.mp4`), fetchImpl)); used.stock.push(c.id); } catch (e) { log(`stock clip skipped: ${e.message}`); } }
  }
  if (files.length < 3) throw new Error(`only ${files.length} clips (own ${used.own.length}, stock ${used.stock.length}): add clips, or set PIXABAY_API_KEY / PEXELS_API_KEY`);
  log(`clips: ${used.own.length} own, ${used.stock.length} stock`);

  const reel = path.join(tmp, "reel.mp4"), made = await runMaker(cut, reel, files, { record: plan.kind === "app-demo" ? path.join(tmp, "film") : null, ref: refFile });
  if (!made.ok) throw new Error(`the maker failed: ${made.failure}`);
  const words = wordsFor(config, plan, { clips: files.length, credit: song.credit || "", rand });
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
  return { plan, videoUrl, noMusicUrl, seconds: Math.round(seconds * 10) / 10, title: words.title, caption: words.caption, hook: words.hook,
    say: voice ? words.say : "", song: { id: song.id, name: song.name, royaltyFree: !!song.royaltyFree, credit: song.credit || "" }, noYoutube: !song.royaltyFree, clips: used, maker: made };
}
