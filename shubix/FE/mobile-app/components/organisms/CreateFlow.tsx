import { useVideoPlayer, VideoView } from "expo-video";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { engine, type SongAnalysis } from "../../lib/engine";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ActivityIndicator, Animated, Image, PanResponder, Pressable, ScrollView, Switch, Text, View, useWindowDimensions } from "react-native";
import Svg, { Circle, Defs, LinearGradient as SvgGradient, Stop } from "react-native-svg";
import { useAudioPlayer, useAudioPlayerStatus } from "expo-audio";
import type { ImagePickerAsset } from "expo-image-picker";
import type { MediaPick } from "@mobile/video-engine";
import { useStudioText } from "@mobile/hooks";
import { Button, Gold, Icon, IconButton, Input, Segmented, useColors } from "@mobile/ui-mobile";
import type { IconName } from "@mobile/ui-core";
import { clock } from "@mobile/utils";
import { forgetSong, type Song } from "../../lib/songs";
import { useThumb } from "../../lib/thumbs";
import { GetSongs } from "../molecules/GetSongs";
import { useQuery } from "@tanstack/react-query";
import { mobileApi } from "../../lib/api";
import { fetchWithToken } from "../../lib/device";
import { songLength } from "../../lib/songs";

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
const DOTS = ["Music", "Clips", "Shubix Edit", "Preview & Export"];

/** The flow's card (the studio's flowCard). */
export const FlowCard = ({ children, className = "" }: { children: ReactNode; className?: string }) => <View className={`gap-3.5 rounded-[20px] border border-accent/15 bg-surface px-[18px] py-4 ${className}`}>{children}</View>;
const Label = ({ children }: { children: string }) => <Text className="text-[12px] font-bold uppercase tracking-[1.2px] text-muted">{children}</Text>;

/** The head: back, the screen's name, the four steps (the one you are on gold, the ones done ticked); Skip on the intro. */
export function FlowHead({ title, at, onBack, onSkip }: { title: string; at: number; onBack: () => void; onSkip?: () => void }) {
  const words = useStudioText();
  return (
    <View className="gap-3 bg-background px-4 pb-3 pt-3">
      <View className="min-h-10 flex-row items-center gap-3">
        <IconButton icon="back" label={words("Back")} size={40} onPress={onBack} />
        <Text numberOfLines={1} className="flex-1 text-[17px] font-semibold tracking-[-0.2px] text-foreground">{title}</Text>
        {onSkip ? <Button variant="ghost" size="sm" title={words("Skip")} onPress={onSkip} /> : <View className="w-10" />}
      </View>
      <View accessibilityLabel={words("Steps")} className="w-[190px] flex-row items-center self-center">
        {DOTS.map((name, i) => {
          const n = i + 1, s = n === at ? "on" : n < at ? "ok" : "no";
          return [
            i > 0 && <View key={`l${n}`} className={`h-0.5 flex-1 ${n <= at ? "bg-success" : "bg-border"}`} />,
            <View key={n} accessibilityLabel={words(name)} className={`h-7 w-7 items-center justify-center overflow-hidden rounded-full border ${s === "on" ? "border-transparent" : s === "ok" ? "border-transparent bg-success" : "border-border bg-surface-2"}`}>
              {s === "on" && <Gold />}
              {s === "ok" ? <Icon name="check" size={14} stroke={2.6} color="white" /> : <Text className={`text-[12px] font-semibold ${s === "on" ? "text-on-accent" : "text-muted"}`}>{n}</Text>}
            </View>,
          ];
        })}
      </View>
    </View>
  );
}

/** The intro: the kind's gold tile, its title and line, and what happens next, ticked. */
export function FlowIntro({ kind }: { kind: FlowKind }) {
  const words = useStudioText(), k = KINDS[kind];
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
            className={`flex-row items-center gap-3 rounded-2xl border px-3 py-2.5 active:opacity-80 ${on ? "border-accent bg-accent/10" : "border-foreground/10 bg-surface"}`}>
            <View className="h-10 w-10 items-center justify-center rounded-xl bg-accent/15"><Text className="text-[18px] text-accent">♪</Text></View>
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-[14px] font-bold text-foreground">{s.name}{s.artist ? ` · ${s.artist}` : ""}</Text>
              <Text numberOfLines={1} className="text-[12px] text-muted">{[s.bpm ? `${s.bpm} BPM` : "", s.moods[0] ?? "", s.dur ? clock(s.dur) : ""].filter(Boolean).join(" · ")}</Text>
            </View>
            {getting === s.id ? <ActivityIndicator /> : on ? <Icon name="check" size={18} color="accent" /> : <Icon name="plus" size={18} color="muted" />}
          </Pressable>
        );
      })}
    </View>
  );
}

