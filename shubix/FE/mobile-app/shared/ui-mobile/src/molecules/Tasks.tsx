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
// what the Making screen lists, in order (a process's id, its line)
const STEPS: [string, string][] = [["song", "Reading your song"], ["beats", "Checking every beat"], ["clips", "Preparing and analysing your clips"], ["ai", "Shubix AI editing your Reel"]];
// a Talking Reel's own steps (the website's talking Making screen, Shared/core talk-style.ts): its voice heard, the pauses
// cut, then Shubix AI's captions and the AI dub when they were asked for
const TALK_STEPS: [string, string][] = [["flow", "Hearing every word"], ["talk", "Cutting the pauses, music under your voice"]];
const TALK_MORE: [string, string][] = [["caps", "Shubix AI writing your captions"], ["dub", "AI dub: your talk in another voice"]];
// Story Maker's own steps (Shared/core story-style.ts STORY_MAKING_STEPS.pictures)
const STORY_STEPS: [string, string][] = [["pics", "Finding a picture for each scene"], ["voice", "Recording the narration"], ["build", "Building the scenes, captions in"]];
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

/** The Reel's circle (board BS-Phone 4): how far the whole Reel is, as the website (Shared/core beat-sync.ts makingPercent,
 * makingLeft): a step behind the one running counts done, a running step that cannot say how far it is creeps on with its
 * time; the time left for the whole Reel from the time so far */
function reelPercent(steps: { done: boolean; run: boolean; p: number | null; at: number }[], now: number) {
  const running = steps.reduce((at, t, i) => (t.run ? i : at), -1);
  const sum = steps.reduce((n, t, i) => n + (t.done || i < running ? 1 : t.run ? (t.p === null ? 0.9 * (1 - Math.exp(-Math.max(0, now - t.at) / 45_000)) : Math.min(1, Math.max(0, t.p))) : 0), 0);
  return Math.round((sum / steps.length) * 100);
}
function reelLeft(elapsed: number, pc: number) {
  if (pc < 5 || pc >= 100 || elapsed < 3) return "";
  const s = (elapsed * (100 - pc)) / pc;
  return s < 1.5 ? "almost done" : s < 60 ? `about ${Math.max(5, Math.round(s / 5) * 5)} s left` : `about ${Math.ceil(s / 60)} min left`;
}
/** Making a Reel: the page the Create flow (and Story Maker) shows from the moment Make is pressed until the Reel is
 * ready, as the website's (components/beat/BeatSync.tsx MakingScreen, board BS-Phone 4): a page of the flow, never a
 * popup. ✕ and Cancel call onCancel (the page asks first, as the website's); none: the work cannot be stopped. */
