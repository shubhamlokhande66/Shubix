import { z } from "zod";
import { requireAdmin } from "../../../../../../server/core/admin";
import { body } from "../../../../../../server/core/body";
import { route } from "../../../../../../server/core/http";
import { improvePlan } from "../../../../../../server/autopostPlan";

/** Admin → Month plan → Make ideas stronger: the coming days' weak story, comedy, podcast and series ideas rewritten */
export const POST = route(async (req) => { await requireAdmin(req); const v = await body(req, z.object({ month: z.string().regex(/^\d{4}-\d{2}$/) })); return improvePlan((new URL(req.url).searchParams.get("brand") || "shubix").toLowerCase(), v.month); });
