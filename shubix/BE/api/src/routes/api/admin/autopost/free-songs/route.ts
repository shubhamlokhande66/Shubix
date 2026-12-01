import { z } from "zod";
import { requireAdmin } from "../../../../../server/core/admin";
import { body } from "../../../../../server/core/body";
import { route } from "../../../../../server/core/http";
import { autoFillFreeSongs, importFreeSongs, searchFreeSongs } from "../../../../../server/autopostSongs";

/** Admin → Autopost → Songs → Find free songs: GET ?q=&mood= searches Openverse (CC0 and CC BY); POST adds the chosen
 * ({ ids, mood }) or, with { auto: n, mood, q }, up to n not added yet. */
export const GET = route(async (req) => { await requireAdmin(req); const u = new URL(req.url); return { songs: await searchFreeSongs(u.searchParams.get("q") || "", u.searchParams.get("mood") || "") }; });
const In = z.object({ ids: z.array(z.string().max(40)).max(30).optional(), auto: z.number().int().min(1).max(20).optional(), mood: z.string().max(20).default(""), q: z.string().max(60).default("") });
export const POST = route(async (req) => { await requireAdmin(req); const b = await body(req, In); return b.auto ? autoFillFreeSongs(b.mood, b.auto, b.q) : importFreeSongs(b.ids ?? [], b.mood); });
