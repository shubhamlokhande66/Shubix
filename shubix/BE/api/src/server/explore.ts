import fs from "node:fs";
import { currentUser } from "./core/auth";
import { mainDb, ObjectId, OWNER, parseId } from "./core/db";
import { AppError, NotFoundError } from "./core/errors";
import { mediaPath } from "./storage/local";
import { getTexts } from "./texts";

/**
 * Explore (the 2026 design): only what is real.
 * - The feed: Reels people shared with their yes ("Get featured", autopostShowcase.ts) that an administrator approved,
 *   with "Made with Shubix by @handle"; their likes (one per signed-in person).
 * - Today's challenge: the administrator's (Admin → CMS → Explore); "joined" counts the Reels shared for it.
 * - Your week: the days this person exported a Reel (the Reel log, kept 30 days), in India's time.
 * - Trending songs: the library's songs (Admin → Songs) by how often they were taken in the last 7 days.
 */
const TZ = 330 * 60000, DAY = 86400_000;
type Show = { _id: ObjectId; ownerId?: string; handle: string; note: string; fileKey: string; dur: number; status: string; challenge?: string; createdAt: Date; decidedAt?: Date };
const shows = async () => (await mainDb()).collection<Show>("autopost_showcase");
// ownerId (OWNER): deleting the account deletes its likes (accounts.ts deleteUserData)
const likes = async () => (await mainDb()).collection<{ _id: string; ownerId: string; item: string; at: Date }>("explore_likes");
const songUses = async () => (await mainDb()).collection<{ songId: string; at: Date }>("song_uses");

let indexed = false;
async function ensureIndexes() {
  if (indexed) return; indexed = true;
  await (await likes()).createIndex({ item: 1 }).catch(() => undefined);
  await (await songUses()).createIndex({ at: 1 }, { expireAfterSeconds: 30 * 86400 }).catch(() => undefined);
}

/** a song from the library was taken for a Reel (its file asked for): counted for Trending songs */
export async function countSongUse(songId: string) {
  await ensureIndexes();
  await (await songUses()).insertOne({ songId, at: new Date() }).catch(() => undefined);
}

const dayOf = (d: Date) => Math.floor((d.getTime() + TZ) / DAY);

export async function explore() {
  await ensureIndexes();
  const uid = currentUser(), texts = await getTexts(), db = await mainDb();
  // the feed: approved, newest first
  const items = await (await shows()).find({ status: "approved" }).sort({ decidedAt: -1, createdAt: -1 }).limit(40).toArray();
  const ids = items.map((d) => String(d._id));
  const counts = new Map((await (await likes()).aggregate<{ _id: string; n: number }>([{ $match: { item: { $in: ids } } }, { $group: { _id: "$item", n: { $sum: 1 } } }]).toArray()).map((r) => [r._id, r.n]));
  const mine = uid ? new Set((await (await likes()).find({ [OWNER]: uid, item: { $in: ids } }).toArray()).map((r) => r.item)) : new Set<string>();
  const feed = items.map((d) => ({ id: String(d._id), handle: d.handle, note: d.note, dur: d.dur, likes: counts.get(String(d._id)) ?? 0, liked: mine.has(String(d._id)), url: `/api/explore/${d._id}/file`, at: (d.decidedAt ?? d.createdAt).toISOString() }));
  // the challenge: on while it has a title and has not ended
  const title = (texts["explore.challengeTitle"] ?? "").trim(), ends = Date.parse(texts["explore.challengeEnds"] ?? "");
  const challenge = title && (!Number.isFinite(ends) || ends > Date.now())
    ? { title, text: texts["explore.challengeText"] ?? "", endsAt: Number.isFinite(ends) ? new Date(ends).toISOString() : null, song: texts["explore.challengeSong"] ?? "", joined: await (await shows()).countDocuments({ challenge: title }) }
    : null;
  // the week: the days with an export (this person's), the streak up to today (or yesterday)
  let week: { days: boolean[]; streak: number } | null = null;
  if (uid) {
    const since = new Date(Date.now() - 30 * DAY);
    const rows = await db.collection("reel_logs").find({ userId: uid, step: "export", at: { $gte: since }, msg: { $regex: "^Export started" } }, { projection: { at: 1 } }).limit(3000).toArray();
    const made = new Set(rows.map((r) => dayOf(r.at as Date))), today = dayOf(new Date());
    let streak = 0; for (let d = made.has(today) ? today : today - 1; made.has(d); d--) streak++;
    // Monday to Sunday of this week (India's time)
    const weekday = (new Date((today * DAY)).getUTCDay() + 6) % 7, monday = today - weekday;
    week = { days: Array.from({ length: 7 }, (_, i) => made.has(monday + i)), streak };
  }
  // trending songs: the last 7 days' picks of the library's songs that are on
  const top = await (await songUses()).aggregate<{ _id: string; n: number }>([{ $match: { at: { $gte: new Date(Date.now() - 7 * DAY) } } }, { $group: { _id: "$songId", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 10 }]).toArray();
  const songDocs = top.length ? await db.collection<{ _id: ObjectId; name: string; artist: string; bpm: number | null; on: boolean }>("song_library").find({ _id: { $in: top.filter((t) => /^[0-9a-f]{24}$/.test(t._id)).map((t) => new ObjectId(t._id)) }, on: true }).toArray() : [];
  const byId = new Map(songDocs.map((s) => [String(s._id), s]));
  const songs = top.filter((t) => byId.has(t._id)).slice(0, 5).map((t) => { const s = byId.get(t._id)!; return { id: t._id, name: s.name, artist: s.artist, bpm: s.bpm, uses: t.n }; });
  return { feed, challenge, week, songs };
}

/** like or unlike a Reel of the feed (signed in) */
export async function toggleLike(id: string) {
  const uid = currentUser();
  if (!uid) throw new AppError("Sign in to like Reels.", { code: "AUTH_REQUIRED", status: 401 });
  await ensureIndexes();
  const d = await (await shows()).findOne({ _id: parseId(id, "Reel"), status: "approved" }, { projection: { _id: 1 } });
  if (!d) throw new NotFoundError("This Reel is not in Explore.", { code: "EXPLORE_NOT_FOUND" });
  const c = await likes(), key = `${uid}:${id}`;
  const had = await c.findOne({ _id: key });
  if (had) await c.deleteOne({ _id: key }); else await c.insertOne({ _id: key, [OWNER]: uid, item: id, at: new Date() });
  return { liked: !had, likes: await c.countDocuments({ item: id }) };
}

/** an approved Reel's video (only approved ones: shared with their yes and accepted) */
export async function exploreFile(id: string) {
  const d = await (await shows()).findOne({ _id: parseId(id, "Reel"), status: "approved" });
  if (!d) throw new NotFoundError("This Reel is not in Explore.", { code: "EXPLORE_NOT_FOUND" });
  const file = await mediaPath(d.fileKey);
  if (!fs.existsSync(file)) throw new NotFoundError("The Reel's file is missing.", { code: "EXPLORE_FILE_MISSING" });
  return new Response(fs.readFileSync(file), { headers: { "content-type": "video/mp4", "cache-control": "public, max-age=3600" } });
}
