import { requireAdmin } from "../../../../../server/core/admin";
import { route } from "../../../../../server/core/http";
import { addAutopostClips, listAutopostClips } from "../../../../../server/autopostClips";

/** Admin → Autopost → Clips: the brand's own raw clips for the marketing videos, and new ones (multipart: file…, topic). */
export const GET = route(async (req) => { await requireAdmin(req); return { clips: await listAutopostClips() }; });
export const POST = route(async (req) => { await requireAdmin(req); return Response.json(await addAutopostClips(req), { status: 201 }); });
