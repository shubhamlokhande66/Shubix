import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import { settings } from "./core/config";
import { mainDb } from "./core/db";
import { AppError, NotFoundError, ValidationFailed } from "./core/errors";
import { readUpload } from "./media/upload";
import { localPath, mediaPath, moveFileAsync, keepLocalCopy } from "./storage/local";

/**
 * Autopost's jobs: the daily marketing videos and their posts (shubix/Marketing/autopost keeps them here, not in a file,
 * so Admin → Autopost can show and approve them). The maker reads and writes the whole state ({ jobs, posts }) with a
 * version: a write over a newer one (an approval made meanwhile) is refused and the maker reads again. The finished
 * videos are kept here too and served publicly (Instagram and Facebook fetch the video from its address).
 */
const BRAND = /^[a-z0-9-]{1,30}$/, JOB = /^[0-9]{4}-[0-9]{2}-[0-9]{2}-[a-z0-9]{1,8}(-nomusic)?$/;   // -nomusic: the copy without the song (Instagram: its trending sound added in the app)
interface Job { jobId: string; status: string; postAt: number; plan?: Record<string, string>; title?: string; caption?: string; videoUrl?: string; seconds?: number; [k: string]: unknown }
interface Post { jobId: string; platform: string; remoteId?: string; at: number; error?: string; day?: Record<string, unknown>; score?: number; [k: string]: unknown }
interface State { jobs: Job[]; posts: Post[] }
interface Doc { _id: string; version: number; state: State; updatedAt: Date }
const col = async () => (await mainDb()).collection<Doc>("autopost_state");
const brandOf = (b: string | null | undefined) => { const x = (b || "shubix").toLowerCase(); if (!BRAND.test(x)) throw new ValidationFailed("Unknown brand.", { code: "BRAND" }); return x; };

export async function getAutopostState(brand?: string | null) {
  const d = await (await col()).findOne({ _id: brandOf(brand) });
  return { version: d?.version ?? 0, state: d?.state ?? { jobs: [], posts: [] } };
}

export const StateIn = z.object({ version: z.number().int().min(0), state: z.object({ jobs: z.array(z.record(z.string(), z.unknown())).max(2000), posts: z.array(z.record(z.string(), z.unknown())).max(20000) }) });
/** the maker's write: only over the version it read */
export async function putAutopostState(brand: string | null | undefined, v: z.infer<typeof StateIn>) {
  const _id = brandOf(brand), c = await col(), state = v.state as unknown as State;
  if (v.version === 0) {
    const r = await c.updateOne({ _id }, { $setOnInsert: { _id, version: 1, state, updatedAt: new Date() } }, { upsert: true });
    if (r.upsertedCount) return { version: 1 };
  } else {
    const before = (await c.findOne({ _id, version: v.version }, { projection: { state: 1 } }))?.state;
    const r = await c.updateOne({ _id, version: v.version }, { $set: { state, updatedAt: new Date() }, $inc: { version: 1 } });
    if (r.modifiedCount) {
      void retirePosted(_id, state);
      // the admins emailed: a video ready, not made, posted or not (autopostMail.ts)
      if (before) void import("./autopostMail").then((m) => m.mailAutopostNotes(m.autopostNotes(before, state)));
      return { version: v.version + 1 };
    }
  }
  throw new AppError("The state changed meanwhile: read it again.", { code: "STATE_CHANGED", status: 409 });
}

/** the platforms a video goes to (YouTube left out when its song may not go there) */
const platformsOf = (j: Job) => ["instagram", "facebook", ...(j.noYoutube ? [] : ["youtube"])];
/** posted on every platform it goes to: its files are no longer needed (the platforms keep their own copy, and the
 * learning reads the numbers, not the video) */
export function allPosted(j: Job, posts: Post[]) {
  if (j.status !== "posted") return false;
  const done = new Set(posts.filter((p) => p.jobId === j.jobId && p.remoteId).map((p) => p.platform));
  return platformsOf(j).every((p) => done.has(p));
}
/** a job's files (the video and its copy without the song) taken off the storage, and the local copies */
async function dropFiles(brand: string, jobId: string) {
  if (!JOB.test(jobId)) return;
  for (const id of [jobId, `${jobId}-nomusic`]) {
    const key = videoKey(brand, id);
    await fs.promises.rm(localPath(key), { force: true }).catch(() => {});
    await fs.promises.rm(path.resolve(settings.scratchPath, "media-cache", key), { force: true }).catch(() => {});
  }
}
/** posted (its platforms tried, at least one took it): done with, its entry and files go */
export const isDone = (j: Job, posts: Post[]) => j.status === "posted" && posts.some((p) => p.jobId === j.jobId && p.remoteId);
/** the state without these jobs: their posts kept (the platforms keep the videos and the learning reads the numbers),
 * each post given its job's kind and title so the numbers still say what kind of video it was */
