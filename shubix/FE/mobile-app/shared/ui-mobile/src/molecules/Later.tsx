import { useEffect, useState } from "react";

/** false on a page's first frame, true right after it is on the screen: a long page draws its top at once and the rest
 * a moment later (a tap opens the page at once, as on the website, instead of waiting for every part of it) */
export function useAfterFirstFrame() {
  const [ready, setReady] = useState(false);
  useEffect(() => { let b = 0; const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setReady(true)); }); return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); }; }, []);
  return ready;
}
