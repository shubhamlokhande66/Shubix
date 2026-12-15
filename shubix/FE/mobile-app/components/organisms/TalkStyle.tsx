/** Vlog / Talking video, the new design (the Vlog / Talking video canvas, approved 2026-12-14), the Android app's screens:
 * Start, Hearing your video, Your Reel (every choice made before making) and What Shubix did on Your Reel is ready. The
 * website draws the same (web-app components/organisms/ClipsFinder.tsx), with the same words (Shared core
 * lib/talk-style.ts). The work is the engine's own Talking Reel (nativeEngine.ts talk). */
import { GoldPulse } from "./home/Motion";
import { useRef, useState } from "react";
import { Pressable, ScrollView, Switch, View } from "react-native";
import { Text, TextInput } from "@mobile/ui-mobile";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import { useStudioText } from "@mobile/hooks";
import { Icon, useColors } from "@mobile/ui-mobile";
import { clock } from "@mobile/core/lib/beat-sync";
import { TALK_MANY_MIN, TALK_ONE_MAX, TALK_OPTIONS, TALK_START, TALK_WAYS, talkBeforeAfter, talkDidLine, type TalkDone } from "@mobile/core/lib/talk-style";
import type { ClipSettings } from "./CreateFlow";
import { findMoments, momentStatus, MOMENT_LENGTHS, type Moment, type MomentLength } from "../../lib/engine";

const GOLD = "#EBC66E";

/** the talking video, playing without sound, gold edged */
function TalkVideo({ uri, width }: { uri: string; width: number }) {
  const player = useVideoPlayer(uri, (p) => { p.muted = true; p.loop = true; p.play(); });
  return (
    <View style={{ width, aspectRatio: 9 / 16, borderRadius: 16, overflow: "hidden", borderWidth: 2, borderColor: "rgba(235,198,110,.6)", backgroundColor: "#000" }}>
      {uri ? <VideoView player={player} style={{ flex: 1 }} contentFit="cover" nativeControls={false} /> : null}
    </View>
  );
}

const Tick = ({ st }: { st: "ok" | "now" | "wt" }) => (
  <View className={`h-5 w-5 items-center justify-center rounded-full ${st === "ok" ? "bg-[#2ee6b0]" : st === "now" ? "border-2 border-accent" : "border border-foreground/20"}`}>{st === "ok" && <Icon name="check" size={11} stroke={3.4} color="#0a0910" />}</View>
);

/** Start (board TV-Phone 1): the talking Reel with its captions, what Shubix does to it, "Talk. We'll make it pop" */
export function TalkStart({ onPick }: { onPick?: () => void }) {
  const words = useStudioText();
  const tag = (t: string, style: object) => (
    <View key={t} style={[{ position: "absolute", borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, backgroundColor: GOLD }, style]}><Text className="text-[12px] font-extrabold text-[#1a1405]">{words(t)}</Text></View>
  );
  return (
    <View className="items-center gap-4 pt-2">
      <View style={{ width: 290, height: 240 }}>
        <View style={{ position: "absolute", left: 85, top: 0, width: 124, height: 220, borderRadius: 18, overflow: "hidden", borderWidth: 2, borderColor: "rgba(235,198,110,.7)" }}>
          <LinearGradient colors={["#2fd6f0", "#0e3a4f", "#06121a"]} start={{ x: 0.3, y: 0 }} end={{ x: 0.7, y: 1 }} style={{ flex: 1 }} />
          <View style={{ position: "absolute", left: "19%", bottom: 0, width: "62%", height: "58%", borderTopLeftRadius: 60, borderTopRightRadius: 60, backgroundColor: "rgba(0,0,0,.35)" }} />
          <View style={{ position: "absolute", left: 6, right: 6, bottom: "22%", flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 3 }}>
            {["THIS", "ONE", "TRICK", "SAVED", "ME"].map((w) => <Text key={w} style={{ fontSize: 12, fontWeight: "900", color: w === "TRICK" ? "#0a0910" : "#fff", backgroundColor: w === "TRICK" ? GOLD : "transparent", paddingHorizontal: w === "TRICK" ? 4 : 0, borderRadius: 4 }}>{w}</Text>)}
          </View>
        </View>
        {tag(TALK_START.tags[0], { left: 0, top: 50 })}
        {tag(TALK_START.tags[1], { right: 0, top: 110 })}
        {tag(TALK_START.tags[2], { left: 14, top: 180 })}
      </View>
      <Text className="text-center text-[30px] font-extrabold leading-[34px] text-foreground">{words(TALK_START.h1[0])}{"\n"}<Text className="text-accent">{words(TALK_START.h1[1])}</Text></Text>
      <View className="gap-2 self-stretch px-4">
        {TALK_START.checks.map((c) => (
          <View key={c} className="flex-row items-center gap-2.5"><Tick st="ok" /><Text className="flex-1 text-[14px] text-foreground">{words(c)}</Text></View>
        ))}
      </View>
      {/* the add box (the website's DROPREF): +, Add your video, its gold tag */}
      {onPick && (
        <Pressable onPress={onPick} accessibilityRole="button" className="h-[186px] items-center justify-center gap-1.5 self-stretch rounded-[22px] border-2 border-dashed border-accent/55 bg-accent/[0.06] px-4 active:opacity-80">
            <GoldPulse radius={22} />
          <View className="h-[58px] w-[58px] items-center justify-center rounded-full bg-accent"><Text className="text-[30px] font-extrabold text-on-accent">+</Text></View>
          <Text className="text-[19px] font-extrabold text-foreground">{words(TALK_START.drop)}</Text>
          <View className="mt-1 rounded-[9px] bg-accent px-2.5 py-[5px]"><Text className="text-[11.5px] font-extrabold text-on-accent">{words(TALK_START.dropTag)}</Text></View>
        </Pressable>
      )}
    </View>
  );
}

