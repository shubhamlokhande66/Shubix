import { requireAdmin } from "../../../../../../server/core/admin";
import { body } from "../../../../../../server/core/body";
import { route } from "../../../../../../server/core/http";
import { changeAutopostJob, deleteAutopostJob, JobChange } from "../../../../../../server/autopostJobs";
import { runAutopostNow } from "../../../../../../server/autopostRunner";

/** Admin → Autopost → Videos: one video approved (posted at its hour), skipped, or its caption or title changed. */
/** Delete: a video not posted, with its files. */
export const DELETE = route<{ id: string }>(async (req, { id }) => { await requireAdmin(req); return deleteAutopostJob(new URL(req.url).searchParams.get("brand"), id); });
/** Post now / Skip / Remake start their run at once (publish, or make: a new video for that time). */
export const PATCH = route<{ id: string }>(async (req, { id }) => {
  await requireAdmin(req);
  const c = await body(req, JobChange), job = await changeAutopostJob(new URL(req.url).searchParams.get("brand"), id, c);
  let run: { started: boolean; message: string } | null = null;
  if (c.action === "postnow" || c.action === "retry" || c.action === "skip" || c.action === "remake") { try { run = await runAutopostNow(c.action === "postnow" || c.action === "retry" ? "publish" : "make"); } catch (e) { run = { started: false, message: (e as Error).message }; } }
  return { ...job, run };
});
