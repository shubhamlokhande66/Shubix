import { route } from "../../../../../../server/core/http";
import { requireAutopostKey, usedAutopostSong } from "../../../../../../server/autopostSongs";

/** The maker made a video with this song: counted, so the least used come first next time. */
export const POST = route<{ id: string }>(async (req, { id }) => { requireAutopostKey(req); return usedAutopostSong(id); });
