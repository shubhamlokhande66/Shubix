import { requireAdmin } from "../../../../../../server/core/admin";
import { body } from "../../../../../../server/core/body";
import { route } from "../../../../../../server/core/http";
import { changeAutopostJob, JobChange } from "../../../../../../server/autopostJobs";

/** Admin → Autopost → Videos: one video approved (posted at its hour), skipped, or its caption or title changed. */
export const PATCH = route<{ id: string }>(async (req, { id }) => { await requireAdmin(req); return changeAutopostJob(new URL(req.url).searchParams.get("brand"), id, await body(req, JobChange)); });
