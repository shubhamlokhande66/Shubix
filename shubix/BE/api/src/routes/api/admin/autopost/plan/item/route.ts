import { z } from "zod";
import { requireAdmin } from "../../../../../../server/core/admin";
import { body } from "../../../../../../server/core/body";
import { route } from "../../../../../../server/core/http";
import { changeItem, ItemChange } from "../../../../../../server/autopostPlan";

/** one day of the plan changed: { month, id, ask } (the AI rewrites it) or its fields by hand */
export const POST = route(async (req) => {
  await requireAdmin(req);
  const v = await body(req, ItemChange.extend({ month: z.string().regex(/^\d{4}-\d{2}$/), id: z.string().max(20) }));
  return changeItem((new URL(req.url).searchParams.get("brand") || "shubix").toLowerCase(), v.month, v.id, v);
});
