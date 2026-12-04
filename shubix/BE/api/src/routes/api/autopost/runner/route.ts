import { route } from "../../../../server/core/http";
import { requireAutopostKey } from "../../../../server/autopostSongs";
import { autopostDue, autopostNext, autopostRemakeWaiting, getAutopostSettings } from "../../../../server/autopostRunner";

/** The schedulers and the maker (AUTOPOST_KEY): where Autopost runs ("github" or "cloudflare"), its posting times, and
 * whether a publish run has work now (due) and when it next will (next), and whether a rejected video waits to be made again (remake) (Admin → Autopost). */
// Autopost Off (Admin): no run has work (nothing due, nothing to remake, no posting); the maker stops at its start (on: false)
export const GET = route(async (req) => {
  requireAutopostKey(req); const s = await getAutopostSettings();
  if (!s.on) return { ...s, live: false, due: false, next: [], remake: false };
  return { ...s, due: await autopostDue(), next: await autopostNext(), remake: await autopostRemakeWaiting() };
});
