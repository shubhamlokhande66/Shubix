"use client";
/** Ask Shubix (board 36), React and Tailwind: the chat with Shubix AI over the editor. The messages are the studio's own
 * (#chatlog, its buttons work), the ideas are its chips, sending goes through its form: the AI and its credits as before. */
import { useEffect, useState, type ReactNode } from "react";
import { Live } from "./studioLink";

const LOG = "flex !min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto !p-0 [&>p]:m-0 [&>p]:max-w-[85%] [&>p]:rounded-[16px] [&>p]:px-3.5 [&>p]:py-2.5 [&>p]:text-[13.5px] [&>p]:leading-[1.45] "
  + "[&>.me]:self-end [&>.me]:rounded-br-[6px] [&>.me]:bg-accent/15 [&>.me]:text-foreground [&>.ai]:self-start [&>.ai]:rounded-bl-[6px] [&>.ai]:border [&>.ai]:border-foreground/10 [&>.ai]:bg-foreground/5 "
  + "[&>.rep]:grid [&>.rep]:gap-1.5 [&>.rep]:max-w-[92%] [&>.rep]:rounded-[16px] [&>.rep]:p-3 [&>.rep]:text-[13px] [&_summary]:cursor-pointer [&_summary]:text-[12.5px] [&_summary]:font-bold [&_summary]:text-accent "
  + "[&_ol]:m-0 [&_ol]:grid [&_ol]:gap-1 [&_ol]:pl-4 [&_ol]:text-[12px] [&_.chg]:text-accent [&_button]:mt-1 [&_button]:h-9 [&_button]:rounded-[11px] [&_button]:bg-accent [&_button]:px-3 [&_button]:text-[13px] [&_button]:font-extrabold [&_button]:text-on-accent "
  + "[&_.wait]:animate-pulse [&_.wait]:text-muted";

/** desk: a computer, where the chat is the left panel (board 34: Tools -> Ask Shubix), in the place of `slot` (the panel
 * there when the chat is closed); a phone: a sheet from the bottom */