export function FlowChoose({ kind, song, recent, busy, onPick, onPickReel, onRecent, onForget }: { kind: FlowKind; song: Song | null; recent: Song[]; busy: boolean; onPick: () => void; onPickReel: () => void; onRecent: (s: Song) => void; onForget: (uri: string) => void }) {
  const words = useStudioText();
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
      <FlowCard>
        <Button full size="lg" icon="music" loading={busy} title={words("Add your song")} onPress={onPick} />
        <Text className="text-[12.5px] leading-[18px] text-muted">{words(kind === "copy" ? "Different song? Choose it here" : "An MP3, M4A or WAV song file")}</Text>
        {/* most people have the song only in a video (a Reel they saved, a WhatsApp video): its sound is the song (the review with ChatGPT, 2026-11-20) */}
        {kind !== "copy" && <Button full variant="secondary" icon="video" disabled={busy} title={words("Use the song from a video")} onPress={onPickReel} />}
        {kind !== "copy" && <Text className="text-[12.5px] leading-[18px] text-muted">{words("A Reel you saved, a WhatsApp video, any video on your phone: Shubix uses its sound. Only its sound is used, not the video.")}</Text>}
        {/* the mockup "PhoneMake": Shubix's own songs (Admin → Songs), one tap to use */}
        {kind !== "copy" && <LibrarySongs busy={busy} song={song} onPick={onRecent} />}
        {/* no song yet: where to find one (Instagram trending, free songs), saved on the phone, then Add your song */}
        <GetSongs disabled={busy} />
        {recent.length > 0 && (
          <View className="gap-2.5">
            <Label>{words("Recent songs")}</Label>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 p-0.5">
              {recent.map((r) => {
                const on = song?.uri === r.uri;
                return (
                  <View key={r.uri} className={`min-h-[96px] w-[150px] overflow-hidden rounded-2xl ${on ? "border-2 border-accent" : "border border-border"}`}>
                    <View className="absolute inset-0 bg-surface-2" /><View className="absolute inset-0 bg-accent/25" />
                    <Pressable onPress={() => onRecent(r)} disabled={busy} accessibilityRole="button" accessibilityState={{ selected: on }} className="flex-1 justify-end gap-0.5 p-3 active:opacity-80">
                      <Text numberOfLines={2} className="text-[14px] font-semibold text-foreground">{r.name}</Text>
                      <Text className="text-[12px] font-medium text-muted">{r.duration ? clock(r.duration) : "—"}</Text>
                    </Pressable>
                    <View className="absolute left-1.5 top-1.5"><SongPlay uri={r.uri} /></View>
                    <Pressable onPress={() => { void forgetSong(r.uri); onForget(r.uri); }} accessibilityLabel={words("Remove")} hitSlop={6} className="absolute right-1.5 top-1.5 h-[26px] w-[26px] items-center justify-center rounded-full bg-black/35"><Icon name="close" size={13} color="#fff" /></Pressable>
                    {on && <View className="absolute bottom-2.5 right-2.5 h-6 w-6 items-center justify-center rounded-full bg-accent"><Icon name="check" size={14} stroke={3} color="#fff" /></View>}
                  </View>
                );
              })}
            </ScrollView>
          </View>
        )}
      </FlowCard>
    </View>
  );
}

/** A recent song's play button: hear it before choosing it (a tap on the card chooses it, never plays it). Its player is
 * made only while it plays (a player for each recent song held memory on small phones). */