/** Hearing your video (board TV-Phone 2): the video with the steps beside it, while its clips are read */
export function TalkHearing({ uri, name, heard }: { uri: string; name: string; heard: boolean }) {
  const words = useStudioText();
  return (
    <View className="gap-4 pt-2">
      <View className="flex-row items-center gap-4">
        <TalkVideo uri={uri} width={104} />
        <View className="flex-1 gap-1">
          <Text className="text-[11px] font-extrabold uppercase tracking-[1.3px] text-accent">Shubix Studio</Text>
          <Text className="text-[22px] font-extrabold text-foreground">{words("Hearing your video")}</Text>
          <Text numberOfLines={1} className="text-[13px] text-muted">{name}</Text>
        </View>
      </View>
      <View className="gap-2.5 rounded-2xl border border-foreground/10 bg-foreground/[0.05] px-3.5 py-3">
        <View className="flex-row items-center gap-2.5"><Tick st={heard ? "ok" : "now"} /><Text className="flex-1 text-[14px] font-extrabold text-foreground">{words("Reading your video")}</Text></View>
        <View className="flex-row items-center gap-2.5"><Tick st={heard ? "now" : "wt"} /><Text className={`flex-1 text-[14px] ${heard ? "font-extrabold text-foreground" : "text-muted"}`}>{words("Listening for your voice")}</Text></View>
      </View>
      <Text className="text-center text-[11.5px] text-muted">{words("Nothing is uploaded: your original is exported at the end.")}</Text>
    </View>
  );
}

const CAP_LANGS = [["", "Auto"], ["hi", "Hindi"], ["en", "English"], ["mr", "Marathi"], ["gu", "Gujarati"], ["pa", "Punjabi"], ["bn", "Bengali"], ["ta", "Tamil"], ["te", "Telugu"]] as const;
const DUBS = [["", "Off"], ["en", "English"], ["hi", "Hindi"], ["mr", "Marathi"], ["hinglish", "Hinglish"], ["gu", "Gujarati"], ["bn", "Bengali"], ["ta", "Tamil"], ["te", "Telugu"], ["pa", "Punjabi"]] as const;
export const CAP_LANG_NAMES: Record<string, string> = Object.fromEntries(CAP_LANGS.filter(([v]) => v));

/** Your Reel (board TV-Phone 3): the video's bar, then every choice before making: captions, the language spoken,
 * pictures for what is said, AI dub */