export function MakingScreen({ how = "ai", onCancel, words = (s) => s }: { how?: "ai" | "free"; onCancel?: () => void; words?: (s: string) => string }) {
  const all = useSyncExternalStore(subscribe, () => list), line = useSyncExternalStore(subscribe, () => lineNow), mo = useSyncExternalStore(subscribe, () => mode);
  const talk = mo === "talk", story = mo === "story";
  // the circle and the time left move every second while the Reel is made
  const [now, setNow] = useState(() => Date.now()), [began] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  // a talking Reel: its steps by their own ids, the later ones once they were started (or are done)
  const steps: [string, string][] = story ? STORY_STEPS : talk ? [...TALK_STEPS, ...TALK_MORE.filter(([id]) => all.some((t) => t.id === id) || doneSteps.has(id))] : STEPS;
  const taskOf = (key: string) => all.find((t) => t.state === "run" && (t.id === key || (t.id === "flow" && t.kind === ({ song: "music", clips: "clips", ai: "ai" } as Record<string, TaskKind>)[key])));
  const pc = reelPercent(steps.map(([id]) => { const t = taskOf(id); return { run: !!t, done: !t && doneSteps.has(id), p: t?.p ?? null, at: t?.t0 ?? now }; }), now);
  const reelTime = reelLeft((now - began) / 1000, pc);
  const stages = ((list: Stage[]) => {
    // between two steps nothing says it runs, the work goes on all the same: the next step spins, never a still circle
    // (as the website's BeatSync `next`; owner 2026-12-15: "the loader circle is stuck while crafting")
    if (list.some((x) => x.st === "now")) return list;
    const k = list.findIndex((x) => x.st !== "ok");
    return k < 0 ? list : list.map((x, i) => (i === k ? { ...x, st: "now" as const } : x));
  })(steps.map(([id, text], i) => {
    const runs = (key: string) => !!taskOf(key);
    const later = steps.slice(i + 1).some(([key]) => runs(key) || doneSteps.has(key));
    const on = runs(id) && !((talk || story) && later), ok = !on && (doneSteps.has(id) || later), t = taskOf(id);
    return { id, text: words(text), st: ok ? "ok" : on ? "now" : "wt", p: on ? t?.p ?? null : null, detail: on ? t?.detail : undefined, credits: how === "ai" && id === (talk ? "talk" : "ai") && !ok };
  }));
  // the website's note: Shubix AI started (its credits are used) / not yet / the Free edit
  const aiAt = stages.findIndex((x) => x.id === (talk ? "talk" : "ai")), spent = how === "ai" && aiAt >= 0 && stages.slice(aiAt).some((x) => x.st !== "wt");
  const note = story ? words("Keep Shubix open and the screen on.")
    : how === "free" ? words("Free edit · no credits used · made on this device, no internet needed.")
    : spent ? words("If Shubix fails, the credits come back; if you stop, they do not.")
    : words("Keep Shubix open and the screen on. If it fails, no credits are used.");
  const tipsOf = story ? STORY_TIPS : talk ? TALK_TIPS : MAKING_TIPS;
  return (
    <ThemeLayer className="flex-1 bg-background">
      <MakingPage title={words(story ? "Making your story" : talk ? "Making your Talking Reel" : "Making your Reel")} head={words(story ? "Making your story" : talk ? "Making your Talking Reel" : "Crafting your Reel")}
        line={`${line || words(story ? "Scene by scene." : talk ? "Pauses out, captions in." : "Every beat, every clip, every moment.")}${reelTime ? ` · ${words(reelTime)}` : ""}`}
        pc={pc} steps={stages} credits={words("Credits are used from here")} tips={tipsOf.map(([a, b]) => [words(a), words(b)] as [string, string])} tipsTitle={words("While you wait")}
        note={note} cancel={words("Cancel")} onCancel={onCancel} />
    </ThemeLayer>
  );
}

// what to read while the Reel is made (Shared/core beat-sync.ts MAKING_TIPS; the Talking Reel's and the story's own)
const MAKING_TIPS: [string, string][] = [
  ["Change it in your words.", "In the editor, chat with Shubix AI: \"make it faster\" or \"calmer start\"."],
  ["Post with the song as its own sound.", "Export \"Without the song\", then add the song in Instagram."],
  ["Want a shorter Reel?", "On Your song, switch Auto off and pick 15 s or 30 s."],
];
const TALK_TIPS: [string, string][] = [["Change it in your words.", "In the editor, chat with Shubix AI: \"shorter\" or \"bigger captions\"."], ["Every word stays yours.", "Only the pauses go; nothing you say is cut."]];
const STORY_TIPS: [string, string][] = [["Change any scene.", "In the editor, tap a scene to change its picture or words."]];

type Stage = { id: string; text: string; st: "ok" | "now" | "wt"; p: number | null; detail?: string; credits: boolean };
/** the Making screen: ✕ and its name, the four steps as bars (the third gold), the ring with the scene and how far, the
 * steps with the one running spinning, While you wait, the note and Cancel at the bottom */
