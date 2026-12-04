import { body } from "../../../../server/core/body";
import { requireAutopostOn } from "../../../../server/autopostRunner";
import { route } from "../../../../server/core/http";
import { requireAutopostKey } from "../../../../server/autopostSongs";
import { videoWords, WordsIn } from "../../../../server/autopostWords";

/** The maker (AUTOPOST_KEY), for each video before its hook is put on it: the AI's title, hook, caption and hashtags. */
export const POST = route(async (req) => { requireAutopostKey(req); await requireAutopostOn(); return videoWords(await body(req, WordsIn)); });
