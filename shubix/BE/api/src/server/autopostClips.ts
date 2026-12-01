import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { probe } from "./core/ffmpeg";
import { mainDb, ObjectId, parseId } from "./core/db";
import { NotFoundError, ValidationFailed } from "./core/errors";
import { readUpload } from "./media/upload";
import { localPath, mediaPath, moveFileAsync, keepLocalCopy } from "./storage/local";

/**
 * Autopost's own clips (Admin → Autopost → Clips): raw footage of the brand's (the app on a screen, a shoot) that the
 * daily marketing video is made from before any stock clip. The maker takes the least used first, so a clip rests
 * before it comes back. Only for marketing: never shown to people. The maker reads them with AUTOPOST_KEY.
 */
const MAX_BYTES = 95 * 1024 * 1024, VIDEO = /\.(mp4|mov|m4v|webm|mkv|3gp)$/i;
interface Doc { _id: ObjectId; name: string; topic: string; dur: number; width: number; height: number; size: number; key: string; type: string; on: boolean; uses: number; lastUsed: Date | null; createdAt: Date }
const col = async () => (await mainDb()).collection<Doc>("autopost_clips");
const out = (d: Doc) => ({ id: String(d._id), name: d.name, topic: d.topic, dur: d.dur, width: d.width, height: d.height, on: d.on, uses: d.uses ?? 0, lastUsed: d.lastUsed ? d.lastUsed.toISOString() : null, createdAt: d.createdAt.toISOString(), url: `/api/admin/autopost/clips/${d._id}/file` });
export type AutopostClip = ReturnType<typeof out>;
export const ClipChange = z.object({ on: z.boolean().optional(), topic: z.string().trim().max(40).optional(), name: z.string().trim().min(1).max(80).optional() });

/** every clip; for the maker only the ones on, least used first */
export async function listAutopostClips(forMaker = false) {
  const c = await col();
  const docs = forMaker ? await c.find({ on: true }).sort({ uses: 1, lastUsed: 1, createdAt: 1 }).limit(200).toArray() : await c.find({}).sort({ createdAt: -1 }).limit(500).toArray();
  return docs.map(out);
}

export async function addAutopostClips(req: Request) {
  const up = await readUpload(req, MAX_BYTES, 20);
  try {
    const topic = String(up.fields.topic || "").trim().slice(0, 40), added: AutopostClip[] = [], failed: string[] = [];
    for (const f of up.files.filter((x) => x.field === "file")) {
      try {
        if (f.tooLarge || !(VIDEO.test(f.filename) || /^video\//.test(f.mimeType))) throw new Error("type");
        const info = await probe(f.tmp), v = (info.streams ?? []).find((s) => s.codec_type === "video") as { width?: number; height?: number } | undefined;
        const dur = Number(info.format?.duration || 0);
        if (!v || dur < 1 || dur > 600) throw new Error("not a clip");
        const id = new ObjectId(), ext = (path.extname(f.filename) || ".mp4").toLowerCase(), key = `autopost/clips/${id}${ext}`;
        fs.mkdirSync(path.dirname(localPath(key)), { recursive: true });
        await keepLocalCopy(f.tmp, key);
        await moveFileAsync(f.tmp, localPath(key));
        const doc: Doc = { _id: id, name: path.basename(f.filename, path.extname(f.filename)).slice(0, 80) || "Clip", topic, dur: Math.round(dur * 100) / 100, width: Number(v.width || 0), height: Number(v.height || 0),
          size: f.size, key, type: f.mimeType || "video/mp4", on: true, uses: 0, lastUsed: null, createdAt: new Date() };
        await (await col()).insertOne(doc);
        added.push(out(doc));
      } catch { failed.push(f.filename); }
    }
    if (!added.length && failed.length) throw new ValidationFailed("These could not be read as video clips (1 s to 10 min, up to 95 MB).", { code: "CLIP_TYPE" });
    return { added, failed };
  } finally { up.cleanup(); }
}

export async function changeAutopostClip(id: string, c: z.infer<typeof ClipChange>) {
  const r = await (await col()).findOneAndUpdate({ _id: parseId(id, "Clip") }, { $set: Object.fromEntries(Object.entries(c).filter(([, v]) => v !== undefined)) }, { returnDocument: "after" });
  if (!r) throw new NotFoundError("Clip not found.", { code: "CLIP_NOT_FOUND" });
  return out(r);
}
export async function deleteAutopostClip(id: string) {
  const d = await (await col()).findOneAndDelete({ _id: parseId(id, "Clip") });
  if (!d) throw new NotFoundError("Clip not found.", { code: "CLIP_NOT_FOUND" });
  await fs.promises.rm(localPath(d.key), { force: true }).catch(() => {});
  return { ok: true };
}
export async function usedAutopostClip(id: string) {
  await (await col()).updateOne({ _id: parseId(id, "Clip") }, { $inc: { uses: 1 }, $set: { lastUsed: new Date() } });
  return { ok: true };
}
export async function autopostClipFile(id: string) {
  const d = await (await col()).findOne({ _id: parseId(id, "Clip") });
  if (!d) throw new NotFoundError("Clip not found.", { code: "CLIP_NOT_FOUND" });
  const file = await mediaPath(d.key), stat = await fs.promises.stat(file).catch(() => null);
  if (!stat) throw new NotFoundError("The clip's file is missing.", { code: "CLIP_FILE_MISSING" });
  return new Response(fs.readFileSync(file), { headers: { "content-type": d.type, "content-length": String(stat.size), "cache-control": "private, no-store" } });
}
