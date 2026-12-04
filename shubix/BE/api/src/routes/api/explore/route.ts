import { route } from "../../../server/core/http";
import { explore } from "../../../server/explore";

/** Explore: the feed of Reels made with Shubix (shared with their yes, approved), today's challenge, your week, trending songs. */
export const GET = route(async () => explore());
