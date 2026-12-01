import { z } from "zod";
import { requireAdmin } from "../../../../../../server/core/admin";
import { body } from "../../../../../../server/core/body";
import { route } from "../../../../../../server/core/http";
import { approvePlan } from "../../../../../../server/autopostPlan";

/** the month's plan approved: from now on the box makes each video the day before and posts it at its time */
export const POST = route(async (req) => { await requireAdmin(req); const v = await body(req, z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) })); return { plan: await approvePlan((new URL(req.url).searchParams.get("brand") || "shubix").toLowerCase(), v.month) }; });
