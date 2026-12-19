/** Vlog / Talking video, the new design (the Vlog / Talking video canvas, approved 2026-12-14), the Android app's screens:
 * Start, Hearing your video, Your Reel (every choice made before making) and What Shubix did on Your Reel is ready. The
 * website draws the same (web-app components/organisms/ClipsFinder.tsx), with the same words (Shared core
 * lib/talk-style.ts). The work is the engine's own Talking Reel (nativeEngine.ts talk). */
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text, TextInput } from "@mobile/ui-mobile";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import { useStudioText } from "@mobile/hooks";
import { MAKING_ART, useColors } from "@mobile/ui-mobile";
import { clock } from "@mobile/core/lib/beat-sync";
import { TALK_MANY_MIN, TALK_ONE_MAX, TALK_START, hearStages, type Moment, type MomentLength } from "@mobile/core/lib/talk-style";
import { CAPTION_LANGS, DUB_LANGS } from "@mobile/video-engine";
import { StartChecks } from "@shubix/ui/create";
import { MomentCard, MomentChoices, MomentsHead, TalkSettings, TalkWays } from "@shubix/ui/create/talk";
import { MakingSteps } from "@shubix/ui/making";
import type { ClipSettings } from "./CreateFlow";
import { findMoments, momentStatus } from "../../lib/engine";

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

/** Start (board TV-Phone 1): the talking Reel with its captions, what Shubix does to it, "Talk. We'll make it pop" */
export function TalkStart(_: { onPick?: () => void }) {
  const words = useStudioText(), gold = useColors().accent;   // (the look's gold: the light look's is darker, to be read)
  const tag = (t: string, style: object) => (
    <View key={t} style={[{ position: "absolute", height: 32, justifyContent: "center", borderRadius: 10, paddingHorizontal: 12, borderWidth: 1, borderColor: gold, backgroundColor: gold + "29" }, style]}><Text className="text-[12.5px] font-bold" style={{ color: gold }}>{words(t)}</Text></View>
  );
  return (
    <View className="items-center gap-4 pt-2">
      {/* the website's HERO (300 high, up to 330 wide): the Reel in its turning-colour ring (purple, pink, gold) */}
      <View style={{ width: 330, maxWidth: "100%", height: 300 }}>
        <View style={{ position: "absolute", left: "50%", marginLeft: -81, top: 0, width: 162, borderRadius: 26, padding: 2, overflow: "hidden" }}>
          <LinearGradient colors={["#8b6cff", "#ff4f9a", "#ebc66e"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={{ width: 158, height: 281, borderRadius: 24, overflow: "hidden", borderWidth: 4, borderColor: "#12101b" }}>
          <LinearGradient colors={["#2fd6f0", "#0e3a4f", "#06121a"]} start={{ x: 0.3, y: 0 }} end={{ x: 0.7, y: 1 }} style={{ flex: 1 }} />
          <View style={{ position: "absolute", left: "50%", marginLeft: -21, top: "30%", width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(0,0,0,.35)" }} />
          <View style={{ position: "absolute", left: "19%", bottom: 0, width: "62%", height: "50%", borderTopLeftRadius: 60, borderTopRightRadius: 60, backgroundColor: "rgba(0,0,0,.35)" }} />
          <View style={{ position: "absolute", left: 6, right: 6, bottom: "22%", flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 3 }}>
            {["THIS", "ONE", "TRICK", "SAVED", "ME"].map((w) => <Text key={w} style={{ fontSize: 13, fontWeight: "900", color: w === "TRICK" ? "#0a0910" : "#fff", backgroundColor: w === "TRICK" ? GOLD : "transparent", paddingHorizontal: w === "TRICK" ? 4 : 0, borderRadius: 4 }}>{w}</Text>)}
          </View>
        </View>
        </View>
        {tag(TALK_START.tags[0], { left: "4%", top: "18%" })}
        {tag(TALK_START.tags[1], { right: "2%", top: "44%" })}
        {tag(TALK_START.tags[2], { left: "8%", bottom: "14%" })}
      </View>
      <Text className="text-center font-display text-[30px] font-extrabold leading-[33px] text-foreground">{words(TALK_START.h1[0])}{"\n"}<Text className="text-accent">{words(TALK_START.h1[1])}</Text></Text>
      <View className="self-stretch px-4"><StartChecks items={TALK_START.checks.map((c) => words(c))} /></View>
      {/* (the website's drop box is for computers only: on a phone the bottom button adds the video) */}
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
      <MakingSteps art={MAKING_ART} stages={hearStages(heard).map((x) => ({ ...x, text: words(x.text), detail: x.detail && words(x.detail) }))} credits="" label={words("Steps")} />
      <Text className="text-center text-[11.5px] text-muted">{words("Nothing is uploaded: your original is exported at the end.")}</Text>
    </View>
  );
}

const CAP_LANGS = CAPTION_LANGS, DUBS = [["", "Off"], ...DUB_LANGS] as const;   // (video-engine dub.ts: the one list, website and app)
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
        <TalkWays way={way} off={!!stage || busy !== null} onPick={(w) => onSettings({ way: w })} say={words} />
      )}
      {many && (
        <View className="gap-2.5">
          <MomentChoices length={length} count={count} off={!!stage} onLength={setLength} onCount={setCount} say={words} />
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
              <MomentsHead n={moments.length} by={by} say={words} />
              {moments.map((c, i) => <MomentCard key={`${c.start}-${c.end}`} m={c} off={busy !== null} busy={busy === i ? words("Cutting…") : undefined} onMake={() => void makeFrom(i)} say={words} />)}
            </View>
          )}
          <Text className="text-[11.5px] text-muted">{words("Each Reel gets your settings: captions, language, pictures, dub.")}</Text>
        </View>
      )}
      <TalkSettings title={many ? "Your Reels" : "Your Reel"} say={words} langs={CAP_LANGS} dubs={DUBS}
        value={{ captions: capsOn, aiCaps: settings.aiCaps !== false, lang: settings.capLang ?? "", broll: !!settings.broll, dub: settings.dub ?? "" }}
        onChange={({ lang, ...c }) => onSettings(lang === undefined ? c : { ...c, capLang: lang })}
        hasScript={!!script.trim()} scriptWord={scriptOpen ? "Done" : script.trim() ? "Edit" : "+ Add"} onScript={() => setScriptOpen((o) => !o)}
        script={scriptOpen && (
          <View className="pb-2.5 pl-[42px]">
            {/* the words as written: Shubix AI spells the captions so (names, numbers, brand words) */}
            <TextInput value={script} onChangeText={(v) => onSettings({ script: v.slice(0, 6000) })} multiline accessibilityLabel={words("Your script")} placeholder={words("Paste what you say in the video")}
              placeholderTextColor={look.muted} className="min-h-[96px] rounded-xl border border-foreground/15 px-3 py-2 text-[13px] text-foreground" style={{ textAlignVertical: "top" }} />
          </View>
        )} />
    </View>
  );
}
