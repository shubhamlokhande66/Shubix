import { requireAdmin } from "../../../../../../../server/core/admin";
import { route } from "../../../../../../../server/core/http";
import { autopostClipFile } from "../../../../../../../server/autopostClips";

/** A marketing clip's file, for the administrator to watch. */
export const GET = route<{ id: string }>(async (req, { id }) => { await requireAdmin(req); return autopostClipFile(id); });
