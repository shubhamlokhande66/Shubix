import { MakingHead, MakingNote, MakingSteps, MakingTips, type MakingArt, type MakingStage } from "@shubix/ui/making";
import { MAKING_READ, MAKING_WORDS, aiStepOf, makingView, stepsOf, type MakingKind } from "@mobile/core/lib/making";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Animated, Easing, Pressable, ScrollView, View } from "react-native";
import { Text } from "../atoms/Font";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ThemeLayer } from "../theme";
import { tell } from "./Feedback";

/** What the app is doing right now (adding the song, checking the beats, reading the clips, Shubix AI, saving to My Reels):
 * the processes and their steps, for the Making screen (MakingScreen) of the page that makes a Reel (Beat Reel, Story
 * Maker), shown from Make to Ready as a page of its flow. No popup anywhere (owner 2026-12-16, as the website's new design): other work shows on
 * its own screen (the clip cards, export), a failure is a message (tell). Callable from anywhere:
 *   tasks.start("song", "music", "Adding your song", "Reading the sound of …") · tasks.update(id, 0.4, step) ·
 *   tasks.done(id, "Song ready") · tasks.fail(id, why) · tasks.clear(id)
 */
export type TaskKind = "music" | "clips" | "ai" | "export" | "cloud" | "voice";
type Task = { id: string; kind: TaskKind; title: string; detail: string; p: number | null; t0: number; state: "run" | "done" | "fail" };

let list: Task[] = [], lineNow = "", mode: "" | "talk" | "story" = "";
const doneSteps = new Set<string>();
const listeners = new Set<() => void>(), timers = new Map<string, ReturnType<typeof setTimeout>>();
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const put = (id: string, change: (t: Task | undefined) => Task | null) => {
  const t = change(list.find((x) => x.id === id));
  list = t ? (list.some((x) => x.id === id) ? list.map((x) => (x.id === id ? t : x)) : [...list, t]) : list.filter((x) => x.id !== id);
  emit();
};
function finish(id: string, ok: boolean, text: string, ms: number) {
  if (!list.some((x) => x.id === id)) return;
  if (!ok) { put(id, () => null); tell(text, "danger"); return; }
  doneSteps.add(id);
  put(id, (t) => (t ? { ...t, state: "done", detail: text, p: 1 } : null));
  clearTimeout(timers.get(id));
  timers.set(id, setTimeout(() => put(id, (t) => (t && t.state !== "run" ? null : t ?? null)), ms));
}
export const tasks = {
  /** A process starts (or starts over): its card appears, or the existing one is reused. */
  start: (id: string, kind: TaskKind, title: string, detail = "") => { clearTimeout(timers.get(id)); doneSteps.delete(id); put(id, () => ({ id, kind, title, detail, p: null, t0: Date.now(), state: "run" })); },
  /** Progress (0..1, or null when unknown) and the step in words. */
  update: (id: string, p: number | null, detail?: string, title?: string) => put(id, (t) => (t ? { ...t, p, detail: detail ?? t.detail, title: title ?? t.title } : null)),
  /** Finished: a tick, then the card slides away. */
  done: (id: string, text = "Done") => finish(id, true, text, 600),
  /** Did not work: its reason, with OK. */
  fail: (id: string, text: string) => finish(id, false, text, 0),
  /** Gone without a word (nothing to report). */
  clear: (id: string) => { doneSteps.delete(id); put(id, () => null); },
  has: (id: string) => list.some((x) => x.id === id),
  /** A Talking Reel's Making (its title, line and steps), or the Beat Reel's ("") */
  mode: (m: "" | "talk" | "story") => { mode = m; emit(); },
  /** A new Reel is being made: nothing of the last one stays (its ticks, its steps, its line). Without this the Making
   * screen of a second Reel showed the first one's "Shubix AI" step ticked and its circle at 75% before falling back. */
  fresh: () => { timers.forEach((t) => clearTimeout(t)); timers.clear(); doneSteps.clear(); list = []; lineNow = ""; emit(); },
  /** The Making screen's line under its title (what Shubix AI uses) */
  note: (text: string) => { lineNow = text; emit(); },
};

