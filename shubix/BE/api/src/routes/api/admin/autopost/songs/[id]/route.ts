import { requireAdmin } from "../../../../../../server/core/admin";
import { body } from "../../../../../../server/core/body";
import { route } from "../../../../../../server/core/http";
import { Change, changeAutopostSong, deleteAutopostSong } from "../../../../../../server/autopostSongs";

/** Admin → Autopost → Songs: one song changed (on, royalty-free, name, moods) or deleted (its file too). */
export const PATCH = route<{ id: string }>(async (req, { id }) => { await requireAdmin(req); return changeAutopostSong(id, await body(req, Change)); });
export const DELETE = route<{ id: string }>(async (req, { id }) => { await requireAdmin(req); return deleteAutopostSong(id); });
