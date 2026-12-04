import { noteMe, noteSignedIn, skipSignedOut, viaBoot } from "@/lib/boot";
import { safeMessage } from "@shubix/utils";
import type { Features } from "@shubix/core/lib/features-list";
import type { Access } from "@shubix/core/lib/access";
/** the sign-in rules, and whether the server can sign in with Google */
export type AccessRules = Access & { googleReady: boolean };
import { clickBusy, tracked } from "./activity";

/** Admin → Messages: a message to a group, in their bell and (email) by email */
/** A Reel's review in Admin → Reviews (server/reviews.ts). */
export interface AdminReview { id: string; reelId: string; name: string; email: string | null; rating: number; comment: string; improvement: string; status: "pending" | "approved" | "hidden"; at: string }
export type Audience = "all" | "paying" | "free" | "affiliates";
export interface BroadcastInput { title: string; body: string; link: string; button: string; audience: Audience; email: boolean }
export interface Broadcast extends BroadcastInput { id: string; people: number; emailed: number; emailFailed: number; at: string }
/** one message in a person's bell */
export interface Notice { id: string; title: string; body: string; link: string; button: string; at: string; unread: boolean }

/** Admin → Settings → Administrators: owner = set on the server (ADMIN_EMAILS), not removable here */
export interface AdminList { admins: { email: string; owner: boolean }[] }

/** Administration: how the Fast Studio AI director did in the last days (server/studio/brain.ts report) */
export interface AiDirectorReport {
  days: number; plans: number; paces: number; mixes: number; failed: number; cuts: number; creators: number; avgSeconds: number | null;
  choices: { transitions: number; effects: number; keys: number };
  changed: { transitions: number; effects: number; speeds: number };
  changeRate: { transitions: number | null; effects: number | null };
}
import type {
  AdminOverview,
  AdminUserDetail,
  AdminUserRow,
  ApiErrorBody,
  Health,
  Media,
  Brand,
  LearnedTrend,
  StyleSuggestion,
  LearningLog,
  AiModels,
  ModelTestResult,
  AiConfig,
  AiConfigInput,
  AiProviderId,
  AiProviderModels,
  AiTestResult,
  AiUsage,
  Song,
  BrandInput,
  SystemVoices,
  VoiceProfile,
  VoiceProfileInput,
  CheckoutOrder,
  Credits,
  Pricing,
  SiteInfo,
} from "@/types/api";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * The API address. It is configured as http://localhost:8000, which is right on the computer running the app but
 * wrong from a phone (there, "localhost" is the phone itself). When the page was opened through the computer's
 * network address, use that same address for the API.
 */
export function resolveApiUrl(configured: string, pageHostname?: string): string {
  const base = configured.replace(/\/$/, "");
  if (!pageHostname || LOCAL_HOSTS.has(pageHostname)) return base;
  try {
    const u = new URL(base);
    if (!LOCAL_HOSTS.has(u.hostname)) return base; // an explicitly configured remote API is respected
    u.hostname = pageHostname;
    return u.toString().replace(/\/$/, "");
  } catch {
    return base;
  }
}

// The API is this same Next.js server ("" = same origin; it passes paths not moved yet on to Python, next.config.ts).
// NEXT_PUBLIC_API_URL still points the app at another API when set.
export const API_URL = resolveApiUrl(
  process.env.NEXT_PUBLIC_API_URL ?? "",
  typeof window === "undefined" ? undefined : window.location.hostname,
);

/** Error thrown for every failed API call; carries the backend's structured error. */
export class ApiError extends Error {
  code: string;
  details?: unknown;
  status: number;
  constructor(status: number, body: ApiErrorBody) {
    super(body.message);
    this.name = "ApiError";
    this.status = status;
    this.code = body.code;
    this.details = body.details;
  }
}

export function assetUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  return path.startsWith("http") ? path : `${API_URL}${path}`;
}

async function parseError(res: Response): Promise<ApiError> {
  try {
    const data = await res.json();
    if (data?.error?.message) return new ApiError(res.status, data.error);
  } catch {
    /* fall through */
  }
  // not our server's answer: the hosting in front of it could not reach it (asleep, restarting or down)
  if (res.status >= 500) return new ApiError(res.status, { code: "SERVER_DOWN", message: TECH_ISSUE });
  return new ApiError(res.status, { code: "HTTP_ERROR", message: `Request failed (${res.status}).` });
}

/** What people read when the server cannot be reached or does not answer: not a technical message. */
export const TECH_ISSUE = "Technical issue: our team is looking into it. Please try again in a moment.";

/** No request may hang forever: without an answer in time it fails with a clear message (the server may be down). */
const DEFAULT_TIMEOUT_MS = 45_000;

/** Every call is tried 3 times by itself when the server could not answer (no connection, a timeout, 5xx), 1 s then 2 s
 * apart; after the third the Retry / Close popup (askRetry). A "no" from the server is never sent again. */
const TRIES = 3;
const RETRYABLE = new Set(["SERVER_TIMEOUT", "NETWORK_ERROR", "SERVER_DOWN"]);
// (an action that timed out is not sent again: it may have run on the server; one that never got there, or a 5xx, is)
async function thrice<T>(once: () => Promise<T>, signal?: AbortSignal | null, action = false): Promise<T> {
  for (let n = 1; ; n++) {
    try { return await once(); }
    catch (e) { if (!(e instanceof ApiError) || !RETRYABLE.has(e.code) || (action && e.code === "SERVER_TIMEOUT") || signal?.aborted || n >= TRIES) throw e; await new Promise((ok) => setTimeout(ok, 1000 * n)); }
  }
}

export async function patiently<T>(send: (timeoutMs: number) => Promise<T>): Promise<T> {
  return thrice(() => send(DEFAULT_TIMEOUT_MS));   // (3 tries, as every call: no minute of waiting any more)
}

