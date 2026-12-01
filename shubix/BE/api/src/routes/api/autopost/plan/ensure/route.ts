import { route } from "../../../../../server/core/http";
import { requireAutopostKey } from "../../../../../server/autopostSongs";
import { ensureNextPlan } from "../../../../../server/autopostPlan";

/** The box, each morning (AUTOPOST_KEY): next month's plan drafted when it is 15 days away or less and none is there */
export const POST = route(async (req) => { requireAutopostKey(req); return ensureNextPlan((new URL(req.url).searchParams.get("brand") || "shubix").toLowerCase()); });
