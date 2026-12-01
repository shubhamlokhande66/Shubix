import { route } from "../../../../../../server/core/http";
import { requireAutopostKey } from "../../../../../../server/autopostSongs";
import { usedAutopostClip } from "../../../../../../server/autopostClips";

/** The maker used this clip: counted, so it rests before it comes back. */
export const POST = route<{ id: string }>(async (req, { id }) => { requireAutopostKey(req); return usedAutopostClip(id); });
