import { isPlanAdmin } from "../../../../../server/core/admin";
import { body } from "../../../../../server/core/body";
import { route } from "../../../../../server/core/http";
import { limits } from "../../../../../server/core/rateLimit";
import { requirePlanItem } from "../../../../../server/planLocks";
import { requireAiPlan } from "../../../../../server/credits";
import { speakStory, StoryVoiceIn } from "../../../../../server/studio/speak";

/** Story Maker's narration: every sentence of the story in one request, charged once for the story (story_render).
 * The answer: each sentence's WAV (base64), in order; the phone trims, joins and times them (engine.ts storyVoice). */
export const POST = route(async (req) => {
  const admin = await isPlanAdmin(req);
  await requirePlanItem("page:story", admin);
  await requireAiPlan(admin, { credits: true });
  limits.ai(req);
  const { parts, charged } = await speakStory(await body(req, StoryVoiceIn));
  return { parts: parts.map((b) => b.toString("base64")), charged };
});
