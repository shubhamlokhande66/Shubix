"use client";

import { useEffect, useSyncExternalStore } from "react";
import { Icon } from "@/components/atoms/Icon";
import { useText } from "@/hooks/useApi";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { dismissToast, subscribeToasts, toast, toastList, type Toast } from "@/lib/toast";

const EMPTY: never[] = [];
const LOOK = {
  success: { icon: "check", tone: "text-[var(--success)] bg-[color-mix(in_srgb,var(--success)_16%,transparent)]", ms: 3500 },
  info: { icon: "sparkle", tone: "text-accent bg-[color-mix(in_srgb,var(--accent)_16%,transparent)]", ms: 5000 },
  error: { icon: "warn", tone: "text-[var(--danger)] bg-[color-mix(in_srgb,var(--danger)_16%,transparent)]", ms: 7000 },
} as const;

/** The app's messages (lib/toast.ts): small glass pop-ups that slide in (top on phones, bottom-right on computers),
 * never a browser alert and never blocking the page; each closes by itself or with ✕. An action whose error nobody
 * caught (a click that failed quietly) shows its message here too, so nothing fails without a word. */
export function Toaster() {
  const list = useSyncExternalStore(subscribeToasts, toastList, () => EMPTY);
  useEffect(() => {
    const on = (e: PromiseRejectionEvent) => {
      const r = e.reason;
      if (r instanceof ApiError && r.status !== 401 && r.code !== "AUTH_REQUIRED") toast.error(r.message);
    };
    window.addEventListener("unhandledrejection", on);
    return () => window.removeEventListener("unhandledrejection", on);
  }, []);
  if (!list.length) return null;
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-3 top-[max(12px,env(safe-area-inset-top))] z-[1100] flex flex-col items-center gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6 sm:top-auto sm:items-end">
      {list.slice(-3).map((t) => <ToastCard key={t.id} t={t} />)}
    </div>
  );
}

function ToastCard({ t }: { t: Toast }) {
  const text = useText(), look = LOOK[t.kind];
  useEffect(() => { const id = setTimeout(() => dismissToast(t.id), look.ms); return () => clearTimeout(id); }, [t.id, look.ms]);
  return (
    <div role={t.kind === "error" ? "alert" : "status"}
      className="sx-glass pointer-events-auto flex w-full max-w-[420px] animate-[sx-toast_.32s_cubic-bezier(.2,.8,.25,1)] items-start gap-3 rounded-[18px] border-[color-mix(in_srgb,var(--accent)_22%,var(--line1))] bg-[color-mix(in_srgb,var(--surface)_88%,transparent)] p-3 pr-2 text-foreground shadow-[0_24px_60px_-24px_rgba(0,0,0,.7)] motion-reduce:animate-none">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-[11px]", look.tone)}><Icon name={look.icon} size={18} stroke={2.2} /></span>
      <p className="m-0 min-w-0 flex-1 self-center break-words text-[14px] font-semibold leading-snug">{t.text}</p>
      <button type="button" onClick={() => dismissToast(t.id)} aria-label={text("common.close")} className="grid size-8 shrink-0 place-items-center rounded-full text-muted transition-colors hover:bg-[var(--line1)] hover:text-foreground">
        <Icon name="close" size={15} />
      </button>
    </div>
  );
}
