import { requireAdmin } from "../../../../../../../server/core/admin";
import { route } from "../../../../../../../server/core/http";
import { showcaseFile } from "../../../../../../../server/autopostShowcase";

/** A shared Reel's file, for the administrator to watch before deciding. */
export const GET = route<{ id: string }>(async (req, { id }) => { await requireAdmin(req); return showcaseFile(id); });
