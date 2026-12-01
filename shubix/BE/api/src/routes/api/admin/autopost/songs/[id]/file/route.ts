import { requireAdmin } from "../../../../../../../server/core/admin";
import { route } from "../../../../../../../server/core/http";
import { autopostSongFile } from "../../../../../../../server/autopostSongs";

/** A marketing song's file, for the administrator to listen to. */
export const GET = route<{ id: string }>(async (req, { id }) => { await requireAdmin(req); return autopostSongFile(id); });
