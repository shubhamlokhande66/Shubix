import { getAutopostSettings } from "../../../../server/autopostRunner";
import { route } from "../../../../server/core/http";
import { requireAutopostKey } from "../../../../server/autopostSongs";
import { planDay } from "../../../../server/autopostPlan";

/** The box (AUTOPOST_KEY): the approved plan's videos of a day, ?day=2026-12-02 (India); [] without an approved plan */
export const GET = route(async (req) => { requireAutopostKey(req); if (!(await getAutopostSettings()).on) return { items: [] }; const u = new URL(req.url); return { items: await planDay((u.searchParams.get("brand") || "shubix").toLowerCase(), String(u.searchParams.get("day")).slice(0, 10)) }; });
