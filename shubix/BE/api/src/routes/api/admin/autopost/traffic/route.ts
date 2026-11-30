import { requireAdmin } from "../../../../../server/core/admin";
import { route } from "../../../../../server/core/http";
import { sourceReport } from "../../../../../server/autopostTraffic";

/** Admin → Autopost → Results: per marketing link, visits, sign-ups, paying people and ₹ (?days=30). */
export const GET = route(async (req) => { await requireAdmin(req); const d = Number(new URL(req.url).searchParams.get("days")) || 30; return sourceReport(Math.min(365, Math.max(1, d))); });
