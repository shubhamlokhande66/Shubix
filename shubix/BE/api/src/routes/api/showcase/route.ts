import { route } from "../../../server/core/http";
import { submitShowcase } from "../../../server/autopostShowcase";

/** Get featured: the signed-in person's Reel, shared with their yes (multipart: file, consent=yes, handle, note). */
export const POST = route(async (req) => Response.json(await submitShowcase(req), { status: 201 }));
