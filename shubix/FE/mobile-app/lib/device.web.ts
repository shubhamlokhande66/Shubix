/** device.ts in a browser (Expo web): the token in localStorage, a protected file played from memory. */
const KEY = "shubix.session.token";
export const tokenStore = {
  get: async () => { try { return localStorage.getItem(KEY); } catch { return null; } },
  set: async (t: string | null) => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* private mode: signed in for this page only */ } },
};
export async function fetchWithToken(url: string, _name: string) {
  const token = await tokenStore.get();
  const r = await fetch(url, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (!r.ok) throw new Error(`Could not open this file (${r.status}).`);
  return URL.createObjectURL(await r.blob());
}
/** A sound made by a POST that needs the sign-in token (a voice's sample): its address to play. */
export async function postForFile(url: string, body: unknown, _name: string) {
  const token = await tokenStore.get();
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error("Could not play the sample. Please try again.");
  return URL.createObjectURL(await r.blob());
}
