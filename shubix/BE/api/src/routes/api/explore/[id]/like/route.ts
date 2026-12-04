import { route } from "../../../../../server/core/http";
import { toggleLike } from "../../../../../server/explore";

/** Like or unlike a Reel in Explore (signed in). */
export const POST = route<{ id: string }>(async (_req, { id }) => toggleLike(id));
