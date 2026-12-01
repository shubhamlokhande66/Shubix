import { requireAdmin } from "../../../../../server/core/admin";
import { route } from "../../../../../server/core/http";
import { addAutopostSong, listAutopostSongs } from "../../../../../server/autopostSongs";

/** Admin → Autopost → Songs: the marketing videos' songs (never shown to people), and a new one: a song or a video, of
 * which only the sound is kept (multipart: file, name, royaltyFree, source, moods, bpm). */
export const GET = route(async (req) => { await requireAdmin(req); return { songs: await listAutopostSongs() }; });
export const POST = route(async (req) => { await requireAdmin(req); return Response.json(await addAutopostSong(req), { status: 201 }); });