export function AskSheet({ root, desk, slot }: { root: HTMLElement; desk?: boolean; slot?: ReactNode }) {
  const box = root.querySelector<HTMLElement>("#chatbox");
  const [open, setOpen] = useState(!!box && !box.hidden), [say, setSay] = useState("");
  useEffect(() => {
    if (!box) return;
    const mo = new MutationObserver(() => setOpen(!box.hidden)); mo.observe(box, { attributes: true, attributeFilter: ["hidden"] });
    root.classList.add("[&_#chatbox]:!invisible", "[&_#chatfab]:!hidden");
    return () => { mo.disconnect(); root.classList.remove("[&_#chatbox]:!invisible", "[&_#chatfab]:!hidden"); };
  }, [root, box]);
  useEffect(() => { if (desk) root.dataset.asking = open ? "1" : ""; }, [root, desk, open]);
  if (!box) return <>{slot}</>;
  if (!open) return <>{slot}<ChangedBar root={root} /></>;
  const chips = [...root.querySelectorAll<HTMLButtonElement>("#chatchips [data-say]")];
  // (board 36: what a message costs; Admin sets it)
  const chatCost = (root as HTMLElement & { __studio?: { aiPrice?: () => { chat?: number } } }).__studio?.aiPrice?.().chat ?? 0;
  const send = (t: string) => {
    const tin = root.querySelector<HTMLTextAreaElement>("#chatin"), form = root.querySelector<HTMLFormElement>("#chatform");
    if (!tin || !form || !t.trim()) return; tin.value = t.trim(); tin.dispatchEvent(new Event("input", { bubbles: true })); form.requestSubmit(); setSay("");
  };
  const body = (
      <section role={desk ? "region" : "dialog"} aria-label="Chat with Shubix AI" className={desk ? "flex min-h-0 flex-col gap-3 overflow-hidden border-r border-foreground/8 p-4" : "flex h-[78svh] w-full max-w-[560px] flex-col gap-3 rounded-t-[24px] border border-foreground/10 bg-background p-4 shadow-2xl"}>
        <header className="flex flex-none items-center gap-2.5">
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-[conic-gradient(from_180deg,#FFD54A,#ff9f43,#ff6fd8,#4da3ff,#FFD54A)] text-[15px] text-black">✦</span>
          <b className="flex-1 font-display text-[16px] font-extrabold">{desk ? "Ask Shubix" : "Chat with Shubix AI"}</b>
          <button type="button" aria-label="Close" onClick={() => root.querySelector<HTMLButtonElement>("#chatclose")?.click()} className="grid size-9 place-items-center rounded-[11px] bg-foreground/8 text-[15px]">✕</button>
        </header>
        <Live root={root} sel="#chatlog" className="flex min-h-0 flex-1 flex-col overflow-hidden" add={LOG} />{/* (the studio gives #chatlog 120 px at least: on a short window it lay over the ideas and the typing box) */}
        <div className="flex flex-none gap-1.5 overflow-x-auto [scrollbar-width:none]">
          {chips.map((b) => <button key={b.dataset.say} type="button" onClick={() => send(b.dataset.say ?? "")} className="h-8 flex-none rounded-full border border-foreground/12 bg-foreground/5 px-3 text-[12.5px] font-bold hover:border-accent/60">{b.textContent}</button>)}
        </div>
        <form className="flex flex-none items-end gap-2 rounded-[16px] border border-accent/50 bg-foreground/5 p-1.5 pl-3" onSubmit={(e) => { e.preventDefault(); send(say); }}>
          <textarea rows={1} value={say} maxLength={300} placeholder="Say what to change…" aria-label="Say what to change"
            onChange={(e) => setSay(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(say); } }}
            className="max-h-28 min-h-9 flex-1 resize-none bg-transparent py-2 text-[14px] outline-none" />
          <button type="submit" aria-label="Send" disabled={!say.trim()} className="grid size-9 flex-none place-items-center rounded-[12px] bg-gold text-[15px] text-[#1a1405] disabled:opacity-40">➤</button>
        </form>
        <small className="flex-none text-center text-[11.5px] text-muted">{chatCost ? `${chatCost} credit${chatCost > 1 ? "s" : ""} a message · ` : ""}a change to the Reel says its cost first.</small>
      </section>
  );
  if (desk) return body;
  return (
    <div className="fixed inset-0 z-[90] flex items-end justify-center bg-black/45" onClick={(e) => { if (e.target === e.currentTarget) root.querySelector<HTMLButtonElement>("#chatclose")?.click(); }}>
      {body}
    </div>
  );
}

/** board 37: after a Shubix AI change, what changed and Undo, for a few seconds (the chat's own Keep / Undo row) */
function ChangedBar({ root }: { root: HTMLElement }) {
  const [row, setRow] = useState<HTMLElement | null>(null);
  useEffect(() => {
    const log = root.querySelector("#chatlog"); if (!log) return;
    let t = 0;
    const seen = () => { const r = log.querySelector<HTMLElement>(".repkeep"); setRow(r); clearTimeout(t); if (r) t = window.setTimeout(() => setRow(null), 8000); };
    const mo = new MutationObserver(seen); mo.observe(log, { childList: true }); 
    return () => { mo.disconnect(); clearTimeout(t); };
  }, [root]);
  if (!row || !row.isConnected) return null;
  const head = [...root.querySelectorAll("#chatlog .rep > b")].pop()?.textContent ?? "Shubix changed your Reel";
  const btn = (n: string) => [...row.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === n);
  return (
    <div role="status" className="fixed inset-x-3 bottom-[96px] z-[90] mx-auto flex max-w-[520px] items-center gap-2.5 rounded-[16px] border border-foreground/10 bg-background/95 p-2.5 pl-3 shadow-2xl backdrop-blur">
      <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-full bg-accent text-[13px] font-black text-on-accent">✓</span>
      <span className="min-w-0 flex-1 text-[13px] font-bold leading-snug">{head}</span>
      <button type="button" onClick={() => { btn("Undo")?.click(); setRow(null); }} className="h-9 flex-none rounded-[11px] border border-accent/60 px-3 text-[13px] font-extrabold text-accent">Undo</button>
      <button type="button" aria-label="Keep" onClick={() => { btn("Keep")?.click(); setRow(null); }} className="grid size-9 flex-none place-items-center rounded-[11px] bg-foreground/8 text-[14px]">✕</button>
    </div>
  );
}