async function request<T>(path: string, init?: RequestInit, timeoutMs: number = DEFAULT_TIMEOUT_MS): Promise<T> {
  const method = (init?.method ?? "GET").toUpperCase();
  for (;;) {
    try { return await (method === "GET" ? clickBusy : tracked)(thrice(() => send<T>(path, init, timeoutMs), init?.signal, method !== "GET")); } // actions light up the activity bar
    catch (e) { if (!(await askRetry(e, init))) throw e; }   // the server could not be reached: Retry asks again, Close gives the error
  }
}
/* Shubix's server could not be reached or failed (no answer, a timeout, 5xx), after the usual retries: a popup in the app's
 * style says so in plain words, with Retry and Close, so the person stays on the page and can go on. One popup at a time:
 * calls failing together share its answer. A "no" from the server (a wrong password, no credits...) is not this: the page
 * shows it where it belongs. */
const SERVER_TROUBLE = new Set(["NETWORK_ERROR", "SERVER_DOWN", "SERVER_TIMEOUT"]);
let asking: Promise<boolean> | null = null;
async function askRetry(e: unknown, init?: RequestInit): Promise<boolean> {
  if (!(e instanceof ApiError) || !SERVER_TROUBLE.has(e.code) || init?.signal?.aborted || typeof document === "undefined") return false;
  asking ??= import("@/components/molecules/ConfirmDialog").then(({ confirmAction }) => confirmAction({
    title: "Shubix is not answering right now",
    body: "Our team is working on it. Check your internet, then press Retry. Nothing you made here is lost.",
    ok: "Retry", cancel: "Close" })).finally(() => { asking = null; });
  return asking;
}

async function send<T>(path: string, init: RequestInit | undefined, timeoutMs: number): Promise<T> {
  if (await skipSignedOut(path, init?.method)) throw new ApiError(401, { code: "AUTH_REQUIRED", message: "Please sign in." });
  let res: Response;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: init?.signal ?? ctrl.signal,
      credentials: "include", // the session cookie (accounts on)
      headers: { ...(init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...init?.headers },
    });
  } catch {
    clearTimeout(timer);
    if (ctrl.signal.aborted) {
      throw new ApiError(0, {
        code: "SERVER_TIMEOUT",
        message: TECH_ISSUE,
      });
    }
    throw new ApiError(0, {
      code: "NETWORK_ERROR",
      message: TECH_ISSUE,
    });
  }
  clearTimeout(timer);
  if (!res.ok) {
    const err = await parseError(res);
    // out of credits: the app shows "Top up or choose a plan" wherever it happened
    if (err.code === "INSUFFICIENT_CREDITS" && typeof window !== "undefined") window.dispatchEvent(new CustomEvent("credits:needed", { detail: err.message }));
    throw err;
  }
  if (path.startsWith("/api/auth/") && (init?.method ?? "GET").toUpperCase() !== "GET") noteSignedIn();
  if (res.status === 204) return undefined as T;
  const data = (await res.json()) as T;
  if (path === "/api/auth/me") noteMe(data);
  return data;
}

