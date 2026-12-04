import { body } from "../../../../server/core/body";
import { requireAutopostOn } from "../../../../server/autopostRunner";
import { route } from "../../../../server/core/http";
import { requireAutopostKey } from "../../../../server/autopostSongs";
import { StoryIn, storyScript } from "../../../../server/autopostStory";

/** The maker (AUTOPOST_KEY): one story, series part or comedy skit, written and judged by the AI ({ script, score, part }). */
export const POST = route(async (req) => { requireAutopostKey(req); await requireAutopostOn(); return storyScript(await body(req, StoryIn)); });
