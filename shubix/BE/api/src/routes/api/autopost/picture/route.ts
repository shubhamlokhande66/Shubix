import { body } from "../../../../server/core/body";
import { requireAutopostOn } from "../../../../server/autopostRunner";
import { route } from "../../../../server/core/http";
import { requireAutopostKey } from "../../../../server/autopostSongs";
import { PictureIn, storyPicture } from "../../../../server/autopostStory";

/** The maker (AUTOPOST_KEY): one scene's picture (a JPEG, or a cut-out PNG on green for a cartoon character).
 * The owner's own make (/video, x-autopost-by: owner) is served while Autopost is Off: Off stops the scheduled
 * videos, not a video the owner asks for. */
export const POST = route(async (req) => {
  requireAutopostKey(req);
  if (req.headers.get("x-autopost-by") !== "owner") await requireAutopostOn();
  return storyPicture(await body(req, PictureIn));
});
