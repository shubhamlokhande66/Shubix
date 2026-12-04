import { z } from "zod";
import { requireAdmin } from "../../../../../server/core/admin";
import { body } from "../../../../../server/core/body";
import { route } from "../../../../../server/core/http";
import { changeMotionStyle, deleteMotionStyle, LearnIn, learnMotionStyle, listMotionStyles } from "../../../../../server/autopostMotion";

const brand = (req: Request) => (new URL(req.url).searchParams.get("brand") || "shubix").toLowerCase();
/** Admin → Autopost → Motion styles: what was learnt from the owner's trend videos (every motion video follows them) */
export const GET = route(async (req) => { await requireAdmin(req); return { styles: await listMotionStyles(brand(req)) }; });
/** one trend video's frames (taken in the browser) studied by the AI and kept as a style */
export const POST = route(async (req) => { await requireAdmin(req); const v = await body(req, LearnIn); return learnMotionStyle({ ...v, brand: v.brand || brand(req) }); });
/** a style on or off (off: not followed), or renamed */
export const PATCH = route(async (req) => { await requireAdmin(req); const v = await body(req, z.object({ id: z.string().max(60), on: z.boolean().optional(), name: z.string().max(80).optional() })); return changeMotionStyle(brand(req), v.id, v); });
export const DELETE = route(async (req) => { await requireAdmin(req); return deleteMotionStyle(brand(req), (await body(req, z.object({ id: z.string().max(60) }))).id); });
