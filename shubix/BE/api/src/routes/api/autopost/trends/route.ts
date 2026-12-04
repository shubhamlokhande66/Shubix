import { body } from "../../../../server/core/body";
import { requireAutopostOn } from "../../../../server/autopostRunner";
import { route } from "../../../../server/core/http";
import { requireAutopostKey } from "../../../../server/autopostSongs";
import { todaysTrends, TrendsIn } from "../../../../server/autopostTrends";

/** The maker (AUTOPOST_KEY), each morning before it makes the day's videos: today's trend report, researched once a day. */
export const POST = route(async (req) => { requireAutopostKey(req); await requireAutopostOn(); const v = await body(req, TrendsIn); return todaysTrends(v.brand, { force: !!v.force }); });
