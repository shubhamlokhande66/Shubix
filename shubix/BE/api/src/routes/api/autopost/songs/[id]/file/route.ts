import { route } from "../../../../../../server/core/http";
import { autopostSongFile, requireAutopostKey } from "../../../../../../server/autopostSongs";

/** A marketing song's file, for the maker (AUTOPOST_KEY). */
export const GET = route<{ id: string }>(async (req, { id }) => { requireAutopostKey(req); return autopostSongFile(id); });
