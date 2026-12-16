import { useSyncExternalStore } from "react";

/** The page that takes the whole screen (making a Reel, the editor) once it has drawn: the app's bars stay until then.
 * They followed the address, so for the 0.3-0.4 s a Create page takes to draw its first frame Home showed stretched
 * with no bars and an empty strip at the bottom (owner 2026-12-16: "for 1 sec bottom la blank screen"). */
let shown = "";
const subs = new Set<() => void>();
// (called from the page's first layout: Android puts the page on screen a few frames later, so the bars wait for them)
export function markShown(path: string) {
  if (shown === path) return;
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { if (shown !== path) { shown = path; subs.forEach((f) => f()); } }, 60)));
}
export const useShownWhole = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => shown);
