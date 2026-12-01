import { requireAdmin } from "../../../../../../server/core/admin";
import { body } from "../../../../../../server/core/body";
import { route } from "../../../../../../server/core/http";
import { ClipChange, changeAutopostClip, deleteAutopostClip } from "../../../../../../server/autopostClips";

/** Admin → Autopost → Clips: one clip changed (on, topic, name) or deleted (its file too). */
export const PATCH = route<{ id: string }>(async (req, { id }) => { await requireAdmin(req); return changeAutopostClip(id, await body(req, ClipChange)); });
export const DELETE = route<{ id: string }>(async (req, { id }) => { await requireAdmin(req); return deleteAutopostClip(id); });
