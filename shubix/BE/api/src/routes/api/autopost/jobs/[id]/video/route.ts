import { route } from "../../../../../../server/core/http";
import { requireAutopostKey } from "../../../../../../server/autopostSongs";
import { addAutopostVideo } from "../../../../../../server/autopostJobs";

/** The maker (AUTOPOST_KEY): a job's finished video (multipart: file), kept and served at a public address. */
export const POST = route<{ id: string }>(async (req, { id }) => { requireAutopostKey(req); return addAutopostVideo(req, new URL(req.url).searchParams.get("brand"), id); });
