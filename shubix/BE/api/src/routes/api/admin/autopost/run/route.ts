import { body } from "../../../../../server/core/body";
import { requireAdmin } from "../../../../../server/core/admin";
import { route } from "../../../../../server/core/http";
import { autopostRunStatus, runAutopostNow, RunNowIn } from "../../../../../server/autopostRunner";

/** Admin → Autopost → Make a video now / Post now: the scheduled run started at once, where Autopost runs. */
export const POST = route(async (req) => { await requireAdmin(req); return runAutopostNow((await body(req, RunNowIn)).what); });
/** what is running now (Cloudflare): since when, its stage, about how long it takes, how the last run ended */
export const GET = route(async (req) => { await requireAdmin(req); return autopostRunStatus(); });
