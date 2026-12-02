import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { probe, runFfmpeg } from "./core/ffmpeg";
import { env } from "./core/config";
import { mainDb, ObjectId, parseId } from "./core/db";
import { AppError, NotFoundError, ValidationFailed } from "./core/errors";
import { audioFacts } from "./media/probe";
import { readUpload } from "./media/upload";
import { localPath, mediaPath, moveFileAsync, keepLocalCopy } from "./storage/local";

/**
 * Autopost's songs: the songs Shubix's own marketing videos are made with (Admin → Autopost → Songs). Only for marketing:
 * never listed to people, never in the studio's "Choose a song for me" (that is server/songs.ts). A video can be given
 * (a Reel saved from Instagram): only its sound is kept, as an M4A.
 * Free songs can be found and added from Openverse (CC0 and CC BY; a CC BY song carries the credit line the post shows). Each song says whether it is royalty-free: one that
 * is not is never posted to YouTube (a copyright claim there stops the channel earning), only to Instagram and Facebook.
 * The maker (shubix/Marketing/autopost, in GitHub Actions) reads them at /api/autopost/ (public to the session check) with
 * the AUTOPOST_KEY secret in x-autopost-key, never with an admin session.
 */

export const MOODS = ["energetic", "happy", "calm", "romantic", "emotional", "devotional", "cinematic", "festive"] as const;
type Mood = (typeof MOODS)[number];
const MAX_BYTES = 95 * 1024 * 1024;
const AUDIO = /\.(mp3|m4a|aac|wav|ogg|opus|flac)$/i, VIDEO = /\.(mp4|mov|m4v|webm|mkv|3gp)$/i;

interface Doc { _id: ObjectId; name: string; royaltyFree: boolean; source: string; licence?: string; credit?: string; externalId?: string; moods: Mood[]; bpm: number | null; dur: number; size: number; key: string; type: string; fromVideo: boolean; on: boolean; uses: number; createdAt: Date }
const col = async () => (await mainDb()).collection<Doc>("autopost_songs");
const out = (d: Doc) => ({ id: String(d._id), name: d.name, royaltyFree: d.royaltyFree, source: d.source, moods: d.moods, bpm: d.bpm, dur: d.dur, fromVideo: d.fromVideo, licence: d.licence ?? "", credit: d.credit ?? "", on: d.on, uses: d.uses ?? 0, createdAt: d.createdAt.toISOString(), url: `/api/admin/autopost/songs/${d._id}/file` });
export type AutopostSong = ReturnType<typeof out>;

const yes = z.string().max(8).default("").transform((s) => /^(1|true|yes|on)$/i.test(s.trim()));
export const Fields = z.object({
  name: z.string().trim().max(80).default(""),
  royaltyFree: yes,
  source: z.string().trim().max(300).default(""),
  moods: z.string().max(200).default("").transform((s) => [...new Set(s.split(/[,\s]+/).map((x) => x.trim().toLowerCase()).filter((x): x is Mood => (MOODS as readonly string[]).includes(x)))]),
  bpm: z.string().max(6).default("").transform((s) => { const n = Number(s); return Number.isFinite(n) && n >= 40 && n <= 220 ? Math.round(n) : null; }),
});
export const Change = z.object({ on: z.boolean().optional(), royaltyFree: z.boolean().optional(), name: z.string().trim().min(1).max(80).optional(), moods: z.array(z.enum(MOODS)).max(8).optional() });

/** every song (turned off too), newest first */
export async function listAutopostSongs(onlyOn = false) {
  return (await (await col()).find(onlyOn ? { on: true } : {}).sort({ createdAt: -1 }).limit(500).toArray()).map(out);
}

