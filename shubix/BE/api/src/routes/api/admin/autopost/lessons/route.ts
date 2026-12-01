import { z } from "zod";
import { requireAdmin } from "../../../../../server/core/admin";
import { body } from "../../../../../server/core/body";
import { route } from "../../../../../server/core/http";
import { deleteLesson, lessons } from "../../../../../server/autopostPlan";

const brand = (req: Request) => (new URL(req.url).searchParams.get("brand") || "shubix").toLowerCase();
/** what Autopost learnt from the owner's comments (each later plan, script and caption is told them) */
export const GET = route(async (req) => { await requireAdmin(req); return { lessons: await lessons(brand(req), 100) }; });
export const DELETE = route(async (req) => { await requireAdmin(req); return deleteLesson(brand(req), (await body(req, z.object({ id: z.string().max(60) }))).id); });
