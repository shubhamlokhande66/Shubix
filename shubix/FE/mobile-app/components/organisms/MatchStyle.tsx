/** Match a Reel's Style, the new design (the Match a Reel canvas, approved 2026-12-14), the Android app's screens: Start,
 * reading the Reel, its style found, its texts, and the Reel's bar over Your clips. The website draws the same
 * (web-app components/beat/BeatSync.tsx MatchFlow), with the same words (Shared core lib/match-style.ts). The work is the
 * engine's own Copy a Reel (nativeEngine.ts ref / refNow). */
import { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { StartHero, HeroScene } from "./StartHero";
import { useVideoPlayer, VideoView } from "expo-video";
import { useStudioText } from "@mobile/hooks";
import { Gold, MAKING_ART } from "@mobile/ui-mobile";
import { MATCH_NOTE, MATCH_START, NOTHING_UPLOADED, readingView, refBarLine, shotsNeeded } from "@mobile/core/lib/match-style";
import { AiStrip, SongBar, StartChecks } from "@shubix/ui/create";
import { CopyTexts, StyleCard, StyleChoices, TextRows } from "@shubix/ui/create/match";
import { MakingSteps } from "@shubix/ui/making";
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
  return (
    <View className="items-center gap-4 pt-2">
      <StartHero center={<HeroScene glow="#2fd6f0" person />} sides={[<HeroScene key="l" glow="#ffb36b" />, <HeroScene key="r" glow="#ff4f9a" />]} />
      <Text className="text-center font-display text-[30px] font-extrabold leading-[33px] text-foreground">{words(MATCH_START.h1[0])}{"\n"}<Text className="text-accent">{words(MATCH_START.h1[1])}</Text></Text>
      <View className="self-stretch px-4"><StartChecks items={MATCH_START.checks.map((c) => words(c))} /></View>
      <Text className="px-4 text-center text-[11.5px] text-muted">{words(MATCH_NOTE)}</Text>
    </View>
  );
}

/** reading the Reel (board MR-3): the Reel with the steps beside it; `what` and `p`: the reader's own progress */
export function MatchReading({ uri, what, p, textsBusy, reading }: { uri: string; what: string; p: number; textsBusy: boolean; reading: boolean }) {
  const words = useStudioText();
  const { pct, stages } = readingView({ reading, what, p, textsBusy });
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
      <MakingSteps art={MAKING_ART} stages={stages.map((x) => ({ ...x, text: words(x.text), detail: x.detail && words(x.detail) }))} credits="" label={words("Steps")} />
      <Text className="text-center text-[12px] text-muted">{words(NOTHING_UPLOADED)}</Text>
    </View>
  );
}

/** its texts (board MR-5): each with its time, the switch that copies them, Done */
function TextsSheet({ info, onWords, close }: { info: RefInfo; onWords: (on: boolean) => void; close: () => void }) {
  const words = useStudioText();
  return (
    <Modal visible transparent animationType="slide" onRequestClose={close} statusBarTranslucent>
      <Pressable className="flex-1 justify-end bg-black/60" onPress={close} accessibilityLabel={words("Close")}>
        <Pressable onPress={() => undefined} className="max-h-[80%] gap-3 rounded-t-[26px] border-t border-accent/30 bg-surface px-4 pb-6 pt-3">
          <View className="h-1 w-10 self-center rounded-full bg-foreground/20" />
          <Text className="text-[18px] font-extrabold text-foreground">{words("Its texts")}</Text>
          <ScrollView className="max-h-[320px]" contentContainerClassName="gap-1.5">
            <TextRows texts={info.texts ?? []} say={words} />
          </ScrollView>
          <CopyTexts on={info.words} onPress={() => onWords(!info.words)} say={words} />
          <Pressable onPress={close} accessibilityRole="button" className="h-12 items-center justify-center overflow-hidden rounded-[14px]"><Gold /><Text className="text-[15px] font-extrabold text-[#1a1405]">{words("Done")}</Text></Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** its style found (board MR-4): the Reel, what was read, its texts and its song */
export function StyleFound({ info, ownSong, onChange, onSong, onWords }: { info: RefInfo; ownSong: string; onChange: () => void; onSong: () => void; onWords: (on: boolean) => void }) {
  const words = useStudioText(), [texts, setTexts] = useState(false);
  return (
    <View className="gap-3 pt-1">
      <StyleCard film={<RefReel uri={info.uri} width={96} />} name={info.name} dur={info.dur} shots={info.shots} rows={info.rows} onChange={onChange} say={words} />
      <StyleChoices c={{ ...info, own: !!ownSong, ownSong }} onTexts={() => setTexts(true)} onWords={onWords} onSong={onSong} say={words} />
      {texts && <TextsSheet info={info} onWords={onWords} close={() => setTexts(false)} />}
    </View>
  );
}

/** over Your clips (board MR-6): the Reel being matched, "Style read ✓"; a tap shows its style again */
export function RefBar({ info, song, onPress }: { info: RefInfo; song: string; onPress: () => void }) {
  const words = useStudioText();
  const player = useVideoPlayer(info.uri, (p) => { p.muted = true; });
  return (
    <View className="mb-3"><SongBar art={<View style={{ width: 30, height: 44, borderRadius: 7, overflow: "hidden", borderWidth: 1.5, borderColor: "rgba(235,198,110,.6)", backgroundColor: "#000" }}><VideoView player={player} style={{ flex: 1 }} contentFit="cover" nativeControls={false} /></View>}
      name={info.name} line={refBarLine(info.dur, info.shots)} read={words("Style read ✓")} more={song} change={words("Style")} onPress={onPress} /></View>
  );
}

/** the AI strip on Your clips: how many shots the copy wants */
export function ShotsStrip({ shots, clips, onChat }: { shots: number; clips: number; onChat?: () => void }) {
  const words = useStudioText();
  return <View className="mb-3"><AiStrip title={words("Shubix AI matches its shots")} line={shotsNeeded(shots, clips)} chat={clips > 0 ? onChat : undefined} chatLabel={words("Chat")} /></View>;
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
