import { requireAdmin } from "../../../../../server/core/admin";
import { body } from "../../../../../server/core/body";
import { route } from "../../../../../server/core/http";
import { deleteStyle, moveStyle, MoveIn } from "../../../../../server/studio/styles";

export const DELETE = route<{ id: string }>(async (_req, { id }) => deleteStyle(id));
/** Admin -> Learn a new trend: a taught Reel put under another kind (Shubix was not sure of it) */
export const PATCH = route<{ id: string }>(async (req, { id }) => { await requireAdmin(req); return moveStyle(id, await body(req, MoveIn)); });
