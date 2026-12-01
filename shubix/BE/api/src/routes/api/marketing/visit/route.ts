import { z } from "zod";
import { body } from "../../../../server/core/body";
import { route } from "../../../../server/core/http";
import { limits } from "../../../../server/core/rateLimit";
import { noteVisit, SRC } from "../../../../server/autopostTraffic";

/** A marketing link was opened (?src=…): counted once per browser and day (public; rate-limited). */
export const POST = route(async (req) => { const p = await body(req, z.object({ src: SRC })); limits.clientError(req); return noteVisit(p.src); });
