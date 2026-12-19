import { CAPTION_LANGS, DUB_LANGS } from "@mobile/video-engine";
import { useVideoPlayer, VideoView } from "expo-video";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { engine, type SongAnalysis } from "../../lib/engine";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Animated, Image, PanResponder, Pressable, ScrollView, Switch, View, useWindowDimensions } from "react-native";
import { Text } from "@mobile/ui-mobile";
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Stop } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import type { ImagePickerAsset } from "expo-image-picker";
import type { MediaPick } from "@mobile/video-engine";
import { useStudioText } from "@mobile/hooks";
import { Button, Gold, Icon, IconButton, Input, Segmented, useColors, LoaderIcon } from "@mobile/ui-mobile";
import type { IconName } from "@mobile/ui-core";
import { clock } from "@mobile/utils";
import { forgetSong, type Song } from "../../lib/songs";
import { useThumb } from "../../lib/thumbs";
import { GetSongs } from "../molecules/GetSongs";
import { useQuery } from "@tanstack/react-query";
import { mobileApi } from "../../lib/api";
import { fetchWithToken } from "../../lib/device";
import { songLength } from "../../lib/songs";
import { Beats, SxReel } from "./home/HomeStory";
import { Floaty, GoldPulse, RiseIn, Scan, Spin } from "./home/Motion";

/** The website's phone Create flow (FE/web-app/components/studio/flow.ts and markup.ts), one screen at a time: the
 * intro, Choose Music, Adjust Music, Add Your Clips and Analysing. The words are the studio's (Admin → CMS → Create
 * flow); app/create/[kind].tsx keeps the state and moves between the screens. */
/** A clip's picture: a photo, or a frame of the video (a dark tile with the video sign while it is made). */
export function Thumb({ uri, kind }: { uri: string; kind: "video" | "image" }) {
  const t = useThumb(uri, kind);
  return t ? <Image source={{ uri: t }} className="h-full w-full" resizeMode="cover" /> : <View className="flex-1 items-center justify-center bg-black/80"><Icon name="video" size={22} color="#fff" /></View>;
}

export type FlowKind = "music" | "talking" | "photo" | "copy";
export type FlowStep = "intro" | "choose" | "adjust" | "clips" | "analyse";

export const KINDS: Record<FlowKind, { title: string; sub: string; intro: string; checks: string[]; icon: IconName }> = {
  music: { title: "Beat Reel", sub: "Turn your clips into a stunning Reel with beats and Shubix edits.", intro: "Create a Beat Reel", checks: ["Add your own song", "Add your videos or photos", "Shubix edits on the beat", "Preview, make changes and export"], icon: "music" },
  talking: { title: "Talking Reel", sub: "Your talking video, pauses cut, captions added, music under the voice.", intro: "Create a Talking Reel", checks: ["Add your talking video", "Pauses cut, captions added", "Soft music under the voice", "Preview, make changes and export"], icon: "mic" },
  photo: { title: "Photo Reel", sub: "Your photos, moving to the music, cut on the beat.", intro: "Create a Photo Reel", checks: ["Add your own song", "Add your photos", "Shubix moves them on the beat", "Preview, make changes and export"], icon: "image" },
  copy: { title: "Match a Reel's Style", sub: "Match a Reel you like: its cuts, texts and look on your clips.", intro: "Match a Reel's Style", checks: ["Pick the Reel to match (its song comes with it)", "Add your clips", "Shubix matches its cuts and look", "Preview, make changes and export"], icon: "copy" },
};
export const ORDER: Record<FlowKind, FlowStep[]> = { music: ["intro", "choose", "clips", "analyse"], photo: ["intro", "choose", "clips", "analyse"], copy: ["intro", "choose", "clips", "analyse"], talking: ["intro", "clips", "analyse"] };
export const AI_STEPS: [IconName, string][] = [["search", "Detecting scenes and best moments"], ["music", "Matching with music beats"], ["wand", "Auto transitions and effects"], ["palette", "Colour and quality enhancement"]];
const DOTS = ["Your song", "Your clips", "Making", "Edit and export"];

/** The flow's card (the studio's flowCard). */
export const FlowCard = ({ children, className = "" }: { children: ReactNode; className?: string }) => <View className={`gap-3.5 rounded-[20px] border border-accent/15 bg-surface px-[18px] py-4 ${className}`}>{children}</View>;
const Label = ({ children }: { children: string }) => <Text className="text-[12.5px] font-bold text-muted">{children}</Text>;

/** The head: back, the screen's name, the four steps (the one you are on gold, the ones done ticked); Skip on the intro. */
export function FlowHead({ title, at, onBack, onSkip, credits }: { title: string; at: number; onBack: () => void; onSkip?: () => void; credits?: number | null }) {
  const words = useStudioText();
  // (board BS-Phone 1: back, the step's name, the four steps as thin bars, the ones done and this one gold)
  return (
    <View className="gap-2.5 bg-background px-4 pb-3 pt-3">
      <View className="min-h-10 flex-row items-center gap-3">
        <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={words("Back")} className="h-[38px] w-[38px] items-center justify-center rounded-xl bg-foreground/[0.08] active:opacity-70"><Icon name="back" size={18} color="foreground" /></Pressable>
        <Text numberOfLines={1} accessibilityRole="header" className="flex-1 text-[17px] font-extrabold tracking-[-0.2px] text-foreground">{title}</Text>
        {onSkip ? <Button variant="ghost" size="sm" title={words("Skip")} onPress={onSkip} /> : null}
        {credits != null && <View className="h-6 justify-center rounded-lg bg-accent/15 px-2.5"><Text className="text-[11.5px] font-extrabold text-accent">{credits} {words(credits === 1 ? "credit" : "credits")}</Text></View>}
      </View>
      {at > 0 && <View accessibilityLabel={`${words("Step")} ${at} / ${DOTS.length}: ${words(DOTS[at - 1] ?? "")}`} className="flex-row gap-1.5">
        {DOTS.map((name, i) => <View key={name} className={`h-1 flex-1 rounded-sm ${i + 1 <= at ? "bg-accent" : "bg-foreground/10"}`} />)}
      </View>}
    </View>
  );
}

/** Add your clips, as the website's (components/beat/BeatSync.tsx ClipsScreen, bx.ts; board BS-Phone 2): Videos ·
 * Photos · Mix, the tall gold box (then the cards, 4 a row, and + Add more), what Shubix AI does with them, and one row
 * with the order and the opening text. How to make it is under it, on the screen (FE/mobile-app app/create/[kind]). */
