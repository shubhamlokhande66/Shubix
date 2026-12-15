import type { ApiErrorBody, AuthResponse, MeResponse, OkResponse } from "@mobile/types";
import { safeMessage } from "@mobile/utils";

/** One API client for the website and the phone app. The website sends the httpOnly cookie (credentials: include);
 * the phone app passes getToken/setToken (secure storage) and sends the token as Bearer. */
export class ApiError extends Error {
  constructor(message: string, public status: number, public code: string, public details: unknown = null) { super(message); }
}
export type ClientOptions = {
  baseUrl: string;
  getToken?: () => Promise<string | null> | string | null;
  setToken?: (token: string | null) => Promise<void> | void;
  mobile?: boolean;
  /** the server could not be reached or failed (no answer, 408, 429, 5xx): true asks again (the app's Retry popup) */
  onServerTrouble?: (e: ApiError) => Promise<boolean>;
  /** a call starts: what it returns is called when the call ends (the pressed button's spinner) */
  onStart?: () => (() => void) | null;
};
/** what people are told: our own messages, never a path, a file name, a code or a system error (safeMessage) */
export const errorMessage = (e: unknown) =>
  e instanceof Error && /network request failed|failed to fetch|load failed|timed? ?out/i.test(e.message)
    ? "Could not reach Shubix. Check your connection and try again."
    : safeMessage(e instanceof Error ? e.message : "");

/** how long a call may wait for the server's answer: a read (credits, plans, lists), anything sent (an AI answer can
 * take a minute or two), an upload */
export const LIMIT_MS = { read: 30_000, write: 180_000, upload: 600_000 } as const;

export function createApiClient(o: ClientOptions) {
  const base = o.baseUrl.replace(/\/$/, "");
  async function request<T>(path: string, init: RequestInit = {}, tries = 1): Promise<T> {
    if (tries > 1) return call<T>(path, init, tries);
    const end = o.onStart?.() ?? null;
    try { return await call<T>(path, init, tries); } finally { end?.(); }
  }
  async function call<T>(path: string, init: RequestInit, tries: number): Promise<T> {
    const headers = new Headers(init.headers);
    if (typeof init.body === "string" && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    if (o.mobile) headers.set("X-Client", "mobile");
    const token = await o.getToken?.();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    let r: Response;
    // the server could not answer: tried 3 times by itself (1 s, 2 s apart), then the app's Retry / Close popup
    const again = async (e: ApiError): Promise<T> => {
      if (init.signal?.aborted) throw e;
      if (tries < 3) { await new Promise((ok) => setTimeout(ok, 1000 * tries)); return request<T>(path, init, tries + 1); }
      if (o.onServerTrouble && (await o.onServerTrouble(e))) return request<T>(path, init); throw e; };
    // never waits for ever: Android's network client has no time limit of its own, so a call started just before the
    // network changed (Wi-Fi to mobile data, a hotspot) never ended and every plan page stayed on "Checking your plan…"
    // (2026-12-15). Past its limit a call counts as no answer: tried again, then the Retry popup.
    const limit = init.body instanceof FormData ? LIMIT_MS.upload : (init.method ?? "GET").toUpperCase() === "GET" ? LIMIT_MS.read : LIMIT_MS.write;
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), limit), outer = init.signal;
    const relay = () => ac.abort(); outer?.addEventListener?.("abort", relay);
    try { r = await fetch(base + path, { ...init, headers, credentials: "include", signal: ac.signal }); }
    catch { if (outer?.aborted) throw Object.assign(new ApiError("Stopped.", 0, "ABORTED"), { name: "AbortError" }); return again(new ApiError("Cannot reach the server. Check your connection.", 0, "NETWORK")); }
    finally { clearTimeout(timer); outer?.removeEventListener?.("abort", relay); }
    const data = r.status === 204 ? null : await r.json().catch(() => null);
    if (!r.ok) { const e = (data as ApiErrorBody | null)?.error, err = new ApiError(e?.message ?? `Request failed (${r.status})`, r.status, e?.code ?? "HTTP_" + r.status, e?.details);
      if (r.status === 408 || r.status === 429 || r.status >= 500) return again(err); throw err; }
    return data as T;
  }
  const post = <T>(path: string, body?: unknown) => request<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
  /** a sign-in answer: keep the phone app's token */
  const keep = async (r: AuthResponse) => { if (r.token) await o.setToken?.(r.token); return r; };

  return {
    request,
    auth: {
      me: () => request<MeResponse>("/api/auth/me"),
      login: (email: string, password: string) => post<AuthResponse & { adminCode?: boolean }>("/api/auth/login", { email, password }).then(keep),
      register: (email: string, password: string, ref?: string) => post<AuthResponse>("/api/auth/register", { email, password, ...(ref ? { ref } : {}) }).then(keep),
      verify: (code: string) => post<OkResponse>("/api/auth/verify", { code }),
      resendVerify: () => post<OkResponse & { sent?: boolean; wait?: number }>("/api/auth/verify/resend"),
      forgot: (email: string) => post<OkResponse & { wait?: number }>("/api/auth/forgot", { email }),
      reset: (email: string, code: string, password: string) => post<AuthResponse>("/api/auth/reset", { email, code, password }).then(keep),
      changePassword: (currentPassword: string, newPassword: string) => post<OkResponse & { token?: string }>("/api/auth/password", { currentPassword, newPassword }).then(async (r) => { if (r.token) await o.setToken?.(r.token); return r; }),
      logoutEverywhere: () => post<OkResponse & { token?: string }>("/api/auth/logout-everywhere").then(async (r) => { if (r.token) await o.setToken?.(r.token); return r; }),
      deleteAccount: (password: string, confirm: string) => post<OkResponse>("/api/auth/delete-account", { password, confirm }).then(async (r) => { await o.setToken?.(null); return r; }),
      /** an administrator's daily code: sent again, and entered (the admin powers for 24 hours, as on the website) */
      adminCode: () => post<OkResponse & { wait?: number }>("/api/admin/code"),
      adminVerify: (code: string) => post<OkResponse & { token?: string }>("/api/admin/code/verify", { code }).then(async (r) => { if (r.token) await o.setToken?.(r.token); return r; }),
      logout: async () => { try { await post<OkResponse>("/api/auth/logout"); } finally { await o.setToken?.(null); } },
    },
    texts: () => request<Record<string, string>>("/api/texts"),
  };
}
export type ApiClient = ReturnType<typeof createApiClient>;