export function TalkReel({ uri, name, seconds, clips, settings, onSettings, onAnother, onMoment, onSignIn }: { uri: string; name: string; seconds: number; clips: number; settings: ClipSettings; onSettings: (s: Partial<ClipSettings>) => void; onMoment?: (m: Moment) => Promise<void>; onSignIn?: () => void; onAnother: () => void }) {
  const words = useStudioText(), look = useColors(), [scriptOpen, setScriptOpen] = useState(false);
  const capsOn = settings.captions !== false, script = settings.script ?? "";
  // Several Reels from one long video (board TV-Phone 5-6, the website's ClipsFinder): up to 3 min one Reel, from 45 s many
  const canOne = seconds <= TALK_ONE_MAX, canMany = clips === 1 && seconds >= TALK_MANY_MIN && !!onMoment;
  const many = canMany && (!canOne || settings.way === "many"), way = many ? "many" : "one";
  const [length, setLength] = useState<MomentLength>("medium"), [count, setCount] = useState(6);
  const [stage, setStage] = useState<{ label: string; pct: number } | null>(null), [moments, setMoments] = useState<Moment[] | null>(null);
  const [by, setBy] = useState<"ai" | "simple" | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState<number | null>(null);
  const ac = useRef<AbortController | null>(null);
  const chip = (label: string, on: boolean, press: () => void, off = false) => (
    <Pressable key={label} onPress={press} disabled={off} accessibilityRole="button" accessibilityState={{ selected: on }} className={`rounded-full border px-3 py-1.5 ${on ? "border-accent bg-accent" : "border-foreground/15"}`}>
      <Text className={`text-[12px] font-semibold ${on ? "text-black" : "text-foreground"}`}>{words(label)}</Text>
    </Pressable>
  );
  async function find() {
    ac.current?.abort(); const ctl = new AbortController(); ac.current = ctl;
    setError(""); setMoments(null);
    try {
      const r = await findMoments({ uri, seconds, lang: settings.capLang ?? "", length, count, signal: ctl.signal, onStage: (label, pct) => { if (!ctl.signal.aborted) setStage({ label, pct }); } });
      if (ctl.signal.aborted) return;
      setStage(null); setMoments(r.clips); setBy(r.by);
      if (!r.clips.length) setError("No moment of this length stands on its own. Try another length.");
    } catch (e) {
      setStage(null);
      if ((e as { name?: string })?.name === "AbortError" || ctl.signal.aborted) return;
      const st = momentStatus(e);
      if (st === 401 && onSignIn) return onSignIn();
      setError(st === 402 || st === 403 ? (e as Error).message || "Several Reels is part of the Editor and Pro plans." : (e as Error).message || "Something went wrong. Please try again.");
    }
  }
  async function makeFrom(i: number) {
    const c = moments?.[i];
    if (!c || busy !== null || !onMoment) return;
    setBusy(i); setError("");
    try { await onMoment(c); } catch (e) { setError((e as Error).message || "This moment could not be cut. Please try again."); } finally { setBusy(null); }
  }
  const opt = (icon: string, [title, hint]: readonly [string, string], right: React.ReactNode, credits = false, first = false) => (
    <View className={`flex-row items-center gap-2.5 py-2.5 ${first ? "" : "border-t border-foreground/10"}`}>
      <View className="h-8 w-8 items-center justify-center rounded-[10px] bg-accent/15"><Text className="text-[14px] font-extrabold text-accent">{icon}</Text></View>
      <View className="min-w-0 flex-1">
        <Text className="text-[13px] font-bold text-foreground">{words(title)}{credits ? <Text className="text-[10px] font-extrabold text-[#B9A6FF]">{"  "}{words("Credits")}</Text> : null}</Text>
        <Text className="text-[11px] text-muted">{words(hint)}</Text>
      </View>
      {right}
    </View>
  );
  const chips = (list: readonly (readonly [string, string])[], val: string, set: (v: string) => void) => (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingLeft: 42, paddingBottom: 10 }}>
      {list.map(([v, l]) => { const on = val === v; return (
        <Pressable key={v} onPress={() => set(v)} accessibilityRole="button" accessibilityState={{ selected: on }} className={`rounded-full border px-3 py-1.5 ${on ? "border-accent bg-accent" : "border-foreground/15"}`}>
          <Text className={`text-[12px] font-semibold ${on ? "text-black" : "text-foreground"}`}>{words(l)}</Text>
        </Pressable>); })}
    </ScrollView>
  );
  return (
    <View className="gap-3 pt-1">
      <View className="flex-row items-center gap-2.5 rounded-2xl border border-foreground/10 bg-foreground/[0.05] px-2.5 py-2">
        <TalkVideo uri={uri} width={44} />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-[13px] font-bold text-foreground">{clips > 1 ? words("{n} clips", { n: clips }) : name} · {clock(seconds)}</Text>
          <Text className="text-[11px] text-muted">{words("Voice heard ✓")} · <Text onPress={onAnother} className="font-extrabold text-accent">{words("Another video")}</Text></Text>
        </View>
      </View>
      {canOne && canMany && (
        <View accessibilityRole="radiogroup" className="flex-row gap-1 rounded-[14px] bg-surface p-1">
          {(["one", "many"] as const).map((w) => { const on = way === w; return (
            <Pressable key={w} onPress={() => onSettings({ way: w })} disabled={!!stage || busy !== null} accessibilityRole="radio" accessibilityState={{ checked: on }}
              className={`flex-1 items-center rounded-[10px] px-1.5 py-2.5 ${on ? "bg-accent" : ""}`}>
              <Text className={`text-[12.5px] font-bold ${on ? "text-black" : "text-muted"}`}>{words(TALK_WAYS[w])}</Text>
            </Pressable>); })}
        </View>
      )}
      {many && (
        <View className="gap-2.5">
          <View className="flex-row flex-wrap items-center gap-1.5"><Text className="mr-1 text-[12.5px] font-bold text-foreground">{words("Length")}</Text>
            {MOMENT_LENGTHS.map(([v, l]) => chip(l, length === v, () => setLength(v), !!stage))}</View>
          <View className="flex-row flex-wrap items-center gap-1.5"><Text className="mr-1 text-[12.5px] font-bold text-foreground">{words("How many")}</Text>
            {[3, 4, 5, 6, 8, 10].map((n) => chip(String(n), count === n, () => setCount(n), !!stage))}</View>
          {stage ? (
            <View className="gap-2 rounded-[14px] border border-accent/35 bg-accent/10 p-2.5">
              <Text className="text-[13px] font-extrabold text-foreground">✦ {words("Shubix AI is finding your best moments")}</Text>
              <Text className="text-[11.5px] text-muted">{words(stage.label)} · {Math.round(stage.pct)}%</Text>
              <View className="h-1.5 overflow-hidden rounded-full bg-foreground/10"><View className="h-full rounded-full bg-accent" style={{ width: `${Math.max(3, stage.pct)}%` }} /></View>
              <Pressable onPress={() => { ac.current?.abort(); setStage(null); }} accessibilityRole="button" className="items-center rounded-full border border-foreground/15 py-2"><Text className="text-[12.5px] font-bold text-foreground">{words("Stop")}</Text></Pressable>
            </View>
          ) : (
            <Pressable onPress={() => void find()} disabled={busy !== null} accessibilityRole="button" className={`items-center rounded-full py-3 ${busy !== null ? "bg-foreground/10" : "bg-accent"}`}>
              <Text className="text-[14px] font-extrabold text-black">{words(moments ? "Find again" : "✦ Find the best moments")}</Text>
            </Pressable>
          )}
          {error ? <Text className="rounded-xl bg-[#FFC48A]/15 px-3 py-2 text-[12px] text-[#FFC48A]">{words(error)}</Text> : null}
          {moments && moments.length > 0 && (
            <View className="gap-2">
              <View className="flex-row items-baseline"><Text className="flex-1 text-[15px] font-extrabold text-foreground">{words("{n} moments found", { n: moments.length })}</Text>
                <Text className="text-[11px] text-muted">{words(by === "ai" ? "Picked by Shubix AI · best first" : "Quick picks · best first")}</Text></View>
              {moments.map((c, i) => (
                <View key={`${c.start}-${c.end}`} className="gap-1 rounded-[14px] border border-foreground/10 bg-foreground/[0.05] p-2.5">
                  <Text className="text-[13px] font-bold leading-snug text-foreground">“{c.title}”</Text>
                  <Text className="text-[11px] text-muted">{clock(c.start)}–{clock(c.end)} · {Math.round(c.end - c.start)} s{c.hook && c.hook !== c.title ? ` · ${words("Hook")}: “${c.hook}”` : ""}</Text>
                  <View className="flex-row items-center gap-1.5">
                    <View className="rounded-[6px] bg-[#2ee6b0]/15 px-1.5 py-0.5"><Text className="text-[10px] font-extrabold text-[#2ee6b0]">{words("Hook")} {c.score}</Text></View>
                    <View className="flex-1" />
                    {busy === i ? <Text className="text-[11.5px] font-bold text-accent">{words("Cutting…")}</Text>
                      : <Pressable onPress={() => void makeFrom(i)} disabled={busy !== null} accessibilityRole="button" className="rounded-full bg-accent px-3 py-1.5"><Text className="text-[12px] font-extrabold text-black">{words("✦ Make")}</Text></Pressable>}
                  </View>
                </View>
              ))}
            </View>
          )}
          <Text className="text-[11.5px] text-muted">{words("Each Reel gets your settings: captions, language, pictures, dub.")}</Text>
        </View>
      )}
      <View className="rounded-2xl border border-foreground/10 bg-foreground/[0.05] px-3.5">
        <View className="flex-row items-baseline gap-2 pt-2.5 pb-0.5"><Text className="flex-1 text-[15px] font-extrabold text-foreground">{words(many ? "Your Reels" : "Your Reel")}</Text><Text className="text-[11px] text-muted">{words("Change any of it later")}</Text></View>
        {opt("Aa", TALK_OPTIONS.captions, <Switch value={settings.captions !== false} onValueChange={(captions) => onSettings({ captions })} trackColor={{ true: look.accent }} />, false, true)}
        {capsOn && opt("✦", TALK_OPTIONS.aiCaps, <Switch value={settings.aiCaps !== false} onValueChange={(aiCaps) => onSettings({ aiCaps })} trackColor={{ true: look.accent }} />, settings.aiCaps !== false)}
        {capsOn && opt("✎", TALK_OPTIONS.script,
          <Pressable onPress={() => setScriptOpen((o) => !o)} accessibilityRole="button" className="rounded-full border border-foreground/15 px-3 py-1.5">
            <Text className="text-[12px] font-bold text-accent">{words(scriptOpen ? "Done" : script.trim() ? "Edit" : "+ Add")}</Text>
          </Pressable>)}
        {capsOn && scriptOpen && (
          <View className="pb-2.5 pl-[42px]">
            {/* the words as written: Shubix AI spells the captions so (names, numbers, brand words) */}
            <TextInput value={script} onChangeText={(v) => onSettings({ script: v.slice(0, 6000) })} multiline accessibilityLabel={words("Your script")} placeholder={words("Paste what you say in the video")}
              placeholderTextColor={look.muted} className="min-h-[96px] rounded-xl border border-foreground/15 px-3 py-2 text-[13px] text-foreground" style={{ textAlignVertical: "top" }} />
          </View>
        )}
        {opt("🎙", TALK_OPTIONS.lang, null)}
        {chips(CAP_LANGS, settings.capLang ?? "", (capLang) => onSettings({ capLang }))}
        {opt("▦", TALK_OPTIONS.broll, <Switch value={!!settings.broll} onValueChange={(broll) => onSettings({ broll })} trackColor={{ true: look.accent }} />, true)}
        {opt("〜", TALK_OPTIONS.dub, null, !!settings.dub)}
        {chips(DUBS, settings.dub ?? "", (dub) => onSettings({ dub }))}
      </View>
    </View>
  );
}

