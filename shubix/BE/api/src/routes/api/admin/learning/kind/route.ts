import { requireAdmin } from "../../../../../server/core/admin";
import { body } from "../../../../../server/core/body";
import { route } from "../../../../../server/core/http";
import { KindIn, reelKind } from "../../../../../server/studio/reelKind";

/** Admin -> Learn a new trend, "Shubix decides": the kind of one Reel of a mixed bunch, from a few small frames. */
export const POST = route(async (req) => { await requireAdmin(req); return reelKind(await body(req, KindIn)); });
