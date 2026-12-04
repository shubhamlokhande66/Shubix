import { requireAdmin } from "../../../../../server/core/admin";
import { route } from "../../../../../server/core/http";
import { stopAutopostNow } from "../../../../../server/autopostRunner";

/** Admin → Autopost → Stop now: the video being made (or the posting run) stopped at once, where Autopost runs. */
export const POST = route(async (req) => { await requireAdmin(req); return stopAutopostNow(); });
