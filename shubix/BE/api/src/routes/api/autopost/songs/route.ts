import { route } from "../../../../server/core/http";
import { listAutopostSongs, requireAutopostKey } from "../../../../server/autopostSongs";

/** The maker (shubix/Marketing/autopost, AUTOPOST_KEY in x-autopost-key): the songs turned on, each with its file's address. */
export const GET = route(async (req) => { requireAutopostKey(req); return { songs: (await listAutopostSongs(true)).map((s) => ({ ...s, url: `/api/autopost/songs/${s.id}/file` })) }; });
