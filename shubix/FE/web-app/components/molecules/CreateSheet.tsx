"use client";

import { useEffect, useRef, useState } from "react";
import { useText } from "@/hooks/useApi";
import { Icon } from "@/components/atoms/Icon";

/** The + (Create) sheet, board Phone-1 / Desk-1 "How do you want to make it?" (2026-12-13): Shubix auto edit (the Beat
 * Reel flow, big and gold, recommended) or Manual edit (the clips whole on the timeline, /create/manual). It opens for a
 * click on any link inside [data-create] (the phones' + in the bottom bar, the side menu's New Reel); without script the
 * link still goes to /create/music. Inside [data-create-music] (a shared page, which cannot mark its own links) every
 * link to /create/music opens it. One <CreateHost/> on every page (components/templates/Providers). */
export function CreateHost() {
  const text = useText();
  const [open, setOpen] = useState(false);
  const first = useRef<HTMLAnchorElement>(null);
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
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); prev?.focus?.(); };
  }, [open]);
  if (!open) return null;
  return (
    <div data-popup className="fixed inset-0 z-[95] grid place-items-end bg-[var(--overlay)] backdrop-blur-[2px] sm:place-items-center sm:p-4" onClick={() => setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-labelledby="create-title" onClick={(e) => e.stopPropagation()}
        className="flex w-full animate-pop flex-col gap-3 rounded-t-[26px] border border-border bg-surface p-5 pb-[max(20px,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-[720px] sm:rounded-[24px] sm:p-6">
        <span aria-hidden className="mx-auto -mt-1 h-1 w-10 rounded-full bg-border sm:hidden" />
        <div className="flex items-center gap-3">
          <b id="create-title" className="flex-1 font-display text-[20px] font-extrabold leading-tight sm:text-[22px]">{text("create.title")}</b>
          <button type="button" aria-label={text("common.close")} onClick={() => setOpen(false)} className="grid size-10 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-foreground">
            <Icon name="close" size={18} />
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-[1.3fr_1fr]">
          <a ref={first} href="/create/music"
            className="grid content-start gap-2 rounded-[18px] border border-[color-mix(in_srgb,var(--accent)_70%,transparent)] p-4 text-foreground shadow-[0_10px_30px_-12px_var(--brand-glow)] outline-offset-2 transition-transform [background:linear-gradient(135deg,color-mix(in_srgb,var(--accent)_20%,transparent),color-mix(in_srgb,#8b6cff_14%,transparent))] hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-accent sm:min-h-[190px]">
            <span className="justify-self-start rounded-[7px] bg-accent px-2 py-0.5 text-[10.5px] font-extrabold text-on-accent">{text("create.rec")}</span>
            <span className="flex items-center gap-2.5">
              <span className="grid size-10 place-items-center rounded-xl bg-accent text-on-accent"><Icon name="sparkle" size={18} /></span>
              <b className="flex-1 font-display text-[18px] font-extrabold">{text("create.auto")}</b>
            </span>
            <small className="text-[12.5px] leading-snug text-muted">{text("create.autoText")}</small>
          </a>
          <a href="/create/manual"
            className="grid grid-cols-[auto_1fr_auto] items-center gap-3 rounded-[18px] border border-border bg-surface-2 p-3.5 text-foreground outline-offset-2 transition-colors hover:border-accent focus-visible:outline-2 focus-visible:outline-accent sm:min-h-[190px] sm:grid-cols-1 sm:content-start sm:gap-2 sm:p-4">
            <span className="hidden h-[19px] sm:block" aria-hidden />
            <span className="grid size-10 place-items-center rounded-xl bg-[color-mix(in_srgb,var(--foreground)_8%,transparent)]"><Icon name="pen" size={18} /></span>
            <span className="grid gap-0.5">
              <b className="font-display text-[15px] font-extrabold sm:text-[18px]">{text("create.manual")}</b>
              <small className="text-[12.5px] leading-snug text-muted">{text("create.manualText")}</small>
            </span>
            <span aria-hidden className="text-muted sm:hidden">›</span>
          </a>
        </div>
        <p className="m-0 text-center text-[11.5px] text-muted">{text("create.note")}</p>
      </div>
    </div>
  );
}
