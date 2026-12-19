/** The app's questions and messages, callable from anywhere, one at a time, for the website and the Android app alike.
 * The one <PopupHost/> (./Popup.tsx) shows them; the screen behind is frozen and it closes only by its buttons, the
 * backdrop, Escape or the phone's back (which answer -1):
 * - tell("Why it failed", "danger"): a message with OK. A success says nothing: its result is on the screen.
 * - confirmAction({ title, body, ok, danger }): "Are you sure?"; true when confirmed
 * - chooseAction({ title, actions }): a list of choices (a card's ⋯); the index picked, or -1
 * - askAction({ title, body, list, ok, cancel, extra }): its answers apart: 0 ok, 1 cancel, 2 extra, -1 closed
 * No React here: the store is plain, so a test (or the API) can drive it. */
export type TellTone = "info" | "success" | "danger";
/** keep: the safe choice (Cancel) is the gold button and OK the plain one ("Keep making" / "Stop") */
export interface ConfirmAsk { title: string; body?: string; list?: string[]; ok?: string; cancel?: string; extra?: string; danger?: boolean; keep?: boolean }
export interface ChoiceAsk { title: string; body?: string; cancel?: string; actions: { label: string; icon?: string; danger?: boolean }[] }
export type Ask = ConfirmAsk & { actions?: ChoiceAsk["actions"]; single?: boolean; resolve: (picked: number) => void };

let ask: Ask | null = null;
const waiting: string[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

export const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
/** the question on screen now, or null */
export const current = () => ask;

const showNext = () => { const title = waiting.shift(); if (title) ask = { title, single: true, resolve: () => {} }; emit(); };
export function tell(message: string, tone: TellTone = "info") {
  if (tone === "success" || ask?.title === message || waiting.includes(message)) return;
  waiting.push(message);
  if (!ask) showNext(); // an open question is never replaced by a message: it waits for its turn
}
function open(a: Omit<Ask, "resolve">) {
  ask?.resolve(-1); // a newer question replaces an unanswered one
  return new Promise<number>((resolve) => { ask = { ...a, resolve }; emit(); });
}
export const confirmAction = (a: ConfirmAsk) => open(a).then((picked) => picked === 0);
export const chooseAction = (a: ChoiceAsk) => open(a);
export const askAction = (a: ConfirmAsk) => open(a);
/** the answer to the question on screen: 0 ok (or the first choice), 1 cancel, 2 extra, -1 closed */
export const answer = (picked: number) => { const a = ask; ask = null; showNext(); a?.resolve(picked); };
