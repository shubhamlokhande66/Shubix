import { requireAdmin } from "../../../../../server/core/admin";
import { body } from "../../../../../server/core/body";
import { route } from "../../../../../server/core/http";
import { getPlan, makePlan, monthOf, PlanIn } from "../../../../../server/autopostPlan";

const brand = (req: Request) => (new URL(req.url).searchParams.get("brand") || "shubix").toLowerCase();
/** Admin → Autopost → Month plan: ?month=2026-12 (default this month) */
export const GET = route(async (req) => { await requireAdmin(req); return { plan: await getPlan(brand(req), new URL(req.url).searchParams.get("month") || monthOf()) }; });
/** the AI writes (or writes again) a month's plan, a draft; { month, ask? } */
export const POST = route(async (req) => { await requireAdmin(req); const v = await body(req, PlanIn); return { plan: await makePlan(brand(req), v.month, v.ask) }; });
