import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { currentUser } from "./core/auth";
import { mainDb, ObjectId, OWNER, parseId } from "./core/db";
import { AppError, NotFoundError, ValidationFailed } from "./core/errors";
import { probe, runFfmpeg } from "./core/ffmpeg";
import { readUpload } from "./media/upload";
import { localPath, mediaPath, moveFileAsync, keepLocalCopy } from "./storage/local";
import { getAutopostState, putAutopostState } from "./autopostJobs";

/**
 * Get featured: a person shares a Reel they made with Shubix, saying yes to it being posted on Shubix's own pages with
 * their name (Reel Exported → "Get featured by Shubix"). Nothing is shared without that yes, and nothing is posted before
 * an administrator approves it (Admin → Autopost → From people). Approved, it gets "Made with Shubix by @handle" and the
 * end card, and waits in the marketing videos for its hour. Deleting the account deletes what it shared (ownerId).
 */
const MAX_BYTES = 95 * 1024 * 1024, PER_DAY = 3;
const FONT = [process.env.AUTOPOST_FONT, "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "C:/Windows/Fonts/arialbd.ttf"].find((f) => f && fs.existsSync(f)) ?? "";
interface Doc { _id: ObjectId; [OWNER]: string; handle: string; note: string; challenge?: string; fileKey: string; size: number; dur: number; status: "new" | "approved" | "rejected"; jobId?: string; createdAt: Date; decidedAt?: Date }
const col = async () => (await mainDb()).collection<Doc>("autopost_showcase");
const out = (d: Doc) => ({ id: String(d._id), handle: d.handle, note: d.note, dur: d.dur, status: d.status, jobId: d.jobId ?? null, createdAt: d.createdAt.toISOString(), url: `/api/admin/autopost/showcase/${d._id}/file` });
export type ShowcaseItem = ReturnType<typeof out>;

export const ShowcaseFields = z.object({
  consent: z.literal("yes", { message: "Say yes to Shubix posting it first." }),
  handle: z.string().trim().max(31).default("").refine((h) => !h || /^@?[A-Za-z0-9._]{1,30}$/.test(h), "An Instagram name: letters, numbers, . and _").transform((h) => h.replace(/^@/, "")),
  note: z.string().trim().max(200).default(""),
  challenge: z.string().trim().max(120).default(""), // shared for Explore's challenge (its title)
});

/** the signed-in person's Reel, shared with their yes (3 a day at most) */
export async function submitShowcase(req: Request) {
  const uid = currentUser();
  if (!uid) throw new AppError("Sign in to share your Reel with Shubix.", { code: "AUTH_REQUIRED", status: 401 });
  const c = await col(), since = new Date(Date.now() - 86400_000);
  if ((await c.countDocuments({ [OWNER]: uid, createdAt: { $gte: since } })) >= PER_DAY) throw new ValidationFailed("You have shared 3 Reels today. Try again tomorrow.", { code: "SHOWCASE_LIMIT" });
  const up = await readUpload(req, MAX_BYTES, 1);
  try {
    const p = ShowcaseFields.parse(up.fields), f = up.files.find((x) => x.field === "file");
    if (!f || f.tooLarge || f.size < 10_000) throw new ValidationFailed("The Reel could not be sent (up to 95 MB).", { code: "SHOWCASE_FILE" });
    const info = await probe(f.tmp), dur = Number(info.format?.duration || 0);
    if (!(info.streams ?? []).some((s) => s.codec_type === "video") || dur < 3 || dur > 180) throw new ValidationFailed("A Reel from 3 seconds to 3 minutes.", { code: "SHOWCASE_LENGTH" });
    const id = new ObjectId(), fileKey = `autopost/showcase/${id}.mp4`;
    fs.mkdirSync(path.dirname(localPath(fileKey)), { recursive: true });
    await keepLocalCopy(f.tmp, fileKey);
    await moveFileAsync(f.tmp, localPath(fileKey));
    const doc: Doc = { _id: id, [OWNER]: uid, handle: p.handle, note: p.note, ...(p.challenge ? { challenge: p.challenge } : {}), fileKey, size: f.size, dur: Math.round(dur * 10) / 10, status: "new", createdAt: new Date() };
    await c.insertOne(doc);
    return { ok: true, id: String(id) };
  } finally { up.cleanup(); }
}

export async function listShowcase() {
  return (await (await col()).find({}).sort({ createdAt: -1 }).limit(60).toArray()).map(out);
}

export async function showcaseFile(id: string) {
  const d = await (await col()).findOne({ _id: parseId(id, "Reel") });
  if (!d) throw new NotFoundError("Not found.", { code: "SHOWCASE_NOT_FOUND" });
  const file = await mediaPath(d.fileKey);
  if (!fs.existsSync(file)) throw new NotFoundError("The file is missing.", { code: "SHOWCASE_FILE_MISSING" });
  return new Response(fs.readFileSync(file), { headers: { "content-type": "video/mp4", "cache-control": "private, no-store" } });
}

const esc = (s: string) => s.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
const HOURS = [13, 19], TZ = 330 * 60000;
/** the next of the brand's hours (IST) at least 2 hours away that no other video has */
export function nextFreeHour(taken: number[], now = Date.now()) {
  for (let d = 0; d < 30; d++) for (const h of HOURS) {
    const local = new Date(now + TZ); local.setUTCHours(h, 0, 0, 0); const at = local.getTime() - TZ + d * 86400_000;
    if (at > now + 2 * 3600_000 && !taken.includes(at)) return at;
  }
  return now + 86400_000;
}

export const Decide = z.object({ action: z.enum(["approve", "reject"]), caption: z.string().max(2000).optional() });
/** approve: the credit and the end card burnt in, kept as a marketing video, queued for the next free hour; reject:
 * its file deleted */
export async function decideShowcase(id: string, v: z.infer<typeof Decide>) {
  const c = await col(), d = await c.findOne({ _id: parseId(id, "Reel") });
  if (!d) throw new NotFoundError("Not found.", { code: "SHOWCASE_NOT_FOUND" });
  if (d.status !== "new") throw new ValidationFailed(`Already ${d.status}.`, { code: "SHOWCASE_DONE" });
  if (v.action === "reject") {
    await fs.promises.rm(localPath(d.fileKey), { force: true }).catch(() => {});
    await c.updateOne({ _id: d._id }, { $set: { status: "rejected", decidedAt: new Date() } });
    return { ok: true };
  }
  const jobId = `${new Date().toISOString().slice(0, 10)}-s${crypto.randomBytes(3).toString("hex")}`, key = `autopost/videos/shubix/${jobId}.mp4`;
  const credit = `Made with Shubix${d.handle ? `\nby @${d.handle}` : ""}`, tmp = fs.mkdtempSync(path.join(os.tmpdir(), "showcase-"));
  try {
    const a = path.join(tmp, "a.txt"), b = path.join(tmp, "b.txt"); fs.writeFileSync(a, credit); fs.writeFileSync(b, "Free: shubix.in");
    const draw = (file: string, y: string, from: number, to: number, size: number, color: string) => `drawtext=fontfile='${esc(FONT)}':textfile='${esc(file)}':fontsize=${size}:fontcolor=${color}:line_spacing=10:box=1:boxcolor=black@0.55:boxborderw=24:x=(w-text_w)/2:y=${y}:enable='between(t,${from},${to})'`;
    const outFile = path.join(tmp, "out.mp4");
    await runFfmpeg(["-i", await mediaPath(d.fileKey), "-vf", `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,setsar=1,${draw(a, "h*0.12", 0, 3, 56, "white")},${draw(b, "h*0.80", Math.max(0, d.dur - 1.8), d.dur + 1, 64, "0xE8B04A")}`,
      "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", "30", "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-movflags", "+faststart", outFile], 600_000);
    fs.mkdirSync(path.dirname(localPath(key)), { recursive: true });
    await keepLocalCopy(outFile, key);
    await moveFileAsync(outFile, localPath(key));
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const base = (process.env.PUBLIC_BASE_URL || "https://shubix.in").replace(/\/$/, "");
  const caption = v.caption?.trim() || `Made with Shubix${d.handle ? ` by @${d.handle}` : ""}: one tap, cuts on the beat. Make yours free.\nFree on Shubix: https://shubix.in/?src={src}\n\n#shubix #reels #madewithshubix #reelsindia`;
  for (let i = 0; i < 5; i++) {
    const { version, state } = await getAutopostState("shubix");
    const job = { jobId, status: "approved", postAt: nextFreeHour(state.jobs.map((j) => j.postAt)), plan: { kind: "showcase" }, title: `Made with Shubix${d.handle ? ` by @${d.handle}` : ""}`.slice(0, 100),
      caption, videoUrl: `${base}/api/autopost/videos/shubix/${jobId}.mp4`, seconds: d.dur, credit: d.handle, noYoutube: true /* its song is the person's: unknown licence */, createdAt: Date.now(), approvedAt: Date.now() };
    try { await putAutopostState("shubix", { version, state: { ...state, jobs: [...state.jobs, job] } as never }); break; }
    catch (e) { if ((e as AppError).code !== "STATE_CHANGED" || i === 4) throw e; }
  }
  await c.updateOne({ _id: d._id }, { $set: { status: "approved", jobId, decidedAt: new Date() } });
  return { ok: true, jobId };
}