/** What Shubix did (board TV-Phone 7): the talk before and after, the parts kept along the whole video, the pauses cut
 * between them in red */
export function TalkDoneCard({ d }: { d: TalkDone }) {
  const words = useStudioText();
  const gaps: [number, number][] = [];
  let at = 0;
  for (const [a, b] of d.kept) { if (a - at > 0.05) gaps.push([at, a]); at = Math.max(at, b); }
  if (d.total - at > 0.05) gaps.push([at, d.total]);
  return (
    <View className="gap-2 rounded-[14px] border border-accent/35 bg-accent/10 p-2.5">
      <View className="flex-row items-center gap-2">
        <Text className="flex-1 text-[14px] font-extrabold text-foreground">{words("What Shubix did")}</Text>
        <View className="rounded-[8px] bg-[#2ee6b0]/15 px-2 py-0.5"><Text className="text-[12px] font-extrabold text-[#2ee6b0]">{talkBeforeAfter(d)}</Text></View>
      </View>
      <View style={{ height: 20, borderRadius: 7, overflow: "hidden", backgroundColor: "rgba(235,198,110,.55)" }}>
        {d.total > 0 && gaps.map(([a, b]) => <View key={a} style={{ position: "absolute", top: 0, bottom: 0, left: `${(a / d.total) * 100}%`, width: `${Math.max(0.4, ((b - a) / d.total) * 100)}%`, backgroundColor: "rgba(255,107,107,.75)" }} />)}
      </View>
      <Text className="text-[11.5px] text-muted">{words(talkDidLine(d) || "Every take kept in order")}</Text>
    </View>
  );
}