/** a song, from a song file or from a video (only its sound kept) */
export async function addAutopostSong(req: Request) {
  const up = await readUpload(req, MAX_BYTES, 1);
  try {
    const f = up.files.find((x) => x.field === "file");
    if (!f) throw new ValidationFailed("Choose a song or a video.", { code: "SONG_FILE" });
    if (f.tooLarge) throw new ValidationFailed("Up to 95 MB.", { code: "SONG_TOO_LARGE" });
    const isVideo = VIDEO.test(f.filename) || (/^video\//.test(f.mimeType) && !AUDIO.test(f.filename));
    if (!isVideo && !AUDIO.test(f.filename)) throw new ValidationFailed("A song (MP3, M4A, WAV, OGG, FLAC) or a video (MP4, MOV, WEBM).", { code: "SONG_TYPE" });
    const p = Fields.parse(up.fields);
    let facts: { duration: number };
    try { facts = audioFacts(await probe(f.tmp)); }
    catch { throw new ValidationFailed(isVideo ? "This video has no sound to take." : "This file could not be read as a song.", { code: "NO_AUDIO" }); }
    if (facts.duration < 5 || facts.duration > 600) throw new ValidationFailed("A song from 5 seconds to 10 minutes.", { code: "SONG_LENGTH" });
    const id = new ObjectId();
    let src = f.tmp, ext = path.extname(f.filename).toLowerCase(), type = f.mimeType || "audio/mpeg", size = f.size;
    if (isVideo) {   // only the sound: AAC in M4A, the picture left out
      src = `${f.tmp}.m4a`; ext = ".m4a"; type = "audio/mp4";
      await runFfmpeg(["-i", f.tmp, "-vn", "-map", "0:a:0", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", src], 120_000);
      size = fs.statSync(src).size;
    }
    const name = p.name || path.basename(f.filename, path.extname(f.filename)).replace(/[_-]+/g, " ").trim().slice(0, 80) || "Song";
    return out(await store(id, src, ext, { name, royaltyFree: p.royaltyFree, source: p.source, moods: p.moods, bpm: p.bpm, dur: facts.duration, size, type, fromVideo: isVideo }));
  } finally { up.cleanup(); }
}

/** the file kept (R2 when mounted) and the song written down */
async function store(id: ObjectId, src: string, ext: string, d: Omit<Doc, "_id" | "key" | "on" | "uses" | "createdAt">) {
  const key = `autopost/songs/${id}${ext}`;
  fs.mkdirSync(path.dirname(localPath(key)), { recursive: true });
  await keepLocalCopy(src, key);
  await moveFileAsync(src, localPath(key));
  const doc: Doc = { _id: id, ...d, key, on: true, uses: 0, createdAt: new Date() };
  await (await col()).insertOne(doc);
  return doc;
}

// ------------------------------------------------------------------ free songs (Openverse)
/* Openverse (api.openverse.org, no key): music that may be used in business videos, only CC0 (no conditions) and CC BY
 * (the artist named: the credit line goes into the post's caption by itself). Mostly Jamendo and Freesound. */
const OPENVERSE = "https://api.openverse.org/v1/audio/";
const FREE_LICENCES = new Set(["cc0", "by"]);
const MOOD_WORDS: Record<Mood, string> = { energetic: "energetic upbeat", happy: "happy upbeat", calm: "chill lofi", romantic: "romantic", emotional: "emotional piano",
  devotional: "indian meditation", cinematic: "cinematic epic", festive: "celebration party" };
interface OvTrack { id: string; title?: string; creator?: string; license?: string; license_version?: string; url?: string; foreign_landing_url?: string; duration?: number | null; source?: string; tags?: { name: string }[] }
const creditOf = (t: OvTrack) => (t.license === "cc0" ? "" : `Music: "${(t.title || "").slice(0, 80)}" by ${(t.creator || "unknown").slice(0, 60)} (CC BY${t.license_version ? ` ${t.license_version}` : ""})`);

/* Openverse refuses anonymous searches from cloud servers (401): with OPENVERSE_CLIENT_ID and OPENVERSE_CLIENT_SECRET (a
 * free app registered at api.openverse.org/v1/auth_tokens/register/) each search carries a token, renewed before it ends */
let ovToken: { value: string; until: number } | null = null;
async function ovAuth(): Promise<Record<string, string>> {
  const id = process.env.OPENVERSE_CLIENT_ID, secret = process.env.OPENVERSE_CLIENT_SECRET;
  if (!id || !secret) return {};
  if (!ovToken || ovToken.until < Date.now() + 60_000) {
    const r = await fetch("https://api.openverse.org/v1/auth_tokens/token/", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "client_credentials", client_id: id, client_secret: secret }), signal: AbortSignal.timeout(20_000) }).catch(() => null);
    const j = r && r.ok ? ((await r.json()) as { access_token?: string; expires_in?: number }) : null;
    if (!j?.access_token) { console.warn("openverse: no token", r?.status ?? "unreachable"); return {}; }
    ovToken = { value: j.access_token, until: Date.now() + (j.expires_in || 3600) * 1000 };
  }
  return { authorization: `Bearer ${ovToken.value}` };
}

