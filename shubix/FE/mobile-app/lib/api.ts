import { api, API_URL } from "./session";
import { fetchWithToken, postForFile, tokenStore } from "./device";
import type { StudioTemplate } from "@mobile/core/lib/studio-templates";
import type { Features } from "@mobile/core/lib/features-list";
import type { Content } from "@mobile/core/lib/collections";
import type { CloudReel, CloudUsage, Credits, MyMarketing, Pricing } from "@mobile/types";
import type { PlanLocks } from "@mobile/core/lib/plan-locks";
import type { Access } from "@mobile/core/lib/access";

/** Every call goes to BE/api through the shared client (lib/session.ts, @mobile/api-client): the Bearer token from
 * secure storage, the app's error messages, the same logic as the website. */
const USER_ONLY = ["/api/credits", "/api/notifications", "/api/studio/reels", "/api/ads", "/api/templates", "/api/marketing", "/api/brands", "/api/voices"];
const json = async <T = unknown>(path: string, init?: RequestInit): Promise<T> => {
  if ((init?.method ?? "GET").toUpperCase() === "GET" && USER_ONLY.includes(path.split("?")[0]) && !(await tokenStore.get().catch(() => null)))
    throw Object.assign(new Error("Please sign in."), { status: 401, code: "AUTH_REQUIRED" });
  return api.request<T>(path, init);
};

/** the spots with an ad (the same as the website's) */
export type AdPlace = "home" | "homeEnd" | "reels" | "rewards" | "account";
export type AdsConfig = { enabled: boolean; places: Record<AdPlace, boolean>; admob: { android: string; ios: string; interstitial?: string; rewarded?: string; rewardCredits?: number; rewardDaily?: number } };

export type SocialPlatform = { id: "youtube" | "instagram"; ready: boolean; connected: boolean; name: string; needsReconnect: boolean };
export type SocialPost = { id: string; platform: SocialPlatform["id"]; reelId: string; reelName: string; caption: string; title: string; at: string; status: "scheduled" | "working" | "published" | "failed" | "cancelled"; step: string; url: string; error: string; stats: { views?: number; likes?: number; comments?: number } | null };

/** One of the administrator's messages (Admin → Messages: the bell) */
export interface Notice { id: string; title: string; body: string; link: string; button: string; at: string; unread: boolean }

/** a place Get songs sends people to (BE/api server/songSites.ts) */
export type SongSite = { id: string; name: string; note: string; url: string; free: boolean };

/** Explore (BE/api server/explore.ts), as the website's */
export interface Explore {
  feed: { id: string; handle: string; note: string; dur: number; likes: number; liked: boolean; url: string; at: string }[];
  challenge: { title: string; text: string; endsAt: string | null; song: string; joined: number } | null;
  week: { days: boolean[]; streak: number } | null;
  songs: { id: string; name: string; artist: string; bpm: number | null; uses: number }[];
}

