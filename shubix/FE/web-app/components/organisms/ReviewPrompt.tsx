"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ReviewBody, reviewKey as KEY, useReview } from "@shubix/ui/popups";
import { useMe } from "@/hooks/useApi";
import { api, errorMessage } from "@/lib/api";

/** After a Reel is exported (the studio sends "shubix:reel-exported" with its id), ask once for that Reel: stars, a
 * comment (Home shows it once an admin approves it), and what to improve (for the team only). Signed-in people only;
 * asked after every export, also when it was closed before; a Reel whose review was sent is not asked again on this device. */

export const REEL_EXPORTED = "shubix:reel-exported";
// a Reel whose review was sent ("review-asked:" before 2026-11-13 also counted a closed popup: not read any more)
const asked = (id: string) => { try { return localStorage.getItem(KEY(id)) === "1"; } catch { return false; } };
const markAsked = (id: string) => { try { localStorage.setItem(KEY(id), "1"); if (localStorage.getItem(PENDING) === id) localStorage.removeItem(PENDING); } catch { /* private mode: asked again next time */ } };
// the Reel exported but not asked about yet (downloaded, then the tab or the app closed): asked on the next visit
const PENDING = "review-pending";
const setPending = (id: string) => { try { localStorage.setItem(PENDING, id); } catch { /* private mode */ } };
const pending = () => { try { return localStorage.getItem(PENDING) ?? ""; } catch { return ""; } };
const say = (words: string) => words;
const reviewApi = { send: api.sendReview, sent: (id: string) => markAsked(id), why: errorMessage };

export function Stars({ value, size = 18 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5 text-accent" aria-label={`${value} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => <Star key={n} on={n <= value} size={size} />)}
    </span>
  );
}
function Star({ on, size }: { on: boolean; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />
    </svg>
  );
}

export function ReviewPrompt() {
  const me = useMe();
  const signedIn = !!me.data?.user;
  const [reelId, setReelId] = useState<string | null>(null);
  const review = useReview(reviewApi, say), fresh = useRef(review.reset);
  useEffect(() => { fresh.current = review.reset; });
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (!signedIn) return;
    // never over another popup (it stood over "Pick up where you left off?" when the studio opened, QA 2026-11-28): asked
    // once none is open; the export sheet is not one (the question comes after the download, as before)
    // a studio page: not before the studio has started and had a few seconds for its own questions (it starts after
    // the page, late on a slow phone, and its "Pick up" came up over this one)
    let studioAt = 0;
    const studioBusy = () => {
      const s = document.querySelector(".brs") as (HTMLElement & { __studio?: unknown }) | null;
      if (!s) return false;
      if (!s.__studio) return true;
      if (!studioAt) studioAt = Date.now();
      return Date.now() - studioAt < 4000;
    };
    const busy = () => studioBusy() || [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].some((el) => !el.closest(".xsh") && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden");
    const ask = (id: string) => {
      window.clearTimeout(timer.current);
      const go = () => { if (busy()) { timer.current = window.setTimeout(go, 1500); return; } fresh.current(); setReelId(id); };
      timer.current = window.setTimeout(go, 2500);
    };
    const onDone = (e: Event) => {
      const id = String((e as CustomEvent<{ reelId?: string }>).detail?.reelId ?? "");
      // the phone app's hidden studio (/engine) is never seen: no pop-up there
      if (!/^[A-Za-z0-9_-]{4,40}$/.test(id) || asked(id) || window.location.pathname.startsWith("/engine")) return;
      setPending(id);
      // a moment first: the finished Reel and its download/share come up before this
      ask(id);
    };
    window.addEventListener(REEL_EXPORTED, onDone);
    // a Reel exported last time and never asked about (the page closed before the question came): asked now, after a
    // moment, on any page but the studio's own engine
    const left = pending();
    if (left && /^[A-Za-z0-9_-]{4,40}$/.test(left) && !asked(left) && !window.location.pathname.startsWith("/engine"))
      ask(left);
    return () => { window.removeEventListener(REEL_EXPORTED, onDone); window.clearTimeout(timer.current); };
  }, [signedIn]);

  // closed without sending: asked again after the next export (the team wants every review); only not on the next visit
  const close = useCallback(() => { try { if (reelId && localStorage.getItem(PENDING) === reelId) localStorage.removeItem(PENDING); } catch { /* private mode */ } setReelId(null); }, [reelId]);
  useEffect(() => {
    if (!reelId) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [reelId, close]);

  if (!reelId) return null;
  const send = async () => { if (await review.send(reelId)) window.setTimeout(() => setReelId(null), 1600); };

  return (
    <div data-popup className="fixed inset-0 z-[300] grid place-items-end bg-[var(--overlay)] p-4 pb-[max(16px,env(safe-area-inset-bottom))] backdrop-blur-[2px] sm:place-items-center" onClick={close}>
      <div role="dialog" aria-modal="true" aria-labelledby="review-title" onClick={(e) => e.stopPropagation()}
        className="flex max-h-[calc(100dvh-32px)] w-full max-w-md animate-pop flex-col gap-3 overflow-y-auto overscroll-contain rounded-2xl border border-border bg-surface p-5 shadow-2xl">
        <ReviewBody say={say} review={review} send={() => void send()} close={close} star={(on, size) => <span className={on ? "text-accent" : "text-muted"}><Star on={on} size={size} /></span>} />
      </div>
    </div>
  );
}