function BeatClips({ kind, pick, onTab, media, states, onAdd, onRemove, onMove, play, settings, onSettings, onChat, reelSecs }: { onChat?: () => void; reelSecs?: number; kind: FlowKind; pick: MediaPick; states?: (ClipState | undefined)[]; onTab: (pick: MediaPick) => void; media: ImagePickerAsset[]; onAdd: () => void; onRemove: (i: number) => void; onMove: (from: number, to: number) => void; play: boolean; settings: ClipSettings; onSettings: (s: Partial<ClipSettings>) => void }) {
  const words = useStudioText(), { width } = useWindowDimensions(), tile = (Math.min(width, 560) - 32 - 24) / 4, has = media.length > 0;
  const reading = states?.filter((x) => x === "wait").length ?? 0, ready = states?.filter((x) => x === "ok").length ?? 0, hook = (settings.text ?? "none") !== "none";
  const plural = (n: number, one: string) => `${n} ${words(n === 1 ? one : `${one}s`)}`;
  const ai = !has ? ["Shubix AI reads every clip", "It finds the best moments as soon as you add them. 5 or more clips works well."]
    : reading ? ["Shubix AI is reading your clips", words("Best moments found in {r} of {n}", { r: String(ready), n: String(media.length) })]
    : ["Shubix AI read your clips", `${words("Best moments found in")} ${ready === media.length ? `${words("all")} ` : `${ready} ${words("of")} `}${plural(media.length, "clip")}`];
  return (
    <View className="gap-3">
      <SmoothSlow hidden />
      {kind !== "copy" && (
        <View accessibilityRole="radiogroup" className="max-w-[360px] flex-row rounded-[14px] bg-foreground/[0.08] p-1">
          {(["videos", "photos", "mix"] as const).map((p) => (
            <Pressable key={p} onPress={() => onTab(p)} accessibilityRole="radio" accessibilityState={{ checked: pick === p }} className="h-[30px] flex-1 items-center justify-center overflow-hidden rounded-[11px]">
              {pick === p && <Gold />}
              <Text className={`text-[13px] font-bold ${pick === p ? "text-on-accent" : "text-foreground"}`}>{words(p === "photos" ? "Photos" : p === "mix" ? "Mix" : "Videos")}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {!has ? (
        <Pressable onPress={onAdd} accessibilityRole="button" className="h-[300px] items-center justify-center gap-1.5 rounded-[22px] border-2 border-dashed border-accent/55 bg-accent/[0.06] px-4 active:opacity-80">
            <GoldPulse radius={22} />
          <View className="h-[58px] w-[58px] items-center justify-center overflow-hidden rounded-full"><Gold /><Text className="text-[30px] font-extrabold text-on-accent">+</Text></View>
          <Text className="text-[19px] font-extrabold text-foreground">{words(pick === "photos" ? "Add your photos" : pick === "mix" ? "Add your videos and photos" : "Add your videos")}</Text>
          <Text className="max-w-[260px] text-center text-[12.5px] text-muted">{words("Pick them in the order they should play.")}</Text>
          <View className="mt-1 overflow-hidden rounded-[9px] px-2.5 py-[5px]"><Gold /><Text className="text-[11.5px] font-extrabold text-on-accent">{words(pick === "photos" ? "✦ Shubix AI moves each photo on the beat" : "✦ Shubix AI finds the best moment in each")}</Text></View>
        </Pressable>
      ) : (
        <View className="flex-row flex-wrap gap-2">
          {media.map((m, i) => <ClipTile key={`${m.uri}-${i}`} asset={m} n={i} of={media.length} size={tile} tall={118} perRow={4} playing={play && i < CARD_PLAYERS} state={states?.[i]} onMove={onMove} onRemove={onRemove} />)}
          <Pressable onPress={onAdd} accessibilityLabel={words("Add more clips")} className="items-center justify-center rounded-[14px] border-[1.5px] border-dashed border-accent/60 bg-accent/[0.06] active:opacity-80" style={{ width: tile, height: 118 }}><Text className="text-[12px] font-extrabold text-accent">{words("+ Add more")}</Text></Pressable>
        </View>
      )}
      {has && media.length > 1 && <Text className="text-[12px] text-foreground/45">{words("{r} of {n} read", { r: String(ready), n: String(media.length) })}{reelSecs ? ` · ${words("Reel of about {n} s", { n: String(Math.round(reelSecs)) })}` : ""}</Text>}
      {/* what Shubix AI does with them (bx.ts AI): gold-violet, the ✦ tile, ✦ Chat in it once there are clips */}
      {/* (Match a Reel: its own strip, "Shubix AI matches its shots", is the one, as the website's; not two, 2026-12-19) */}
      {kind !== "copy" && <View className="flex-row items-center gap-2.5 overflow-hidden rounded-[14px] border border-accent/35 px-3 py-[11px]">
        <LinearGradient colors={["rgba(235,198,110,0.16)", "rgba(185,166,255,0.12)"]} start={{ x: 0, y: 0.3 }} end={{ x: 1, y: 0.7 }} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }} />
        <View className="h-[30px] w-[30px] items-center justify-center overflow-hidden rounded-[10px]"><Gold /><Text className="text-[14px] font-extrabold text-on-accent">✦</Text></View>
        <View className="min-w-0 flex-1"><Text className="text-[14px] font-bold text-foreground">{words(ai[0])}</Text><Text className="text-[11.5px] leading-[15.5px] text-muted">{words(ai[1])}</Text></View>
        {has && onChat && <Pressable onPress={onChat} accessibilityRole="button" className="h-8 items-center justify-center overflow-hidden rounded-[10px] px-3"><Gold /><Text className="text-[12.5px] font-extrabold text-on-accent">✦ {words("Chat")}</Text></Pressable>}
      </View>}
      {/* Your Reel on a phone: one plain row, Order (In my order · Mix) and Opening text */}
      {has && (
        <View className="flex-row items-center gap-1.5">
          <Text className="text-[12.5px] font-bold text-foreground">{words("Order")}</Text>
          {(["order", "mix"] as const).map((q) => { const on = settings.order === q; return (
            <Pressable key={q} onPress={() => onSettings({ order: q })} accessibilityRole="button" accessibilityState={{ selected: on }} className={`h-[30px] justify-center rounded-[10px] border px-3 ${on ? "border-accent bg-accent/[0.16]" : "border-foreground/[0.16]"}`}>
              <Text className={`text-[12.5px] font-bold ${on ? "text-accent" : "text-foreground"}`}>{words(q === "order" ? "In my order" : "Mix")}</Text>
            </Pressable>); })}
          <View className="flex-1 flex-row items-center justify-end gap-1.5">
            <Text className="text-[12.5px] font-bold text-foreground">{words("Opening text")}</Text>
            <Pressable onPress={() => onSettings({ text: hook ? "none" : "auto" })} accessibilityRole="switch" accessibilityState={{ checked: hook }} accessibilityLabel={words("Opening text")}
              className={`h-7 w-[46px] justify-center rounded-full px-[3px] ${hook ? "bg-accent" : "bg-foreground/[0.16]"}`}>
              <View className={`h-[22px] w-[22px] rounded-full ${hook ? "self-end bg-[#1a1405]" : "self-start bg-white"}`} />
            </Pressable>
          </View>
        </View>
      )}
    </View>
  );
}

/** The intro: the kind's gold tile, its title and line, and what happens next, ticked. */
export function FlowIntro({ kind }: { kind: FlowKind }) {
  const words = useStudioText(), k = KINDS[kind];
  if (kind === "music") return <BeatStart />;
  return (
    <View className="items-center gap-3 px-1 pt-2">
      <View className="rounded-[32px] bg-accent/[0.12] p-2.5">
        <View className="h-[76px] w-[76px] items-center justify-center overflow-hidden rounded-[22px]"><Gold /><Icon name={k.icon} size={44} color="#fff" /></View>
      </View>
      <Text className="mt-1.5 text-center text-[27px] font-semibold tracking-[-0.5px] text-foreground">{words(k.intro)}</Text>
      <Text className="max-w-[300px] text-center text-[14.5px] leading-[22px] text-muted">{words(k.sub)}</Text>
      <View className="mb-1.5 mt-3.5 gap-3 self-stretch px-1.5">
        {k.checks.map((c) => (
          <View key={c} className="flex-row items-center gap-3">
            <View className="h-6 w-6 items-center justify-center rounded-full bg-accent"><Icon name="check" size={15} stroke={3} color="#fff" /></View>
            <Text className="flex-1 text-[15px] font-semibold text-foreground">{words(c)}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Beat Reel's start (board BS-Phone 1 screen 1): three Reels fanned out, the beat, "Your clips, cut on the beat", what
 * happens, ticked */
function BeatStart() {
  const words = useStudioText(), width = useWindowDimensions().width, W = Math.min(width - 32, 330);
  // bx.ts HERO / SIDE_REEL / RING: two Reels tilted 9deg at the sides, the middle one in a gradient ring; all three float
  return (
    <View className="items-center gap-[22px] pt-2">
      <View style={{ width: W, height: 300 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Floaty style={{ position: "absolute", left: 0, top: 46 }}><View style={{ transform: [{ rotate: "-9deg" }], borderRadius: 18, overflow: "hidden" }}><SxReel scene={1} width={112} person={false} /></View></Floaty>
        <Floaty delay={-600} style={{ position: "absolute", right: 0, top: 46 }}><View style={{ transform: [{ rotate: "9deg" }], borderRadius: 18, overflow: "hidden" }}><SxReel scene={3} width={112} person={false} /></View></Floaty>
        <Floaty delay={-300} style={{ position: "absolute", left: W / 2 - 81, top: 0, width: 162, padding: 2, borderRadius: 26, overflow: "hidden" }}>
          <LinearGradient colors={["#8b6cff", "#ff4f9a", "#ebc66e"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }} />
          <View style={{ borderRadius: 24, borderWidth: 4, borderColor: "#12101b", overflow: "hidden" }}><SxReel scene={2} width={150} /></View>
        </Floaty>
      </View>
      <View className="gap-3.5 self-stretch">
        <View className="items-center"><Beats count={10} height={26} /></View>
        <Text className="font-display text-center text-[30px] font-extrabold leading-[33px] text-foreground">{words("Your clips,")}{"\n"}<Text className="font-display text-accent">{words("cut on the beat")}</Text></Text>
        <View className="gap-2 self-stretch px-4">
          {KINDS.music.checks.map((c, i) => (
            <RiseIn key={c} ms={500 + i * 80}><View className="flex-row items-center gap-2.5">
              <View className="h-[18px] w-[18px] items-center justify-center rounded-full bg-[#2ee6b0]"><Icon name="check" size={11} stroke={3.4} color="#0a0910" /></View>
              <Text className="flex-1 text-[14px] text-foreground">{words(c)}</Text>
            </View></RiseIn>
          ))}
        </View>
      </View>
    </View>
  );
}

/** Choose Music: Choose song (a spinner while it is read), what can be chosen, and the recent songs as cards.
 * Copy a Reel: the Reel to copy instead (its sound is the song), or a different song. */
/** Shubix's song library in the song step (the mockup "Pick a song"): name, BPM and mood; a tap downloads it and uses it. */
function LibrarySongs({ busy, song, onPick }: { busy: boolean; song: Song | null; onPick: (s: Song) => void }) {
  const words = useStudioText();
  const q = useQuery({ queryKey: ["library-songs"], queryFn: mobileApi.librarySongs, staleTime: 300_000, retry: false });
  const [getting, setGetting] = useState("");
  const list = (q.data?.songs ?? []).slice(0, 8);
  if (!list.length) return null;
  const use = async (s: (typeof list)[number]) => {
    if (busy || getting) return; setGetting(s.id);
    try { const uri = await fetchWithToken(mobileApi.absoluteAsset(s.url), `song-${s.id}.mp3`); onPick({ uri, name: s.artist ? `${s.name} - ${s.artist}` : s.name, duration: s.dur || (await songLength(uri)) }); }
    catch { /* the picker's own message shows on the next try */ }
    finally { setGetting(""); }
  };
  return (
    <View className="gap-2">
      <Label>{words("Shubix songs")}</Label>
      {list.map((s) => {
        const on = !!song && song.name.startsWith(s.name);
        return (
          <Pressable key={s.id} onPress={() => void use(s)} disabled={busy || !!getting} accessibilityRole="button" accessibilityState={{ selected: on }}
            className={`flex-row items-center gap-3 rounded-2xl border px-3 py-2.5 active:opacity-80 ${on ? "border-accent bg-accent/10" : "border-foreground/10 bg-foreground/[0.05]"}`}>
            <View className="h-9 w-9 items-center justify-center rounded-full border border-foreground/20"><Text className="text-[14px] text-foreground">♪</Text></View>
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-[14px] font-bold text-foreground">{s.name}{s.artist ? ` · ${s.artist}` : ""}</Text>
              <Text numberOfLines={1} className="text-[12px] text-muted">{[s.bpm ? `${s.bpm} BPM` : "", s.moods[0] ?? "", s.dur ? clock(s.dur) : ""].filter(Boolean).join(" · ")}</Text>
            </View>
            {getting === s.id ? <LoaderIcon size={20} /> : on ? <Icon name="check" size={18} color="accent" /> : <Icon name="plus" size={18} color="muted" />}
          </Pressable>
        );
      })}
    </View>
  );
}

export function FlowChoose({ kind, song, recent, busy, onPick, onPickReel, onRecent, onForget, fromVideo = false }: { fromVideo?: boolean; kind: FlowKind; song: Song | null; recent: Song[]; busy: boolean; onPick: () => void; onPickReel: () => void; onRecent: (s: Song) => void; onForget: (uri: string) => void }) {
  const words = useStudioText(), [allRecent, setAllRecent] = useState(false);
  return (
    <View className="gap-4">
      {kind === "copy" && (
        <FlowCard>
          <View className="flex-row items-center gap-3">
            <View className="h-11 w-11 items-center justify-center rounded-xl bg-accent/15"><Icon name="copy" size={20} color="accent" /></View>
            <View className="min-w-0 flex-1"><Text className="text-[15px] font-semibold text-foreground">{words("Reel to match")}</Text><Text className="text-[12.5px] leading-[18px] text-muted">{words("Pick a Reel you like: its song, cuts, transitions and look go on your clips")}</Text></View>
          </View>
          <Button full size="lg" icon="video" loading={busy} title={words("Pick the Reel")} onPress={onPickReel} />
          <RefWords />
        </FlowCard>
      )}
      {kind === "copy" ? (
        <FlowCard>
          <Button full size="lg" icon="music" loading={busy} title={words("Add your song")} onPress={onPick} />
          <Text className="text-[12.5px] leading-[18px] text-muted">{words("Different song? Choose it here")}</Text>
          <GetSongs disabled={busy} />
        </FlowCard>
      ) : (
        <>
          {/* the add box: gold dashed, the song's sign, what to add, what Shubix AI does with it */}
          <Pressable onPress={onPick} disabled={busy} accessibilityRole="button" accessibilityLabel={words("Add your song")}
            className={`h-[186px] items-center justify-center gap-1.5 rounded-[22px] border-2 border-dashed border-accent/55 bg-accent/[0.06] px-4 active:opacity-80 ${busy ? "opacity-70" : ""}`}>
            <View className="h-[58px] w-[58px] items-center justify-center overflow-hidden rounded-full"><Gold />{busy ? <LoaderIcon size={20} dark /> : <Icon name="music" size={26} color="#1a1405" />}</View>
            <Text className="text-[19px] font-extrabold text-foreground">{busy && fromVideo ? "✦ " + words("Taking the song from your video…") : busy ? words("Reading the song…") : words("Add your song")}</Text>
            <Text className="max-w-[280px] text-center text-[12.5px] text-muted">{busy && fromVideo ? words("Only the sound is used. The video is not added to your clips.") + " " + words("When it is done, Shubix finds its beats and the best part, like any song.") : words("An MP3, M4A or WAV song file")}</Text>
            <View className="mt-1 overflow-hidden rounded-[9px] px-2.5 py-[5px]"><Gold /><Text className="text-[11.5px] font-extrabold text-[#1a1405]">✦ {words("Shubix AI finds its beats and the best part")}</Text></View>
          </Pressable>
          {/* most people have the song only in a video (a Reel they saved, a WhatsApp video): its sound is the song */}
          <Pressable onPress={onPickReel} disabled={busy} accessibilityRole="button" className="flex-row items-center gap-3 rounded-2xl border border-foreground/10 bg-foreground/[0.05] px-3.5 py-3 active:opacity-80">
            <View className="h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-[#25d366]"><Icon name="play" size={16} color="#0a0910" /></View>
            <View className="min-w-0 flex-1"><Text className="text-[14px] font-bold text-foreground">{words("Use the song from a video")}</Text><Text className="text-[11.5px] text-muted">{words("A Reel you saved, a WhatsApp video: only its sound is used")}</Text></View>
            <Text className="text-[18px] text-muted">›</Text>
          </Pressable>
          {recent.length > 0 && (
            <View className="gap-2">
              <Text className="text-[12.5px] font-bold text-muted">{words("Recent songs")}</Text>
              {/* the last 3 (as the website: a short list, not every song ever used), the rest one tap away */}
              {(allRecent ? recent : recent.slice(0, 3)).map((r) => {
                const on = song?.uri === r.uri;
                return (
                  <View key={r.uri} className={`flex-row items-center gap-2.5 rounded-2xl border px-3 py-[9px] ${on ? "border-accent bg-accent/10" : "border-foreground/10 bg-foreground/[0.05]"}`}>
                    <SongPlay uri={r.uri} />
                    <Pressable onPress={() => onRecent(r)} disabled={busy} accessibilityRole="button" accessibilityState={{ selected: on }} className="min-w-0 flex-1 flex-row items-center gap-3 active:opacity-80">
                      <View className="min-w-0 flex-1"><Text numberOfLines={1} className="text-[13.5px] font-bold text-foreground">{r.name}</Text><Text className="text-[11.5px] text-muted">{r.duration ? clock(r.duration) : "—"}</Text></View>
                      <Text className="text-[13px] font-extrabold text-accent">{on ? "✓" : words("Use")}</Text>
                    </Pressable>
                    <Pressable onPress={() => { void forgetSong(r.uri); onForget(r.uri); }} accessibilityLabel={words("Remove")} hitSlop={6} className="h-[26px] w-[26px] items-center justify-center"><Icon name="close" size={14} color="muted" /></Pressable>
                  </View>
                );
              })}
              {!allRecent && recent.length > 3 && (
                <Pressable onPress={() => setAllRecent(true)} accessibilityRole="button" className="items-center py-2 active:opacity-60">
                  <Text className="text-[13px] font-bold text-accent">{words("All recent songs")} ({recent.length})</Text>
                </Pressable>
              )}
            </View>
          )}
          <LibrarySongs busy={busy} song={song} onPick={onRecent} />
          <GetSongs disabled={busy} link />
        </>
      )}
    </View>
  );
}

/** A recent song's play button: hear it before choosing it (a tap on the card chooses it, never plays it). Its player is
 * made only while it plays (a player for each recent song held memory on small phones). */
function SongPlay({ uri }: { uri: string }) {
  const words = useStudioText(), [on, setOn] = useState(false);
  return (
    <Pressable onPress={() => setOn(!on)} accessibilityRole="button" accessibilityLabel={words(on ? "Stop" : "Play")} hitSlop={6} className="h-9 w-9 items-center justify-center rounded-full border border-foreground/[0.16]">
      <Icon name={on ? "pause" : "play"} size={13} color="foreground" />
      {on && <SongPlaying uri={uri} onEnd={() => setOn(false)} />}
    </Pressable>
  );
}
function SongPlaying({ uri, onEnd }: { uri: string; onEnd: () => void }) {
  const player = useAudioPlayer(uri), status = useAudioPlayerStatus(player);
  useEffect(() => { player.play(); return () => { try { player.pause(); } catch { /* already gone */ } }; }, [player]);
  useEffect(() => { if (status.didJustFinish) onEnd(); }, [status.didJustFinish]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** "Preview selected part" on the clips step's song card: plays the part the Reel uses (from `from`, `len` seconds, or
 * to the song's end), a tap again stops it (the flow review with ChatGPT, 2026-11-20) */
export function PartPlay({ uri, from, len }: { uri: string; from: number; len: number }) {
  const words = useStudioText(), player = useAudioPlayer(uri), status = useAudioPlayerStatus(player);
  useEffect(() => () => { try { player.pause(); } catch { /* already gone */ } }, [player]);
  useEffect(() => { if (len > 0 && status.playing && status.currentTime >= from + len) player.pause(); }, [len, from, status.currentTime, status.playing, player]);
  const toggle = () => { if (status.playing) return player.pause(); void player.seekTo(from); player.play(); };
  return (
    <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel={words(status.playing ? "Stop" : "Preview selected part")} className="flex-row items-center gap-1.5 self-start rounded-full border border-accent/40 px-3 py-1.5 active:opacity-80">
      <Icon name={status.playing ? "pause" : "play"} size={13} color="accent" />
      <Text className="text-[12px] font-semibold text-accent">{words(status.playing ? "Stop" : "Preview selected part")}</Text>
    </Pressable>
  );
}

// the song's bars (the same picture each time for a song: its name decides them)
const bars = (seed: string) => Array.from({ length: 56 }, (_, i) => { let h = 7; for (const c of seed + i) h = (h * 31 + c.charCodeAt(0)) % 997; return 0.25 + (h % 75) / 100; });
export const LENGTHS = [0, 15, 30, 60];

/** Adjust Music (the website's waves): the song in a row, its bars, the part the Reel uses as a box (Shubix places it
 * on the best part; drag it anywhere, a tap plays it from there), a line where the song is, and the Reel's length. */
/** the waveform's window (bx.ts WIN): gold 2px line, dashed while Auto, gold 13% inside, glowing (bxglow 2.4s) */
function GoldGlow({ style, dashed }: { style: object; dashed: boolean }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => { const a = Animated.loop(Animated.sequence([Animated.timing(t, { toValue: 1, duration: 1200, useNativeDriver: false }), Animated.timing(t, { toValue: 0, duration: 1200, useNativeDriver: false })])); a.start(); return () => a.stop(); }, [t]);
  return <Animated.View pointerEvents="none" style={[style, { borderRadius: 12, borderWidth: 2, borderStyle: dashed ? "dashed" : "solid", borderColor: "#ebc66e", backgroundColor: "rgba(235,198,110,0.13)",
    shadowColor: "#ebc66e", shadowOpacity: t.interpolate({ inputRange: [0, 1], outputRange: [0.15, 0.55] }) as unknown as number, shadowRadius: 12, elevation: 0 }]} />;
}

export function FlowAdjust({ song, music, length, start, onLength, onStart, locked = false, onAuto, hasClips = false, onChange }: { onChange?: () => void; hasClips?: boolean; song: Song; music?: SongAnalysis | null; length: number; start: number; onLength: (n: number) => void; onAuto?: (on: boolean) => void; onStart: (t: number) => void; locked?: boolean }) {
  const words = useStudioText(), look = useColors(), player = useAudioPlayer(song.uri), status = useAudioPlayerStatus(player);
  const duration = music?.duration || song.duration || status.duration || 0, len = length && duration ? Math.min(length, duration) : duration;
  const [drag, setDrag] = useState<number | null>(null), from = drag ?? start, box = useRef({ width: 1, grab: 0, moved: false, x0: 0 }), [waveW, setWaveW] = useState(0);
  const left = duration ? from / duration : 0, used = duration ? len / duration : 1, heard = duration ? status.currentTime / duration : 0;
  const fitted = locked && hasClips && len > 0;   // back on the song after adding clips, Auto on (board Desk-6 / Phone-1)
  const [custom, setCustom] = useState(!LENGTHS.includes(length)), [typed, setTyped] = useState(LENGTHS.includes(length) ? 45 : length);
  useEffect(() => () => { try { player.pause(); } catch { /* already gone */ } }, [player]);
  const playFrom = (t: number) => { void player.seekTo(t); player.play(); };
  // the typed length, kept between 5 s and 3 min (as the website's), applied when the box is left
  const applyTyped = () => { const n = Math.max(5, Math.min(180, typed || 45)); setTyped(n); onLength(n); };
  // a tap: pause, or play the part (on from where it was when that is inside it)
  const toggle = () => { if (status.playing) return player.pause(); playFrom(status.currentTime >= from && status.currentTime < from + len - 0.2 ? status.currentTime : from); };
  useEffect(() => { if (length && len > 0 && status.playing && status.currentTime >= from + len) player.pause(); }, [length, from, len, status.currentTime, status.playing, player]);
  const tAt = (x: number) => (x / Math.max(1, box.current.width)) * duration;
  const pan = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 6,
    onPanResponderGrant: (e) => { const t = tAt(e.nativeEvent.locationX); box.current = { ...box.current, moved: false, x0: e.nativeEvent.locationX, grab: t >= start && t <= start + len ? t - start : len / 2 }; },
    onPanResponderMove: (_, g) => {
      if (!length || (!box.current.moved && Math.abs(g.dx) < 6)) return;
      if (!box.current.moved) { box.current.moved = true; player.pause(); }
      setDrag(Math.max(0, Math.min(duration - len, tAt(box.current.x0 + g.dx) - box.current.grab)));
    },
    onPanResponderRelease: () => { if (!box.current.moved) return toggle(); setDrag((t) => { if (t !== null) onStart(t); return null; }); },
  }), [start, len, length, duration, status.playing, status.currentTime]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    // the website's song card (bx.ts SONG): gold line 45%, white 4%, 22px corners, rising in; the turning colour disc
    <RiseIn ms={600}><View className="gap-[11px] rounded-[22px] border border-accent/45 bg-foreground/[0.04] p-3.5">
      <View className="flex-row items-center gap-2.5">
        <Spin ms={4000} style={{ width: 44, height: 44 }}>
          <LinearGradient colors={["#ff4f9a", "#8b6cff", "#2fd6f0", "#ebc66e", "#ff4f9a"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}>
            <View className="h-[13px] w-[13px] rounded-full bg-background" />
          </LinearGradient>
        </Spin>
        <View className="min-w-0 flex-1"><Text numberOfLines={1} className="text-[15px] font-bold text-foreground">{song.name}</Text><Text className="text-[12px] text-foreground/45">{[music?.bpm ? `${Math.round(music.bpm)} BPM` : "", duration ? clock(duration) : ""].filter(Boolean).join(" · ") || "—"}</Text></View>
        {onChange && <Pressable onPress={onChange} hitSlop={8} accessibilityRole="button"><Text className="text-[14px] font-extrabold text-accent">{words("Change")}</Text></Pressable>}
      </View>
      {music && (
        <View className="flex-row items-center gap-2.5 rounded-2xl border border-accent/30 bg-accent/[0.08] px-3 py-2.5">
          <View className="h-7 w-7 items-center justify-center overflow-hidden rounded-lg"><Gold /><Text className="text-[13px] font-black text-[#1a1405]">✦</Text></View>
          <View className="min-w-0 flex-1"><Text className="text-[13px] font-bold text-foreground">{words(fitted ? "Shubix AI fitted the song to your clips" : "Shubix AI picked the best part")}</Text><Text numberOfLines={2} className="text-[11.5px] text-muted">{fitted ? words("Your clips are {n} s, so the song plays {n} s", { n: String(Math.round(len)) }) : `${Math.round(music.bpm)} BPM · ${music.beatTimes.length} ${words("beats")} · ${words("from")} ${clock(start)}`}</Text></View>
        </View>
      )}
      {/* the website's waveform (bx.ts WV/WIN/HANDLE): thin gold bars every 5 px, the part bright, the rest 45%; the part
          in a glowing gold window (dashed while Auto) with its handle; a tap plays or pauses, a drag moves the part */}
      <View {...pan.panHandlers} onLayout={(e) => { box.current.width = e.nativeEvent.layout.width; setWaveW(e.nativeEvent.layout.width); }} accessibilityLabel={words("Drag on the waveform to choose the part yourself.")} className="h-[70px]">
        {(() => { const all = bars(song.name), n = Math.max(1, Math.floor(waveW / 5)); return Array.from({ length: n }, (_, k) => {
          const h = Math.max(0.1, all[Math.floor((k * all.length) / n)] ?? 0.3) * 0.92, at = k / n, inside = at >= left && at <= left + used;
          return <View key={k} pointerEvents="none" style={{ position: "absolute", left: k * 5, top: `${((1 - h) / 2) * 100}%`, width: 2, height: `${h * 100}%`, backgroundColor: look.accent, opacity: inside ? 1 : 0.45 }} />;
        }); })()}
        <GoldGlow style={{ position: "absolute", top: 0, bottom: 0, left: `${left * 100}%`, width: `${Math.max(used, 0.02) * 100}%` }} dashed={locked} />
        <View pointerEvents="none" style={{ position: "absolute", top: 35 - 19, left: `${left * 100}%`, marginLeft: -8, width: 14, height: 38, borderRadius: 7, backgroundColor: look.accent, alignItems: "center", justifyContent: "center" }}><View style={{ width: 2, height: 16, borderRadius: 1, backgroundColor: "#0a0910", opacity: 0.6 }} /></View>
        {(status.playing || (heard > left && heard <= left + used)) && <View pointerEvents="none" style={{ position: "absolute", top: -4, bottom: -4, width: 2, marginLeft: -1, borderRadius: 1, left: `${Math.min(1, heard) * 100}%` }} className="bg-foreground" />}
      </View>
      {/* (board BS-Phone 1 "part chosen": where it starts and ends, play it, Auto or a length) */}
      <View className="flex-row gap-2.5">
        {/* the website's TBOX: 14px corners, the 16% line; START with − and + (a second earlier or later), END Auto in gold */}
        <View className="flex-1 gap-[3px] rounded-[14px] border border-foreground/[0.16] px-2.5 py-[7px]"><Text className="text-[10.5px] font-extrabold uppercase tracking-[0.6px] text-foreground/60">{words("Start")}</Text>
          <View className="min-h-[30px] flex-row items-center justify-between">
            {(["−", "+"] as const).map((sign, k) => { const t = Math.max(0, Math.min(Math.max(0, duration - len), from + (k ? 1 : -1))), off = t === from;
              const btn = <Pressable key={sign} onPress={() => onStart(t)} disabled={off} accessibilityRole="button" accessibilityLabel={words(k ? "Start 1 second later" : "Start 1 second earlier")} className={`h-[30px] w-[30px] items-center justify-center rounded-full border border-foreground/[0.16] ${off ? "opacity-35" : ""}`}><Text className="text-[15px] font-extrabold text-foreground">{sign}</Text></Pressable>;
              return k ? [<Text key="t" className="font-display text-[19px] font-extrabold text-foreground">{clock(from)}</Text>, btn] : btn; })}
          </View>
        </View>
        <View className="flex-1 gap-[3px] rounded-[14px] border border-foreground/[0.16] px-2.5 py-[7px]"><Text className="text-[10.5px] font-extrabold uppercase tracking-[0.6px] text-foreground/60">{words("End")}</Text>
          <View className="min-h-[30px] flex-row items-center"><Text className={`font-display text-[19px] font-extrabold ${locked ? "text-accent" : "text-foreground"}`}>{locked ? words("Auto") : clock(from + len)}</Text></View>
        </View>
      </View>
      <View className="flex-row items-center justify-between gap-2.5">
        <Pressable onPress={() => { if (status.playing) player.pause(); else playFrom(from); }} accessibilityRole="button" accessibilityState={{ selected: status.playing }} className="h-10 items-center justify-center overflow-hidden rounded-[14px] px-4 active:opacity-80"><Gold /><Text className="text-[14px] font-extrabold text-[#1a1405]">{status.playing ? "❚❚ " + words("Pause") : "▶ " + words("Play this part")}</Text></Pressable>
        <Text className={`text-[14px] font-bold ${locked ? "text-accent" : "text-foreground"}`}>{locked ? words("Auto") : clock(len)}</Text>
      </View>
      {onAuto && (
        <Pressable onPress={() => onAuto(!locked)} accessibilityRole="switch" accessibilityState={{ checked: locked }} className="flex-row items-center gap-2.5 rounded-[14px] bg-accent/10 px-2.5 py-2">
          <View className="min-w-0 flex-1"><Text className="text-[14px] font-bold text-foreground">✦ {words("Auto")}</Text><Text className="text-[11.5px] font-medium text-foreground/45">{words(locked ? "The song is as long as your clips" : "Pick a length below")}</Text></View>
          <View className={`h-7 w-[46px] justify-center rounded-full px-[3px] ${locked ? "items-end bg-accent" : "items-start bg-foreground/[0.16]"}`}><View className={`h-[22px] w-[22px] rounded-full ${locked ? "bg-[#1a1405]" : "bg-white"}`} /></View>
        </Pressable>
      )}
      <View className="gap-2">
        <View className={`flex-row gap-1.5 ${locked ? "opacity-40" : ""}`} pointerEvents={locked ? "none" : "auto"}>
          {[15, 30, 60, -1].map((n) => {
            const on = n === -1 ? custom : !custom && length === n; // -1: Custom
            return (
              <Pressable key={n} onPress={() => { setCustom(n === -1); onLength(n === -1 ? typed : n); }} accessibilityRole="radio" accessibilityState={{ checked: on }} className={`h-[38px] flex-1 items-center justify-center overflow-hidden rounded-xl border ${on ? "border-transparent" : "border-foreground/[0.16]"}`}>
                {on && <Gold />}
                <Text className={`text-[12.5px] font-bold ${on ? "text-[#1a1405]" : "text-foreground"}`}>{words(n === -1 ? "Custom" : n === 0 ? "Full" : n === 60 ? "1 min" : `${n} s`)}</Text>
              </Pressable>
            );
          })}
        </View>
        {custom && !locked && <View className="w-[140px]"><Input keyboardType="number-pad" maxLength={3} autoFocus selectTextOnFocus returnKeyType="done" value={typed ? String(typed) : ""} accessibilityLabel={words("Reel length in seconds")}
          onChangeText={(v) => { const n = Number(v.replace(/\D/g, "")); setTyped(n); if (n >= 5) onLength(Math.min(180, n)); }} onEndEditing={applyTyped} onBlur={applyTyped} onSubmitEditing={applyTyped} /></View>}
        <Text className="text-[12px] text-foreground/45">{words(locked ? (fitted ? "Add or remove clips and the song follows. Drag End to set it yourself (Auto turns off)." : "Switch Auto off to pick 15 s, 30 s, 1 min or your own length.") : "Drag on the waveform to choose the part yourself.")}</Text>
      </View>
    </View></RiseIn>
  );
}

export type ClipOrder = "mix" | "order";
export type Aspect = "9:16" | "4:5" | "1:1" | "16:9" | "3:4" | "4:3" | "2:1" | "2.35:1";
export type TalkPace = "tight" | "natural" | "relaxed" | "off";
export type ClipSettings = { order: ClipOrder; aspect: Aspect; pace: TalkPace; under: string; fit: boolean; text?: "auto" | "none";
  /** a Talking Reel's choices before it is made (the website's Vlog page): captions, the language spoken, pictures for what is said */
  captions?: boolean; capLang?: string; broll?: boolean; dub?: string;
  /** Shubix AI designs the captions line by line (off: one style), and the creator's script for spelling them */
  aiCaps?: boolean; script?: string; way?: "one" | "many" };
/** AI dub: the talk said again in another language by an AI voice (the website's list, engine/brain/dub.ts) */
const DUBS = [["", "Off"], ...DUB_LANGS] as const;   // (video-engine dub.ts: the one list, website and app)
/** the language spoken (the website's Captions language): "" lets the server hear it */
const CAP_LANGS = CAPTION_LANGS;   // (video-engine dub.ts: the one list, website and app)

/** Add Your Clips: Videos / Photos, the tap-to-add area, the clips as squares (their length, remove), the clip order,
 * a Talking Reel's pauses and music, and the format. */
/** How many clips play at once: each holds a decoder and its frames, and many would run a phone out of memory. */
const CARD_PLAYERS = 4;
/** A player keeps a few seconds ahead, at most 16 MB: by default it fills up to ~130 MB of the app's Java memory (256 MB in
 * all) with a high-bitrate clip, and three of them closed the app (OutOfMemoryError, 2026-11-20). */
export const SMALL_BUFFER = { preferredForwardBufferDuration: 4, minBufferForPlayback: 1, maxBufferBytes: 16 * 1024 * 1024 };
/** A clip's card: it plays itself, muted and looping (a very big clip keeps its picture, for the same reason), and goes where it is
 * dragged after holding it a moment, so a quick swipe still scrolls the page. */
export type ClipState = "wait" | "ok" | "bad";
function ClipTile({ asset, n, of, size, tall = size, perRow = 3, playing, state, best, onMove, onRemove }: { asset: ImagePickerAsset; n: number; of: number; size: number; tall?: number; perRow?: number; playing: boolean; state?: ClipState; best?: number; onMove: (from: number, to: number) => void; onRemove: (i: number) => void }) {
  const words = useStudioText(), shift = useRef(new Animated.ValueXY()).current, [held, setHeld] = useState(false);
  // a clip whose size the picker did not say is taken as big: three 4K HEVC clips played here closed the app (2026-11-20)
  const w = asset.width ?? 0, h = asset.height ?? 0, light = asset.type !== "image" && w > 0 && h > 0 && w * h <= 2_400_000, on = playing && light;
  const player = useVideoPlayer(on ? asset.uri : null, (p) => { p.bufferOptions = SMALL_BUFFER; p.loop = true; p.muted = true; p.play(); });
  const step = size + 8, stepY = tall + 8;
  const drag = Gesture.Pan().runOnJS(true).activateAfterLongPress(220)
    .onStart(() => setHeld(true))
    .onUpdate((e) => shift.setValue({ x: e.translationX, y: e.translationY }))
    .onEnd((e) => { const to = Math.max(0, Math.min(of - 1, n + Math.round(e.translationX / step) + Math.round(e.translationY / stepY) * perRow)); if (to !== n) onMove(n, to); })
    .onFinalize(() => { setHeld(false); shift.setValue({ x: 0, y: 0 }); });
  return (
    <GestureDetector gesture={drag}>
      <Animated.View accessibilityLabel={words("Clip {n}", { n: String(n + 1) })} className="overflow-hidden rounded-[14px] bg-foreground/[0.08]" style={{ width: size, height: tall, zIndex: held ? 20 : 0, elevation: held ? 12 : 0, transform: [...shift.getTranslateTransform(), { scale: held ? 1.06 : 1 }] }}>
        <Thumb uri={asset.uri} kind={asset.type === "image" ? "image" : "video"} />
        {on && <View pointerEvents="none" className="absolute inset-0"><VideoView player={player} style={{ width: "100%", height: "100%" }} contentFit="cover" nativeControls={false} /></View>}
        {/* the website's clip card (bx.ts CLIP_CARDS): the number on dark, its state in words in a dark fade at the bottom,
            the picture dimmed while it is read, a red line round one that can't be read */}
        {state === "wait" && <View pointerEvents="none" className="absolute inset-0 bg-[#0a0910]/45" />}
        <View className="absolute left-1.5 top-1.5 z-10 h-5 min-w-5 items-center justify-center rounded-[7px] bg-[#0a0910]/70 px-[5px]"><Text className="text-[10.5px] font-extrabold text-white">{n + 1}</Text></View>
        <LinearGradient pointerEvents="none" colors={["transparent", "rgba(10,9,16,0.85)"]} style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingTop: 16, paddingHorizontal: 6, paddingBottom: 6 }}>
          <Text numberOfLines={3} className="text-[10px] font-bold leading-[13px] text-white">{state === "wait" ? words("Finding the best moments…") : state === "ok" ? (best != null ? `${words("Ready")} · ${words("best")} ${clock(best)}` : words("Ready")) : state === "bad" ? words(asset.type === "image" ? "Couldn't read this photo. Use JPG, PNG or WEBP." : "Couldn't read this video. Remove it or add another.") : asset.type === "image" ? "" : clock((asset.duration ?? 0) / 1000)}</Text>
        </LinearGradient>
        {state === "bad" && <View pointerEvents="none" className="absolute inset-0 rounded-[14px] border-[1.5px] border-[#ff6b6b]/70" />}
        <Pressable onPress={() => onRemove(n)} accessibilityLabel={words("Remove")} hitSlop={6} className="absolute right-1.5 top-1.5 h-[22px] w-[22px] items-center justify-center rounded-[7px] bg-black/55"><Icon name="close" size={12} color="#fff" /></Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

export function FlowClips({ kind, pick, onTab, media, states, bests, onAdd, onRemove, onMove, play, settings, onSettings, onChat, reelSecs }: { onChat?: () => void; reelSecs?: number; kind: FlowKind; pick: MediaPick; states?: (ClipState | undefined)[]; bests?: (number | undefined)[]; onTab: (pick: MediaPick) => void; media: ImagePickerAsset[]; onAdd: () => void; onRemove: (i: number) => void; onMove: (from: number, to: number) => void; play: boolean; settings: ClipSettings; onSettings: (s: Partial<ClipSettings>) => void }) {
  const words = useStudioText(), look = useColors(), { width } = useWindowDimensions(), tile = (Math.min(width, 520) - 32 - 36 - 16) / 3, [more, setMore] = useState(false);
  if (kind !== "talking") return <BeatClips onChat={onChat} reelSecs={reelSecs} kind={kind} pick={pick} onTab={onTab} media={media} states={states} onAdd={onAdd} onRemove={onRemove} onMove={onMove} play={play} settings={settings} onSettings={onSettings} />;
  return (
    <FlowCard>
      {kind !== "talking" && kind !== "copy" && (
        <View accessibilityRole="radiogroup" className="flex-row gap-1.5 rounded-[14px] border border-foreground/10 bg-foreground/[0.05] p-1">
          {(["videos", "photos", "mix"] as const).map((p) => (
            <Pressable key={p} onPress={() => onTab(p)} accessibilityRole="radio" accessibilityState={{ checked: pick === p }} className="h-10 flex-1 items-center justify-center overflow-hidden rounded-[10px]">
              {pick === p && <Gold />}
              <Text className={`text-[14px] font-semibold ${pick === p ? "text-on-accent" : "text-muted"}`}>{words(p === "photos" ? "Photos" : p === "mix" ? "Mix" : "Videos")}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {media.length === 0 ? (
        <Pressable onPress={onAdd} accessibilityRole="button" className="h-[186px] items-center justify-center gap-1.5 rounded-[22px] border-2 border-dashed border-accent/55 bg-accent/[0.06] px-4 active:opacity-80">
            <GoldPulse radius={22} />
          <View className="h-[58px] w-[58px] items-center justify-center overflow-hidden rounded-full"><Gold /><Text className="text-[30px] font-extrabold text-[#1a1405]">+</Text></View>
          <Text className="text-[19px] font-extrabold text-foreground">{words(pick === "photos" ? "Add your photos" : pick === "mix" ? "Add videos and photos" : "Add your clips")}</Text>
          <Text className="max-w-[260px] text-center text-[12.5px] text-muted">{words("Pick them in the order they should play.")}</Text>
          <View className="mt-1 overflow-hidden rounded-[9px] px-2.5 py-[5px]"><Gold /><Text className="text-[11.5px] font-extrabold text-[#1a1405]">✦ {words(pick === "photos" ? "Shubix AI moves each photo on the beat" : "Shubix AI finds the best moment in each")}</Text></View>
        </Pressable>
      ) : (
        <View className="gap-2.5">
          {/* (board BS-Phone 2-3: what Shubix AI does with the clips, while it reads them and after) */}
          <View className="flex-row items-center gap-2.5 rounded-2xl border border-accent/30 bg-accent/[0.08] px-3 py-2.5">
            <View className="h-7 w-7 items-center justify-center overflow-hidden rounded-lg"><Gold /><Text className="text-[13px] font-black text-[#1a1405]">✦</Text></View>
            <View className="min-w-0 flex-1">
              <Text className="text-[13px] font-bold text-foreground">{words(states?.some((x) => x === "wait") ? "Shubix AI is reading your clips" : "Shubix AI reads every clip")}</Text>
              <Text className="text-[11.5px] text-muted">{words(states?.some((x) => x === "wait") ? "Best moments, beat transitions, captions, colour" : "It finds the best moments as soon as you add them. 5 or more clips works well.")}</Text>
            </View>
          </View>
          {media.length > 1 && <Text className="-mt-1 text-[12px] text-muted">{words("Hold a clip and drag it to move it. The numbers are the order.")}</Text>}
          <View className="flex-row flex-wrap gap-2">
            {media.map((m, i) => <ClipTile key={`${m.uri}-${i}`} asset={m} n={i} of={media.length} size={tile} playing={play && i < CARD_PLAYERS} state={states?.[i]} best={bests?.[i]} onMove={onMove} onRemove={onRemove} />)}
            <Pressable onPress={onAdd} accessibilityLabel={words("Add more clips")} className="items-center justify-center rounded-[14px] border-[1.5px] border-dashed border-foreground/10 bg-foreground/[0.05] active:opacity-80" style={{ width: tile, height: tile }}><Text className="text-[13px] font-bold text-accent">{words("+ Add more")}</Text></Pressable>
          </View>
        </View>
      )}
      {kind === "talking" ? (
        <>
          <Row label={words("Pauses")}><Segmented small value={settings.pace} onChange={(pace) => onSettings({ pace })} options={(["tight", "natural", "relaxed", "off"] as TalkPace[]).map((v) => ({ value: v, label: words({ tight: "Tight", natural: "Natural", relaxed: "Relaxed", off: "Keep all" }[v]) }))} /></Row>
          <Row label={words("Music under voice")}><Segmented small value={settings.under} onChange={(under) => onSettings({ under })} options={[["0", "Off"], ["0.05", "Soft"], ["0.09", "Medium"], ["0.16", "Loud"]].map(([v, l]) => ({ value: v, label: words(l) }))} /></Row>
          {/* chosen before the Reel is made, not looked for after it (the owner, 2026-12-03); all still in the editor */}
          <View className="flex-row items-center gap-3">
            <View className="min-w-0 flex-1">
              <Text className="text-[13px] font-semibold text-foreground">{words("Captions")}</Text>
              <Text className="text-[12px] text-muted">{words("What you say, word by word")}</Text>
            </View>
            <Switch value={settings.captions !== false} onValueChange={(captions) => onSettings({ captions })} trackColor={{ true: look.accent }} />
          </View>
          <Row label={words("Language spoken")}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {CAP_LANGS.map(([v, l]) => { const on = (settings.capLang ?? "") === v; return (
                <Pressable key={v} onPress={() => onSettings({ capLang: v })} accessibilityRole="button" accessibilityState={{ selected: on }} className={`rounded-full border px-3 py-1.5 ${on ? "border-accent bg-accent" : "border-border"}`}>
                  <Text className={`text-[12px] font-semibold ${on ? "text-black" : "text-foreground"}`}>{words(l)}</Text>
                </Pressable>); })}
            </ScrollView>
          </Row>
          <View className="flex-row items-center gap-3">
            <View className="min-w-0 flex-1">
              <Text className="text-[13px] font-semibold text-foreground">{words("Pictures for what you say")}</Text>
              <Text className="text-[12px] text-muted">{words("Shubix AI puts a picture over you where it fits what you say. Credits per picture.")}</Text>
            </View>
            <Switch value={!!settings.broll} onValueChange={(broll) => onSettings({ broll })} trackColor={{ true: look.accent }} />
          </View>
          <Row label={words("AI dub: your talk in another language")} note={settings.dub ? words("An AI voice says it, each sentence where you said it. Credits per sentence.") : undefined}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {DUBS.map(([v, l]) => { const on = (settings.dub ?? "") === v; return (
                <Pressable key={v} onPress={() => onSettings({ dub: v })} accessibilityRole="button" accessibilityState={{ selected: on }} className={`rounded-full border px-3 py-1.5 ${on ? "border-accent bg-accent" : "border-border"}`}>
                  <Text className={`text-[12px] font-semibold ${on ? "text-black" : "text-foreground"}`}>{words(l)}</Text>
                </Pressable>); })}
            </ScrollView>
          </Row>
        </>
      ) : (
        <Row label={words("Clip order")} note={words(settings.order === "mix" ? "Shubix picks and arranges the best moments from all your clips" : "Your clips stay in your order. Shubix cuts them on the beat")}>
          <Segmented small value={settings.order} onChange={(order) => onSettings({ order })} options={[{ value: "mix" as ClipOrder, label: words("Mix all clips") }, { value: "order" as ClipOrder, label: words("In my order") }]} />
        </Row>
      )}
      {kind !== "talking" && (
        <Row label={words("Opening text")} note={words((settings.text ?? "none") === "none" ? "No opening text" : "A short line in the first 2 seconds when your Reel has no text")}>
          <Segmented small value={settings.text ?? "none"} onChange={(text) => onSettings({ text })} options={[{ value: "auto" as const, label: words("Auto") }, { value: "none" as const, label: words("None") }]} />
        </Row>
      )}
      {kind !== "talking" && <SmoothSlow />}
      {kind !== "talking" && (
        <View className="gap-2.5 border-t border-border pt-3">
          <Pressable onPress={() => setMore(!more)} accessibilityRole="button" accessibilityState={{ expanded: more }} className="flex-row items-center justify-between">
            <Text className="text-[13px] font-semibold text-foreground">{words("More options")}</Text>
            <View style={{ transform: [{ rotate: more ? "180deg" : "0deg" }] }}><Icon name="down" size={18} color="muted" /></View>
          </Pressable>
          {more && (
            <View className="flex-row items-center gap-3">
              <View className="min-w-0 flex-1">
                <Text className="text-[13px] font-semibold text-foreground">{words("Match the Reel to my clips")}</Text>
                <Text className="text-[12px] text-muted">{words(settings.fit !== false ? "On: the Reel is as long as your good video, the rest of the song is left out" : "Off: choose the Reel's length in Change song part")}</Text>
              </View>
              <Switch value={settings.fit !== false} onValueChange={(fit) => onSettings({ fit })} trackColor={{ true: look.accent }} />
            </View>
          )}
        </View>
      )}
    </FlowCard>
  );
}
const Row = ({ label, note, children }: { label: string; note?: string; children: ReactNode }) => (
  <View className="gap-2"><Label>{label}</Label>{children}{note ? <Text className="text-[12.5px] text-muted">{note}</Text> : null}</View>
);

/** Analysing (and Exporting): the ring with how far it is, what it is doing now, the steps (working, done) and that
 * nothing is uploaded. `pct` 0…1; `done` how many steps are finished. */
export function FlowAnalyse({ pct, done, status, title = "Analysing Clips", steps = AI_STEPS, sub }: { pct: number; done: number; status: string; title?: string; steps?: [IconName, string][]; sub?: string }) {
  const words = useStudioText(), look = useColors(), r = 52, len = 2 * Math.PI * r;
  return (
    <View className="items-center gap-4 py-2">
      <View className="flex-row items-center gap-2 rounded-full border border-[#2ee6b0]/30 bg-[#2ee6b0]/12 px-3 py-1.5"><View className="h-1.5 w-1.5 rounded-full bg-[#2ee6b0]" /><Text className="text-[11px] font-bold text-[#2ee6b0]">{words("Working on your phone")}</Text></View>
      <Text className="text-center font-display text-[30px] leading-[34px] tracking-[-0.8px] text-foreground">{words(title)}</Text>
      <View className="h-[170px] w-[170px] items-center justify-center">
        <Svg width={170} height={170} viewBox="0 0 120 120" style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
          <Defs><SvgGradient id="mkring" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor="#8b6cff" /><Stop offset="0.55" stopColor="#ff4f9a" /><Stop offset="1" stopColor="#ebc66e" /></SvgGradient></Defs>
          <Circle cx={60} cy={60} r={r} stroke={look.border} strokeWidth={8} fill="none" />
          <Circle cx={60} cy={60} r={r} stroke="url(#mkring)" strokeWidth={8} fill="none" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - pct)} />
        </Svg>
        <Text className="text-[38px] font-extrabold tracking-[-1px] text-foreground">{Math.round(pct * 100)}%</Text>
      </View>
      <View className="items-center gap-0.5"><Text className="text-center text-[16px] font-semibold text-foreground">{status}</Text>{sub ? <Text className="text-center text-[13px] text-muted">{sub}</Text> : null}</View>
      <View className="w-full gap-2">
        {steps.map(([icon, t], i) => {
          const s = i < done ? "ok" : i === done ? "now" : "";
          return (
            <View key={t} className="flex-row items-center gap-2.5 py-1">
              <View className={`h-[30px] w-[30px] items-center justify-center rounded-full border ${s === "ok" ? "border-transparent bg-[#2ee6b0]" : `border-accent/45 ${s === "now" ? "border-dashed" : ""}`}`}><Icon name={icon} size={17} color={s === "ok" ? "#fff" : "accent"} /></View>
              <Text className={`flex-1 text-[13.5px] font-medium ${s ? "text-foreground" : "text-muted"}`}>{words(t)}</Text>
              <View className={`h-2 w-2 rounded-full ${s === "ok" ? "bg-success" : s === "now" ? "bg-accent" : "bg-border"}`} />
            </View>
          );
        })}
      </View>
      <View className="w-full gap-1 rounded-[18px] border border-accent/25 bg-accent/10 px-4 py-3"><Text className="text-[11px] font-extrabold uppercase tracking-[1.5px] text-accent">{words("Tip")}</Text><Text className="text-[13px] leading-[19px] text-foreground">{words("Put your best clip first: Shubix opens on the strongest moment.")}</Text></View>
      <View className="w-full flex-row items-center justify-center gap-1.5 rounded-[14px] border border-foreground/10 bg-foreground/[0.05] px-3.5 py-3">
        <Icon name="lock" size={15} color="muted" /><Text className="flex-1 text-[12.5px] text-muted">{words("This happens on your phone. Your videos are never uploaded.")}</Text>
      </View>
    </View>
  );
}

/** "Smooth slow motion" (the 2026 design's switch; the website's #fsmooth): on unless turned off, kept on the phone. Off,
 * slowed shots keep their real pictures (the brain's ES.smoothAuto). */
function SmoothSlow({ hidden = false }: { hidden?: boolean }) {
  const words = useStudioText();
  const [on, setOn] = useState(true);
  useEffect(() => { void AsyncStorage.getItem("shubix.smoothSlow").then((v) => { const o = v !== "0"; setOn(o); void engine.smoothSlow(o); }).catch(() => undefined); }, []);
  const flip = (o: boolean) => { setOn(o); void engine.smoothSlow(o); void AsyncStorage.setItem("shubix.smoothSlow", o ? "1" : "0").catch(() => undefined); };
  if (hidden) return null;
  return (
    <View className="flex-row items-center gap-3 rounded-2xl border border-foreground/10 bg-foreground/[0.05] px-3.5 py-3">
      <View className="flex-1"><Text className="text-[14px] font-bold text-foreground">{words("Smooth slow motion")}</Text><Text className="text-[12px] text-muted">{words("Slowed shots glide instead of stepping")}</Text></View>
      <Switch value={on} onValueChange={flip} accessibilityLabel={words("Smooth slow motion")} trackColor={{ true: "#ebc66e", false: "#5a5566" }} thumbColor="#fff" />
    </View>
  );
}

/** Copy a Reel: "Copy its texts", on unless turned off (kept on the phone). On: its texts with their words, never its
 * watermark or @name; off: none of its texts. The website's #refwords. */
function RefWords() {
  const words = useStudioText();
  const [on, setOn] = useState(true);
  useEffect(() => { void AsyncStorage.getItem("shubix.refWords").then((v) => { const o = v !== "0"; setOn(o); void engine.refWords(o); }).catch(() => undefined); }, []);
  const flip = () => { const o = !on; setOn(o); void engine.refWords(o); void AsyncStorage.setItem("shubix.refWords", o ? "1" : "0").catch(() => undefined); };
  return (
    <Pressable onPress={flip} accessibilityRole="checkbox" accessibilityState={{ checked: on }} className="flex-row gap-2.5">
      <View className={`mt-0.5 h-5 w-5 items-center justify-center rounded-md border ${on ? "border-accent bg-accent" : "border-border"}`}>{on && <Text className="text-[12px] font-bold text-background">✓</Text>}</View>
      <Text className="flex-1 text-[12.5px] leading-[18px] text-foreground">{words("Copy its texts (never its watermark or @name)")}</Text>
    </Pressable>
  );
}