export const mobileApi = {
  explore: () => api.request<Explore>("/api/explore"),
  /** Shubix's song library (Admin → Songs) */
  librarySongs: () => api.request<{ songs: { id: string; name: string; artist: string; licence: string; moods: string[]; bpm: number | null; dur: number; url: string }[] }>("/api/songs"),
  exploreLike: (id: string) => api.request<{ liked: boolean; likes: number }>(`/api/explore/${encodeURIComponent(id)}/like`, { method: "POST" }),
  me: () => api.auth.me(),
  /** the sign-in rules (Administration → Settings → Sign-in rules): the pages open before signing in, as on the website */
  access: () => api.request<Access & { googleReady: boolean }>("/api/access"),
  signIn: (email: string, password: string) => api.auth.login(email, password),
  signUp: (email: string, password: string) => api.auth.register(email, password),
  forgotPassword: (email: string) => api.auth.forgot(email),
  resetPassword: (email: string, code: string, password: string) => api.auth.reset(email, code, password),
  signOut: () => api.auth.logout(),
  reels: () => json<{ reels: CloudReel[]; usage: CloudUsage }>("/api/studio/reels"),
  /** a Reel's review after its export (the website's ReviewPrompt): stars, what they liked (Home may show it), what to improve */
  sendReview: (d: { reelId: string; rating: number; comment: string; improvement: string }) => json<{ ok: boolean }>("/api/reviews", { method: "POST", body: JSON.stringify(d) }),
  shareReel: (id: string, on: boolean) => json<CloudReel>(`/api/studio/reels/${encodeURIComponent(id)}/share`, { method: "POST", body: JSON.stringify({ on }) }),
  deleteReel: (id: string) => json(`/api/studio/reels/${encodeURIComponent(id)}`, { method: "DELETE" }),
  notifications: () => json<{ items: Notice[]; unread: number }>("/api/notifications"),
  readNotifications: () => json<{ ok: boolean }>("/api/notifications", { method: "POST" }),
  templates: () => json<{ templates: StudioTemplate[] }>("/api/templates"),
  /** Get songs: where to send people for a song (Admin → Songs → Song sites), as on the website */
  songSites: () => json<{ sites: SongSite[] }>("/api/song-sites"),
  features: () => json<Features>("/api/features"),
  /** the Help chat (Admin → Support turns it on): whether it is on, and an answer to the conversation so far */
  helpOn: () => json<{ on: boolean }>("/api/help"),
  help: (messages: { role: "user" | "assistant"; content: string }[], page = "") => json<{ answer: string; needsHuman: boolean; suggestions: string[] }>("/api/help", { method: "POST", body: JSON.stringify({ messages, page }) }),
  /** the business details (Admin → Settings → Business details) */
  site: () => json<{ businessName: string; supportEmail: string; supportPhone: string; businessAddress: string; legalUpdated?: string; playStoreUrl: string; appStoreUrl: string }>("/api/site"),
  pricing: () => json<Pricing>("/api/plans"),
  ads: () => json<AdsConfig>("/api/ads"),
  /** an administrator's account (admin: its code entered today; otp: the code is still to come) */
  adminSession: () => json<{ admin: boolean; otp?: boolean }>("/api/admin/session"),
  credits: () => json<Credits>("/api/credits"),
  planLocks: () => json<PlanLocks>("/api/plan-locks"),
  /** Home: what creators say (Admin → Reviews), as on the website */
  publicReviews: () => json<{ reviews: { id: string; name: string; rating: number; comment: string }[] }>("/api/public/reviews"),
  brands: () => json<Record<string, unknown>[]>("/api/brands"),
  createBrand: (body: Record<string, unknown>) => json<Record<string, unknown>>("/api/brands", { method: "POST", body: JSON.stringify(body) }),
  deleteBrand: (id: string) => json<void>(`/api/brands/${encodeURIComponent(id)}`, { method: "DELETE" }),
  updateBrand: (id: string, body: Record<string, unknown>) => json<Record<string, unknown>>(`/api/brands/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
  uploadLogo: (id: string, asset: { uri: string; fileName?: string | null; mimeType?: string | null }) => {
    const data = new FormData();
    data.append("file", { uri: asset.uri, name: asset.fileName || "logo.png", type: asset.mimeType || "image/png" } as unknown as Blob);
    return json<Record<string, unknown>>(`/api/brands/${encodeURIComponent(id)}/logo`, { method: "POST", body: data });
  },
  voices: () => json<{ id: string; name: string; voice: string | null; language: string; speed: number; pitch: number; energy: string; emotion: string; pauseStyle: string }[]>("/api/voices"),
  createVoice: (body: Record<string, unknown>) => json<Record<string, unknown>>("/api/voices", { method: "POST", body: JSON.stringify(body) }),
  deleteVoice: (id: string) => json<void>(`/api/voices/${encodeURIComponent(id)}`, { method: "DELETE" }),
  updateVoice: (id: string, body: Record<string, unknown>) => json<Record<string, unknown>>(`/api/voices/${encodeURIComponent(id)}`, { method: "PATCH", body: JSON.stringify(body) }),
  systemVoices: () => json<{ voices: { id: string; name: string }[]; languages?: Record<string, boolean> }>("/api/voices/system"),
  /** a voice's sample, saved on the phone to play */
  previewVoice: (id: string) => postForFile(`${API_URL}/api/voices/${encodeURIComponent(id)}/preview`, {}, `voice-${id}-${Date.now()}.mp3`),
  /** My trends (administrators): what Shubix knows of each kind, and the Reels waiting from users */
  styleKinds: () => json<{ categories: Record<string, { mine: number; shared: number }> }>("/api/studio/styles"),
  styleSuggestions: () => json<{ items: unknown[]; total: number }>("/api/admin/style-suggestions"),
  references: () => json<{ id: string; name: string; notes: string; videos: unknown[]; profile?: Record<string, unknown>; createdAt?: string }[]>("/api/references"),
  createReference: async (name: string, notes: string, asset: { uri: string; fileName?: string | null; mimeType?: string | null }) => {
    const data = new FormData(); data.append("name", name); data.append("notes", notes);
    data.append("files", { uri: asset.uri, name: asset.fileName || "reference.mp4", type: asset.mimeType || "video/mp4" } as unknown as Blob);
    return json<Record<string, unknown>>("/api/references", { method: "POST", body: data });
  },
  deleteReference: (id: string) => json<void>(`/api/references/${encodeURIComponent(id)}`, { method: "DELETE" }),
  marketing: () => json<MyMarketing>("/api/marketing"),
  setUsername: (username: string) => json("/api/marketing/username", { method: "POST", body: JSON.stringify({ username }) }),
  sendCredits: (to: string, amount: number, note?: string) => json<{ ok: boolean; sent: number; to: string; balance: number }>("/api/marketing/send", { method: "POST", body: JSON.stringify({ to, amount, note }) }),
  changePassword: (currentPassword: string, newPassword: string) => api.auth.changePassword(currentPassword, newPassword),
  logoutEverywhere: () => api.auth.logoutEverywhere(),
  deleteAccount: (password: string, confirm: string) => json("/api/auth/delete-account", { method: "POST", body: JSON.stringify({ password, confirm }) }),
  contact: (body: { email: string; name?: string; topic: string; message: string; website?: string }) => json<{ ok: boolean; ticket: string }>("/api/contact", { method: "POST", body: JSON.stringify(body) }),
  content: () => json<Content>("/api/content"),
  /** Publish to Instagram and YouTube (BE/api/src/server/social.ts): the accounts and the posts, posting, the link that
   * connects an account in the phone's browser (it comes back to the app: shubix://reels), Shubix AI's caption */
  /** an AI picture for the studio (B-roll: /api/studio/broll, credits), as a JPEG data URL at the Reel's shape */
  aiPicture: (prompt: string, aspect = "9:16") => json<{ image: string; source: string; charged: number }>("/api/studio/broll", { method: "POST", body: JSON.stringify({ prompt, aspect }) }),
  /** a Talking Reel's B-roll: which sentences get a picture, the word it comes in on and the words to search a stock photo */
  brollPlan: (lines: { i: number; text: string }[], count: number) => json<{ picks: { i: number; prompt: string; style: string; word: string; search: string }[]; charged: number }>("/api/studio/broll/plan", { method: "POST", body: JSON.stringify({ lines, count }) }),
  /** a free stock photo (Pexels, Pixabay, Unsplash) for a few English words, at the Reel's shape; fails when none fits */
  brollStock: (query: string, aspect = "9:16", skip: string[] = []) => json<{ image: string; id: string; credit: string; from: string }>("/api/studio/broll/stock", { method: "POST", body: JSON.stringify({ query, aspect, skip }) }),
  /** one line in the Reel's log (Admin → Logs), as the website's studio sends: the export's "Export started" carries how
   * many changes the creator made after Shubix's edit (Admin → Overview, "Kept as Shubix made it") */
  reelLog: (reelId: string, line: { step: string; msg: string; data?: unknown }) =>
    json<{ ok: boolean }>("/api/public/reel-log", { method: "POST", body: JSON.stringify({ reelId, lines: [{ t: Date.now(), seq: 1, level: "info", ...line }] }) }),
  social: () => json<{ platforms: SocialPlatform[]; posts: SocialPost[] }>("/api/social"),
  socialConnectLink: (p: SocialPlatform["id"]) => json<{ url: string }>(`/api/social/${p}/connect`, { method: "POST" }),
  socialDisconnect: (p: SocialPlatform["id"]) => json<{ ok: boolean }>(`/api/social/${p}`, { method: "DELETE" }),
  publish: (body: { reelId: string; platforms: SocialPlatform["id"][]; caption: string; title: string; at: string | null }) => json<{ posts: SocialPost[] }>("/api/social/posts", { method: "POST", body: JSON.stringify(body) }),
  cancelPost: (id: string) => json<{ ok: boolean }>(`/api/social/posts/${encodeURIComponent(id)}`, { method: "DELETE" }),
  writeCaption: (about: string, platform: SocialPlatform["id"]) => json<{ title: string; caption: string; charged: number }>("/api/social/caption", { method: "POST", body: JSON.stringify({ about, platform }) }),
  absoluteAsset: (path: string) => /^(https?:|data:|file:|content:)/.test(path) ? path : `${API_URL}${path}`,   // (a saved Reel's picture comes as data: never a path)
  /** A saved Reel needs the sign-in token, which a video player cannot send: a copy to play (device.ts). */
  downloadReel: (id: string) => fetchWithToken(`${API_URL}/api/studio/reels/${encodeURIComponent(id)}/file`, `reel-${id}.mp4`),
};
