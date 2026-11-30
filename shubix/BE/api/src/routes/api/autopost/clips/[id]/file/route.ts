import { route } from "../../../../../../server/core/http";
import { requireAutopostKey } from "../../../../../../server/autopostSongs";
import { autopostClipFile } from "../../../../../../server/autopostClips";

/** A marketing clip's file, for the maker (AUTOPOST_KEY). */
export const GET = route<{ id: string }>(async (req, { id }) => { requireAutopostKey(req); return autopostClipFile(id); });
