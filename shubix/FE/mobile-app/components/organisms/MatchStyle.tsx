/** Match a Reel's Style, the new design (the Match a Reel canvas, approved 2026-12-14), the Android app's screens: Start,
 * reading the Reel, its style found, its texts, and the Reel's bar over Your clips. The website draws the same
 * (web-app components/beat/BeatSync.tsx MatchFlow), with the same words (Shared core lib/match-style.ts). The work is the
 * engine's own Copy a Reel (nativeEngine.ts ref / refNow). */
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, Switch, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { LinearGradient } from "expo-linear-gradient";
import { useVideoPlayer, VideoView } from "expo-video";
import { useStudioText } from "@mobile/hooks";
import { Gold, Icon, useColors } from "@mobile/ui-mobile";
import { clock, plural } from "@mobile/core/lib/beat-sync";
import { MATCH_NOTE, MATCH_START, NOTHING_UPLOADED, READ_STEPS, readStepOf, refBarLine, shotsNeeded } from "@mobile/core/lib/match-style";
import type { RefNow } from "../../lib/engine";

/** the Reel being matched, as the engine read it (null: not yet) */
export type RefInfo = RefNow & { shots: number; bpm: number; name: string; uri: string };

/** the Reel, playing without sound, gold edged */
export function RefReel({ uri, width }: { uri: string; width: number }) {
  const player = useVideoPlayer(uri, (p) => { p.muted = true; p.loop = true; p.play(); });
  return (
    <View style={{ width, aspectRatio: 9 / 16, borderRadius: 16, overflow: "hidden", borderWidth: 2, borderColor: "rgba(235,198,110,.6)", backgroundColor: "#000" }}>
      {uri ? <VideoView player={player} style={{ flex: 1 }} contentFit="cover" nativeControls={false} /> : null}
    </View>
  );
}

/** Start (board MR-1): three Reels fanned out, "Love a Reel? Make yours just like it", what happens, ticked */
export function MatchStart() {
  const words = useStudioText();
  const card = (colors: [string, string, string], style: object, big = false) => (
    <View style={[{ position: "absolute", width: big ? 120 : 96, height: big ? 214 : 176, borderRadius: 18, overflow: "hidden", borderWidth: big ? 2 : 0, borderColor: "rgba(235,198,110,.7)" }, style]}>
      <LinearGradient colors={colors} start={{ x: 0.3, y: 0 }} end={{ x: 0.7, y: 1 }} style={{ flex: 1 }} />
      <View style={{ position: "absolute", left: "19%", bottom: 0, width: "62%", height: "58%", borderTopLeftRadius: 60, borderTopRightRadius: 60, backgroundColor: "rgba(0,0,0,.35)" }} />
    </View>
  );
  return (
    <View className="items-center gap-4 pt-2">
      <View style={{ width: 280, height: 230 }}>
        {card(["#ffb36b", "#8a3a8f", "#1a0c26"], { left: 8, top: 22, transform: [{ rotate: "-9deg" }] })}
        {card(["#ff7ab6", "#7a1d4f", "#14060f"], { right: 8, top: 22, transform: [{ rotate: "9deg" }] })}
        {card(["#2fd6f0", "#0e3a4f", "#06121a"], { left: 80, top: 6 }, true)}
      </View>
      <Text className="text-center text-[30px] font-extrabold leading-[34px] text-foreground">{words(MATCH_START.h1[0])}{"\n"}<Text className="text-accent">{words(MATCH_START.h1[1])}</Text></Text>
      <View className="gap-2 self-stretch px-4">
        {MATCH_START.checks.map((c) => (
          <View key={c} className="flex-row items-center gap-2.5">
            <View className="h-[18px] w-[18px] items-center justify-center rounded-full bg-[#2ee6b0]"><Icon name="check" size={11} stroke={3.4} color="#0a0910" /></View>
            <Text className="flex-1 text-[14px] text-foreground">{words(c)}</Text>
          </View>
        ))}
      </View>
      <Text className="px-4 text-center text-[11.5px] text-muted">{words(MATCH_NOTE)}</Text>
    </View>
  );
}

