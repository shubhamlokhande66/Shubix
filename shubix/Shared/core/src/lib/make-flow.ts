/**
 * Making a Reel: its flow, one copy for the website and the Android app (owner, 2026-12-18: "the flow in one place").
 * Which way the Reel is made (Shubix AI or the Free edit), what is said about credits, the Stop question, the Making
 * steps and its note, and who made the Reel on Your Reel is ready. Before this each app had its own copy, and the
 * Android one said "Shubix AI" and its credits over a Free edit.
 *
 * Plain functions: no screen, no waiting, nothing kept, so they cost nothing to call on every render. Words come back as
 * the English template and its numbers ({ t, v }): each app shows them in its own words (the app's words(t, v), the
 * website's fill(t, v)), so a translation keyed by the template keeps working.
 */
import { MAKING_STEPS, clock, type MakeHow } from "./beat-sync";
import { PLAN_NAME, type PlanId } from "./plan-locks";

/** words with their numbers: the template (also the translation's key) and what fills it */
export type Said = { t: string; v?: Record<string, string | number> };

/** the way the Making screen and Your Reel is ready speak: the Free edit when it was chosen, or when Shubix AI is off */
export const makingHow = (how: MakeHow, aiOn: boolean): MakeHow => (how === "free" || !aiOn ? "free" : "ai");

/** the steps of Making your Reel (the studio's task ids, in order): Shubix AI's or the Free edit's */
export const makingSteps = (how: MakeHow) => MAKING_STEPS[how];

/** Shubix AI's price, said while the Reel is made: nothing for the Free edit, with Shubix AI off, or with too few credits
 * (that is asked in a popup first) */
export function creditNote(a: { how: MakeHow; on: boolean; cost: number; balance: number | null; low?: boolean }): Said | null {
  if (a.how === "free" || !a.on || a.low) return null;
  if (!a.cost) return { t: "Shubix AI: included in your plan" };
  return a.balance === null ? { t: "Shubix AI: {n} credits", v: { n: a.cost } }
    : { t: "Shubix AI: {n} credits · {b} left after", v: { n: a.cost, b: Math.max(0, a.balance - a.cost) } };
}

/** the line under the Making steps: Shubix AI started (its credits are used) / not yet / the Free edit. `desk`: a computer
 * (a tab to keep open); `credit`: the credit note, said again once Shubix AI has started */
export function makingNote(a: { how: MakeHow; spent: boolean; desk?: boolean; credit?: string }): Said {
  if (a.how === "free") return { t: a.desk ? "Free edit · no credits used · made on this computer, no internet needed." : "Free edit · no credits used · made on this device, no internet needed." };
  if (a.spent) return a.credit ? { t: "{credit}. If Shubix fails, the credits come back; if you stop, they do not.", v: { credit: a.credit } } : { t: "If Shubix fails, the credits come back; if you stop, they do not." };
  return { t: a.desk ? "Keep this tab open. If it fails, no credits are used." : "Keep Shubix open and the screen on. If it fails, no credits are used." };
}

/** Cancel, Back or ✕ while the Reel is made: before Shubix AI starts nothing is lost (Keep making is the gold one); after,
 * its credits are (a red Stop). `lost`: the credits already used; `talk`: a Talking Reel (its video, not a song and clips) */
export function stopAsk(a: { lost: number; how: MakeHow; talk?: boolean }): { title: Said; body: Said; ok: Said; cancel: Said; danger: boolean } {
  const cancel = { t: "Keep making" };
  if (a.lost) return { title: { t: "Stop now? Your credits will not come back" }, cancel, danger: true,
    body: { t: a.lost === 1 ? "Shubix AI has started: {n} credit is already used. If you stop now, it is not returned and the Reel is not made." : "Shubix AI has started: {n} credits are already used. If you stop now, they are not returned and the Reel is not made.", v: { n: a.lost } },
    ok: { t: a.lost === 1 ? "Stop and lose {n} credit" : "Stop and lose {n} credits", v: { n: a.lost } } };
  const kept = a.talk ? "Your video stays as it is." : "Your song and clips stay as they are.";
  return { title: { t: "Stop making your Reel?" }, body: { t: a.how === "ai" ? `${kept} No credits have been used yet.` : kept }, ok: { t: "Stop" }, cancel, danger: false };
}

/** n credits, as words fill it: "1 credit", "10 credits" */
const credits = (n: number) => `${n} credit${n === 1 ? "" : "s"}`;

/** A Talking Reel's captions are designed (and paid) before the Reel itself: only when the credits cover both. With too few
 * they were taken first, then the Reel could not be made ("If it fails, no credits are used", 2026-12-19). `settled`: this
 * Reel's own question is answered already (made, or being made); a balance not known is the server's to check. */
export function captionsFit(a: { reel: number; captions: number; balance: number | null; settled: boolean }): boolean {
  return a.settled || a.balance === null || a.balance >= a.reel + a.captions;
}

/** Make with Shubix AI and too few credits: the question, said at once, before any waiting. The website's studio aiGate
 * and the Android app's Make asked it each in their own copy. Null: enough credits (or nothing to pay).
 * - `topup`: on a plan: its plan stays; only more credits, the Reel waits for them
 * - `free-or-credits`: no plan: the Free edit now (no credits), or credits for Shubix AI
 * - `free-told`: inside the Android app's web view, where credits are not sold: the Reel is made with the Free edit, said once */
