import { z } from "zod";
import { currentUser } from "./core/auth";
import { mainDb, ObjectId } from "./core/db";

/**
 * Where people come from: the marketing videos' links carry ?src= (ap-<platform>-<job>, ap-ig-bio, …). A visit is counted
 * once per browser and day (the page decides), and an account made within two days of that visit keeps its source, so
 * Admin → Autopost shows per video and per platform: visits, sign-ups, paying people and what they paid. Nothing about
 * the visitor is kept, only the counts.
 */
export const SRC = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9-]{1,47}$/);
const today = () => new Date().toISOString().slice(0, 10);

export async function noteVisit(src: string) {
  await (await mainDb()).collection<{ _id: string; src: string; day: string; n: number }>("source_visits")
    .updateOne({ _id: `${src}:${today()}` }, { $inc: { n: 1 }, $setOnInsert: { src, day: today() } }, { upsert: true });
  return { ok: true };
}

/** a new account (made in the last two days) keeps where it came from; the first source wins */
export async function noteSource(src: string) {
  const uid = currentUser();
  if (!uid || !ObjectId.isValid(uid)) return { ok: false };
  const since = new Date(Date.now() - 2 * 86400_000);
  const r = await (await mainDb()).collection("users").updateOne({ _id: new ObjectId(uid), source: { $exists: false }, createdAt: { $gte: since } }, { $set: { source: src, sourceAt: new Date() } });
  return { ok: r.modifiedCount > 0 };
}

/** per source (newest days first): visits, sign-ups, paying people and their payments (₹), for the last `days` days */
export async function sourceReport(days = 30, prefix = "ap-") {
  const d = await mainDb(), from = new Date(Date.now() - days * 86400_000), fromDay = from.toISOString().slice(0, 10);
  const visits = await d.collection("source_visits").aggregate<{ _id: string; n: number }>([
    { $match: { day: { $gte: fromDay }, src: { $regex: `^${prefix}` } } }, { $group: { _id: "$src", n: { $sum: "$n" } } }]).toArray();
  const users = await d.collection("users").find({ source: { $regex: `^${prefix}` }, createdAt: { $gte: from } }, { projection: { source: 1 } }).toArray();
  const ids = users.map((u) => String(u._id));
  const paid = ids.length ? await d.collection("payments").aggregate<{ _id: string; rupees: number }>([
    { $match: { status: "paid", userId: { $in: ids } } }, { $group: { _id: "$userId", rupees: { $sum: { $divide: ["$amount", 100] } } } }]).toArray() : [];
  const paidBy = new Map(paid.map((p) => [p._id, p.rupees]));
  const rows = new Map<string, { src: string; visits: number; signups: number; paying: number; rupees: number }>();
  const row = (src: string) => rows.get(src) ?? rows.set(src, { src, visits: 0, signups: 0, paying: 0, rupees: 0 }).get(src)!;
  for (const v of visits) row(v._id).visits += v.n;
  for (const u of users) { const r = row(String(u.source)); r.signups++; const p = paidBy.get(String(u._id)); if (p) { r.paying++; r.rupees += p; } }
  const list = [...rows.values()].sort((a, b) => b.signups - a.signups || b.visits - a.visits);
  const total = list.reduce((t, r) => ({ visits: t.visits + r.visits, signups: t.signups + r.signups, paying: t.paying + r.paying, rupees: t.rupees + r.rupees }), { visits: 0, signups: 0, paying: 0, rupees: 0 });
  return { days, total, sources: list.slice(0, 200) };
}
