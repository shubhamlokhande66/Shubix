import { body } from "../../../../server/core/body";
import { requireAutopostOn } from "../../../../server/autopostRunner";
import { route } from "../../../../server/core/http";
import { autopostVoice, requireAutopostKey, VoiceIn } from "../../../../server/autopostSongs";

/** The maker (AUTOPOST_KEY): its hook spoken by an AI voice, Indian first ({ text, lang: hi | mr | en }): a WAV. */
export const POST = route(async (req) => { requireAutopostKey(req); await requireAutopostOn(); return autopostVoice(await body(req, VoiceIn)); });
