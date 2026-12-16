import { z } from "zod";
import { requireAdmin } from "../../../../server/core/admin";
import { body } from "../../../../server/core/body";
import { route } from "../../../../server/core/http";
import { setAds } from "../../../../server/ads";

const AdsIn = z.object({ enabled: z.boolean().optional(), client: z.string().max(40).optional(), slot: z.string().max(20).optional(),
  places: z.record(z.string().max(20), z.boolean()).optional(), // (all the AdMob settings the Admin form sends: the full-screen and rewarded units and the credits were dropped here, so they never saved)
  admob: z.object({ android: z.string().max(60).optional(), ios: z.string().max(60).optional(), interstitial: z.string().max(60).optional(), rewarded: z.string().max(60).optional(),
    rewardCredits: z.number().min(0).max(100).optional(), rewardDaily: z.number().min(0).max(100).optional() }).optional() });

/** Admin: ads on or off, the pages that show one, the Google AdSense ids (website) and AdMob ad units (phone app). */
export const PUT = route(async (req) => { await requireAdmin(req); return setAds(await body(req, AdsIn)); });
