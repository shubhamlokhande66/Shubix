"use client";

import { useEffect, useRef, useState } from "react";
import { useText } from "@/hooks/useApi";
import { CreateChoices } from "@shubix/ui/popups";

/** The + (Create) sheet, board Phone-1 / Desk-1 "How do you want to make it?" (2026-12-13): Shubix auto edit (the Beat
 * Reel flow, big and gold, recommended) or Manual edit (the clips whole on the timeline, /create/manual). It opens for a
 * click on any link inside [data-create] (the phones' + in the bottom bar, the side menu's New Reel); without script the
 * link still goes to /create/music. Inside [data-create-music] (a shared page, which cannot mark its own links) every
 * link to /create/music opens it. One <CreateHost/> on every page (components/templates/Providers).
 * What is in it is shared with the app: Shared/ui/src/popups/create.tsx. */
export function CreateHost() {
  const text = useText();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as Element | null)?.closest?.('[data-create] a, a[data-create], [data-create-music] a[href="/create/music"]');
      if (!a) return;
      e.preventDefault(); e.stopPropagation(); setOpen(true);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    box.current?.querySelector("a")?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); prev?.focus?.(); };
  }, [open]);
  if (!open) return null;
  return (
    <div data-popup className="fixed inset-0 z-[95] grid place-items-end bg-[var(--overlay)] backdrop-blur-[2px] sm:place-items-center sm:p-4" onClick={() => setOpen(false)}>
      <div ref={box} role="dialog" aria-modal="true" aria-labelledby="create-title" onClick={(e) => e.stopPropagation()}
        className="flex w-full animate-pop flex-col gap-3 rounded-t-[26px] border border-border bg-surface p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-[720px] sm:rounded-[24px] sm:p-6">
        <CreateChoices say={text} close={() => setOpen(false)} />
      </div>
    </div>
  );
}
