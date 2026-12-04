import { isPlanAdmin } from "../../../../../server/core/admin";
import { body } from "../../../../../server/core/body";
import { route } from "../../../../../server/core/http";
import { limits } from "../../../../../server/core/rateLimit";
import { requireAiPlan } from "../../../../../server/credits";
import { CaptionPlanIn, planCaptions } from "../../../../../server/studio/captionPlan";

/** A Talking Reel's captions designed by Shubix AI: its lines (with where the face is) and the creator's script in,
 * each line's place, style, key words, shape, size and emoji and the video's colours out (a small chat's credits). */
export const POST = route(async (req) => {
  await requireAiPlan(await isPlanAdmin(req), { credits: true });
  limits.ai(req);
  return planCaptions(await body(req, CaptionPlanIn));
});
