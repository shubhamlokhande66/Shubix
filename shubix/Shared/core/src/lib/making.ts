/**
 * The Making screen's brain, one copy for the website (components/beat/BeatSync.tsx MakingScreen) and the Android app
 * (ui-mobile molecules/Tasks.tsx MakingScreen): the words and steps of each kind of Reel, how far it is, the time left
 * and which step is ticked, running or still to come. Each app had its own copy and they drifted (2026-12-19). The look
 * is Shared/ui making; here are plain functions: nothing kept, no screen.
 */
import { MAKING_STEPS, MAKING_TIPS, makingLeft, makingPercent, type MakeHow } from "./beat-sync";
import { MATCH_MAKING_STEPS, MATCH_TIPS } from "./match-style";
import { STORY_MAKING_STEPS, STORY_TIPS } from "./story-style";
import { TALK_MAKING_MORE, TALK_MAKING_STEPS, TALK_TIPS } from "./talk-style";

export type MakingKind = "beat" | "copy" | "talk" | "story";
/** a step: its id (as the work names it) and its words */
export type StepLine = readonly [id: string, words: string];
/** what the work says about a step: done, running, how far (null: it cannot say), what it is at, when it started (ms) */
export interface StepWork { done: boolean; run: boolean; p: number | null; detail?: string; at?: number }

/** the screen's name, its heading and the line under it */
export const MAKING_WORDS: Record<MakingKind, { title: string; head: string; line: string }> = {
  beat: { title: "Making your Reel", head: "Crafting your Reel", line: "Every beat, every clip, every moment." },
  copy: { title: "Matching the Reel", head: "Matching the Reel", line: "Its cuts, moves and look on your clips." },
  talk: { title: "Making your Reel", head: "Making your Talking Reel", line: "Pauses out, captions in." },
  story: { title: "Making your story", head: "Making your story", line: "Scene by scene." },
};
export const MAKING_READ: Record<MakingKind, readonly (readonly [string, string])[]> = { beat: MAKING_TIPS, copy: MATCH_TIPS, talk: TALK_TIPS, story: STORY_TIPS };

/** a Talking Reel's last step: every other step is ticked and the Reel is still being put together for some seconds; it
 * spins then, never 100% with nothing running (owner, 2026-12-19) */
export const FINISH = "finish";
const finishLine = (how: MakeHow): StepLine => [FINISH, how === "ai" ? "Shubix AI putting your Reel together" : "Putting your Reel together"];
/** the Android engine cuts the pauses first and hears the words after, only for captions or pictures: its own order and
 * ids, the same words as the website's */
const HEAR = TALK_MAKING_STEPS[0][1], PAUSES = TALK_MAKING_STEPS[1][1];
const TALK_ENGINE_STEPS: readonly StepLine[] = [["talk", PAUSES]], TALK_ENGINE_MORE: readonly StepLine[] = [["hear", HEAR], ...TALK_MAKING_MORE];

/** the steps of this Reel, in the order the work runs. `has`: a step that shows only once its work has begun (captions,
 * the dub). `engine`: the Android app's own engine does the work */
export function stepsOf(a: { kind: MakingKind; how: MakeHow; has: (id: string) => boolean; shots?: number; engine?: boolean }): readonly StepLine[] {
  if (a.kind === "talk") return [...(a.engine ? TALK_ENGINE_STEPS : TALK_MAKING_STEPS), ...(a.engine ? TALK_ENGINE_MORE : TALK_MAKING_MORE).filter(([id]) => a.has(id)), finishLine(a.how)];
  // (the app's story opens in its editor, which draws the video: no step for it there)
  if (a.kind === "story") return a.engine ? STORY_MAKING_STEPS.pictures.filter(([id]) => id !== "video") : STORY_MAKING_STEPS.pictures;
  return a.kind === "copy" && a.how === "ai" ? MATCH_MAKING_STEPS(a.shots ?? 0) : MAKING_STEPS[a.how];
}
/** the step Shubix AI's credits are used from */
export const aiStepOf = (kind: MakingKind, engine = false) => (kind === "talk" && engine ? "talk" : "ai");

export type MakingLine = { id: string; text: string; st: "ok" | "now" | "wt"; p: number | null; detail?: string; credits: boolean };
export interface MakingView { pct: number; left: string; stages: MakingLine[]; spent: boolean }

/**
 * The Making screen now. `peak`: the most the circle has shown (it never goes back: 50% then 38% when a step that starts
 * later joined the list, owner's phone 2026-12-19). `inOrder`: the steps run strictly one after another, so a later one
 * running means the ones before it are over (the Android engine's talk and story).
 */
export function makingView(a: { steps: readonly StepLine[]; work: Record<string, StepWork | undefined>; how: MakeHow; aiStep: string; now: number; began: number; peak?: number; inOrder?: boolean }): MakingView {
  const ids = a.steps.map(([id]) => id), hasFinish = ids.at(-1) === FINISH, main = hasFinish ? ids.slice(0, -1) : ids;
  const work: Record<string, StepWork> = {};
  for (const id of ids) { const t = a.work[id]; if (t) work[id] = { ...t, run: t.run && !t.done }; }
  // the last step counts and spins only when no other is left, whenever its work really began
  if (hasFinish) {
    const t = work[FINISH], over = main.every((id) => work[id]?.done);
    work[FINISH] = { done: !!t?.done && over, run: over && !t?.done, p: t?.p ?? null, detail: t?.detail, at: t?.at };
  }
  const running = ids.reduce((at, id, i) => (work[id]?.run ? i : at), -1);
  const after = (i: number) => ids.some((id, k) => k > i && (work[id]?.run || (work[id]?.done && id !== FINISH)));
  const state = ids.map((id, i): MakingLine["st"] => {
    const t = work[id];
    if (t?.run && !(a.inOrder && after(i))) return "now";
    return t?.done || after(i) ? "ok" : "wt";
  });
  // between two steps nothing says it runs, the work goes on all the same: the next one spins, never a still circle
  // (owner, 2026-12-14 and 2026-12-15)
  if (!state.includes("now")) { const next = state.indexOf("wt"); if (next >= 0) state[next] = "now"; }
  // a step shown ticked counts whole (three ticks of four stood at 50%: a step that was not needed says no "done", phone 2026-12-19)
  const counted = Object.fromEntries(ids.map((id, i) => [id, state[i] === "ok" ? { done: true, run: false, p: 1 } : work[id] ?? { done: false, run: false, p: null }]));
  const pct = Math.max(a.peak ?? 0, makingPercent(ids, counted, a.now));
  const guessing = ids.some((id) => work[id]?.run && work[id].p === null);
  const from = ids.indexOf(a.aiStep);
  return {
    pct, left: makingLeft((a.now - a.began) / 1000, pct, guessing),
    spent: a.how === "ai" && from >= 0 && running >= from,
    stages: a.steps.map(([id, text], i) => {
      const t = state[i] === "now" ? work[id] : undefined;
      return { id, text, st: state[i], p: t ? t.p : null, detail: t?.detail || undefined, credits: a.how === "ai" && id === a.aiStep && state[i] !== "ok" };
    }),
  };
}
