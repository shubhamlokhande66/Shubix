import { body } from "../../../../server/core/body";
import { route } from "../../../../server/core/http";
import { requireAutopostKey } from "../../../../server/autopostSongs";
import { getAutopostState, putAutopostState, StateIn } from "../../../../server/autopostJobs";

/** The maker (AUTOPOST_KEY): the brand's jobs and posts with their version (?brand=), and a write over that version. */
export const GET = route(async (req) => { requireAutopostKey(req); return getAutopostState(new URL(req.url).searchParams.get("brand")); });
export const PUT = route(async (req) => { requireAutopostKey(req); return putAutopostState(new URL(req.url).searchParams.get("brand"), await body(req, StateIn)); });
