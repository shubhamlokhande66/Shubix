import { route } from "../../../../../server/core/http";
import { exploreFile } from "../../../../../server/explore";

/** An approved Reel's video, for Explore. */
export const GET = route<{ id: string }>(async (_req, { id }) => exploreFile(id));
