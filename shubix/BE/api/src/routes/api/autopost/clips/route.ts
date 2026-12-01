import { route } from "../../../../server/core/http";
import { requireAutopostKey } from "../../../../server/autopostSongs";
import { listAutopostClips } from "../../../../server/autopostClips";

/** The maker (AUTOPOST_KEY): the brand's own clips that are on, least used first, each with its file's address. */
export const GET = route(async (req) => { requireAutopostKey(req); return { clips: (await listAutopostClips(true)).map((c) => ({ ...c, url: `/api/autopost/clips/${c.id}/file` })) }; });