async function ov<T>(url: string): Promise<T> {
  const r = await fetch(url, { headers: { "user-agent": "ShubixAutopost/1.0", ...(await ovAuth()) }, signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (r?.status === 401) ovToken = null;
  if (!r || !r.ok) throw new AppError("The free music search is not answering. Try again in a minute.", { code: "FREE_MUSIC_DOWN", status: 502, details: r ? r.status : "unreachable" });
  return (await r.json()) as T;
}

/** free songs for this mood or these words: CC0 and CC BY only, 20 s to 5 min, each said whether it is already added */
export async function searchFreeSongs(q: string, mood: string) {
  const words = (q || "").trim().slice(0, 60) || MOOD_WORDS[mood as Mood] || "upbeat";
  const j = await ov<{ results?: OvTrack[] }>(`${OPENVERSE}?${new URLSearchParams({ q: words, category: "music", license: "cc0,by", page_size: "30" })}`);
  const have = new Set((await (await col()).find({ externalId: { $regex: "^openverse:" } }, { projection: { externalId: 1 } }).toArray()).map((d) => d.externalId));
  return (j.results ?? []).filter((t) => FREE_LICENCES.has(String(t.license)) && t.url && (t.duration ?? 0) >= 20_000 && (t.duration ?? 0) <= 300_000)
    .map((t) => ({ id: t.id, title: t.title || "Untitled", creator: t.creator || "", licence: t.license === "cc0" ? "CC0" : `CC BY ${t.license_version || ""}`.trim(), credit: creditOf(t),
      dur: Math.round((t.duration || 0) / 1000), preview: t.url!, source: t.foreign_landing_url || "", added: have.has(`openverse:${t.id}`) }));
}

/** these free songs added (downloaded, kept like an uploaded one); one that cannot be fetched is said, the others go on */
export async function importFreeSongs(ids: string[], mood: string) {
  const added: AutopostSong[] = [], failed: string[] = [], moods = (MOODS as readonly string[]).includes(mood) ? [mood as Mood] : [];
  for (const oid of ids.slice(0, 30)) {
    if (!/^[0-9a-f-]{36}$/i.test(oid)) { failed.push(oid); continue; }
    if (await (await col()).findOne({ externalId: `openverse:${oid}` })) continue;
    const tmp = path.join(os.tmpdir(), `ov-${crypto.randomUUID()}.mp3`);
    try {
      const t = await ov<OvTrack>(`${OPENVERSE}${oid}/`);
      if (!FREE_LICENCES.has(String(t.license)) || !t.url) throw new Error("licence");
      const r = await fetch(t.url, { signal: AbortSignal.timeout(90_000) });
      const buf = Buffer.from(await r.arrayBuffer());
      if (!r.ok || buf.length < 50_000 || buf.length > 40 * 1024 * 1024) throw new Error("file");
      fs.writeFileSync(tmp, buf);
      const facts = audioFacts(await probe(tmp));
      const doc = await store(new ObjectId(), tmp, ".mp3", { name: (t.title || "Free song").slice(0, 80), royaltyFree: true, source: t.foreign_landing_url || "", licence: t.license === "cc0" ? "CC0" : `CC BY ${t.license_version || ""}`.trim(),
        credit: creditOf(t), externalId: `openverse:${oid}`, moods, bpm: null, dur: facts.duration, size: buf.length, type: "audio/mpeg", fromVideo: false });
      added.push(out(doc));
    } catch { failed.push(oid); }
    finally { fs.rmSync(tmp, { force: true }); }
  }
  return { added, failed: failed.length };
}

/** "Add automatically": up to `count` free songs of this mood not added yet */
export async function autoFillFreeSongs(mood: string, count: number, q = "") {
  const found = (await searchFreeSongs(q, mood)).filter((s) => !s.added).slice(0, Math.max(1, Math.min(20, count)));
  return importFreeSongs(found.map((s) => s.id), mood);
}

export async function changeAutopostSong(id: string, c: z.infer<typeof Change>) {
  const set = Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined));
  const r = await (await col()).findOneAndUpdate({ _id: parseId(id, "Song") }, { $set: set }, { returnDocument: "after" });
  if (!r) throw new NotFoundError("Song not found.", { code: "SONG_NOT_FOUND" });
  return out(r);
}

