import { route } from "../../../../server/core/http";
import { requireAutopostKey } from "../../../../server/autopostSongs";
import { autopostDue, autopostNext, autopostRemakeWaiting, getAutopostSettings } from "../../../../server/autopostRunner";

/** The schedulers and the maker (AUTOPOST_KEY): where Autopost runs ("github" or "cloudflare"), its posting times, and
 * whether a publish run has work now (due) and when it next will (next), and whether a rejected video waits to be made again (remake) (Admin → Autopost). */
export const GET = route(async (req) => { requireAutopostKey(req); return { ...(await getAutopostSettings()), due: await autopostDue(), next: await autopostNext(), remake: await autopostRemakeWaiting() }; });
