import { z } from "zod";
import { body } from "../../../../server/core/body";
import { route } from "../../../../server/core/http";
import { noteSource, SRC } from "../../../../server/autopostTraffic";

/** The signed-in person's new account came from this marketing link (?src=…): kept once, only for a new account. */
export const POST = route(async (req) => noteSource((await body(req, z.object({ src: SRC }))).src));
