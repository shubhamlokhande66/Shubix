import { body } from "../../../../../server/core/body";
import { requireAdmin } from "../../../../../server/core/admin";
import { route } from "../../../../../server/core/http";
import { getAutopostSettings, SettingsIn, setAutopostSettings } from "../../../../../server/autopostRunner";

/** Admin → Autopost: where it runs (GitHub Actions or Cloudflare) and when the videos are posted. */
export const GET = route(async (req) => { await requireAdmin(req); return getAutopostSettings(); });
export const PUT = route(async (req) => { await requireAdmin(req); return setAutopostSettings(await body(req, SettingsIn)); });