/** Making a Reel: the page the Create flow (and Story Maker) shows from the moment Make is pressed until the Reel is
 * ready, as the website's (components/beat/BeatSync.tsx MakingScreen, board BS-Phone 4): a page of the flow, never a
 * popup. ✕ and Cancel call onCancel (the page asks first, as the website's); none: the work cannot be stopped. */
export function MakingScreen({ how = "ai", shots, noteFor, onCancel, words = (s) => s }: { how?: "ai" | "free";
  /** Match a Reel: how many cuts its Reel has (its own steps and words) */
  shots?: number;
  /** the note under the steps, from the shared flow (Shared/core make-flow.ts makingNote), in the person's words */
  noteFor?: (spent: boolean) => string; onCancel?: () => void; words?: (s: string) => string }) {
  const all = useSyncExternalStore(subscribe, () => list), line = useSyncExternalStore(subscribe, () => lineNow), mo = useSyncExternalStore(subscribe, () => mode);
  const kind: MakingKind = mo || (shots === undefined ? "beat" : "copy"), W = MAKING_WORDS[kind];
  // the circle and the time left move every second while the Reel is made
  const [now, setNow] = useState(() => Date.now()), [began] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  // the steps, how far, the time left and which step runs: ONE copy with the website's (Shared/core making.ts)
  const taskOf = (key: string) => all.find((t) => t.state === "run" && (t.id === key || (t.id === "flow" && t.kind === ({ song: "music", clips: "clips", ai: "ai" } as Record<string, TaskKind>)[key])));
  const steps = stepsOf({ kind, how, shots, engine: true, has: (id) => all.some((t) => t.id === id) || doneSteps.has(id) });
  const work = Object.fromEntries(steps.map(([id]) => { const t = taskOf(id); return [id, { run: !!t, done: !t && doneSteps.has(id), p: t?.p ?? null, detail: t?.detail, at: t?.t0 }]; }));
  const top = useRef(0);
  const { pct, left, stages, spent } = makingView({ steps, work, how, aiStep: aiStepOf(kind, true), now, began, peak: top.current, inOrder: kind === "talk" || kind === "story" });
  top.current = pct;
  const note = kind === "story" ? words("Keep Shubix open and the screen on.") : noteFor?.(spent) ?? "";
  return (
    <ThemeLayer className="flex-1 bg-background">
      <MakingPage title={words(W.title)} head={words(W.head)} line={`${line || words(W.line)}${left ? ` · ${words(left)}` : ""}`}
        pc={pct} steps={stages.map((x) => ({ ...x, text: words(x.text) }))} credits={words("Credits are used from here")} tips={MAKING_READ[kind].map(([a, b]) => [words(a), words(b)] as [string, string])} tipsTitle={words("While you wait")}
        note={note} cancel={words("Cancel")} onCancel={onCancel} />
    </ThemeLayer>
  );
}

type Stage = MakingStage;
/** the Making screen: ✕ and its name, the four steps as bars (the third gold), the ring with the scene and how far, the
 * steps with the one running spinning, While you wait, the note and Cancel at the bottom */
function MakingPage({ title, head, line, pc, steps, credits, tips, tipsTitle, note, cancel, onCancel }: { title: string; head: string; line: string; pc: number; steps: Stage[]; credits: string; tips: [string, string][]; tipsTitle: string; note: string; cancel: string; onCancel?: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <View className="flex-1" style={{ paddingBottom: insets.bottom }} accessibilityLiveRegion="polite">{/* (the app's frame already leaves the room at the top) */}
      <View className="h-[54px] flex-row items-center gap-3 px-3">
        <Pressable onPress={onCancel} disabled={!onCancel} accessibilityRole="button" accessibilityLabel={cancel} className="h-[38px] w-[38px] items-center justify-center rounded-xl bg-foreground/[0.08]"><Text className="text-[16px] text-foreground">✕</Text></Pressable>
        <Text numberOfLines={1} accessibilityRole="header" className="flex-1 font-display text-[17px] font-extrabold text-foreground">{title}</Text>
      </View>
      <ScrollView contentContainerClassName="gap-3 px-4 pb-4 pt-1">
        <View className="flex-row gap-1.5">{[0, 1, 2, 3].map((i) => <View key={i} className={`h-1 flex-1 rounded-sm ${i <= 2 ? "bg-accent" : "bg-foreground/[0.08]"}`} />)}</View>
        {/* the page's body: ONE copy with the website's (Shared/ui making); the ring and the turning mark are the app's own */}
        <MakingHead art={MAKING_ART} pct={pc} head={head} line={line} />
        <MakingSteps art={MAKING_ART} stages={steps} credits={credits} />
        <MakingTips tips={tips} title={tipsTitle} />
        <MakingNote text={note} />
      </ScrollView>
      <View className="px-4 pb-6 pt-3">
        <Pressable onPress={onCancel} disabled={!onCancel} accessibilityRole="button" className={`h-[56px] items-center justify-center rounded-[14px] border border-foreground/15 ${onCancel ? "active:opacity-80" : "opacity-50"}`}><Text className="text-[17px] font-bold text-foreground">{cancel}</Text></Pressable>
      </View>
    </View>
  );
}