export function withoutJobs(state: State, ids: Set<string>): State {
  const of = new Map(state.jobs.filter((j) => ids.has(j.jobId)).map((j) => [j.jobId, j]));
  return { ...state, jobs: state.jobs.filter((j) => !ids.has(j.jobId)),
    posts: state.posts.map((p) => { const j = of.get(p.jobId); return j ? { ...p, kind: p.kind ?? j.plan?.kind, title: p.title ?? j.title } : p; }) } as State;
}
/** a video once posted is taken off the list with its files (the owner, 2026-12-03: "posted video delete hotil", also
 * when only one platform took it: one posted on Instagram but not YouTube stayed) */
async function retirePosted(brand: string, state: State) {
  const done = state.jobs.filter((j) => isDone(j, state.posts));
  if (!done.length) return;
  const ids = new Set(done.map((j) => j.jobId));
  for (let i = 0; i < 5; i++) {
    const { version, state: now } = await getAutopostState(brand), here = new Set([...ids].filter((id) => now.jobs.some((j) => j.jobId === id && isDone(j, now.posts))));
    if (!here.size) break;
    try { await putAutopostState(brand, { version, state: withoutJobs(now, here) as never }); break; }
    catch (e) { if ((e as AppError).code !== "STATE_CHANGED") break; }
  }
  for (const id of ids) await dropFiles(brand, id);
}

/** one change to a job (approve, skip, a new caption), made over the newest state */
async function changeJob(brand: string | null | undefined, jobId: string, fn: (j: Job) => void) {
  for (let i = 0; i < 5; i++) {
    const { version, state } = await getAutopostState(brand), j = state.jobs.find((x) => x.jobId === jobId);
    if (!j) throw new NotFoundError("Video not found.", { code: "JOB_NOT_FOUND" });
    fn(j);
    try { await putAutopostState(brand, { version, state: state as never }); return j; } catch (e) { if ((e as AppError).code !== "STATE_CHANGED") throw e; }
  }
  throw new AppError("Busy: try again.", { code: "STATE_BUSY", status: 409 });
}

export const JobChange = z.object({ action: z.enum(["approve", "skip", "edit", "postnow", "remake", "retry"]), caption: z.string().max(2200).optional(), title: z.string().trim().min(1).max(100).optional(),
  /** remake: what the owner wants changed (it is also kept as a lesson for every later video) */
  comment: z.string().trim().max(1000).optional() });
export async function changeAutopostJob(brand: string | null | undefined, jobId: string, c: z.infer<typeof JobChange>) {
  if (c.action === "remake" && c.comment) { const { addLesson } = await import("./autopostPlan"); await addLesson(brandOf(brand), c.comment, jobId); }
  return changeJob(brand, jobId, (j) => {
    if (c.action === "approve") { if (!j.videoUrl) throw new ValidationFailed("This video is not made yet.", { code: "JOB_NOT_READY" }); if (j.status !== "waiting" && j.status !== "skipped") throw new ValidationFailed(`This video is ${j.status}.`, { code: "JOB_STATE" }); j.status = "approved"; j.approvedAt = Date.now(); }
    // Skip: this video is not posted and a new, different one is made for its time (the next make run, started at once)
    else if (c.action === "skip" || c.action === "remake") {
      if (j.status === "posted") throw new ValidationFailed("This video is already posted.", { code: "JOB_STATE" });
      if (c.action === "remake" && !c.comment) throw new ValidationFailed("Write what should change.", { code: "JOB_COMMENT" });
      const was = { title: j.title, videoUrl: j.videoUrl, at: Date.now(), comment: c.comment || "" };
      j.remakes = [...((j.remakes as unknown[]) || []), was].slice(-5);
      j.remakeNote = c.action === "remake" ? c.comment : "The owner skipped this video: make a clearly different one for the same plan.";
      j.status = "remake"; delete j.error;
    }
    // Post now: approved with its time now; the publish run started at once posts it
    else if (c.action === "postnow") {
      if (!j.videoUrl) throw new ValidationFailed("This video is not made yet.", { code: "JOB_NOT_READY" });
      if (j.status === "posted") throw new ValidationFailed("This video is already posted.", { code: "JOB_STATE" });
      j.status = "approved"; j.postAt = Date.now() - 1000;
    }
    // Post again: a posted video whose other platform failed (Facebook posted, Instagram failed) is tried again on the
    // platforms that failed only, now, even after the day or the 3 automatic tries (the box clears retryNow after)
    else if (c.action === "retry") {
      if (!j.videoUrl) throw new ValidationFailed("This video is not made yet.", { code: "JOB_NOT_READY" });
      if (!["posted", "failed"].includes(j.status)) throw new ValidationFailed("This video is not posted yet: use Post now.", { code: "JOB_STATE" });
      j.retryNow = Date.now(); delete j.error;
    }
    else { if (j.status === "posted") throw new ValidationFailed("This video is already posted.", { code: "JOB_STATE" }); if (c.caption !== undefined) j.caption = c.caption; if (c.title) j.title = c.title; }
  });
}

