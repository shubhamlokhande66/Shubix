import { body } from "../../../../../server/core/body";
import { requireAdmin } from "../../../../../server/core/admin";
import { route } from "../../../../../server/core/http";
import { AiSettingsIn, getAiSettings, setAiSettings } from "../../../../../server/autopostAiSettings";

/** Admin → Autopost → AI, voices and daily limits: the models, what they may spend a day, and the voices */
export const GET = route(async (req) => { await requireAdmin(req); return getAiSettings(); });
export const PUT = route(async (req) => { await requireAdmin(req); return setAiSettings(await body(req, AiSettingsIn)); });
