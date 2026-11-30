import { route } from "../../../../server/core/http";
import { requireAutopostKey } from "../../../../server/autopostSongs";
import { getAutopostRunner } from "../../../../server/autopostRunner";

/** The schedulers (AUTOPOST_KEY): which one runs Autopost, "github" or "cloudflare" (Admin → Autopost). */
export const GET = route(async (req) => { requireAutopostKey(req); return getAutopostRunner(); });
