import { z } from "zod";
import { requireAdmin } from "../../../../../../server/core/admin";
import { body } from "../../../../../../server/core/body";
import { route } from "../../../../../../server/core/http";
import { previewItem } from "../../../../../../server/autopostPlan";
import { runAutopostNow } from "../../../../../../server/autopostRunner";

/** one day of the plan made now to see ({ month, id }): kept in Videos waiting for approval; the make run starts at once */
export const POST = route(async (req) => {
  await requireAdmin(req);
  const v = await body(req, z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), id: z.string().max(20) }));
  const r = await previewItem((new URL(req.url).searchParams.get("brand") || "shubix").toLowerCase(), v.month, v.id);
  let run: { started: boolean; message: string } | null = null;
  try { run = await runAutopostNow("make"); } catch (e) { run = { started: false, message: (e as Error).message }; }
  return { ...r, run };
});
