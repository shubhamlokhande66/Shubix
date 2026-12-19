"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { api, errorMessage } from "@/lib/api";
import { useSafeQuery as useQuery } from "@/lib/useSafeQuery";
import { useText } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { Icon } from "@/components/atoms";
import { HELP_MAX, HelpHead, HelpTalk, helpHidden, useHelpChat, type HelpApi, type HelpMsg as Msg } from "@shubix/ui/popups";

const KEY = "shubix-help";
const load = (): Msg[] => { try { return JSON.parse(sessionStorage.getItem(KEY) || "[]") as Msg[]; } catch { return []; } };
const keep = (m: Msg[]) => { try { sessionStorage.setItem(KEY, JSON.stringify(m.slice(-30))); } catch { /* private mode */ } };
const helpApi: HelpApi = { ask: (m, page) => api.help(m, page), why: errorMessage, keep };

/** The Help chat (Admin → Support turns it on or off): a button at the bottom right of every page (not in the editor or
 * the admin) and its window. The talk itself is shared with the app: Shared/ui/src/popups/help.tsx. */
export function HelpChat({ raised = true, authPlacement = false }: { raised?: boolean; authPlacement?: boolean }) {
  const text = useText(), path = usePathname() ?? "/", router = useRouter();
  const on = useQuery({ queryKey: ["help-on"], queryFn: api.helpOn, staleTime: 600_000, retry: false }).data?.on;
  const [open, setOpen] = useState(false), chat = useHelpChat(helpApi, path), { msgs, setMsgs, busy, question, setQuestion } = chat;
  const list = useRef<HTMLDivElement>(null), input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { void Promise.resolve().then(() => setMsgs(load())); }, [setMsgs]);
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }); }, [msgs, busy, open]);
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 60); }, [open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  if (!on || helpHidden(path)) return null;
  const contact = (q: string) => { setOpen(false); router.push(`/contact?topic=other&message=${encodeURIComponent(q)}`); };

  return (
    <>
      {!open && (
        // an icon only (phones and computers): a round button with the chat mark, its name for screen readers
        <button type="button" onClick={() => setOpen(true)} aria-label={text("help.open")} title={text("help.button")}
          className={cn(authPlacement ? "absolute right-4 top-[calc(72px+env(safe-area-inset-top))] z-30 lg:fixed lg:bottom-6 lg:right-6 lg:top-auto" : cn("fixed right-4 z-30", raised ? "bottom-[calc(84px+env(safe-area-inset-bottom))]" : "bottom-[calc(16px+env(safe-area-inset-bottom))]", "md:bottom-6 md:right-6"),
            "helpfab group grid size-14 place-items-center rounded-full text-white transition-transform duration-200 hover:scale-105 active:scale-95")}>
          {/* the 2026 look: a turning colour ring round a dark glass button, a soft pulse (globals.css .helpfab) */}
          <span className="helpfab-in grid size-full place-items-center rounded-full"><HelpMark /></span>
          <span className="absolute right-0.5 top-0.5 size-3 rounded-full border-2 border-background bg-[#3ccf7a]" aria-hidden />
        </button>
      )}
      {open && <div className="fixed inset-0 z-40 animate-[helpfade_.2s_ease-out_both] bg-[var(--overlay)] md:bg-transparent" onClick={() => setOpen(false)} aria-hidden />}
      {open && (
        // phones: a sheet from the bottom edge; computers: a card rising from the bottom right corner
        <section role="dialog" aria-label={text("help.title")}
          className="fixed inset-x-0 bottom-0 z-50 flex max-h-[88dvh] animate-[helpsheet_.32s_cubic-bezier(.2,.8,.25,1)_both] flex-col overflow-hidden rounded-t-3xl border border-b-0 border-border bg-background pb-[env(safe-area-inset-bottom)] shadow-[0_-18px_60px_rgba(20,10,40,.35)] md:inset-x-auto md:bottom-6 md:right-6 md:max-h-[min(78vh,640px)] md:w-[390px] md:animate-[helpcard_.28s_cubic-bezier(.2,.8,.25,1)_both] md:rounded-3xl md:border-b md:pb-0 md:shadow-[0_24px_70px_rgba(20,10,40,.35)]">
          <span className="absolute left-1/2 top-1.5 z-10 h-1 w-10 -translate-x-1/2 rounded-full bg-white/35 md:hidden" aria-hidden />
          <HelpHead say={text} chat={chat} onClose={() => setOpen(false)} />

          <div ref={list} className="flex min-h-[220px] flex-1 flex-col gap-2.5 overflow-y-auto bg-surface-2/40 px-3.5 py-4">
            <HelpTalk say={text} chat={chat} contact={contact} />
          </div>

          <form onSubmit={(e) => { e.preventDefault(); void chat.ask(question); }} className="flex items-end gap-2 border-t border-border bg-background p-2.5">
            <textarea ref={input} value={question} onChange={(e) => setQuestion(e.target.value)} rows={1} maxLength={HELP_MAX} placeholder={text("help.placeholder")}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void chat.ask(question); } }}
              className="max-h-28 min-h-[42px] flex-1 resize-none rounded-2xl border border-border bg-surface px-3.5 py-2.5 text-[14px] outline-none focus:border-accent" />
            <button type="submit" disabled={!chat.canSend} aria-label={text("help.send")}
              className="grid size-[42px] shrink-0 place-items-center rounded-full text-on-accent [background:var(--gold-gradient)] shadow-[0_8px_20px_-12px_var(--brand-glow)] transition-transform hover:scale-[1.03] disabled:opacity-40">
              <Icon name="send" size={18} />
            </button>
          </form>
          <p className="m-0 bg-background px-4 pb-2.5 text-center text-[10.5px] text-muted">{text("help.footer")}</p>
        </section>
      )}
    </>
  );
}

/** the Help button's mark: a speech bubble with three dots and a small spark */
const HelpMark = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" aria-hidden className="transition-transform duration-200 group-hover:-rotate-6">
    <path d="M4 11.5C4 7.36 7.58 4 12 4s8 3.36 8 7.5S16.42 19 12 19c-.98 0-1.92-.16-2.8-.46L5 20l1.2-3.3C4.84 15.37 4 13.52 4 11.5Z" fill="currentColor" fillOpacity=".18" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    <circle cx="8.6" cy="11.5" r="1.15" fill="currentColor" /><circle cx="12" cy="11.5" r="1.15" fill="currentColor" /><circle cx="15.4" cy="11.5" r="1.15" fill="currentColor" />
    <path d="M19.2 2.2l.45 1.15 1.15.45-1.15.45-.45 1.15-.45-1.15-1.15-.45 1.15-.45z" fill="currentColor" />
  </svg>
);
