import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { router } from "expo-router";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";
import { useStudioText } from "@mobile/hooks";
import { OPEN_STEPS, OPEN_TIPS, makingLeft, makingPercent } from "@mobile/core/lib/beat-sync";
import { AdBanner } from "../molecules/AdBanner";

/** Opening a saved Reel (My Reels, Home's drafts): a page as the website's (boards BS-Phone 10), never an empty screen
 * while the draft is read and the preview gets its clips ready. `at`: the step on now ("find" until the draft is read,
 * then "clips" until the preview has loaded it); `failed`: the Reel could not be opened (Try again / Back to My Reels).
 * Its steps creep on with their time (the preview cannot say how far it is). */
/** `fresh`: the Reel was just made (Making → the editor): not one opened from My Reels, so "Shubix Studio" above its
 * title, as the Making page's (it said "My Reels" right after Making, owner's phone 2026-12-19) */
export function OpeningScreen({ at, name, clips, seconds, failed, onRetry, fresh }: { at: "find" | "clips"; name?: string; clips?: number; seconds?: number; failed?: boolean; onRetry?: () => void; fresh?: boolean }) {
  const words = useStudioText();
  const began = useRef(Date.now()), since = useRef<Record<string, number>>({});
  const [now, setNow] = useState(() => Date.now()), [tip, setTip] = useState(0);
  useEffect(() => { const a = setInterval(() => setNow(Date.now()), 1000), b = setInterval(() => setTip((n) => (n + 1) % OPEN_TIPS.length), 4500); return () => { clearInterval(a); clearInterval(b); }; }, []);
  since.current[at] ??= Date.now();
  // the draft read: its clips found and its song with it; the preview loading: the clips, then the edit back on them
  const ids = OPEN_STEPS.map(([id]) => id as string), cur = at === "find" ? 0 : 2;
  const tasks = Object.fromEntries(ids.map((id, i) => [id, i < cur ? { run: false, done: true, p: 1 } : i === cur ? { run: true, done: false, p: null, at: since.current[at] } : { run: false, done: false, p: null }]));
  const pct = Math.min(99, makingPercent(ids, tasks, now)), left = makingLeft((now - began.current) / 1000, pct);
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  const meta = [name, clips ? `${clips} ${words(clips === 1 ? "clip" : "clips")}` : "", seconds ? clock(seconds) : "", left].filter(Boolean).join(" · ");
  const back = () => router.replace("/reels");
  const size = 92, band = 6, r = (size - band) / 2, len = 2 * Math.PI * r;
  return (
    <View className="absolute inset-0 z-50 bg-background" accessibilityLiveRegion="polite">
      <View className="h-[52px] flex-row items-center gap-2 px-3">
        <Pressable onPress={back} accessibilityRole="button" accessibilityLabel={words("Back to My Reels")} className="h-9 w-9 items-center justify-center rounded-[11px] bg-surface-2"><Text className="text-[15px] text-foreground">✕</Text></Pressable>
        <Text numberOfLines={1} className="flex-1 text-[17px] font-extrabold text-foreground">{words("Opening your Reel")}</Text>
      </View>
      <ScrollView contentContainerClassName="gap-3 px-4 pb-4">
        <View className="flex-row items-center gap-3.5">
          <View className="items-center justify-center" style={{ width: size, height: size }}>
            <Svg width={size} height={size} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
              <Defs><RadialGradient id="oscene" cx="40%" cy="40%" r="55%"><Stop offset="0" stopColor="#2fd6f0" stopOpacity={0.7} /><Stop offset="1" stopColor="#0e3a4f" stopOpacity={0.7} /></RadialGradient></Defs>
              <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(127,127,127,0.18)" strokeWidth={band} fill="none" />
              <Circle cx={size / 2} cy={size / 2} r={r} stroke="#ebc66e" strokeWidth={band} fill="none" strokeDasharray={len} strokeDashoffset={len * (1 - pct / 100)} />
              <Circle cx={size / 2} cy={size / 2} r={40} fill="#0a0910" />
              <Circle cx={size / 2} cy={size / 2} r={40} fill="url(#oscene)" />
            </Svg>
            <Text className="font-display text-[22px] font-extrabold text-white">{pct}%</Text>
          </View>
          <View className="flex-1">
            <Text className="text-[11px] font-extrabold uppercase tracking-[1.3px] text-accent">{words(fresh ? "Shubix Studio" : "My Reels")}</Text>
            <Text className="font-display text-[22px] font-extrabold text-foreground">{words("Opening your Reel")}</Text>
            <Text numberOfLines={1} className="text-[13px] text-muted">{meta || words("Getting the song and the clips")}</Text>
          </View>
        </View>
        <View className="gap-[9px] rounded-2xl border border-border bg-surface px-3.5 py-3">
          {OPEN_STEPS.map(([id, t], i) => {
            const st = i < cur ? "ok" : i === cur ? "now" : "wt";
            return (
              <View key={id} className="flex-row items-center gap-2.5">
                <View className={`h-[22px] w-[22px] items-center justify-center rounded-full ${st === "ok" ? "bg-success" : st === "now" ? "border-2 border-accent" : "border border-border"}`}>{st === "ok" && <Text className="text-[12px] font-black text-white">✓</Text>}</View>
                <Text className={`flex-1 text-[13.5px] ${st === "wt" ? "text-muted" : "text-foreground"} ${st === "now" ? "font-bold" : ""}`}>{words(t)}</Text>
              </View>
            );
          })}
        </View>
        <View className="gap-2 rounded-2xl border border-accent/30 bg-accent/10 px-3.5 py-3">
          <Text className="text-[11px] font-extrabold uppercase tracking-[1.3px] text-accent">{words("While you wait")}</Text>
          <Text className="text-[13px] leading-[19px] text-foreground"><Text className="font-bold">{words(OPEN_TIPS[tip][0])}</Text> {words(OPEN_TIPS[tip][1])}</Text>
          <View className="flex-row gap-[5px]">{OPEN_TIPS.map((_, i) => <View key={i} className={`h-1.5 rounded-[3px] ${i === tip ? "w-4 bg-accent" : "w-1.5 bg-border"}`} />)}</View>
        </View>
        <AdBanner place="reels" />
        <Text className="text-center text-[11.5px] text-muted">{words("Nothing is changed while it opens. Keep Shubix open.")}</Text>
      </ScrollView>
      <View className="px-4 pb-4 pt-2">
        <Pressable onPress={back} accessibilityRole="button" className="h-[46px] items-center justify-center rounded-[14px] border border-border active:opacity-80"><Text className="text-[15px] font-extrabold text-foreground">{words("Back to My Reels")}</Text></Pressable>
      </View>
      {failed && (
        <View className="absolute inset-0 items-center justify-center bg-black/60 p-4">
          <View className="w-full gap-3 rounded-3xl border border-border bg-surface p-5">
            <Text className="font-display text-[19px] font-extrabold text-foreground">{words("This Reel could not be opened")}</Text>
            <Text className="text-[13.5px] text-muted">{words("Its song or clips are no longer on this phone. Try again, or go back to My Reels.")}</Text>
            {onRetry && <Pressable onPress={onRetry} accessibilityRole="button" className="h-[46px] items-center justify-center rounded-[14px] bg-accent active:opacity-80"><Text className="text-[15px] font-extrabold text-on-accent">{words("Try again")}</Text></Pressable>}
            <Pressable onPress={back} accessibilityRole="button" className="h-[46px] items-center justify-center rounded-[14px] border border-border active:opacity-80"><Text className="text-[15px] font-extrabold text-foreground">{words("Back to My Reels")}</Text></Pressable>
          </View>
        </View>
      )}
    </View>
  );
}
