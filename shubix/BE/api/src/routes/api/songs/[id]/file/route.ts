import { route } from "../../../../../server/core/http";
import { songFile } from "../../../../../server/songs";
import { countSongUse } from "../../../../../server/explore";

/** A library song's file, for the studio to read. */
export const GET = route<{ id: string }>(async (_req, { id }) => { const r = await songFile(id); void countSongUse(id); return r; }); // counted for Explore's Trending songs
