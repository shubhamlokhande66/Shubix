import { API_URL } from "./session";

/** Is the phone really off the internet? Android's own "reachable" flag goes false for a while on coming back from the
 * gallery or a file picker, and on some networks it stays false while everything works (owner 2026-12-15: "No internet"
 * while online). So it is asked of the internet itself: Shubix's server, or a plain check page; any answer = online. */
export async function reallyOffline(): Promise<boolean> {
  const ask = (url: string) => new Promise<boolean>((done) => {
    const stop = new AbortController(), t = setTimeout(() => { stop.abort(); done(false); }, 6000);
    fetch(url, { method: "HEAD", signal: stop.signal, cache: "no-store" }).then(() => done(true), () => done(false)).finally(() => clearTimeout(t));
  });
  const answers = await Promise.all([ask(`${API_URL}/`), ask("https://clients3.google.com/generate_204")]);
  return !answers.some(Boolean);
}
