import { body } from "../../../../../server/core/body";
import { requireAdmin } from "../../../../../server/core/admin";
import { route } from "../../../../../server/core/http";
import { getAutopostRunner, RunnerIn, setAutopostRunner } from "../../../../../server/autopostRunner";

/** Admin → Autopost: where it runs (GitHub Actions or Cloudflare), and the switch. */
export const GET = route(async (req) => { await requireAdmin(req); return getAutopostRunner(); });
export const PUT = route(async (req) => { await requireAdmin(req); const v = await body(req, RunnerIn); return setAutopostRunner(v.runner); });
