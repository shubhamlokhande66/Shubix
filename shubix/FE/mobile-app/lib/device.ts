import * as FileSystem from "expo-file-system/legacy";
import * as SecureStore from "expo-secure-store";

/** What only the phone has (device.web.ts: the same in a browser). The session token in secure storage. */
const KEY = "shubix.session.token";
export const tokenStore = {
  get: () => SecureStore.getItemAsync(KEY),
  set: (t: string | null) => (t ? SecureStore.setItemAsync(KEY, t) : SecureStore.deleteItemAsync(KEY)),
};
/** A file that needs the sign-in token (a video player cannot send it): downloaded to the cache, its local address. */
export async function fetchWithToken(url: string, name: string) {
  const token = await tokenStore.get();
  const r = await FileSystem.downloadAsync(url, `${FileSystem.cacheDirectory}${name}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (r.status !== 200) throw new Error(`Could not open this file (${r.status}).`);
  return r.uri;
}

/** A sound made by a POST that needs the sign-in token (a voice's sample): saved to the cache, its local address. */
export async function postForFile(url: string, body: unknown, name: string) {
  const token = await tokenStore.get();
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error("Could not play the sample. Please try again.");
  const blob = await r.blob();
  const b64 = await new Promise<string>((ok, no) => { const f = new FileReader(); f.onload = () => ok(String(f.result).split(",")[1] ?? ""); f.onerror = () => no(new Error("Could not play the sample.")); f.readAsDataURL(blob); });
  const uri = `${FileSystem.cacheDirectory}${name}`;
  await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
  return uri;
}
