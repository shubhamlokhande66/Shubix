import { isPlanAdmin } from "../../../../../server/core/admin";
import { body } from "../../../../../server/core/body";
import { route } from "../../../../../server/core/http";
import { limits } from "../../../../../server/core/rateLimit";
import { requireAiPlan } from "../../../../../server/credits";
import { StockIn, stockPicture, stockReady } from "../../../../../server/studio/stock";

/** Free stock pictures for B-roll (Pexels, Pixabay, Unsplash). GET: whether this server has them. POST { query, aspect,
 * skip }: one photo at the Reel's shape as a JPEG data URL with its credit; no credits taken. 404 when none fits (the
 * caller then makes an AI picture). */
export const GET = route(async () => ({ available: stockReady() }));
export const POST = route(async (req) => {
  await requireAiPlan(await isPlanAdmin(req), { credits: true });
  limits.ai(req);
  return stockPicture(await body(req, StockIn));
});