export type LowCredits = { kind: "topup" | "free-or-credits" | "free-told"; title: Said; body: Said; ok: Said; no?: Said };
export function lowCredits(a: { cost: number; balance: number | null; paid: boolean; inApp?: boolean }): LowCredits | null {
  if (!a.cost || a.balance === null || a.balance >= a.cost) return null;
  const v = { n: credits(a.cost), b: credits(a.balance) };
  if (a.paid) return { kind: "topup", title: { t: "Not enough credits" }, body: { t: "Shubix AI needs {n} for this Reel and you have {b}. Your plan stays on.", v },
    ok: { t: "Get more credits" } };   // (✕ or Back: the Reel waits; the website's, which the app follows)
  if (a.inApp) return { kind: "free-told", title: { t: "Not enough credits for Shubix AI" }, body: { t: "Shubix AI needs {n} for this Reel and you have {b}. Your Reel is made now with the Free edit: no credits used.", v }, ok: { t: "OK" } };
  return { kind: "free-or-credits", title: { t: a.balance ? "Not enough credits" : "Your Shubix AI credits are used up" },
    body: { t: "Shubix AI needs {n} for this Reel and you have {b}. Make it now with the Free edit (no credits), or get credits for Shubix AI.", v },
    ok: { t: "Get credits" }, no: { t: "Free edit" } };
}

/** what the answer to lowCredits means: `credits` opens the credits page; `free` makes the Reel now with the Free edit
 * (else nothing is made and Make asks again). `answer`: its ok, its no, or closed (✕, Back, outside) */
export function lowCreditsNext(kind: LowCredits["kind"], answer: "ok" | "no" | "closed") {
  return { credits: answer === "ok" && kind !== "free-told", free: kind === "free-told" || (kind === "free-or-credits" && answer === "no") };
}

/** who made the Reel, on Your Reel is ready: Shubix AI, or Shubix for the Free edit (it said "made by Shubix AI" over a
 * Free edit: QA 2026-12-14 on the website, 2026-12-18 on Android). `mine`: the creator's own edit is shown; `two`: both
 * versions are kept. Each a template: the app's words() turns it into the person's language. */
export function madeBy(a: { free: boolean; mine: boolean; two: boolean }) {
  const by = a.free ? "Shubix" : "Shubix AI";
  return {
    by,
    /** over the picture */
    badge: a.mine ? "✎ My edit" : `✦ ${by}`,
    /** the tag beside the title (a computer) */
    tag: a.mine ? "✎ Edited by you" : a.free ? "✦ Free edit by Shubix" : "✦ Made by Shubix AI",
    /** the title over the line */
    title: a.two ? (a.mine ? "My edit" : by) : "Your Reel is ready",
    /** after the length and the shots */
    line: a.mine ? `${by}'s Reel is kept too` : a.two ? `as ${by} made it` : a.free ? "a free edit by Shubix" : "made by Shubix AI",
    /** the two versions' buttons */
    versions: [`✦ ${by}`, "✎ My edit"] as const,
  };
}

/** when a draft was saved, in words: "just now", "5 min ago", "3 h ago", or its day ("12 Dec") */
export function agoWords(saved: number, now = Date.now()): Said {
  const mins = Math.max(0, Math.round((now - saved) / 60000));
  if (mins < 1) return { t: "just now" };
  if (mins < 60) return { t: "{n} min ago", v: { n: mins } };
  if (mins < 1440) return { t: "{n} h ago", v: { n: Math.round(mins / 60) } };
  return { t: new Date(saved).toLocaleDateString([], { day: "numeric", month: "short" }) };
}

/** a Reel left unfinished on this device, offered when its page opens again: Continue editing (ok) or Start a new Reel
 * (cancel). The website's studio resumeOffer and the Android app's create page each had a copy. `seconds`: its length,
 * when known; `ago`: agoWords, in the person's words */
export function resumeAsk(a: { name?: string; clips: number; seconds?: number; ago: string }) {
  const clips = a.clips ? { t: a.clips === 1 ? "{n} clip" : "{n} clips", v: { n: a.clips } } : null;
  return {
    title: { t: "Pick up where you left off?" } as Said,
    body: { t: "“{name}” is saved on this device with its song, clips and edits.", v: { name: a.name || "Your Reel" } } as Said,
    list: [...(clips ? [a.seconds ? { t: `${clips.t} · {len}`, v: { ...clips.v, len: clock(Math.round(a.seconds)) } } : clips] : []), { t: "Saved {when}", v: { when: a.ago } }] as Said[],
    ok: { t: "Continue editing" } as Said, cancel: { t: "Start a new Reel" } as Said,
  };
}

/** the exported file's name: the Reel's own (Shubix 1, or what it was renamed to), never its song's: the website named it
 * so and the Android app named it after the song (beat_120.mp4), then saved it as draft-….mp4. Characters a phone or a
 * computer refuses in a file name become spaces. */
export const reelFileName = (title: string | undefined, ext = "mp4") =>
  `${(title || "Reel").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 60) || "Reel"}.${ext}`;

/** Export with what the plan does not include: asked first, Upgrade Now (the plans, the Reel kept) or take them out and
 * export. Its words and its list (at most 8, each with the plan that has it) for the website's planGate popup and the
 * Android app's Export, each of which wrote them. */
export function planGateAsk(locked: { name: string; need: string }[]) {
  return {
    title: "Your Reel uses features your plan does not include",
    list: locked.slice(0, 8).map((x) => `${x.name} · ${PLAN_NAME[x.need as PlanId] ?? x.need}`),
    note: "They are taken out when you export.",
    ok: "Take them out and export", upgrade: "Upgrade Now",
  };
}