function MakingPage({ title, head, line, pc, steps, credits, tips, tipsTitle, note, cancel, onCancel }: { title: string; head: string; line: string; pc: number; steps: Stage[]; credits: string; tips: [string, string][]; tipsTitle: string; note: string; cancel: string; onCancel?: () => void }) {
  const [tip, setTip] = useState(0), spin = useRef(new Animated.Value(0)).current, insets = useSafeAreaInsets();
  const glow = useRef(new Animated.Value(0)).current, scan = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loops = [[spin, 900], [glow, 2400], [scan, 2000]].map(([v, ms]) => Animated.loop(Animated.timing(v as Animated.Value, { toValue: 1, duration: ms as number, easing: Easing.linear, useNativeDriver: true })));
    loops.forEach((l) => l.start());
    return () => loops.forEach((l) => l.stop());
  }, [spin, glow, scan]);
  useEffect(() => { const t = setInterval(() => setTip((n) => (n + 1) % tips.length), 4500); return () => clearInterval(t); }, [tips.length]);
  const size = 92, r = 43, c = 2 * Math.PI * r;
  return (
    <View className="flex-1" style={{ paddingTop: insets.top, paddingBottom: insets.bottom }} accessibilityLiveRegion="polite">
      <View className="h-[54px] flex-row items-center gap-3 px-3">
        <Pressable onPress={onCancel} disabled={!onCancel} accessibilityRole="button" accessibilityLabel={cancel} className="h-[38px] w-[38px] items-center justify-center rounded-xl bg-foreground/[0.08]"><Text className="text-[16px] text-foreground">✕</Text></Pressable>
        <Text numberOfLines={1} accessibilityRole="header" className="flex-1 font-display text-[17px] font-extrabold text-foreground">{title}</Text>
      </View>
      <ScrollView contentContainerClassName="gap-3 px-4 pb-4 pt-1">
        <View className="flex-row gap-1.5">{[0, 1, 2, 3].map((i) => <View key={i} className={`h-1 flex-1 rounded-sm ${i <= 2 ? "bg-accent" : "bg-foreground/[0.08]"}`} />)}</View>
        <View className="flex-row items-center gap-3.5">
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
          <View className="min-w-0 flex-1">
            <Text className="text-[11px] font-extrabold uppercase tracking-[1.3px] text-accent">Shubix Studio</Text>
            <Text className="font-display text-[22px] font-extrabold text-foreground">{head}</Text>
            <Text className="text-[13.5px] text-muted">{line}</Text>
          </View>
        </View>
        <View className="gap-[9px] rounded-2xl border border-foreground/10 bg-foreground/[0.05] px-3.5 py-3">
          {steps.map((x) => (
            <View key={x.id} className={`flex-row gap-2.5 ${x.st === "now" ? "items-start" : "items-center"}`}>
              {x.st === "now"
                ? <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }} className="h-[22px] w-[22px] rounded-full border-2 border-accent border-r-transparent" />
                : <View className={`h-[22px] w-[22px] items-center justify-center rounded-full ${x.st === "ok" ? "bg-[#2ee6b0]" : "border-[1.5px] border-foreground/15"}`}>{x.st === "ok" && <Text className="text-[12px] font-black text-white">✓</Text>}</View>}
              <View className="flex-1 gap-[5px]">
                <Text className={`text-[13.5px] ${x.st === "wt" ? "text-muted" : "text-foreground"} ${x.st === "now" ? "font-bold" : ""}`}>{x.text}</Text>
                {x.credits && <Text className={`text-[11.5px] ${x.st === "now" ? "text-accent" : "text-muted"}`}>{credits}</Text>}
                {!!x.detail && <Text className="text-[11.5px] text-muted">{x.detail}</Text>}
                {x.p !== null && <View className="h-1 overflow-hidden rounded-[2px] bg-foreground/[0.08]"><View className="h-full bg-accent" style={{ width: `${Math.round(x.p * 100)}%` }} /></View>}
              </View>
            </View>
          ))}
        </View>
        <View className="gap-2 rounded-2xl border border-accent/30 bg-accent/10 px-3.5 py-3">
          <Text className="text-[11px] font-extrabold uppercase tracking-[1.3px] text-accent">{tipsTitle}</Text>
          <Text className="text-[13px] leading-[19px] text-foreground"><Text className="font-bold">{tips[tip % tips.length][0]}</Text> {tips[tip % tips.length][1]}</Text>
          <View className="flex-row gap-[5px]">{tips.map((_, i) => <View key={i} className={`h-1.5 rounded-[3px] ${i === tip % tips.length ? "w-4 bg-accent" : "w-1.5 bg-foreground/15"}`} />)}</View>
        </View>
        <Text className="text-center text-[11.5px] text-muted">{note}</Text>
      </ScrollView>
      <View className="px-4 pb-6 pt-3">
        <Pressable onPress={onCancel} disabled={!onCancel} accessibilityRole="button" className={`h-[56px] items-center justify-center rounded-[14px] border border-foreground/15 ${onCancel ? "active:opacity-80" : "opacity-50"}`}><Text className="text-[17px] font-bold text-foreground">{cancel}</Text></Pressable>
      </View>
    </View>
  );
}