/** a looping 0→1 value (native driver), for the ring's glow and scan and the turning mark */
function useLoop(ms: number) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => { const l = Animated.loop(Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.linear, useNativeDriver: true })); l.start(); return () => l.stop(); }, [v, ms]);
  return v;
}
/** the ring as the website's MK_RING: gold progress round a dark circle with the scene, a soft glow turning round it */
function AppRing({ pct: pc }: { pct: number }) {
  const glow = useLoop(2400), scan = useLoop(2000), size = 92, r = 43, c = 2 * Math.PI * r;
  return (
    <View className="items-center justify-center" style={{ width: size, height: size }}>
      {/* MK_RING::before: a soft gold light turning round the ring every 2.4s */}
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: -6, top: -6, width: size + 12, height: size + 12, transform: [{ rotate: glow.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}>
        <Svg width={size + 12} height={size + 12}>
          <Defs><RadialGradient id="mkglow" cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor="#ebc66e" stopOpacity={0.75} /><Stop offset="1" stopColor="#ebc66e" stopOpacity={0} /></RadialGradient></Defs>
          <Circle cx={(size + 12) * 0.32} cy={(size + 12) * 0.1} r={14} fill="url(#mkglow)" />
        </Svg>
      </Animated.View>
      <Svg width={size} height={size} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <Defs><RadialGradient id="mkscene" cx="40%" cy="40%" r="55%"><Stop offset="0" stopColor="#2fd6f0" stopOpacity={0.7} /><Stop offset="1" stopColor="#0e3a4f" stopOpacity={0.7} /></RadialGradient></Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(127,127,127,0.18)" strokeWidth={6} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="#ebc66e" strokeWidth={6} fill="none" strokeDasharray={`${c}`} strokeDashoffset={c * (1 - pc / 100)} />
        <Circle cx={size / 2} cy={size / 2} r={40} fill="#0a0910" />
        <Circle cx={size / 2} cy={size / 2} r={40} fill="url(#mkscene)" />
      </Svg>
      {/* MK_SCAN: a gold band of light moving down the scene every 2s */}
      <View pointerEvents="none" style={{ position: "absolute", width: 80, height: 80, borderRadius: 40, overflow: "hidden" }}>
        <Animated.View style={{ position: "absolute", left: 0, right: 0, height: 19, transform: [{ translateY: scan.interpolate({ inputRange: [0, 1], outputRange: [-24, 80] }) }] }}>
          <LinearGradient colors={["transparent", "rgba(235,198,110,0.35)", "transparent"]} style={{ flex: 1 }} />
        </Animated.View>
      </View>
      <Text className="font-display text-[22px] font-extrabold text-white" style={{ textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 20, textShadowOffset: { width: 0, height: 4 } }}>{pc}%</Text>
    </View>
  );
}
/** the step running: a gold circle turning (the website's STAGE_MK now) */
function AppSpin() {
  const spin = useLoop(900);
  return <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }} className="h-[22px] w-[22px] rounded-full border-2 border-accent border-r-transparent" />;
}
export const MAKING_ART: MakingArt = { Ring: AppRing, Spin: AppSpin };