/** Multipart upload with progress (fetch has no upload progress events). */
function upload<T>(path: string, form: FormData, onProgress?: (fraction: number) => void): Promise<T> {
  return tracked(new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_URL}${path}`);
    xhr.withCredentials = true; // the session cookie (accounts on)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    xhr.onerror = () =>
      reject(new ApiError(0, { code: "NETWORK_ERROR", message: TECH_ISSUE }));
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON */
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(body as T);
      const err = (body as { error?: ApiErrorBody } | null)?.error;
      reject(new ApiError(xhr.status, err ?? { code: "HTTP_ERROR", message: `Upload failed (${xhr.status}).` }));
    };
    xhr.send(form);
  }));
}

export interface UploadResult {
  uploaded: Media[];
  failed: { name: string; error: ApiErrorBody }[];
}

/** Ads (Admin → Settings → Ads): on or off, the pages with an ad spot, and the Google AdSense ids. */
export type AdPlace = "home" | "homeEnd" | "reels" | "rewards" | "account";
/** AdSense (client, slot) is the website; admob holds the phone app banner ad units */
export type AdsConfig = { enabled: boolean; client: string; slot: string; places: Record<AdPlace, boolean>; admob: { android: string; ios: string; interstitial: string; rewarded: string; rewardCredits: number; rewardDaily: number } };
/** A song of Shubix's library (Admin → Songs; BE/api/src/server/songs.ts) */
/** Get songs: a place the studio sends people for a song (Admin → Songs → Song sites) */
export type SongSite = { id: string; name: string; note: string; url: string; free: boolean; on: boolean; order: number };
export type SongSiteInput = { name: string; note: string; url: string; free: boolean; on?: boolean; order?: number };
export type LibrarySong = { id: string; name: string; artist: string; licence: string; source: string; moods: string[]; bpm: number | null; dur: number; on: boolean; url: string };

/** a marketing song (Admin → Autopost → Songs): only for Shubix's own videos, never offered to people */
export type AutopostSong = { id: string; name: string; royaltyFree: boolean; source: string; licence: string; credit: string; moods: string[]; bpm: number | null; dur: number; fromVideo: boolean; on: boolean; uses: number; createdAt: string; url: string };
/** a free song found on Openverse (CC0 / CC BY), not added yet or already */
export type FreeSong = { id: string; title: string; creator: string; licence: string; credit: string; dur: number; preview: string; source: string; added: boolean };
/** the brand's own raw clip for the marketing videos */
/** a motion style learnt from one of the owner's trend videos (Admin → Autopost → Motion styles) */
export type MotionStyle = { id: string; name: string; on: boolean; at: number; seconds: number; frames: number; thumb: string; style: { summary: string; parts: string; motion: string; text: string; rules: string[]; palette: { bg: string[]; accent: string; soft: string; text: string }; decor: string[]; examples: { about: string }[] } };
export type AutopostClip = { id: string; name: string; topic: string; dur: number; width: number; height: number; on: boolean; uses: number; lastUsed: string | null; createdAt: string; url: string };
/** a marketing video (shubix/Marketing/autopost): planned, made (waiting), approved, posted, skipped, missed, failed */
export interface AutopostRunStatus { known: boolean; busy: boolean; what?: string; startedAt?: number; stage?: string; expectMin?: number; last?: { what: string; startedAt: number; endedAt: number; ok: boolean } }
/** Admin → Autopost → AI & limits (BE autopostAiSettings.ts) */
export interface AutopostAi {
  wordsModel: string; reviewModel: string; trendsModel: string; effort: "minimal" | "low" | "medium" | "high";
  scriptTries: number; passScore: number; maxAiRupees: number; maxVoiceLetters: number; maxPictures: number;
  prices: { model: string; input: number; output: number }[]; rupeesPerDollar: number;
  voiceModel: string; voices: { name: string; about: string; gender: "male" | "female"; on: boolean }[]; maleVoice: string; femaleVoice: string;
}
export interface AutopostSettings { runner: "github" | "cloudflare"; times: string[]; live: boolean; /** Autopost On (false: nothing made or posted) */ on: boolean; updatedAt: number | null }
export type AutopostJob = { jobId: string; status: string; postAt: number; plan?: Record<string, string | number | boolean>; remakeNote?: string; remakes?: { title?: string; comment?: string; at: number }[]; title?: string; caption?: string; hook?: string; videoUrl?: string; noMusicUrl?: string; say?: string; seconds?: number; error?: string; retryNow?: number;
  /** posted on every platform: its files were taken off the storage */
  videoGone?: boolean;
  noYoutube?: boolean; song?: { name: string; royaltyFree: boolean; credit: string }; posts: { platform: string; remoteId?: string; error?: string; at: number; day?: { views?: number; likes?: number }; score?: number }[] };
/** Admin → Autopost → Month plan: the AI's plan for a month (a draft until approved) */
export type AutopostPlanItem = { id: string; day: string; time: string; kind: string; lang: string; idea: string; hook: string; topic: string; seconds: number; why: string; change?: string; edited?: boolean; script?: string };
export type AutopostPlan = { month: string; status: "draft" | "approved"; summary: string; items: AutopostPlanItem[]; createdAt: number; approvedAt: number | null };
type TrendLang = { hooks: { screen: string; say: string }[]; captions: string[]; tips: string[][] };
/** one day's trend report (Admin → Autopost → Trends), researched by the AI each morning */
export type TrendDay = { day: string; model: string; createdAt: string; sources: { title: string; url: string }[]; report: {
  summary: string; whyTop: string[]; formats: { name: string; why: string; example: string }[]; hookPatterns: { pattern: string; example: string }[]; textStyle: string;
  audio: string[]; length: string; bestTimesIST: string[]; topics: string[]; hashtags: string[]; avoid: string[]; ourLessons: string[]; words: Record<"hinglish" | "marathi" | "english", TrendLang> } };
export type ShowcaseItem = { id: string; handle: string; note: string; dur: number; status: "new" | "approved" | "rejected"; jobId: string | null; createdAt: string; url: string };
export type AutopostTraffic = { visits: number; signups: number; paying: number; rupees: number };
export type AutopostSongChange = { on?: boolean; royaltyFree?: boolean; name?: string; moods?: string[] };

/** Explore (BE/api server/explore.ts): Reels shared with their yes and approved, the challenge, your week, trending songs */
export interface Explore {
  feed: { id: string; handle: string; note: string; dur: number; likes: number; liked: boolean; url: string; at: string }[];
  challenge: { title: string; text: string; endsAt: string | null; song: string; joined: number } | null;
  week: { days: boolean[]; streak: number } | null;
  songs: { id: string; name: string; artist: string; bpm: number | null; uses: number }[];
}

export const api = {
  health: () => request<Health>("/api/health"),
  me: () => viaBoot("me", () => request<{ authEnabled: boolean; user: { id: string; email: string; emailVerified?: boolean; iosApp?: boolean; codeWait?: number } | null; pending?: { email: string; codeWait: number } }>("/api/auth/me")),
  login: (email: string, password: string) => patiently((ms) =>
    request<{ user: { id: string; email: string; emailVerified?: boolean }; adminCode?: boolean }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) }, ms)),
  register: (email: string, password: string, ref?: string) => patiently((ms) =>
    request<{ user: { id: string; email: string; emailVerified?: boolean } }>("/api/auth/register", { method: "POST", body: JSON.stringify({ email, password, ...(ref ? { ref } : {}) }) }, ms)),
  logout: () => request<{ ok: boolean }>("/api/auth/logout", { method: "POST" }),
  verifyCode: (code: string) => patiently((ms) => request<{ ok: boolean; email: string }>("/api/auth/verify", { method: "POST", body: JSON.stringify({ code }) }, ms)),
  resetWithCode: (email: string, code: string, password: string) =>
    request<{ user: { id: string; email: string } }>("/api/auth/reset", { method: "POST", body: JSON.stringify({ email, code, password }) }),
  verifyEmail: (token: string) => request<{ ok: boolean; email: string }>("/api/auth/verify", { method: "POST", body: JSON.stringify({ token }) }),
  resendVerify: () => request<{ ok: boolean; sent?: boolean; verified?: boolean; wait?: number }>("/api/auth/verify/resend", { method: "POST" }),
  forgotPassword: (email: string) => request<{ ok: boolean; wait?: number }>("/api/auth/forgot", { method: "POST", body: JSON.stringify({ email }) }),
  resetPassword: (token: string, password: string) =>
    request<{ user: { id: string; email: string } }>("/api/auth/reset", { method: "POST", body: JSON.stringify({ token, password }) }),
  changePassword: (currentPassword: string, newPassword: string) =>
    request<{ ok: boolean }>("/api/auth/password", { method: "POST", body: JSON.stringify({ currentPassword, newPassword }) }),
  logoutEverywhere: () => request<{ ok: boolean }>("/api/auth/logout-everywhere", { method: "POST" }),
  deleteAccount: (password: string, confirm: string) =>
    request<{ ok: boolean }>("/api/auth/delete-account", { method: "POST", body: JSON.stringify({ password, confirm }) }),
  site: () => viaBoot("site", () => request<SiteInfo>("/api/site")),
  /** Is this person the administrator? (required: accounts are on, so only admin accounts are; otp: their daily code is due) */
  adminSession: () => viaBoot("admin", () => request<{ admin: boolean; required: boolean; otp?: boolean }>("/api/admin/session")),
  /** the administrator's daily code (an admin account signed in: the admin pages open after it, for a day) */
  adminCode: () => request<{ ok: boolean; wait: number; email: string }>("/api/admin/code", { method: "POST" }),
  adminVerify: (code: string) => request<{ ok: boolean; until: string }>("/api/admin/code/verify", { method: "POST", body: JSON.stringify({ code }) }),
  plans: () => viaBoot("plans", () => request<Pricing>("/api/plans")),
  credits: () => viaBoot("credits", () => request<Credits>("/api/credits")),
  createOrder: (item: string, coupon?: string, phone?: string) => request<CheckoutOrder>("/api/billing/order", { method: "POST", body: JSON.stringify({ item, ...(coupon ? { coupon } : {}), ...(phone ? { phone } : {}) }) }),
  quote: (item: string, coupon?: string) => request<import("@/lib/marketing").Quote>("/api/billing/quote", { method: "POST", body: JSON.stringify({ item, ...(coupon ? { coupon } : {}) }) }),
  offer: () => viaBoot("offer", () => request<{ offer: import("@/lib/marketing").Offer | null }>("/api/offer")),
  // Invite & earn
  myMarketing: () => request<import("@/lib/marketing").MyMarketing>("/api/marketing"),
  setUsername: (username: string) => request<{ username: string }>("/api/marketing/username", { method: "POST", body: JSON.stringify({ username }) }),
  sendCredits: (to: string, amount: number, note?: string) => request<{ ok: boolean; sent: number; to: string; balance: number }>("/api/marketing/send", { method: "POST", body: JSON.stringify({ to, amount, note }) }),
  payments: () => request<{ id: string; label: string; amount: number; status: string; createdAt: string; paidAt: string | null; receiptNo: string | null; paymentId: string | null }[]>("/api/billing/payments"),
  // support: the Contact page, the Help chat, Admin → Support
  contact: (d: { email: string; name?: string; topic: string; message: string; page?: string; website?: string }) =>
    request<{ ok: boolean; ticket: string }>("/api/contact", { method: "POST", body: JSON.stringify(d) }),
  helpOn: () => viaBoot("help", () => request<{ on: boolean }>("/api/help")),
  help: (messages: { role: "user" | "assistant"; content: string }[], page = "") =>
    // quiet (no bar over the chat): the chat shows its own typing dots
    send<{ answer: string; needsHuman: boolean; suggestions: string[] }>("/api/help", { method: "POST", body: JSON.stringify({ messages, page }) }, 60_000),
  adminSupport: (status: "open" | "done" | "all") => request<{
    settings: { chat: boolean; autoReply: boolean }; open: number;
    messages: { id: string; email: string; name: string; topic: string; message: string; page: string; status: string; at: string; account: { email: string; username: string | null; plan: string } | null }[];
    questions: { q: string; needsHuman: boolean; at: string; signedIn: boolean }[];
  }>(`/api/admin/support?status=${status}`),
  setSupport: (d: { chat?: boolean; autoReply?: boolean }) => request<{ chat: boolean; autoReply: boolean }>("/api/admin/support", { method: "PUT", body: JSON.stringify(d) }),
  setSupportStatus: (id: string, status: "open" | "done") => request<{ ok: boolean }>("/api/admin/support", { method: "POST", body: JSON.stringify({ id, status }) }),
  myAffiliate: () => request<{ affiliate: import("@/lib/marketing").AffiliateDetail | null }>("/api/marketing/affiliate/dashboard"),
  affiliate: (id: string) => request<import("@/lib/marketing").AffiliateDetail>(`/api/admin/affiliates/${encodeURIComponent(id)}`),
  setPayout: (d: import("@/lib/marketing").PayoutInput) => request<{ ok: boolean }>("/api/marketing/affiliate/payout", { method: "PUT", body: JSON.stringify(d) }),
  applyAffiliate: () => request<{ ok: boolean }>("/api/marketing/affiliate", { method: "POST" }),
  // the partner dashboard (/affiliate): signed in to Shubix, or by an emailed code (a partner-only session)
  partnerMe: () => request<import("@/lib/marketing").PartnerMe>("/api/partner/me"),
  partnerCode: (email: string) => request<{ ok: boolean; wait: number }>("/api/partner/code", { method: "POST", body: JSON.stringify({ email }) }),
  partnerVerify: (email: string, code: string) => request<{ ok: boolean }>("/api/partner/verify", { method: "POST", body: JSON.stringify({ email, code }) }),
  partnerApply: (note: string) => request<{ ok: boolean }>("/api/partner/apply", { method: "POST", body: JSON.stringify({ note }) }),
  partnerPayout: (d: import("@/lib/marketing").PayoutInput) => request<{ ok: boolean }>("/api/partner/payout", { method: "PUT", body: JSON.stringify(d) }),
  partnerLogout: () => request<{ ok: boolean }>("/api/partner/logout", { method: "POST" }),
  // Admin → Marketing
  adminMarketing: () => request<{ settings: import("@/lib/marketing").MarketingSettings; report: import("@/lib/marketing").MarketingReport }>("/api/admin/marketing"),
  setMarketing: (s: import("@/lib/marketing").MarketingSettings) => request<{ settings: import("@/lib/marketing").MarketingSettings }>("/api/admin/marketing", { method: "PUT", body: JSON.stringify(s) }),
  coupons: () => request<{ coupons: import("@/lib/marketing").Coupon[] }>("/api/admin/coupons"),
  saveCoupon: (c: Omit<import("@/lib/marketing").Coupon, "uses" | "live">) => request<{ ok: boolean; code: string }>("/api/admin/coupons", { method: "PUT", body: JSON.stringify(c) }),
  deleteCoupon: (code: string) => request<{ ok: boolean }>(`/api/admin/coupons?code=${encodeURIComponent(code)}`, { method: "DELETE" }),
  offers: () => request<{ offers: import("@/lib/marketing").AdminOffer[] }>("/api/admin/offers"),
  saveOffer: (o: Partial<import("@/lib/marketing").AdminOffer>) => request<{ ok: boolean; id: string }>("/api/admin/offers", { method: "PUT", body: JSON.stringify(o) }),
  deleteOffer: (id: string) => request<{ ok: boolean }>(`/api/admin/offers?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
  admins: () => request<AdminList>("/api/admin/admins"),
  addAdmin: (email: string) => request<AdminList>("/api/admin/admins", { method: "POST", body: JSON.stringify({ email }) }),
  removeAdmin: (email: string) => request<AdminList>("/api/admin/admins", { method: "DELETE", body: JSON.stringify({ email }) }),
  affiliates: () => request<{ affiliates: import("@/lib/marketing").Affiliate[] }>("/api/admin/affiliates"),
  updateAffiliate: (d: { id: string; status?: string; percent?: number; months?: number; validUntil?: string | null }) => request<{ ok: boolean }>("/api/admin/affiliates", { method: "PUT", body: JSON.stringify(d) }),
  payAffiliate: (id: string, note: string) => request<{ ok: boolean; total: number }>("/api/admin/affiliates", { method: "POST", body: JSON.stringify({ id, note }) }),
  verifyPayment: (orderId: string) =>
    request<Credits>("/api/billing/verify", { method: "POST", body: JSON.stringify({ orderId }) }),
  templates: () => request<{ templates: import("@shubix/core/lib/studio-templates").StudioTemplate[] }>("/api/templates"),
  adminTemplates: () => request<{ templates: import("@shubix/core/lib/studio-templates").StudioTemplate[]; saved: boolean; updatedAt?: string }>("/api/templates?all=1"),
  setTemplates: (templates: import("@shubix/core/lib/studio-templates").StudioTemplate[]) => request<{ templates: import("@shubix/core/lib/studio-templates").StudioTemplate[]; saved: boolean; updatedAt?: string }>("/api/templates", { method: "PUT", body: JSON.stringify({ templates }) }),
  resetTemplates: () => request<{ templates: import("@shubix/core/lib/studio-templates").StudioTemplate[]; saved: boolean }>("/api/templates", { method: "DELETE" }),
  reelsKeep: () => request<{ days: Record<string, number>; limits: Record<string, number> }>("/api/admin/reels-keep"),
  setReelsKeep: (days: Record<string, number>) => request<{ days: Record<string, number>; limits: Record<string, number> }>("/api/admin/reels-keep", { method: "PUT", body: JSON.stringify(days) }),
  planLocks: () => viaBoot("planLocks", () => request<import("@shubix/core/lib/plan-locks").PlanLocks>("/api/plan-locks")),
  setPlanLocks: (body: import("@shubix/core/lib/plan-locks").LockOverrides) => request<import("@shubix/core/lib/plan-locks").PlanLocks>("/api/plan-locks", { method: "PUT", body: JSON.stringify(body) }),
  adminErrors: () => request<{ errors: { id: string; kind: string; message: string; where: string; count: number; firstAt: string; lastAt: string; path: string; ua: string; stack: string }[] }>("/api/admin/errors"),
  clearAdminError: (id: string) => request<{ ok: boolean }>("/api/admin/errors", { method: "DELETE", body: JSON.stringify({ id }) }),
  // one Reel's log (Admin → Logs, server/reelLogs.ts)
  adminReelLogs: (q = "") => request<{ reels: { reelId: string; first: string; last: string; lines: number; errors: number; warns: number; user: string | null; ua: string | null }[] }>(`/api/admin/reel-logs${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  adminReelLog: (reelId: string) => request<{ lines: { id: string; at: string; source: "browser" | "server"; step: string; msg: string; level: "info" | "warn" | "error"; ms: number | null; data: unknown; ua: string | null }[] }>(`/api/admin/reel-logs?reel=${encodeURIComponent(reelId)}`),
  deleteAdminReelLog: (reelId: string) => request<{ ok: boolean }>("/api/admin/reel-logs", { method: "DELETE", body: JSON.stringify({ reelId }) }),
  // reviews after an export (server/reviews.ts): sent by ReviewPrompt, approved ones on Home, all in Admin → Reviews
  sendReview: (d: { reelId: string; rating: number; comment: string; improvement: string }) => request<{ ok: boolean }>("/api/reviews", { method: "POST", body: JSON.stringify(d) }),
  publicReviews: () => request<{ reviews: { id: string; name: string; rating: number; comment: string }[] }>("/api/public/reviews"),
  adminReviews: (status?: AdminReview["status"]) => request<{ reviews: AdminReview[]; counts: Partial<Record<AdminReview["status"], number>> }>(`/api/admin/reviews${status ? `?status=${status}` : ""}`),
  setAdminReview: (id: string, status: AdminReview["status"]) => request<{ ok: boolean }>("/api/admin/reviews", { method: "PATCH", body: JSON.stringify({ id, status }) }),
  deleteAdminReview: (id: string) => request<{ ok: boolean }>(`/api/admin/reviews?id=${encodeURIComponent(id)}`, { method: "DELETE" }),
  setPricing: (body: { plans: { id: string; name?: string; monthly: number; credits: number; freeChats?: number; highlight?: boolean; ai?: boolean; ads?: boolean; hidden?: boolean; features?: string[] }[]; topUps: { id: string; credits: number; price: number }[]; costs: Record<string, number> }) =>
    request<Pricing>("/api/admin/pricing", { method: "PUT", body: JSON.stringify(body) }),
  /** The administrator's texts (Admin → CMS; lib/texts.ts has the defaults). */
  texts: () => viaBoot("texts", () => request<import("@shubix/core/lib/texts").Texts>("/api/texts")),
  setTexts: (patch: Record<string, string | null>) => request<import("@shubix/core/lib/texts").Texts>("/api/admin/texts", { method: "PUT", body: JSON.stringify(patch) }),
  /** Admin → Settings → Business details (empty fields: the server's environment). */
  setSite: (patch: Partial<SiteInfo>) => request<SiteInfo>("/api/admin/site", { method: "PUT", body: JSON.stringify(patch) }),
  /** The administrator's lists (Admin → CMS; lib/collections.ts has the first items). */
  content: () => viaBoot("content", () => request<import("@shubix/core/lib/collections").Content>("/api/content")),
  setContent: (patch: Record<string, import("@shubix/core/lib/collections").ListItem[] | null>) => request<import("@shubix/core/lib/collections").Content>("/api/admin/content", { method: "PUT", body: JSON.stringify(patch) }),
  /** Which parts of the app are on (Administration → Features). */
  features: () => viaBoot("features", () => request<Features>("/api/features")),
  /** Who may open which page before signing in, and when the studio asks for an account (Administration → Settings). */
  access: () => viaBoot("access", () => request<AccessRules>("/api/access")),
  setAccess: (patch: Partial<Access>) => request<AccessRules>("/api/admin/access", { method: "PUT", body: JSON.stringify(patch) }),
  aiDirectorReport: () => request<AiDirectorReport>("/api/admin/ai-director"),
  setFeatures: (patch: Partial<Features>) => request<Features>("/api/admin/features", { method: "PUT", body: JSON.stringify(patch) }),
  adminOverview: () => request<AdminOverview>("/api/admin/overview"),
  adminUsers: () => request<AdminUserRow[]>("/api/admin/users"),
  adminUser: (id: string) => request<AdminUserDetail>(`/api/admin/users/${id}`),
  // Admin → Messages, and the bell's messages
  broadcasts: () => request<{ broadcasts: Broadcast[] }>("/api/admin/broadcasts"),
  /** Admin → Songs: Shubix's song library (every song, turned off too), a new one with its details, on / off, delete */
  adminSongs: () => request<{ songs: LibrarySong[] }>("/api/admin/songs"),
  addSong: (file: File, d: { name: string; artist: string; licence: string; source: string; moods: string; bpm: string }, onProgress?: (f: number) => void) => {
    const form = new FormData(); form.append("file", file); for (const [k, v] of Object.entries(d)) form.append(k, v);
    return upload<LibrarySong>("/api/admin/songs", form, onProgress);
  },
  setSong: (id: string, on: boolean) => request<LibrarySong>(`/api/admin/songs/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ on }) }),
  deleteSong: (id: string) => request<{ ok: boolean }>(`/api/admin/songs/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** Admin → Autopost → Songs: marketing-only songs; a video gives its sound (BE/api server/autopostSongs.ts) */
  autopostSongs: () => request<{ songs: AutopostSong[] }>("/api/admin/autopost/songs"),
  addAutopostSong: (file: File, d: { name: string; royaltyFree: string; source: string; moods: string; bpm: string }, onProgress?: (f: number) => void) => {
    const form = new FormData(); form.append("file", file); for (const [k, v] of Object.entries(d)) form.append(k, v);
    return upload<AutopostSong>("/api/admin/autopost/songs", form, onProgress);
  },
  changeAutopostSong: (id: string, c: AutopostSongChange) => request<AutopostSong>(`/api/admin/autopost/songs/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(c) }),
  deleteAutopostSong: (id: string) => request<{ ok: boolean }>(`/api/admin/autopost/songs/${encodeURIComponent(id)}`, { method: "DELETE" }),
  freeSongs: (q: string, mood: string) => request<{ songs: FreeSong[] }>(`/api/admin/autopost/free-songs?${new URLSearchParams({ q, mood })}`),
  addFreeSongs: (b: { ids?: string[]; auto?: number; mood: string; q?: string }) => request<{ added: AutopostSong[]; failed: number }>("/api/admin/autopost/free-songs", { method: "POST", body: JSON.stringify(b) }, 300_000),
  autopostClips: () => request<{ clips: AutopostClip[] }>("/api/admin/autopost/clips"),
  addAutopostClips: (files: File[], topic: string, onProgress?: (f: number) => void) => {
    const form = new FormData(); for (const f of files) form.append("file", f); form.append("topic", topic);
    return upload<{ added: AutopostClip[]; failed: string[] }>("/api/admin/autopost/clips", form, onProgress);
  },
  changeAutopostClip: (id: string, c: { on?: boolean; topic?: string; name?: string }) => request<AutopostClip>(`/api/admin/autopost/clips/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(c) }),
  deleteAutopostClip: (id: string) => request<{ ok: boolean }>(`/api/admin/autopost/clips/${encodeURIComponent(id)}`, { method: "DELETE" }),
  /** per marketing link (?src=): visits, sign-ups, paying people, ₹ */
  autopostTraffic: (days = 30) => request<{ days: number; total: AutopostTraffic; sources: (AutopostTraffic & { src: string })[] }>(`/api/admin/autopost/traffic?days=${days}`),
  /** Admin → Autopost → From people: Reels people shared to be featured; approve (queued) or reject */
  explore: () => request<Explore>("/api/explore"),
  exploreLike: (id: string) => request<{ liked: boolean; likes: number }>(`/api/explore/${encodeURIComponent(id)}/like`, { method: "POST" }),
  showcase: () => request<{ items: ShowcaseItem[] }>("/api/admin/autopost/showcase"),
  motionStyles: () => request<{ styles: MotionStyle[] }>("/api/admin/autopost/motion-styles"),
  learnMotionStyle: (v: { name: string; frames: string[]; times: number[]; seconds: number }) => request<MotionStyle>("/api/admin/autopost/motion-styles", { method: "POST", body: JSON.stringify(v) }, 300_000),
  changeMotionStyle: (v: { id: string; on?: boolean; name?: string }) => request<{ ok: boolean }>("/api/admin/autopost/motion-styles", { method: "PATCH", body: JSON.stringify(v) }),
  deleteMotionStyle: (id: string) => request<{ ok: boolean }>("/api/admin/autopost/motion-styles", { method: "DELETE", body: JSON.stringify({ id }) }),
  trends: (days = 60) => request<{ days: TrendDay[] }>(`/api/admin/autopost/trends?days=${days}`),
  researchTrends: () => request<TrendDay>("/api/admin/autopost/trends", { method: "POST", body: JSON.stringify({ force: true }) }, 330_000),
  decideShowcase: (id: string, action: "approve" | "reject") => request<{ ok: boolean; jobId?: string }>(`/api/admin/autopost/showcase/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify({ action }) }, 300_000),
  autopostJobs: () => request<{ jobs: AutopostJob[] }>("/api/admin/autopost/jobs"),
  /** Admin → Autopost: where it runs, GitHub Actions or Cloudflare (both are scheduled; only this one makes and posts),
   * and the posting times (India time, "13:00") */
  autopostSettings: () => request<AutopostSettings>("/api/admin/autopost/runner"),
  autopostAi: () => request<AutopostAi>("/api/admin/autopost/ai"),
  setAutopostAi: (v: Partial<AutopostAi>) => request<AutopostAi>("/api/admin/autopost/ai", { method: "PUT", body: JSON.stringify(v) }),
  /** Admin → Autopost → Make a video now / Post now: the scheduled run started at once, where Autopost runs */
  /** Admin → Autopost → Run now: what is running on Cloudflare now, its stage, and how the last run ended */
  autopostRunStatus: () => request<AutopostRunStatus>("/api/admin/autopost/run"),
  runAutopostNow: (what: "make" | "publish") => request<{ started: boolean; on: AutopostSettings["runner"]; open?: string; message: string }>("/api/admin/autopost/run", { method: "POST", body: JSON.stringify({ what }) }, 120_000),
  /** Admin → Autopost → Stop now: the video being made (or the posting run) stopped at once */
  stopAutopost: () => request<{ stopped: boolean; message: string }>("/api/admin/autopost/stop", { method: "POST" }, 90_000),
  setAutopostSettings: (v: { runner?: AutopostSettings["runner"]; times?: string[]; live?: boolean; on?: boolean }) => request<AutopostSettings>("/api/admin/autopost/runner", { method: "PUT", body: JSON.stringify(v) }),
  deleteAutopostJob: (id: string) => request<{ ok: boolean }>(`/api/admin/autopost/jobs/${encodeURIComponent(id)}`, { method: "DELETE" }),
  autopostPlan: (month: string) => request<{ plan: AutopostPlan | null }>(`/api/admin/autopost/plan?month=${encodeURIComponent(month)}`),
  makeAutopostPlan: (v: { month: string; ask?: string }) => request<{ plan: AutopostPlan }>("/api/admin/autopost/plan", { method: "POST", body: JSON.stringify(v) }, 660_000),
  changeAutopostPlanItem: (v: { month: string; id: string; ask?: string; script?: string }) => request<AutopostPlanItem>("/api/admin/autopost/plan/item", { method: "POST", body: JSON.stringify(v) }, 180_000),
  previewAutopostPlanItem: (v: { month: string; id: string }) => request<{ jobId: string; run: { started: boolean; message: string } | null }>("/api/admin/autopost/plan/preview", { method: "POST", body: JSON.stringify(v) }),
  /** Admin → Month plan → Make ideas stronger: the coming days' weak ideas rewritten by the AI */
  improveAutopostPlan: (month: string) => request<{ plan: AutopostPlan; changed: number }>("/api/admin/autopost/plan/improve", { method: "POST", body: JSON.stringify({ month }) }),
  approveAutopostPlan: (month: string) => request<{ plan: AutopostPlan }>("/api/admin/autopost/plan/approve", { method: "POST", body: JSON.stringify({ month }) }),
  autopostLessons: () => request<{ lessons: { id: string; text: string; at: number; jobId?: string }[] }>("/api/admin/autopost/lessons"),
  deleteAutopostLesson: (id: string) => request<{ ok: boolean }>("/api/admin/autopost/lessons", { method: "DELETE", body: JSON.stringify({ id }) }),
  changeAutopostJob: (id: string, c: { action: "approve" | "skip" | "edit" | "postnow" | "remake" | "retry"; caption?: string; title?: string; comment?: string }) => request<AutopostJob & { run?: { started: boolean; message: string } | null }>(`/api/admin/autopost/jobs/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(c) }),
  // Admin → Songs → Song sites: where the studio's Get songs sends people (server/songSites.ts)
  adminSongSites: () => request<{ sites: SongSite[] }>("/api/admin/song-sites"),
  addSongSite: (d: SongSiteInput) => request<SongSite>("/api/admin/song-sites", { method: "POST", body: JSON.stringify(d) }),
  updateSongSite: (id: string, d: Partial<SongSiteInput>) => request<SongSite>(`/api/admin/song-sites/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(d) }),
  deleteSongSite: (id: string) => request<{ ok: boolean }>(`/api/admin/song-sites/${encodeURIComponent(id)}`, { method: "DELETE" }),
  sendBroadcast: (d: BroadcastInput & { dryRun?: boolean }) => request<{ ok: boolean; people: number; emails?: number; emailsOff?: number; emailed?: number; emailFailed?: number; over?: boolean }>("/api/admin/broadcasts", { method: "POST", body: JSON.stringify(d) }),
  deleteBroadcast: (id: string) => request<{ ok: boolean }>("/api/admin/broadcasts", { method: "DELETE", body: JSON.stringify({ id }) }),
  notifications: () => viaBoot("notifications", () => request<{ items: Notice[]; unread: number }>("/api/notifications")),
  readNotifications: () => request<{ ok: boolean }>("/api/notifications", { method: "POST" }),
  /** the account and everything in it (Reels, drafts, credits, affiliate account); its payments stay, unnamed */
  adminDeleteUser: (id: string) => request<{ ok: boolean; email: string }>(`/api/admin/users/${id}`, { method: "DELETE" }),
  ads: () => viaBoot("ads", () => request<AdsConfig>("/api/ads")),
  setAds: (b: Partial<AdsConfig>) => request<AdsConfig>("/api/admin/ads", { method: "PUT", body: JSON.stringify(b) }),
  /** Admin: a plan by hand (Free, or a paid plan for 1 or 12 months with its credits) */
  adminSetPlan: (id: string, plan: string, months: number) => request<unknown>(`/api/admin/users/${id}/plan`, { method: "POST", body: JSON.stringify({ plan, months }) }),
  adminGiveCredits: (id: string, credits: number, note: string) =>
    request<AdminUserDetail>(`/api/admin/users/${id}/credits`, { method: "POST", body: JSON.stringify({ credits, note }) }),
  /** This tab is still open (the admin dashboard's "online now"); quiet: no activity bar, no retries. */
  ping: (visitor: string, path: string, app = false) => send<{ ok: boolean }>("/api/public/ping", { method: "POST", body: JSON.stringify({ visitor, path, app }) }, 10_000),
  aiModels: () => request<AiModels>("/api/ai/models"),
  chooseModel: (model: string | null) => request<AiModels>("/api/ai/model", { method: "PUT", body: JSON.stringify({ model }) }),
  testModel: (model: string) => request<ModelTestResult>("/api/ai/models/test", { method: "POST", body: JSON.stringify({ model }) }),
  aiConfig: () => request<AiConfig>("/api/ai/config"),
  saveAiConfig: (body: AiConfigInput) => request<AiConfig>("/api/ai/config", { method: "PUT", body: JSON.stringify(body) }),
  aiProviderModels: (provider: AiProviderId) => request<AiProviderModels>(`/api/ai/providers/${provider}/models`),
  testAi: (provider?: AiProviderId, vision = false) =>
    request<AiTestResult>("/api/ai/test", { method: "POST", body: JSON.stringify({ provider, vision }) }),
  aiUsage: () => request<AiUsage>("/api/ai/usage"),
  /** The song's audio as a File, so every existing "song file" flow (waveform, upload) works unchanged. */
  songFile: async (song: Song): Promise<File> => {
    const res = await clickBusy(fetch(assetUrl(song.url) as string));
    if (!res.ok) throw await parseError(res);
    const blob = await res.blob();
    const ext = (blob.type.split("/")[1] ?? "mp3").replace("mpeg", "mp3").replace("x-wav", "wav");
    return new File([blob], `${song.name}.${ext}`, { type: blob.type || "audio/mpeg" });
  },
  // --- voices + script ---
  systemVoices: () => request<SystemVoices>("/api/voices/system"),
  voices: () => request<VoiceProfile[]>("/api/voices"),
  createVoice: (v: VoiceProfileInput) => request<VoiceProfile>("/api/voices", { method: "POST", body: JSON.stringify(v) }),
  updateVoice: (id: string, v: VoiceProfileInput) => request<VoiceProfile>(`/api/voices/${id}`, { method: "PATCH", body: JSON.stringify(v) }),
  deleteVoice: (id: string) => request<void>(`/api/voices/${id}`, { method: "DELETE" }),
  previewVoice: async (id: string, text?: string): Promise<Blob> => {
    const res = await tracked(fetch(`${API_URL}/api/voices/${id}/preview`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    })).catch(() => {
      throw new ApiError(0, { code: "NETWORK_ERROR", message: TECH_ISSUE });
    });
    if (!res.ok) throw await parseError(res);
    return res.blob();
  },
  // --- my trends (learned from reference Reels) ---
  references: () => request<LearnedTrend[]>("/api/references"),
  createReference: (name: string, notes: string, files: File[], onProgress?: (f: number) => void) => {
    const form = new FormData();
    form.append("name", name);
    form.append("notes", notes);
    files.forEach((f) => form.append("files", f));
    return upload<LearnedTrend>("/api/references", form, onProgress);
  },
  addReferenceVideos: (id: string, files: File[], onProgress?: (f: number) => void) => {
    const form = new FormData();
    files.forEach((f) => form.append("files", f));
    return upload<LearnedTrend>(`/api/references/${id}/videos`, form, onProgress);
  },
  updateReference: (id: string, patch: { name?: string; notes?: string }) =>
    request<LearnedTrend>(`/api/references/${id}`, { method: "PATCH", body: JSON.stringify(patch) }),
  removeReferenceVideo: (id: string, index: number) => request<LearnedTrend>(`/api/references/${id}/videos/${index}`, { method: "DELETE" }),
  deleteReference: (id: string) => request<void>(`/api/references/${id}`, { method: "DELETE" }),
  // admin: Reels creators copied, waiting to teach the styles
  styleSuggestions: () => request<{ items: StyleSuggestion[]; total: number }>("/api/admin/style-suggestions"),
  useStyleSuggestion: (id: string, category: string) =>
    request<{ id: string }>("/api/admin/style-suggestions", { method: "POST", body: JSON.stringify({ id, category }) }),
  // admin: the learning log of "Teach Shubix from many Reels" (what was learned, what could not be)
  learningLog: () => request<LearningLog>("/api/admin/learning"),
  removeStyleSuggestion: (id: string) => request<{ ok: boolean }>("/api/admin/style-suggestions", { method: "DELETE", body: JSON.stringify({ id }) }),

  // --- brands + templates ---
  brands: () => request<Brand[]>("/api/brands"),
  createBrand: (b: BrandInput) => request<Brand>("/api/brands", { method: "POST", body: JSON.stringify(b) }),
  updateBrand: (id: string, b: BrandInput) => request<Brand>(`/api/brands/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  deleteBrand: (id: string) => request<void>(`/api/brands/${id}`, { method: "DELETE" }),
  uploadLogo: (id: string, file: File) => {
    const form = new FormData();
    form.append("file", file);
    return upload<Brand>(`/api/brands/${id}/logo`, form);
  },
};

/** what people are told: our own messages, never a path, a file name, a code or a system error (safeMessage) */
export function errorMessage(err: unknown): string {
  if (err instanceof Error && /failed to fetch|load failed|networkerror|timed? ?out/i.test(err.message)) return "Could not reach Shubix. Check your connection and try again.";
  return safeMessage(err instanceof Error ? err.message : "");
}
