import { requireAdmin } from "../../../../../../server/core/admin";
import { body } from "../../../../../../server/core/body";
import { route } from "../../../../../../server/core/http";
import { decideShowcase, Decide } from "../../../../../../server/autopostShowcase";

/** Admin → Autopost → From people: approve (credited, queued for the next free hour) or reject (its file deleted). */
export const PATCH = route<{ id: string }>(async (req, { id }) => { await requireAdmin(req); return decideShowcase(id, await body(req, Decide)); });