/** reading the Reel (board MR-3): the Reel with the steps beside it; `what` and `p`: the reader's own progress */
export function MatchReading({ uri, what, p, textsBusy, reading }: { uri: string; what: string; p: number; textsBusy: boolean; reading: boolean }) {
  const words = useStudioText();
  const at = reading ? READ_STEPS.findIndex(([k]) => k === readStepOf(what)) : textsBusy ? 3 : 4;
  const pct = reading ? Math.round(p * 90) : textsBusy ? 95 : 100;
  return (
    <View className="gap-4 pt-2">
      <View className="flex-row items-center gap-4">
        <RefReel uri={uri} width={104} />
        <View className="flex-1 gap-1">
          <Text className="text-[11px] font-extrabold uppercase tracking-[1.3px] text-accent">Shubix AI</Text>
          <Text className="text-[22px] font-extrabold text-foreground">{words("Reading the Reel")}</Text>
          <Text className="text-[13px] text-muted">{pct}% · {words("its style, shot by shot")}</Text>
        </View>
      </View>
      <View className="gap-2.5 rounded-2xl border border-foreground/10 bg-surface px-3.5 py-3">
        {READ_STEPS.map(([k, w], i) => {
          const st = i < at ? "ok" : i === at ? "now" : "wt";
          return (
            <View key={k} className="flex-row items-center gap-2.5">
              <View className={`h-5 w-5 items-center justify-center rounded-full ${st === "ok" ? "bg-[#2ee6b0]" : st === "now" ? "border-2 border-accent" : "border border-foreground/20"}`}>{st === "ok" && <Icon name="check" size={11} stroke={3.4} color="#0a0910" />}</View>
              <View className="flex-1 gap-1">
                <Text className={`text-[14px] ${st === "now" ? "font-extrabold text-foreground" : st === "ok" ? "text-foreground" : "text-muted"}`}>{words(w)}</Text>
                {st === "now" && k === "texts" && <Text className="text-[11.5px] text-muted">{words("Shubix AI looks at 10 small pictures of it")}</Text>}
                {st === "now" && reading && <View className="h-1 overflow-hidden rounded-full bg-foreground/10"><View className="h-full rounded-full bg-accent" style={{ width: `${pct}%` }} /></View>}
              </View>
            </View>
          );
        })}
      </View>
      <Text className="text-center text-[12px] text-muted">{words(NOTHING_UPLOADED)}</Text>
    </View>
  );
}

