import { requireAdmin } from "../../../../../server/core/admin";
import { route } from "../../../../../server/core/http";
import { listShowcase } from "../../../../../server/autopostShowcase";

/** Admin → Autopost → From people: the Reels people shared to be featured, newest first. */
export const GET = route(async (req) => { await requireAdmin(req); return { items: await listShowcase() }; });
