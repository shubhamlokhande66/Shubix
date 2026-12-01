import { body } from "../../../../../server/core/body";
import { requireAdmin } from "../../../../../server/core/admin";
import { route } from "../../../../../server/core/http";
import { listTrends, todaysTrends, TrendsIn } from "../../../../../server/autopostTrends";

/** Admin → Autopost → Trends: the day-by-day history of trend reports, newest first. */
export const GET = route(async (req) => { await requireAdmin(req); const days = Number(new URL(req.url).searchParams.get("days") || 60); return { days: await listTrends(null, days) }; });
/** Research now: today's report made again. */
export const POST = route(async (req) => { await requireAdmin(req); const v = await body(req, TrendsIn); return todaysTrends(v.brand, { force: v.force !== false }); });