/** its texts (board MR-5): each with its time, the switch that copies them, Done */
function TextsSheet({ info, onWords, close }: { info: RefInfo; onWords: (on: boolean) => void; close: () => void }) {
  const words = useStudioText(), look = useColors();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <Pressable className="flex-1 justify-end bg-black/60" onPress={close} accessibilityLabel={words("Close")}>
        <Pressable onPress={() => undefined} className="max-h-[80%] gap-3 rounded-t-[26px] border-t border-accent/30 bg-surface px-4 pb-6 pt-3">
          <View className="h-1 w-10 self-center rounded-full bg-foreground/20" />
          <Text className="text-[18px] font-extrabold text-foreground">{words("Its texts")}</Text>
          <ScrollView className="max-h-[320px]" contentContainerClassName="gap-1.5">
            {(info.texts ?? []).map((t, i) => (
              <View key={i} className="flex-row items-baseline gap-2 rounded-[10px] bg-foreground/5 px-2.5 py-2">
                <Text className="w-[78px] text-[11.5px] font-bold text-accent">{clock(t.t0)}–{clock(t.t1)}</Text>
                <Text className="flex-1 text-[13px] text-foreground">{t.text || words("A text (its words are yours)")}</Text>
              </View>
            ))}
          </ScrollView>
          <View className="flex-row items-center gap-3">
            <View className="flex-1"><Text className="text-[14px] font-bold text-foreground">{words("Copy its texts")}</Text><Text className="text-[11.5px] text-muted">{words("Same places, styles and timing. Write your own words in the editor.")}</Text></View>
            <Switch value={info.words} onValueChange={onWords} trackColor={{ true: look.accent }} accessibilityLabel={words("Copy its texts")} />
          </View>
          <Pressable onPress={close} accessibilityRole="button" className="h-12 items-center justify-center overflow-hidden rounded-[14px]"><Gold /><Text className="text-[15px] font-extrabold text-[#1a1405]">{words("Done")}</Text></Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** its style found (board MR-4): the Reel, what was read, its texts and its song */
export function StyleFound({ info, ownSong, onChange, onSong, onWords }: { info: RefInfo; ownSong: string; onChange: () => void; onSong: () => void; onWords: (on: boolean) => void }) {
  const words = useStudioText(), look = useColors();
  const [texts, setTexts] = useState(false);
  const n = info.texts?.length ?? 0;
  return (
    <View className="gap-3 pt-1">
      <View className="flex-row gap-3.5 rounded-[22px] border border-accent/45 bg-foreground/[0.04] p-3.5">
        <View className="items-center gap-1.5">
          <RefReel uri={info.uri} width={96} />
          <Pressable onPress={onChange} accessibilityRole="button"><Text className="text-[12px] font-bold text-accent">{words("Change the Reel")}</Text></Pressable>
        </View>
        <View className="min-w-0 flex-1 gap-1">
          <Text numberOfLines={1} className="text-[15px] font-extrabold text-foreground">{info.name}</Text>
          <Text className="text-[11.5px] text-muted">{refBarLine(info.dur, info.shots)} · <Text className="font-bold text-accent">{words("Style read ✓")}</Text></Text>
          <View className="mt-1 gap-[5px]">
            {info.rows.map(([k, v]) => (
              <View key={k} className="flex-row items-baseline justify-between gap-2 border-b border-foreground/10 pb-[5px]">
                <Text className="text-[12px] text-muted">{words(k)}</Text>
                <Text numberOfLines={2} className="flex-1 text-right text-[12px] font-bold text-foreground">{v}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
      <View className="gap-2.5 rounded-[14px] border border-foreground/10 bg-surface p-3">
        {(info.texts || info.textsBusy || info.textsLater) && (
          <View className="flex-row items-center gap-2">
            <Text className="text-[13px] font-bold text-foreground">{words("Its texts")}</Text>
            <Text className="flex-1 text-[11.5px] text-muted">{info.textsLater ? words("Read when Shubix AI makes your Reel") : info.textsBusy ? words("Reading…") : `${n} ${words("found")}${info.stickers ? ` · ${plural(info.stickers, "sticker")}` : ""}`}</Text>
            {n > 0 && <Pressable onPress={() => setTexts(true)} accessibilityRole="button"><Text className="text-[12.5px] font-bold text-accent">{words("See them")}</Text></Pressable>}
            <Switch value={info.words} onValueChange={onWords} trackColor={{ true: look.accent }} accessibilityLabel={words("Copy its texts")} />
          </View>
        )}
        <View className="flex-row items-center gap-2">
          <Text className="text-[13px] font-bold text-foreground">{words("Its song")}</Text>
          <Text numberOfLines={1} className="flex-1 text-[11.5px] text-muted">{ownSong ? `${words("Your song")} · ${ownSong}` : info.sound ? [info.bpm ? `${info.bpm} BPM` : "", info.onBeat ? `${Math.round(info.onBeat * 100)}% ${words("cuts on the beat")}` : ""].filter(Boolean).join(" · ") || words("Its own song") : words("No song to take")}</Text>
          <Pressable onPress={onSong} accessibilityRole="button"><Text className="text-[12.5px] font-bold text-accent">{words(info.sound && !ownSong ? "Different song" : ownSong ? "Change" : "Add your song")}</Text></Pressable>
        </View>
      </View>
      {!info.sound && !ownSong && <Text className="rounded-[14px] border border-[#ff963c]/40 bg-[#ff963c]/10 px-3 py-2.5 text-[12.5px] font-bold text-[#ffb05c]">{words("Its Reel has no song we can read. Add your song: its cuts move to your song's beats.")}</Text>}
      {texts && <TextsSheet info={info} onWords={onWords} close={() => setTexts(false)} />}
    </View>
  );
}

/** over Your clips (board MR-6): the Reel being matched, "Style read ✓"; a tap shows its style again */
export function RefBar({ info, song, onPress }: { info: RefInfo; song: string; onPress: () => void }) {
  const words = useStudioText();
  const player = useVideoPlayer(info.uri, (p) => { p.muted = true; });
  return (
    <Pressable onPress={onPress} accessibilityRole="button" className="mb-3 flex-row items-center gap-3 rounded-2xl border border-foreground/10 bg-surface px-3 py-2 active:opacity-80">
      <View style={{ width: 30, height: 44, borderRadius: 7, overflow: "hidden", borderWidth: 1.5, borderColor: "rgba(235,198,110,.6)", backgroundColor: "#000" }}><VideoView player={player} style={{ flex: 1 }} contentFit="cover" nativeControls={false} /></View>
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-[13.5px] font-bold text-foreground">{info.name}</Text>
        <Text numberOfLines={1} className="text-[11.5px] text-muted">{refBarLine(info.dur, info.shots)} · <Text className="font-bold text-accent">{words("Style read ✓")}</Text>{song ? ` · ${song}` : ""}</Text>
      </View>
      <Text className="text-[18px] text-muted">›</Text>
    </Pressable>
  );
}

/** the AI strip on Your clips: how many shots the copy wants */
export function ShotsStrip({ shots, clips }: { shots: number; clips: number }) {
  const words = useStudioText();
  return (
    <View className="mb-3 flex-row items-center gap-2.5 rounded-[14px] border border-accent/35 bg-accent/10 px-3 py-2.5">
      <View className="h-8 w-8 items-center justify-center overflow-hidden rounded-[10px]"><Gold /><Text className="text-[14px] font-extrabold text-[#1a1405]">✦</Text></View>
      <View className="flex-1"><Text className="text-[13px] font-bold text-foreground">{words("Shubix AI matches its shots")}</Text><Text className="text-[11.5px] text-muted">{shotsNeeded(shots, clips)}</Text></View>
    </View>
  );
}

/** the reader's progress, from the engine's "ref" task (lib/engine.ts watchRef) */
export function useRefProgress(watch: (cb: (t: { id: string; state: string; p: number | null; detail: string }) => void) => () => void) {
  const [st, setSt] = useState({ reading: false, what: "", p: 0, failed: false });
  useEffect(() => watch((t) => {
    if (t.id !== "ref") return;
    if (t.state === "start") setSt({ reading: true, what: "", p: 0, failed: false });
    else if (t.state === "progress") setSt((o) => ({ ...o, reading: true, what: t.detail.replace(/^Reading the Reel:?\s*/, "") || o.what, p: t.p ?? o.p }));
    else setSt((o) => ({ ...o, reading: false, failed: t.state === "fail" }));
  }), [watch]);
  return st;
}
