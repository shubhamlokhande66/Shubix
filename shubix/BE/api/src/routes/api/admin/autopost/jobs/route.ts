import { requireAdmin } from "../../../../../server/core/admin";
import { route } from "../../../../../server/core/http";
import { listAutopostJobs } from "../../../../../server/autopostJobs";

/** Admin → Autopost → Videos: the newest marketing videos, each with where it was posted. */
export const GET = route(async (req) => { await requireAdmin(req); return { jobs: await listAutopostJobs(new URL(req.url).searchParams.get("brand")) }; });