/** Admin → Autopost → Videos → Delete: a video not posted taken away with its files (the one with the song and the one
 * without). A posted one stays: it is on the platforms, and its numbers are what the learning learns from. */
export async function deleteAutopostJob(brand: string | null | undefined, jobId: string) {
  const b = brandOf(brand);
  for (let i = 0; i < 5; i++) {
    const { version, state } = await getAutopostState(b), j = state.jobs.find((x) => x.jobId === jobId);
    if (!j) throw new NotFoundError("Video not found.", { code: "JOB_NOT_FOUND" });
    // any video can be deleted (the owner, 2026-12-03): a posted one keeps its posts and their numbers
    try { await putAutopostState(b, { version, state: withoutJobs(state, new Set([jobId])) as never }); break; }
    catch (e) { if ((e as AppError).code !== "STATE_CHANGED" || i === 4) throw e; }
  }
  await dropFiles(b, jobId);
  return { ok: true };
}

/** Admin → Autopost → Videos: the newest jobs, each with its posts */
export async function listAutopostJobs(brand?: string | null) {
  const { state } = await getAutopostState(brand);
  return state.jobs.slice(-40).reverse().map((j) => ({ ...j, posts: state.posts.filter((p) => p.jobId === j.jobId), videoGone: allPosted(j, state.posts) || undefined }));
}

// ------------------------------------------------------------------ the finished videos
const videoKey = (brand: string, jobId: string) => `autopost/videos/${brand}/${jobId}.mp4`;
/** the maker's finished video for a job: kept, and its public address given back */
export async function addAutopostVideo(req: Request, brand: string | null | undefined, jobId: string) {
  const b = brandOf(brand);
  if (!JOB.test(jobId)) throw new ValidationFailed("Unknown video.", { code: "JOB" });
  const up = await readUpload(req, 95 * 1024 * 1024, 1);
  try {
    const f = up.files.find((x) => x.field === "file");
    if (!f || f.tooLarge || f.size < 10_000) throw new ValidationFailed("An MP4 up to 95 MB.", { code: "VIDEO_FILE" });
    const key = videoKey(b, jobId);
    fs.mkdirSync(path.dirname(localPath(key)), { recursive: true });
    await keepLocalCopy(f.tmp, key);
    await moveFileAsync(f.tmp, localPath(key));
    return { path: `/api/autopost/videos/${b}/${jobId}.mp4`, bytes: f.size };
  } finally { up.cleanup(); }
}

/** a finished video, for anyone (Instagram, Facebook, the admin's preview); ranges answered (players and fetchers ask) */
export async function autopostVideoFile(req: Request, brand: string, file: string) {
  const b = brandOf(brand), jobId = file.replace(/\.mp4$/, "");
  if (!JOB.test(jobId)) throw new NotFoundError("Video not found.", { code: "VIDEO_NOT_FOUND" });
  const p = await mediaPath(videoKey(b, jobId)), stat = await fs.promises.stat(p).catch(() => null);
  if (!stat) throw new NotFoundError("Video not found.", { code: "VIDEO_NOT_FOUND" });
  const size = stat.size, m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  const base = { "content-type": "video/mp4", "accept-ranges": "bytes", "cache-control": "public, max-age=86400" };
  if (m && (m[1] || m[2])) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
    if (start >= size || start > end) return new Response(null, { status: 416, headers: { "content-range": `bytes */${size}` } });
    const fd = await fs.promises.open(p, "r"), buf = Buffer.alloc(end - start + 1);
    try { await fd.read(buf, 0, buf.length, start); } finally { await fd.close(); }
    return new Response(buf, { status: 206, headers: { ...base, "content-length": String(buf.length), "content-range": `bytes ${start}-${end}/${size}` } });
  }
  return new Response(fs.readFileSync(p), { headers: { ...base, "content-length": String(size) } });
}