export async function deleteAutopostSong(id: string) {
  const d = await (await col()).findOneAndDelete({ _id: parseId(id, "Song") });
  if (!d) throw new NotFoundError("Song not found.", { code: "SONG_NOT_FOUND" });
  await fs.promises.rm(localPath(d.key), { force: true }).catch(() => {});
  return { ok: true };
}

/** the maker took this song for a video: counted, so the songs used least come first next time */
export async function usedAutopostSong(id: string) {
  await (await col()).updateOne({ _id: parseId(id, "Song") }, { $inc: { uses: 1 } });
  return { ok: true };
}

export async function autopostSongFile(id: string) {
  const d = await (await col()).findOne({ _id: parseId(id, "Song") });
  if (!d) throw new NotFoundError("Song not found.", { code: "SONG_NOT_FOUND" });
  const file = await mediaPath(d.key), stat = await fs.promises.stat(file).catch(() => null);
  if (!stat) throw new NotFoundError("The song's file is missing.", { code: "SONG_FILE_MISSING" });
  return new Response(fs.readFileSync(file), { headers: { "content-type": d.type, "content-length": String(stat.size), "cache-control": "private, no-store" } });
}

/** the maker's key (AUTOPOST_KEY, at least 24 characters): a request carrying it in x-autopost-key reads the songs */
export function hasAutopostKey(req: Request) {
  const want = env("AUTOPOST_KEY", ""), got = req.headers.get("x-autopost-key") || "";
  if (want.length < 24 || got.length !== want.length) return false;
  return crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
export function requireAutopostKey(req: Request) {
  if (!hasAutopostKey(req)) throw new AppError("Not allowed.", { code: "FORBIDDEN", status: 403 });
}

// ------------------------------------------------------------------ the maker's voice hook
export const VoiceIn = z.object({ text: z.string().trim().min(1).max(600), lang: z.enum(["hi", "mr", "en"]).default("hi"), voice: z.string().max(40).optional(),
  gender: z.enum(["male", "female"]).optional(), mood: z.enum(["calm", "tense", "sad", "happy", "funny", "epic"]).optional(),
  /** the AI's look for this video (autopostLook.ts): how fast and in what tone the voice speaks */
  pace: z.number().min(0.5).max(2).optional(), tone: z.enum(["calm", "warm", "serious", "friendly", "excited"]).optional() });
// natural, not hurried: a faster or higher voice is what sounds like AI (epic and tense: a little slower and deeper)
const TONE = { calm: "calm", warm: "friendly", serious: "serious", friendly: "friendly", excited: "energetic" } as const;
const MOOD_SPEECH = { calm: ["calm", "medium"], tense: ["serious", "medium"], sad: ["calm", "medium"], happy: ["friendly", "medium"], funny: ["friendly", "medium"], epic: ["serious", "medium"] } as const;
/** the hook spoken (a WAV): an Indian voice (Sarvam) first, else another AI voice; none: 503 and the video goes without */
/** Autopost's own spending, counted per India day and stopped at a cap (the owner's budget: at most about Rs 50 a day in
 * all): Sarvam voice by characters (AUTOPOST_MAX_VOICE_CHARS, 6000 a day: about Rs 18 at Rs 3 per 1000 letters), Cloudflare pictures by count
 * (AUTOPOST_MAX_PICTURES, 150 a day: about Rs 15). Over it the call is refused and the video waits for the next day. */
export async function spend(what: "voiceChars" | "pictures", n: number) {
  const ai = await (await import("./autopostAiSettings")).getAiSettings();
  const cap = what === "voiceChars" ? ai.maxVoiceLetters : ai.maxPictures;   // Admin → Autopost → AI, voices and daily limits
  const day = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
  const col = (await mainDb()).collection<{ _id: string; voiceChars?: number; pictures?: number }>("autopost_spend");
  const r = await col.findOneAndUpdate({ _id: day, $or: [{ [what]: { $exists: false } }, { [what]: { $lte: cap - n } }] }, { $inc: { [what]: n } }, { upsert: false, returnDocument: "after" }).catch(() => null);
  if (r) return;
  const have = await col.findOne({ _id: day });
  if (!have) { await col.updateOne({ _id: day }, { $inc: { [what]: n } }, { upsert: true }); return; }
  throw new AppError(`Autopost's daily budget for ${what === "voiceChars" ? "voice" : "pictures"} is used up (${cap}): it goes on tomorrow.`, { code: "AUTOPOST_BUDGET", status: 429 });
}
export async function autopostVoice(v: z.infer<typeof VoiceIn>) {
  const { voiceProvider, synthesizeScript, speech, VoiceUnavailable, EMOTIONS } = await import("./voice");
  // the AI's tone and pace for the video (its look) when given: the speed heard is exactly its pace; else from the line's mood
  const said = (x: typeof v, E: typeof EMOTIONS) => { const emotion = x.tone ? TONE[x.tone] : x.mood ? MOOD_SPEECH[x.mood][0] : "friendly"; return speech({ emotion, energy: "medium", ...(x.pace ? { speed: x.pace / (E[emotion]?.[0] ?? 1) } : {}) }); };
  const all = (await voiceProvider().listVoices()).filter((x) => x.provider !== "local" && x.provider !== "sapi");
  const sarvam = all.filter((x) => x.provider === "sarvam"), same = (x: { gender: string }) => !v.gender || x.gender.toLowerCase() === v.gender;
  // the voice asked for; else Sarvam's human-sounding Reels voice of that gender (the owner's choice, 2026-12-02)
  const ai = await (await import("./autopostAiSettings")).getAiSettings();
  const human = sarvam.find((x) => x.id === `sarvam:${v.gender === "female" ? ai.femaleVoice : ai.maleVoice}`);
  const pick = all.find((x) => x.id === v.voice || x.id === `sarvam:${v.voice}`) ?? human ?? sarvam.find(same) ?? sarvam[0] ?? all.find(same) ?? all[0];
  if (!pick) throw new VoiceUnavailable("No AI voice is set up on the server (SARVAM_API_KEY or another voice key).");
  await spend("voiceChars", v.text.length);
  const out = path.join(os.tmpdir(), `ap-voice-${crypto.randomUUID()}.wav`);
  try {
    const r = await synthesizeScript([{ text: v.text, pauseAfter: null }], pick.id, said(v, EMOTIONS), { hi: "hi-IN", mr: "mr-IN", en: "en-IN" }[v.lang], out);
    return new Response(fs.readFileSync(out), { headers: { "content-type": "audio/wav", "x-voice": pick.id, "x-seconds": String(r.duration) } });
  } finally { fs.rmSync(out, { force: true }); }
}