function SongPlay({ uri }: { uri: string }) {
  const words = useStudioText(), [on, setOn] = useState(false);
  return (
    <Pressable onPress={() => setOn(!on)} accessibilityRole="button" accessibilityLabel={words(on ? "Stop" : "Play")} hitSlop={6} className="h-[26px] w-[26px] items-center justify-center rounded-full bg-black/35">
      <Icon name={on ? "pause" : "play"} size={12} color="#fff" />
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
export function FlowAdjust({ song, music, length, start, onLength, onStart, locked = false }: { song: Song; music?: SongAnalysis | null; length: number; start: number; onLength: (n: number) => void; onStart: (t: number) => void; locked?: boolean }) {
  const words = useStudioText(), look = useColors(), player = useAudioPlayer(song.uri), status = useAudioPlayerStatus(player);
  const duration = music?.duration || song.duration || status.duration || 0, len = length && duration ? Math.min(length, duration) : duration;
  const [drag, setDrag] = useState<number | null>(null), from = drag ?? start, box = useRef({ width: 1, grab: 0, moved: false, x0: 0 });
  const left = duration ? from / duration : 0, used = duration ? len / duration : 1, heard = duration ? status.currentTime / duration : 0;
  const [custom, setCustom] = useState(!LENGTHS.includes(length)), [typed, setTyped] = useState(LENGTHS.includes(length) ? 45 : length);
  const [showTiming, setShowTiming] = useState(false);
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
    <FlowCard>
      <View className="flex-row items-center gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-xl bg-accent/15"><Icon name="music" size={20} color="accent" /></View>
        <View className="min-w-0 flex-1"><Text numberOfLines={1} className="text-[15px] font-semibold text-foreground">{song.name}</Text><Text className="text-[12.5px] text-muted">{words("Song")} · {duration ? clock(duration) : "—"}</Text></View>
      </View>
      <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface-2 p-3">
        <IconButton icon={status.playing ? "pause" : "play"} look="main" label={words(status.playing ? "Pause" : "Play")} size={40} onPress={toggle} className="overflow-hidden"/>
        <View {...pan.panHandlers} onLayout={(e) => { box.current.width = e.nativeEvent.layout.width; }} accessibilityLabel={words("Drag on the waveform to choose the part yourself.")} className="h-[86px] flex-1 flex-row items-center gap-[2px]">
          {bars(song.name).map((h, i, all) => {
            const at = i / all.length, inside = at >= left && at < left + used;
            return <View key={i} pointerEvents="none" className="flex-1 rounded-full" style={{ height: `${h * 100}%`, backgroundColor: inside ? look.accent : look.border, opacity: inside && at >= heard ? 0.75 : 1 }} />;
          })}
          {used < 1 && <View pointerEvents="none" className="absolute bottom-0 top-0 rounded-lg border-2 border-accent bg-accent/10" style={{ left: `${left * 100}%`, width: `${used * 100}%`, minWidth: 8 }} />}
          <View pointerEvents="none" className="absolute bottom-0 top-0 w-0.5 bg-foreground" style={{ left: `${Math.min(1, status.playing || (heard >= left && heard <= left + used) ? heard : left) * 100}%` }} />
        </View>
      </View>
      {length > 0 && <Text className="text-[12px] text-muted">{words("Drag on the waveform to choose the part yourself.")}</Text>}
      <View className="flex-row flex-wrap gap-x-5 gap-y-2">
        {([["Length", clock(music?.duration ?? duration)], ["BPM", music ? String(music.bpm) : "—"], ["Beats", music ? String(music.beatTimes.length) : "—"], ["Drum hits", music ? String(music.drumHits.length) : "—"], ["Drops", music ? String(music.drops) : "—"], ["Breaks", music ? String(music.breaks) : "—"]] as const).map(([k, v]) => (
          <Text key={k} className="text-[14px] text-muted">{words(k)} <Text className="font-mono font-semibold text-foreground">{v}</Text></Text>
        ))}
      </View>
      {music?.beatTimes?.length ? <View className="gap-2 rounded-xl border border-border bg-surface-2 p-3">
        <Pressable onPress={() => setShowTiming((v) => !v)} className="flex-row items-center justify-between">
          <Text className="text-[13px] font-semibold text-foreground">{words("Beat timestamps")} ({music.beatTimes.length})</Text>
          <Text className="text-[12px] text-accent">{words(showTiming ? "Hide" : "View")}</Text>
        </Pressable>
        {showTiming && <>
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <Text className="font-mono text-[11px] leading-5 text-muted">{music.beatTimes.map((t, i) => t.toFixed(3) + "s " + (music.beatAccents[i]?.level ?? "beat")).join("  ·  ")}</Text>
          </ScrollView>
          <Text className="text-[12px] text-muted">{words("Kick")}: {music.drumHits.filter((h) => h.band === "kick").length}  ·  {words("Snare")}: {music.drumHits.filter((h) => h.band === "snare").length}  ·  {words("Hi-hat")}: {music.drumHits.filter((h) => h.band === "hihat").length}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator>
            <Text className="font-mono text-[11px] leading-5 text-muted">{music.drumHits.slice(0, 60).map((h) => h.band + " " + h.t.toFixed(3) + "s").join("  ·  ")}</Text>
          </ScrollView>
        </>}
      </View> : null}
      <View className="gap-2.5">
        <Label>{words("Reel length")}</Label>
        {/* "Make the Reel as long as my clips": the clips decide, these are off */}
        {locked && <Text className="-mt-1 text-[12px] text-muted">{words("Set by your clips (Match the Reel to my clips, under More options)")}</Text>}
        <View className={`flex-row flex-wrap gap-2 ${locked ? "opacity-40" : ""}`} pointerEvents={locked ? "none" : "auto"}>
          {[...LENGTHS, -1].map((n) => {
            const on = n === -1 ? custom : !custom && length === n; // -1: Custom
            return (
              <Pressable key={n} onPress={() => { setCustom(n === -1); onLength(n === -1 ? typed : n); }} accessibilityRole="radio" accessibilityState={{ checked: on }} className={`h-10 items-center justify-center overflow-hidden rounded-xl px-4 ${on ? "" : "border border-border bg-surface-2"}`}>
                {on && <Gold />}
                <Text className={`text-[13px] font-semibold ${on ? "text-on-accent" : "text-foreground"}`}>{words(n === -1 ? "Custom" : n === 0 ? "Full" : n === 60 ? "1 min" : `${n} s`)}</Text>
              </Pressable>
            );
          })}
        </View>
        {custom && <View className="w-[140px]"><Input keyboardType="number-pad" maxLength={3} autoFocus selectTextOnFocus returnKeyType="done" value={typed ? String(typed) : ""} accessibilityLabel={words("Reel length")} right={<Text className="text-[13px] text-muted">s</Text>}
          onChangeText={(v) => { const n = Number(v.replace(/\D/g, "")); setTyped(n); if (n >= 5) onLength(Math.min(180, n)); }} onEndEditing={applyTyped} onBlur={applyTyped} onSubmitEditing={applyTyped} /></View>}
        {duration > 0 && <Text className="text-[12.5px] text-muted">{clock(from)} – {clock(from + len)}</Text>}
      </View>
    </FlowCard>
  );
}

export type ClipOrder = "mix" | "order";
export type Aspect = "9:16" | "4:5" | "1:1" | "16:9" | "3:4" | "4:3" | "2:1" | "2.35:1";
export type TalkPace = "tight" | "natural" | "relaxed" | "off";
export type ClipSettings = { order: ClipOrder; aspect: Aspect; pace: TalkPace; under: string; fit: boolean; text?: "auto" | "none";
  /** a Talking Reel's choices before it is made (the website's Vlog page): captions, the language spoken, pictures for what is said */
  captions?: boolean; capLang?: string; broll?: boolean; dub?: string };
/** AI dub: the talk said again in another language by an AI voice (the website's list, engine/brain/dub.ts) */
const DUBS = [["", "Off"], ["hi", "Hindi"], ["mr", "Marathi"], ["en", "English"], ["hinglish", "Hinglish"], ["gu", "Gujarati"], ["bn", "Bengali"], ["ta", "Tamil"], ["te", "Telugu"], ["pa", "Punjabi"]] as const;
/** the language spoken (the website's Captions language): "" lets the server hear it */
const CAP_LANGS = [["", "Auto"], ["en", "English"], ["hi", "Hindi"], ["mr", "Marathi"], ["gu", "Gujarati"], ["pa", "Punjabi"], ["bn", "Bengali"], ["ta", "Tamil"], ["te", "Telugu"]] as const;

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
function ClipTile({ asset, n, of, size, playing, state, best, onMove, onRemove }: { asset: ImagePickerAsset; n: number; of: number; size: number; playing: boolean; state?: ClipState; best?: number; onMove: (from: number, to: number) => void; onRemove: (i: number) => void }) {
  const words = useStudioText(), shift = useRef(new Animated.ValueXY()).current, [held, setHeld] = useState(false);
  // a clip whose size the picker did not say is taken as big: three 4K HEVC clips played here closed the app (2026-11-20)
  const w = asset.width ?? 0, h = asset.height ?? 0, light = asset.type !== "image" && w > 0 && h > 0 && w * h <= 2_400_000, on = playing && light;
  const player = useVideoPlayer(on ? asset.uri : null, (p) => { p.bufferOptions = SMALL_BUFFER; p.loop = true; p.muted = true; p.play(); });
  const step = size + 8, perRow = 3;
  const drag = Gesture.Pan().runOnJS(true).activateAfterLongPress(220)
    .onStart(() => setHeld(true))
    .onUpdate((e) => shift.setValue({ x: e.translationX, y: e.translationY }))
    .onEnd((e) => { const to = Math.max(0, Math.min(of - 1, n + Math.round(e.translationX / step) + Math.round(e.translationY / step) * perRow)); if (to !== n) onMove(n, to); })
    .onFinalize(() => { setHeld(false); shift.setValue({ x: 0, y: 0 }); });
  return (
    <GestureDetector gesture={drag}>
      <Animated.View accessibilityLabel={words("Clip {n}", { n: String(n + 1) })} className="overflow-hidden rounded-[14px] bg-surface-2" style={{ width: size, height: size, zIndex: held ? 20 : 0, elevation: held ? 12 : 0, transform: [...shift.getTranslateTransform(), { scale: held ? 1.06 : 1 }] }}>
        <Thumb uri={asset.uri} kind={asset.type === "image" ? "image" : "video"} />
        {on && <View pointerEvents="none" className="absolute inset-0"><VideoView player={player} style={{ width: "100%", height: "100%" }} contentFit="cover" nativeControls={false} /></View>}
        <View className="absolute left-1.5 top-1.5 h-6 min-w-6 items-center justify-center rounded-full bg-accent px-1.5"><Text className="text-[11px] font-bold text-background">{n + 1}</Text></View>
        <View className="absolute bottom-1.5 right-1.5 rounded-full bg-black/65 px-2 py-0.5"><Text className="text-[11px] font-semibold text-white">{asset.type === "image" ? "3s" : clock((asset.duration ?? 0) / 1000)}</Text></View>
        {state === "wait" && <View pointerEvents="none" className="absolute inset-0 items-center justify-center gap-1 bg-black/45 px-1.5"><ActivityIndicator color="#ffffff" /><Text className="text-center text-[10.5px] font-semibold text-white">{words("Finding the best moments…")}</Text></View>}
        {state === "ok" && <View pointerEvents="none" className="absolute bottom-1.5 left-1.5 flex-row items-center gap-0.5 rounded-full bg-black/65 px-1.5 py-0.5"><Icon name="check" size={11} stroke={2.6} color="#fff" /><Text className="text-[10.5px] font-semibold text-white">{best != null ? words("Best moment {t}", { t: clock(best) }) : words("Ready")}</Text></View>}
        {state === "bad" && <View pointerEvents="none" className="absolute inset-0 items-center justify-center bg-black/75 px-2"><Text className="text-center text-[11px] font-semibold text-white">{words(asset.type === "image" ? "Couldn't read this photo. Use JPG, PNG or WEBP." : "Couldn't read this video. Remove it or add another.")}</Text></View>}
        <Pressable onPress={() => onRemove(n)} accessibilityLabel={words("Remove")} hitSlop={6} className="absolute right-1.5 top-1.5 h-6 w-6 items-center justify-center rounded-full bg-black/70"><Icon name="close" size={13} color="#fff" /></Pressable>
      </Animated.View>
    </GestureDetector>
  );
}

export function FlowClips({ kind, pick, onTab, media, states, bests, onAdd, onRemove, onMove, play, settings, onSettings }: { kind: FlowKind; pick: MediaPick; states?: (ClipState | undefined)[]; bests?: (number | undefined)[]; onTab: (pick: MediaPick) => void; media: ImagePickerAsset[]; onAdd: () => void; onRemove: (i: number) => void; onMove: (from: number, to: number) => void; play: boolean; settings: ClipSettings; onSettings: (s: Partial<ClipSettings>) => void }) {
  const words = useStudioText(), look = useColors(), { width } = useWindowDimensions(), tile = (Math.min(width, 520) - 32 - 36 - 16) / 3, [more, setMore] = useState(false);
  return (
    <FlowCard>
      {kind !== "talking" && kind !== "copy" && (
        <View accessibilityRole="radiogroup" className="flex-row gap-1.5 rounded-[14px] border border-border bg-surface-2 p-1">
          {(["videos", "photos", "mix"] as const).map((p) => (
            <Pressable key={p} onPress={() => onTab(p)} accessibilityRole="radio" accessibilityState={{ checked: pick === p }} className="h-10 flex-1 items-center justify-center overflow-hidden rounded-[10px]">
              {pick === p && <Gold />}
              <Text className={`text-[14px] font-semibold ${pick === p ? "text-on-accent" : "text-muted"}`}>{words(p === "photos" ? "Photos" : p === "mix" ? "Mix" : "Videos")}</Text>
            </Pressable>
          ))}
        </View>
      )}
      {media.length === 0 ? (
        <Pressable onPress={onAdd} accessibilityRole="button" className="items-center gap-1 rounded-[18px] border-[1.5px] border-dashed border-accent/45 bg-surface-2 px-[18px] py-7 active:opacity-80">
          <View className="mb-1.5"><Icon name="upload" size={34} /></View>
          <Text className="text-[15px] font-semibold text-foreground">{words(pick === "photos" ? "Tap to Add Photos" : pick === "mix" ? "Tap to Add Videos and Photos" : "Tap to Add Videos")}</Text>
          <Text className="text-[13px] text-muted">{words("Choose up to 30 from your gallery")}</Text>
          <Text className="mt-2 text-[12px] text-muted">{words(pick === "photos" ? "JPG, PNG" : pick === "mix" ? "Videos: MP4, MOV, 3GP · Photos: JPG, PNG" : "MP4, MOV, 3GP")}</Text>
        </Pressable>
      ) : (
        <View className="gap-2.5">
          <Label>{words("Selected Clips")}</Label>
          {media.length > 1 && <Text className="-mt-1 text-[12px] text-muted">{words("Hold a clip and drag it to move it. The numbers are the order.")}</Text>}
          <View className="flex-row flex-wrap gap-2">
            {media.map((m, i) => <ClipTile key={`${m.uri}-${i}`} asset={m} n={i} of={media.length} size={tile} playing={play && i < CARD_PLAYERS} state={states?.[i]} best={bests?.[i]} onMove={onMove} onRemove={onRemove} />)}
            <Pressable onPress={onAdd} accessibilityLabel={words("Add more clips")} className="items-center justify-center rounded-[14px] border-[1.5px] border-dashed border-border bg-surface-2 active:opacity-80" style={{ width: tile, height: tile }}><Icon name="plus" size={28} /></Pressable>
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
        <Row label={words("Opening text")} note={words((settings.text ?? "none") === "none" ? "No text unless you add one" : "A short line in the first 2 seconds when your Reel has no text")}>
          <Segmented small value={settings.text ?? "none"} onChange={(text) => onSettings({ text })} options={[{ value: "auto" as const, label: words("Auto") }, { value: "none" as const, label: words("None") }]} />
        </Row>
      )}
      {kind !== "talking" && <SmoothSlow />}
      <Row label={words("Format")}><Segmented small value={settings.aspect} onChange={(aspect) => onSettings({ aspect })} options={(["9:16", "4:5", "1:1", "16:9", "3:4", "4:3", "2:1", "2.35:1"] as Aspect[]).map((a) => ({ value: a, label: a === "9:16" ? words("9:16 Reel") : a }))} /></Row>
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
      <View className="w-full flex-row items-center justify-center gap-1.5 rounded-[14px] border border-border bg-surface-2 px-3.5 py-3">
        <Icon name="lock" size={15} color="muted" /><Text className="flex-1 text-[12.5px] text-muted">{words("This happens on your phone. Your videos are never uploaded.")}</Text>
      </View>
    </View>
  );
}

/** "Smooth slow motion" (the 2026 design's switch; the website's #fsmooth): on unless turned off, kept on the phone. Off,
 * slowed shots keep their real pictures (the brain's ES.smoothAuto). */
function SmoothSlow() {
  const words = useStudioText();
  const [on, setOn] = useState(true);
  useEffect(() => { void AsyncStorage.getItem("shubix.smoothSlow").then((v) => { const o = v !== "0"; setOn(o); void engine.smoothSlow(o); }).catch(() => undefined); }, []);
  const flip = (o: boolean) => { setOn(o); void engine.smoothSlow(o); void AsyncStorage.setItem("shubix.smoothSlow", o ? "1" : "0").catch(() => undefined); };
  return (
    <View className="flex-row items-center gap-3 rounded-2xl border border-foreground/10 bg-surface px-3.5 py-3">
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
