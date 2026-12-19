import { useState, type ReactNode } from "react";
import { Box, GoldFill, Go, Txt, cx, pick, web } from "../tw";
import { Rich } from "../rich";
import { useScreenKit, type Say } from "../screenKit";

/** The Help chat (Admin → Support turns it on), written ONCE for the website (components/organisms/HelpChat.tsx) and the
 * Android app (its HelpChat.tsx): asking, the answers, what to ask next and the way to the team. Each platform keeps its
 * own window, its scrolling list and its typing box (the keyboard is the phone's own). Every word: Admin → CMS. */
export type HelpMsg = { role: "user" | "assistant"; content: string; human?: boolean; suggestions?: string[] };
export interface HelpApi {
  ask: (messages: { role: "user" | "assistant"; content: string }[], page: string) => Promise<{ answer: string; needsHuman: boolean; suggestions?: string[] }>;
  /** an error in words for a person */
  why: (e: unknown) => string;
  /** the conversation is kept (the website: for the tab; the app: while it is open) */
  keep: (m: HelpMsg[]) => void;
}
/** the pages with no Help button: where a Reel is made, and the administrator's */
export const helpHidden = (path: string) => /^\/(create|editor|admin)/.test(path);
export const HELP_MAX = 1200;

export function useHelpChat(api: HelpApi, page: string, first: HelpMsg[] = []) {
  const [msgs, setMsgs] = useState(first), [question, setQuestion] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const put = (m: HelpMsg[]) => { setMsgs(m); api.keep(m); };
  async function ask(q: string) {
    const content = q.trim().slice(0, HELP_MAX);
    if (!content || busy) return;
    const next: HelpMsg[] = [...msgs, { role: "user", content }];
    put(next); setQuestion(""); setError(null); setBusy(true);
    try {
      const r = await api.ask(next.slice(-10).map((m) => ({ role: m.role, content: m.content })), page);
      put([...next, { role: "assistant", content: r.answer, human: r.needsHuman, suggestions: r.suggestions }]);
    } catch (e) { setError(api.why(e)); } finally { setBusy(false); }
  }
  return {
    msgs, setMsgs, question, setQuestion, busy, error, ask, clear: () => { put([]); setError(null); }, canSend: !!question.trim() && !busy,
    lastQuestion: [...msgs].reverse().find((m) => m.role === "user")?.content ?? "",
  };
}
export type HelpChatState = ReturnType<typeof useHelpChat>;

/** the dark bar at the top: what this is, Clear and ✕ (`back`: the app's gradient behind it) */
export function HelpHead({ say, chat, onClose, back }: { say: Say; chat: HelpChatState; onClose: () => void; back?: ReactNode }) {
  const K = useScreenKit();
  return (
    <Box as="header" className={cx("flex-row items-center gap-3 px-4 py-3.5", pick("border-b border-white/10 [background:radial-gradient(90%_160%_at_0%_0%,rgba(139,108,255,.45),transparent_60%),radial-gradient(70%_140%_at_100%_0%,rgba(255,79,154,.35),transparent_60%),#15121f]", ""))}>
      {back}
      <Box className={cx("h-9 w-9 items-center justify-center rounded-full", pick("text-white [background:conic-gradient(from_210deg,#8b6cff,#ff4f9a,#ebc66e,#2fd6f0,#8b6cff)]", "bg-accent"))}><K.Icon name="sparkle" size={18} color={web ? undefined : "onAccent"} /></Box>
      <Box className="min-w-0 flex-1">
        <Txt as="b" className="text-[14.5px] font-bold leading-[19px] text-white">{say("help.title")}</Txt>
        <Txt as="span" className="text-[11.5px] leading-[16px] text-white/70">{say("help.sub")}</Txt>
      </Box>
      {chat.msgs.length > 0 && <Go onPress={chat.clear} className="rounded-[8px] px-2 py-1 hover:bg-white/10"><Txt as="span" className="text-[11.5px] text-white/75">{say("help.clear")}</Txt></Go>}
      <Go onPress={onClose} label={say("help.close")} className="h-8 w-8 items-center justify-center rounded-full hover:bg-white/10"><Txt as="span" className="text-[16px] leading-[20px] text-white">✕</Txt></Go>
    </Box>
  );
}

/** the talk itself, for the platform's own scrolling list: hello, questions to start with, the messages, what to ask next */
export function HelpTalk({ say, chat, contact }: { say: Say; chat: HelpChatState; contact: (question: string) => void }) {
  const K = useScreenKit(), last = chat.msgs[chat.msgs.length - 1];
  const starters = [say("help.q1"), say("help.q2"), say("help.q3"), say("help.q4")].filter(Boolean);
  const chips = (list: string[]) => <Box className="flex-row flex-wrap gap-1.5">{list.map((q) => (
    <Go key={q} onPress={() => void chat.ask(q)} className="rounded-[10px] border border-accent/35 bg-surface px-3 py-1.5 hover:bg-accent/10"><Txt as="span" className="text-[12.5px] leading-[18px]">{q}</Txt></Go>
  ))}</Box>;
  return (
    <>
      <Bubble><Rich text={say("help.welcome")} className={WORDS} /></Bubble>
      {!chat.msgs.length && chips(starters)}
      {chat.msgs.map((m, i) => (
        <Bubble key={i} mine={m.role === "user"}>
          {m.role === "user" ? <Txt className="text-[13.5px] leading-[21px] text-on-accent">{m.content}</Txt> : <Rich text={m.content} className={WORDS} />}
          {m.role === "assistant" && m.human && <Box className="mt-2 items-start"><K.Button size="sm" variant="secondary" icon="mail" title={say("help.contact")} onPress={() => contact(chat.lastQuestion)} /></Box>}
        </Bubble>
      ))}
      {chat.busy && <Bubble><Box label={say("help.thinking")} className="flex-row gap-1 py-1">{[0, 1, 2].map((d) => <Box key={d} className={cx("h-1.5 w-1.5 rounded-full bg-muted", pick("animate-bounce", ""))} style={web ? { animationDelay: `${d * 120}ms` } : { opacity: 0.4 + d * 0.25 }} />)}</Box></Bubble>}
      {!chat.busy && last?.role === "assistant" && !!last.suggestions?.length && chips(last.suggestions)}
      {chat.error ? <Txt className="rounded-xl bg-danger/10 px-3 py-2 text-[12.5px] leading-[18px] text-danger">{chat.error}</Txt> : null}
    </>
  );
}
const WORDS = "text-[13.5px] leading-[21px] text-foreground";
function Bubble({ mine, children }: { mine?: boolean; children: ReactNode }) {
  return (
    <Box className={cx("max-w-[86%] overflow-hidden rounded-2xl px-3.5 py-2.5", mine ? cx("self-end rounded-br-md", pick("[background:var(--gold-gradient)]", "")) : cx("self-start rounded-bl-md border border-border bg-surface", pick("shadow-[var(--shadow)]", "")))}>
      {mine && <GoldFill />}{children}
    </Box>
  );
}
