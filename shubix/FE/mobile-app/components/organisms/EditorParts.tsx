import { memo, useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import type { TalkDone } from "@mobile/core/lib/talk-style";
import { TalkDoneCard } from "./TalkStyle";
import { Image, Modal, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { Text, TextInput } from "@mobile/ui-mobile";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useStudioText } from "@mobile/hooks";
import { Glyph, Gold, Icon, ThemeLayer, useColors, useTheme } from "@mobile/ui-mobile";
import { SvgXml } from "react-native-svg";
import type { IconName } from "@mobile/ui-core";
import { DOCK_CATEGORIES_DEF, PANEL_NOTE, SHOT_TOOLS_DEF } from "@mobile/core/lib/editor-tools";
import { clipDuration, type ProjectClip, type ReelProject } from "@mobile/validations";
import { buildSpeedRampSegments, type SpeedRampSegment } from "@mobile/video-engine";
import { useThumb } from "../../lib/thumbs";
import { FX_NAME } from "../../engine/brain/shared";

/** The website's phone editor (FE/web-app/components/studio/markup.ts and views.ts), drawn natively: the studio's top
 * bar, the preview with its transport, the timeline's tracks (video, text, voice, music), the selected clip's tools
 * and the tools' row; a tool opens its sheet from the bottom. app/editor.tsx keeps the Reel and does the edits. */

// the clips' colours on the timeline (the engine's strip)
const CLIP_COL = ["#6b5540", "#46596a", "#5a4766", "#476452", "#6e4a44", "#5f5a3c", "#3f5d63", "#6a5a2e"];
export const mmss = (t: number, tenth = true) => { t = Math.max(0, t); const m = Math.floor(t / 60), s = t - m * 60; return `${m}:${s < 9.95 ? "0" : ""}${s.toFixed(tenth ? 1 : 0)}`; };

/** A square button with an icon only (its name for TalkBack and on a long press), as the website's editor. */
export function Sq({ icon, label, onPress, disabled, gold, size = 36 }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; gold?: boolean; size?: number }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} hitSlop={4}
      className={`items-center justify-center rounded-[11px] active:opacity-70 ${gold ? "bg-accent" : "bg-surface-2"} ${disabled ? "opacity-35" : ""}`} style={{ width: size, height: size }}>
      <Icon name={icon} size={Math.round(size * 0.45)} color={gold ? "onAccent" : "foreground"} />
    </Pressable>
  );
}

/** The editor's top bar (the website's phone editor, boards BS-Phone): ✕ (asks before leaving), the Reel's name, Export
 * as a gold icon. */
/** the editor's top bar (as the website's): ✕, the Reel's name, Export (the shape is chosen in Export's Format) */
export function StudioBar({ title, onBack, onExport, mine = false, look, looks, onLook }: { title: string; onBack: () => void; onExport: () => void; mine?: boolean; look?: string; looks?: [string, string][]; onLook?: (k: string) => void }) {
  const words = useStudioText(), [open, setOpen] = useState(false);
  return (
    <View className="z-20 h-[52px] flex-row items-center gap-2 px-3">
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={words("Close the editor")} hitSlop={4} className="h-9 w-9 items-center justify-center rounded-[11px] bg-foreground/[0.08] active:opacity-70"><Line d={LINE.close} size={15} /></Pressable>
      <Text numberOfLines={1} className="min-w-0 flex-1 px-1 font-display text-[21px] font-extrabold text-foreground" style={{ letterSpacing: -0.2 }}>{title}</Text>
      {mine && <View className="rounded-[8px] bg-[#2EE6B0]/15 px-2 py-[3px]"><Text className="text-[11px] font-extrabold text-[#2EE6B0]">{words("✎ My edit")}</Text></View>}
      {/* the look beside Export (the website's LookMenu, board Phone-5) */}
      {looks && looks.length > 0 && onLook && (
        <View>
          <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} className="h-8 justify-center rounded-[10px] bg-foreground/[0.08] px-2.5 active:opacity-80">
            <Text className="text-[12px] font-bold text-foreground">{looks.find(([k]) => k === look)?.[1] ?? looks[0][1]} ▾</Text>
          </Pressable>
          {open && (
            <View className="absolute right-0 top-10 min-w-[160px] gap-0.5 rounded-[14px] border border-foreground/10 bg-background p-1.5" style={{ elevation: 12 }}>
              {looks.map(([k, n]) => (
                <Pressable key={k} onPress={() => { onLook(k); setOpen(false); }} accessibilityRole="menuitem" accessibilityState={{ selected: k === look }}
                  className={`h-[34px] justify-center rounded-[10px] px-2.5 ${k === look ? "bg-accent/15" : ""}`}>
                  <Text className={`text-[12.5px] font-bold ${k === look ? "text-accent" : "text-foreground"}`}>{words(n)}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      )}
      <Pressable onPress={onExport} accessibilityRole="button" accessibilityLabel={words("Export")} className="h-9 justify-center overflow-hidden rounded-[11px] px-3.5 active:opacity-80"><Gold /><Text className="text-[13.5px] font-extrabold text-on-accent">{words("Export")}</Text></Pressable>
    </View>
  );
}

/** Leave the editor? (board 37): the Reel stays as a draft. */
export function LeaveAsk({ open, onStay, onLeave }: { open: boolean; onStay: () => void; onLeave: () => void }) {
  const words = useStudioText(), insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onStay} statusBarTranslucent>
      <ThemeLayer className="flex-1 justify-end bg-black/50">
        <Pressable className="flex-1" onPress={onStay} accessibilityLabel={words("Keep editing")} />
        <View accessibilityViewIsModal className="gap-3 rounded-t-[22px] bg-background p-5" style={{ paddingBottom: 22 + insets.bottom }}>
          <Text className="text-[17px] font-extrabold text-foreground">{words("Leave the editor?")}</Text>
          <Text className="text-[13px] text-muted">{words("Your Reel is saved as a draft. Open it any time from My Reels.")}</Text>
          <Pressable onPress={onStay} accessibilityRole="button" className="h-11 items-center justify-center rounded-[12px] bg-accent"><Text className="text-[14px] font-extrabold text-on-accent">{words("Keep editing")}</Text></Pressable>
          <Pressable onPress={onLeave} accessibilityRole="button" className="h-11 items-center justify-center rounded-[12px] border border-border"><Text className="text-[14px] font-bold text-foreground">{words("Leave")}</Text></Pressable>
        </View>
      </ThemeLayer>
    </Modal>
  );
}

/** ✕ in the editor after a change, on a copy of the Reel (Your Reel is ready, as the website's): Shubix's Reel stays either way */
export function KeepAsk({ open, onKeep, onThrow, onStay }: { open: boolean; onKeep: () => void; onThrow: () => void; onStay: () => void }) {
  const words = useStudioText(), insets = useSafeAreaInsets();
  const ghost = "h-11 items-center justify-center rounded-[12px] border border-border";
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onStay} statusBarTranslucent>
      <ThemeLayer className="flex-1 justify-end bg-black/50">
        <Pressable className="flex-1" onPress={onStay} accessibilityLabel={words("Keep editing")} />
        <View accessibilityViewIsModal className="gap-3 rounded-t-[22px] bg-background p-5" style={{ paddingBottom: 22 + insets.bottom }}>
          <Text className="text-[17px] font-extrabold text-foreground">{words("Keep your edit?")}</Text>
          <Text className="text-[13px] text-muted">{words("Shubix's Reel stays as it is either way. Keep your edit as a second version, or throw it away.")}</Text>
          <Pressable onPress={onKeep} accessibilityRole="button" className="h-11 items-center justify-center rounded-[12px] bg-accent"><Text className="text-[14px] font-extrabold text-on-accent">{words("Keep my edit")}</Text></Pressable>
          <Pressable onPress={onThrow} accessibilityRole="button" className={ghost}><Text className="text-[14px] font-bold text-foreground">{words("Throw away my edit")}</Text></Pressable>
          <Pressable onPress={onStay} accessibilityRole="button" className={ghost}><Text className="text-[14px] font-bold text-foreground">{words("Keep editing")}</Text></Pressable>
        </View>
      </ThemeLayer>
    </Modal>
  );
}

/** Your Reel is ready (2026-12-12, as the website's ReadyScreen): under the picture, after Making, Shubix's Reel first;
 * Export, Edit in the editor (a copy), and once an edit is kept the two versions, ✦ Shubix AI and ✎ My edit */
export function ReadyPanel({ two, on, dur, shots, onShow, onExport, onEdit, onChat, talk }: { two: boolean; on: "ai" | "mine"; dur: number; shots: number; talk?: TalkDone;
  onShow: (w: "ai" | "mine") => void; onExport: () => void; onEdit: () => void; onChat: () => void }) {
  const words = useStudioText(), mine = on === "mine";
  const seg = (w: "ai" | "mine", label: string) => (
    <Pressable key={w} onPress={() => onShow(w)} accessibilityRole="button" accessibilityState={{ selected: on === w }}
      className={`h-10 flex-1 items-center justify-center rounded-[11px] ${on === w ? "border border-accent/60 bg-accent/15" : ""}`}>
      <Text className={`text-[13px] font-extrabold ${on === w ? "text-accent" : "text-muted"}`}>{words(label)}</Text>
    </Pressable>
  );
  return (
    <View className="gap-2.5 px-4 pb-3 pt-3">
      {two && <View className="flex-row gap-1.5 rounded-[14px] bg-foreground/[0.06] p-1">{seg("ai", "✦ Shubix AI")}{seg("mine", "✎ My edit")}</View>}
      <View className="items-center gap-0.5">
        <Text className="font-display text-[21px] font-extrabold text-foreground">{words(two ? (mine ? "My edit" : "Shubix AI") : "Your Reel is ready")}</Text>
        <Text className="text-center text-[12.5px] text-muted">{mmss(dur, false)} · {words(talk ? "{n} shots" : "{n} shots on the beat", { n: String(shots) })} · {words(mine ? "Shubix AI's Reel is kept too" : two ? "as Shubix AI made it" : "made by Shubix AI")}</Text>
      </View>
      {talk && !mine && <TalkDoneCard d={talk} />}
      <Pressable onPress={onExport} accessibilityRole="button" className="h-12 items-center justify-center overflow-hidden rounded-[14px]" style={{ shadowColor: "#d9a441", shadowOpacity: 0.7, shadowRadius: 11, shadowOffset: { width: 0, height: 8 }, elevation: 8 }}><Gold /><Text className="text-[15px] font-extrabold text-on-accent">{words(two ? (mine ? "Export my edit" : "Export this one") : "Export")}</Text></Pressable>
      <Pressable onPress={onEdit} accessibilityRole="button" className="h-12 items-center justify-center rounded-[14px] border border-foreground/15"><Text className="text-[15px] font-extrabold text-foreground">{words(mine ? "✎ Edit again" : "✎ Edit in the editor")}</Text></Pressable>
      <Text className="text-center text-[11.5px] text-muted">{words(!two ? "Editing makes your own copy. Shubix's Reel stays as it is." : mine ? "Both versions are kept. Pick one above to watch or export it." : "Keeping a new edit replaces My edit. Shubix's Reel stays as it is.")}</Text>
      <View className="flex-row items-center gap-2.5 rounded-[14px] border border-accent/35 bg-accent/[0.08] p-2.5">
        <View className="h-8 w-8 items-center justify-center overflow-hidden rounded-[10px]"><Gold /><Text className="text-[14px] font-extrabold text-on-accent">✦</Text></View>
        <View className="flex-1"><Text className="text-[13px] font-bold text-foreground">{words("Want something changed?")}</Text><Text className="text-[11.5px] text-muted">{words("Tell Shubix AI in your words: \"slow the sunset\"")}</Text></View>
        <Pressable onPress={onChat} accessibilityRole="button" className="h-8 items-center justify-center overflow-hidden rounded-[10px] px-3"><Gold /><Text className="text-[12px] font-extrabold text-on-accent">{words("✦ Chat")}</Text></Pressable>
      </View>
    </View>
  );
}

/** Map timeline time to source time using the same constant-rate slices used by native export. */
function rampTimelineAt(segments: SpeedRampSegment[], sourceTime: number) {
  const t = Math.max(0, sourceTime);
  const segment = segments.find((item) => t <= item.sourceEnd + 0.0001) ?? segments[segments.length - 1];
  return segment ? Math.min(segment.outputEnd, segment.outputStart + Math.max(0, t - segment.sourceStart) / segment.speed) : t;
}

/** The preview box: the editor's one player, as big as the space above the play row allows (`box`: that space), the
 * play sign over it while paused, which shot it is (01 / 08). */
export function Preview({ playing, aspect, error, box, look, onChat, onToggle, children, ready }: { ready?: string; playing: boolean; aspect: number; error?: string | null; box?: { w: number; h: number }; look?: string; onChat?: () => void; onToggle: () => void; children: ReactNode }) {
  const words = useStudioText(), screen = useWindowDimensions();
  const w = box ? Math.max(60, Math.min(box.w - 24, (box.h - 16) * aspect)) : Math.min(screen.width - 32, screen.height * 0.5 * aspect);
  return (
    <Pressable onPress={onToggle} accessibilityLabel={words(playing ? "Pause" : "Play preview")} className={`self-center overflow-hidden bg-black ${ready ? "rounded-[18px]" : "rounded-[12px]"}`} style={ready ? { width: w, aspectRatio: aspect, borderWidth: 2, borderColor: "rgba(235,198,110,0.55)", shadowColor: "#000", shadowOpacity: 0.45, shadowRadius: 25, shadowOffset: { width: 0, height: 18 }, elevation: 18 } : { width: w, aspectRatio: aspect }}>
      {children}
      {error ? <View pointerEvents="none" className="absolute inset-0 items-center justify-center bg-black/70 px-4"><Text className="text-center text-[12px] font-semibold text-white">{error}</Text></View>
        : !playing && <View pointerEvents="none" className="absolute inset-0 items-center justify-center"><View className={`${ready ? "h-14 w-14 bg-black/55" : "h-[54px] w-[54px] bg-black/40"} items-center justify-center rounded-full`}><Icon name="play" size={ready ? 20 : 24} color="#ffffff" /></View></View>}
      {ready || look ? <View pointerEvents="none" className="absolute left-2 top-2 rounded-[6px] bg-black/55 px-[7px] py-[3px]"><Text className="text-[10px] font-extrabold text-white">{ready || look}</Text></View> : null}
      {onChat && !ready && <Pressable onPress={onChat} accessibilityRole="button" className="absolute bottom-2 right-2 h-7 justify-center rounded-[10px] bg-accent px-2.5 active:opacity-80"><Text className="text-[11.5px] font-extrabold text-on-accent">✦ {words("Chat with Shubix")}</Text></Pressable>}
    </Pressable>
  );
}

/** The play row (the website's phone editor): the time, the shot before, play, the shot after; undo, redo and the sound
 * as icons. */
/** a line sign from the website's editor (NewEditor's I): drawn at `size`, in the text colour */
export function Line({ d, size = 15, color }: { d: string; size?: number; color?: string }) {
  const c = useColors() as unknown as Record<string, string>;
  return <SvgXml xml={`<svg viewBox="0 0 24 24" fill="none" stroke="${color ?? c.foreground}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`} width={size} height={size} />;
}
export const LINE = {
  close: "M6 6l12 12M18 6L6 18", undo: "M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3", redo: "M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3",
  prev: "M6 5v14M18 6l-9 6 9 6z", next: "M18 5v14M6 6l9 6-9 6z", full: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
};
const clockOf = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, "0")}`;
// the website's ICON_BTN: 30 px, no box, the sign a little faded
const IconBtn = ({ d, label, onPress, disabled }: { d: string; label: string; onPress: () => void; disabled?: boolean }) => (
  <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }} hitSlop={4}
    className="h-[30px] w-[30px] items-center justify-center rounded-[10px] active:bg-foreground/[0.08]" style={{ opacity: disabled ? 0.3 : 0.75 }}><Line d={d} size={15} /></Pressable>
);

/** The play row (the website's phone editor): the time, ⏮ ▶ ⏭, undo, redo, full screen */
export function Transport({ now, total, playing, canUndo, canRedo, onPrev, onToggle, onNext, onUndo, onRedo, onFull }: { onCover?: () => void; now: number; total: number; playing: boolean; sound?: boolean; canUndo: boolean; canRedo: boolean; onPrev: () => void; onToggle: () => void; onNext: () => void; onSound?: () => void; onUndo: () => void; onRedo: () => void; onFull?: () => void }) {
  const words = useStudioText();
  return (
    <View className="h-11 flex-row items-center gap-1 px-3">
      <Text className="text-[13px] font-bold text-foreground" style={{ fontVariant: ["tabular-nums"] }}>{clockOf(now)} <Text className="text-[13px] font-bold text-muted">/ {clockOf(total)}</Text></Text>
      <View className="flex-1" />
      <IconBtn d={LINE.prev} label={words("Previous shot")} onPress={onPrev} />
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityLabel={words(playing ? "Pause" : "Play")} className="h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-accent active:opacity-80">
        <Icon name={playing ? "pause" : "play"} size={13} color="onAccent" />
      </Pressable>
      <IconBtn d={LINE.next} label={words("Next shot")} onPress={onNext} />
      <View className="flex-1" />
      <IconBtn d={LINE.undo} label={words("Undo")} disabled={!canUndo} onPress={onUndo} />
      <IconBtn d={LINE.redo} label={words("Redo")} disabled={!canRedo} onPress={onRedo} />
      {onFull && <IconBtn d={LINE.full} label={words("Full screen")} onPress={onFull} />}
    </View>
  );
}

// the website's phone timeline (views.ts, boards Phone-6): the heads 58 px, the ruler 18, Effects 28, then video 48,
// photo 28, text 28, voice 28, music 40, 6 apart (248 in all); the playhead at the left, then in the middle as it goes
const TL_LAB = 58, TL_RUL = 18, TL_FX = 28, TL_GAP = 6;
const TL_H = { video: 48, photo: 28, text: 28, voice: 28, music: 40 };
const TL_TOP = { video: TL_RUL + TL_FX + TL_GAP } as Record<keyof typeof TL_H, number>;
TL_TOP.photo = TL_TOP.video + TL_H.video + TL_GAP; TL_TOP.text = TL_TOP.photo + TL_H.photo + TL_GAP;
TL_TOP.voice = TL_TOP.text + TL_H.text + TL_GAP; TL_TOP.music = TL_TOP.voice + TL_H.voice + TL_GAP;
const TL_ALL = TL_TOP.music + TL_H.music;
const rulerTime = (t: number, step: number) => step < 1 ? `${t.toFixed(2).replace(/0$/, "")}s` : `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
// a clip's picture, drawn once (the timeline redraws on every frame of a zoom)
const ClipPicture = memo(function ClipPicture({ uri, kind }: { uri: string; kind: ProjectClip["kind"] }) { const t = useThumb(uri, kind); return t ? <Image source={{ uri: t }} className="h-full w-full" resizeMode="cover" /> : null; });

// one frame of the strip (27 px: a tall clip's shape at 48 px high), its moment rounded to half a second (fewer pictures)
const TILE = 27;
const FrameTile = memo(function FrameTile({ uri, kind, at }: { uri: string; kind: ProjectClip["kind"]; at: number }) {
  const t = useThumb(uri, kind, Math.max(0.05, at));
  return <View style={{ width: TILE, height: "100%" }}>{t ? <Image source={{ uri: t }} style={{ width: TILE, height: "100%" }} resizeMode="cover" /> : null}</View>;
});
/** a track's head (narrow, as the website's phone): its sign in a small box, a gold + (Music: its speaker) */
const TrackHead = ({ glyph, top, h, onAdd, music, label }: { glyph: string; top: number; h: number; onAdd?: () => void; music?: boolean; label: string }) => (
  <View pointerEvents="box-none" style={{ position: "absolute", left: 0, top, height: h, width: TL_LAB }} className="justify-center">
    <View className="absolute left-[5px] h-[26px] w-[26px] items-center justify-center rounded-[8px] bg-foreground/[0.04]"><Glyph name={glyph} size={14} color="accent" /></View>
    {music ? <View className="absolute" style={{ left: 38 }}><Glyph name="Volume" size={13} color="muted" /></View>
      : onAdd ? <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel={label} hitSlop={10} className="absolute h-[14px] w-[14px] items-center justify-center rounded-full bg-accent" style={{ left: 38 }}><Icon name="plus" size={10} color="onAccent" /></Pressable> : null}
  </View>
);

/** The timeline (the website's phone timeline): the heads, the ruler, the tracks sliding under the playhead; a swipe
 * scrubs (`onSeek`), two fingers zoom, a tap on a shot selects it, the chosen shot's gold ends trim it, a long press
 * moves it. */
export function Timeline({ clips, selected, overlays, studioLayers = [], song, now, playing, onSelect, onSeek, onTrim, onMove, onAddClip, onText, onVoice, onMusic, onSong, onLayer }: { onSong?: () => void; clips: ProjectClip[]; selected: number; overlays: { id: string; text: string; start: number; end: number }[]; studioLayers?: { index: number; t0: number; t1: number }[]; song?: string; now: number; playing: boolean; onSelect: (i: number) => void; onSeek: (t: number) => void; onTrim: (i: number, edge: "start" | "end", deltaSeconds: number) => void; onMove: (i: number, deltaSeconds: number) => void; onAddClip: () => void; onText: () => void; onVoice: () => void; onMusic: () => void; onLayer?: (index: number) => void }) {
  const words = useStudioText(), light = useTheme().theme === "light", total = clips.reduce((t, c) => t + clipDuration(c), 0);
  const gold = light ? "#8f600c" : "#ebc66e";
  const [view, setView] = useState(0), [zoomPx, setZoomPx] = useState(0), nowRef = useRef(now), from = useRef(0), pinchFrom = useRef(0);
  nowRef.current = now; void playing;
  // the view opens on 6 s (the website's 100%)
  const px = zoomPx || (view > 0 ? view / 6 : 40), span = view > 0 ? view / px : 6;
  const t0 = Math.max(0, now - span / 2), X = (t: number) => (t - t0) * px;
  const pan = Gesture.Pan().runOnJS(true).minDistance(6).onStart(() => { from.current = nowRef.current; })
    .onUpdate((e) => { if (e.numberOfPointers > 1) return; onSeek(Math.max(0, Math.min(Math.max(0, total - 0.01), from.current - e.translationX / px))); });
  const pinch = Gesture.Pinch().runOnJS(true).onStart(() => { pinchFrom.current = px; })
    .onUpdate((e) => setZoomPx(Math.max(view > 0 && total > 0 ? Math.min(view / 6, (view * 0.6) / total) : 4, Math.min(160, pinchFrom.current * e.scale))));
  const step = [0.25, 0.5, 1, 2, 5, 10, 30, 60].find((s) => s * px >= 56) ?? 60;
  const ticks: number[] = [];
  for (let t = Math.max(0, Math.floor(t0 / step) * step); t <= Math.min(total, t0 + span + step) + 1e-6 && ticks.length < 80; t += step) ticks.push(t);
  let at = 0;
  const shots = clips.map((c, i) => { const a = at; at += clipDuration(c); return { c, i, a, b: at }; });
  const lane = (top: number, h: number) => <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: top + 1, height: h - 2 }} className="rounded-[6px] bg-foreground/[0.04]" />;
  const hint = (top: number, h: number, text: string, onPress: () => void) => (
    <Pressable onPress={onPress} accessibilityRole="button" style={{ position: "absolute", left: 0, right: 0, top, height: h }} className="justify-center pl-2.5">
      <Text numberOfLines={1} className="text-[11px] font-semibold text-muted" style={{ opacity: 0.85 }}>{text}</Text>
    </Pressable>
  );
  const bar = (key: string, a: number, b: number, top: number, h: number, text: string, bg: string, line: string | null, ink: string, onPress: () => void) => (
    <Pressable key={key} onPress={onPress} style={{ position: "absolute", left: X(a), width: Math.max(4, (b - a) * px), top: top + 1, height: h - 2, backgroundColor: bg, borderRadius: 5, borderWidth: line ? 1 : 0, borderColor: line ?? "transparent" }} className="justify-center overflow-hidden px-1.5">
      <Text numberOfLines={1} className="text-[10px] font-bold" style={{ color: ink }}>{text}</Text>
    </Pressable>
  );
  const songW = Math.max(0, X(total) - X(0));
  return (
    <View style={{ height: TL_ALL }} onLayout={(e) => setView(Math.max(0, e.nativeEvent.layout.width - TL_LAB))}>
      <TrackHead glyph="Effect" top={TL_RUL} h={TL_FX} label={words("Effects")} />
      <TrackHead glyph="Shots" top={TL_TOP.video} h={TL_H.video} onAdd={onAddClip} label={words("Add clips")} />
      <TrackHead glyph="Media" top={TL_TOP.photo} h={TL_H.photo} onAdd={() => onLayer?.(studioLayers[0]?.index ?? 0)} label={words("Add a photo or sticker")} />
      <TrackHead glyph="Text" top={TL_TOP.text} h={TL_H.text} onAdd={onText} label={words("Add text")} />
      <TrackHead glyph="Voice" top={TL_TOP.voice} h={TL_H.voice} onAdd={onVoice} label={words("Add a voice or sound")} />
      <TrackHead glyph="Music" top={TL_TOP.music} h={TL_H.music} music label={words("Music")} />
      <GestureDetector gesture={Gesture.Simultaneous(pan, pinch)}>
        <View style={{ position: "absolute", left: TL_LAB, right: 0, top: 0, bottom: 0 }} className="overflow-hidden">
          {/* the ruler: 00:02 marks over a hairline */}
          <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: TL_RUL - 1, height: 1 }} className="bg-border" />
          {ticks.map((t) => X(t) < 0 ? null : (
            <View key={t} pointerEvents="none" style={{ position: "absolute", left: X(t), top: 0, height: TL_RUL }}>
              <View style={{ position: "absolute", left: 0, top: TL_RUL - 6, width: 1, height: 6 }} className="bg-muted" />
              <Text style={{ position: "absolute", left: 3, top: 2, fontFamily: "monospace", fontSize: 9.5, lineHeight: 12, fontWeight: "600" }} className="text-muted">{rulerTime(t, step)}</Text>
            </View>
          ))}
          {lane(TL_RUL, TL_FX)}
          {/* Effects: each shot's effect in a gold box (a camera move in brown), as the website */}
          {shots.filter((s) => s.b >= t0 && s.a <= t0 + span).map(({ c, i, a, b }) => {
            const name = c.effect && c.effect !== "none" ? `✦ ${(FX_NAME as Record<string, string>)[c.effect] ?? c.effect}` : c.keyframes?.length ? `◆ ${words("Camera move")}` : "";
            if (!name) return null;
            const w = (b - a) * px - 4, bg = c.effect && c.effect !== "none" ? "#ebc66e" : "#7d6a52";
            if (w < 44) return w > 4 ? <View key={`fx${i}`} pointerEvents="none" style={{ position: "absolute", left: X(a) + 2, top: TL_RUL + TL_FX / 2 - 2, width: w, height: 4, borderRadius: 2, backgroundColor: bg }} /> : null;
            return <View key={`fx${i}`} pointerEvents="none" style={{ position: "absolute", left: X(a) + 2, maxWidth: w, top: TL_RUL + 2, height: TL_FX - 4, borderRadius: 4, backgroundColor: bg, paddingHorizontal: 6 }} className="justify-center overflow-hidden">
              <Text numberOfLines={1} style={{ fontSize: 10.5, fontWeight: "600", color: "#ffffff" }}>{name}</Text></View>;
          })}
          {/* video: the shots, the chosen one in gold with its ends */}
          {lane(TL_TOP.video, TL_H.video)}
          {shots.filter((s) => s.b >= t0 && s.a <= t0 + span).map(({ c, i, a, b }) => (
            <TimelineClip key={c.id} clip={c} index={i} selected={i === selected} last={i === clips.length - 1} left={X(a)} width={Math.max(4, (b - a) * px - 1)} px={px} gold={gold}
              onSelect={() => onSelect(i)} onTrim={(edge, delta) => onTrim(i, edge, delta)} onMove={(delta) => onMove(i, delta)} />
          ))}
          {/* photo */}
          {lane(TL_TOP.photo, TL_H.photo)}
          {studioLayers.length ? studioLayers.map((l) => bar(`l${l.index}`, Math.max(0, l.t0), Math.max(l.t0 + 0.25, l.t1), TL_TOP.photo, TL_H.photo, `▣  ${words("Overlay")} ${l.index + 1}`, "#c97a2e", null, "#ffffff", () => onLayer?.(l.index)))
            : hint(TL_TOP.photo, TL_H.photo, words("Tap + to add a photo or sticker"), () => onLayer?.(0))}
          {/* text */}
          {lane(TL_TOP.text, TL_H.text)}
          {overlays.length ? overlays.map((o) => bar(o.id, o.start, o.end, TL_TOP.text, TL_H.text, `T  ${o.text}`, "rgba(139,108,255,0.42)", "rgba(139,108,255,0.75)", light ? "#3f2f9e" : "#e6deff", onText))
            : hint(TL_TOP.text, TL_H.text, words("Tap + to add text"), onText)}
          {/* voice */}
          {lane(TL_TOP.voice, TL_H.voice)}
          {hint(TL_TOP.voice, TL_H.voice, words("Tap + to add a voice or sound"), onVoice)}
          {/* music: the song as a green band of bars, its name at the top */}
          {lane(TL_TOP.music, TL_H.music)}
          {song ? (
            <Pressable onPress={onSong ?? onMusic} style={{ position: "absolute", left: X(0), width: songW, top: TL_TOP.music + 1, height: TL_H.music - 2, borderRadius: 5, borderWidth: 1, borderColor: "rgba(46,230,176,0.45)", backgroundColor: "rgba(46,230,176,0.16)" }} className="overflow-hidden">
              <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 13, bottom: 3 }} className="flex-row items-center">
                {Array.from({ length: Math.min(400, Math.ceil(Math.min(songW, view + 8) / 4)) }, (_, k) => { const i = k + Math.floor(Math.max(0, -X(0)) / 4);
                  return <View key={k} style={{ position: "absolute", left: Math.max(0, -X(0)) + 2 + k * 4, width: 2, height: Math.max(1, (0.25 + Math.abs(Math.sin(i * 0.9) * Math.cos(i * 0.37)) * 0.7) * 22), backgroundColor: light ? "rgba(21,128,61,0.55)" : "rgba(46,230,176,0.55)" }} />; })}
              </View>
              <Text numberOfLines={1} style={{ position: "absolute", left: Math.max(0, -X(0)) + 6, top: 3, right: 4, fontSize: 10, fontWeight: "600", color: light ? "#14532d" : "#9ff3d8" }}>♪ {song} · {words("beats")}</Text>
            </Pressable>
          ) : hint(TL_TOP.music, TL_H.music, words("Tap + to add music"), onMusic)}
          {/* the playhead: a thin line through every track, a dot on the ruler */}
          {X(now) >= 0 && <View pointerEvents="none" style={{ position: "absolute", left: X(now) - 0.75, top: TL_RUL - 6, bottom: 0, width: 1.5 }} className="bg-foreground">
            <View style={{ position: "absolute", left: -3.25, top: -4, width: 8, height: 8, borderRadius: 4 }} className="bg-foreground" />
          </View>}
        </View>
      </GestureDetector>
    </View>
  );
}

/** a shot on the timeline: its picture, its length at the bottom; chosen: a gold frame and a gold end on each side (drag
 * one to trim), a long press moves it */
function TimelineClip({ clip, index, selected, last, left, width, px, gold, onSelect, onTrim, onMove }: {
  clip: ProjectClip; index: number; selected: boolean; last: boolean; left: number; width: number; px: number; gold: string;
  onSelect: () => void; onTrim: (edge: "start" | "end", deltaSeconds: number) => void; onMove: (deltaSeconds: number) => void;
}) {
  const words = useStudioText();
  const moveGesture = Gesture.Pan().activateAfterLongPress(250).runOnJS(true).onEnd((event) => {
    if (Math.abs(event.translationX) >= 8) onMove(event.translationX / Math.max(1, px));
  });
  const trimGesture = (edge: "start" | "end") => Gesture.Pan().minDistance(1).runOnJS(true).onEnd((event) => {
    if (Math.abs(event.translationX) >= 3) onTrim(edge, event.translationX / Math.max(1, px));
  });
  const h = TL_H.video, end = (side: "start" | "end") => (
    <GestureDetector gesture={trimGesture(side)}>
      <View accessibilityLabel={words(side === "start" ? "Trim start" : "Trim end")} hitSlop={{ left: 8, right: 8 }}
        style={{ position: "absolute", top: TL_TOP.video - 1, height: h + 2, width: 10, borderRadius: 4, backgroundColor: gold, left: side === "start" ? left - 8 : left + width - 2 }} className="items-center justify-center">
        <View style={{ width: 2, height: h * 0.3, backgroundColor: "#555555" }} />
      </View>
    </GestureDetector>
  );
  return (
    <>
      <GestureDetector gesture={moveGesture}>
        <Pressable onPress={onSelect} accessibilityLabel={`${words("Shot")} ${index + 1}`}
          style={{ position: "absolute", left, width, top: TL_TOP.video, height: h, borderRadius: 5, backgroundColor: CLIP_COL[index % CLIP_COL.length] }} className="overflow-hidden">
          {/* a film strip as the website's: the clip's frames one after another, each the moment under it */}
          <View pointerEvents="none" className="absolute inset-0 flex-row">
            {Array.from({ length: Math.min(40, Math.ceil(width / TILE)) }, (_, k) => <FrameTile key={k} uri={clip.uri} kind={clip.kind} at={Math.round((clip.start + ((k + 0.5) * TILE / Math.max(1, px)) * (clip.speed || 1)) * 2) / 2} />)}
          </View>
          <View pointerEvents="none" className="absolute inset-0" style={{ backgroundColor: "rgba(0,0,0,0.18)" }} />
          {width > 24 && <Text numberOfLines={1} style={{ position: "absolute", left: 4, bottom: 2, fontSize: 9, fontWeight: "800", color: "#ffffff", textShadowColor: "rgba(0,0,0,0.8)", textShadowRadius: 4 }}>{clipDuration(clip).toFixed(1)}s{clip.speed !== 1 ? ` · ${clip.speed}×` : ""}</Text>}
        </Pressable>
      </GestureDetector>
      {selected && <View pointerEvents="none" style={{ position: "absolute", left, width, top: TL_TOP.video - 1, height: h + 2, borderRadius: 5, borderWidth: 3, borderColor: gold }} />}
      {selected && end("start")}
      {selected && !last && end("end")}
    </>
  );
}

/** A row of tool tiles (the clip's tools, or the tools' row): the sign over the name; a plan's tool its plan's tag. */
export function ToolRow({ items, on, onPress, onBack }: { items: { key: string; name: string; glyph?: string; icon?: IconName; accent?: boolean; tag?: string; danger?: boolean; gap?: boolean }[]; on?: string; onPress: (key: string) => void; onBack?: () => void }) {
  const words = useStudioText();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="items-center gap-0.5 px-1">
      {onBack && <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={words("Back to the tools")} className="h-10 w-10 items-center justify-center rounded-[12px] bg-foreground/[0.08]"><Line d="M15 18l-6-6 6-6" size={18} /></Pressable>}
      {items.map((t) => {
        const lit = on === t.key;
        return (
          <View key={t.key} className="flex-row items-center">{t.gap ? <View className="mx-1 h-9 w-px bg-foreground/15" /> : null}
          <Pressable onPress={() => onPress(t.key)} accessibilityRole="button" accessibilityState={{ selected: lit }} className="w-[62px] items-center justify-center gap-1 rounded-[12px] py-1 active:bg-foreground/[0.08]">
            {t.icon ? <Icon name={t.icon} size={24} color={lit || t.accent ? "accent" : "foreground"} /> : <Glyph name={t.glyph ?? t.name} size={24} color={lit || t.accent ? "accent" : "foreground"} />}
            <Text numberOfLines={1} className={`text-[11px] font-semibold ${lit || t.accent ? "text-accent" : "text-muted"}`}>{words(t.name)}</Text>
            {t.tag ? <View className="absolute right-0.5 top-0.5 rounded-[4px] bg-accent px-[3px]"><Text className="text-[7px] font-extrabold text-on-accent">{t.tag}</Text></View> : null}
          </Pressable></View>
        );
      })}
    </ScrollView>
  );
}
/** a shot's bar on the phone (the website's PHONE_SHOT): these, then More with the rest */
export const PHONE_SHOT: { key: string; name: string; glyph?: string; icon?: IconName; danger?: boolean; gap?: boolean }[] = [
  { key: "trim", name: "Trim" }, { key: "fx", name: "Effect" }, { key: "split", name: "Split" }, { key: "delete", name: "Delete" },
  { key: "sp", name: "Speed", gap: true }, { key: "vol", name: "Volume" }, { key: "tr", name: "Transition" },
  { key: "other", name: "Moment", glyph: "Other moment" }, { key: "dup", name: "Copy", glyph: "Duplicate" }, { key: "freeze", name: "Freeze" }, { key: "crop", name: "Crop" },
  { key: "adjust", name: "Adjust" }, { key: "rev", name: "Reverse" }, { key: "more", name: "More", icon: "more" },
];
/** More for this shot: the shot's other tools in a grid */
export function MoreTools({ open, title, items, onPick, onClose }: { open: boolean; title: string; items: { key: string; name: string }[]; onPick: (key: string, name: string) => void; onClose: () => void }) {
  const words = useStudioText(), insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <ThemeLayer className="flex-1 justify-end bg-black/40">
        <Pressable className="flex-1" onPress={onClose} accessibilityLabel={words("Close")} />
        <View className="max-h-[60%] rounded-t-[20px] bg-background p-4" style={{ paddingBottom: 24 + insets.bottom }}>
          <View className="mb-3 h-1 w-10 self-center rounded-full bg-border" />
          <Text className="mb-3 text-[15px] font-extrabold text-foreground">{words("More for {shot}", { shot: title })}</Text>
          <ScrollView contentContainerClassName="flex-row flex-wrap gap-2">
            {items.map((t) => (
              <Pressable key={t.key} onPress={() => onPick(t.key, t.name)} accessibilityRole="button" className="min-h-[64px] items-center justify-center gap-1 rounded-[12px] bg-surface-2 p-2" style={{ width: "23%" }}>
                <Glyph name={t.name} size={18} /><Text numberOfLines={2} className="text-center text-[11px] font-bold leading-[13px] text-foreground">{words(t.name)}</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </ThemeLayer>
    </Modal>
  );
}
/** the selected shot tapped again (board BS-Phone 5, as the website's): a small menu over the timeline */
export const SHOT_MENU: { key: string; name: string; danger?: boolean }[] = [{ key: "kf", name: "Keyframe" }, { key: "curve", name: "Curve" }, { key: "dup", name: "Duplicate" }, { key: "split", name: "Split" }, { key: "delete", name: "Delete" }];
/** the selected shot tapped again (board BS-Phone 21, as the website's): a dark row of icons over the timeline */
export function ShotMenu({ open, onPick, onClose }: { open: boolean; onPick: (key: string, name: string) => void; onClose: () => void }) {
  const words = useStudioText();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable className="flex-1 justify-end" onPress={onClose} accessibilityLabel={words("Close")}>
        <View className="mb-[40%] flex-row gap-0.5 self-center rounded-[18px] bg-accent p-1" style={{ width: 320, elevation: 12 }}>
          {SHOT_MENU.map((t) => (
            <Pressable key={t.key} accessibilityRole="menuitem" onPress={() => onPick(t.key, t.name)} className="h-[58px] flex-1 items-center justify-center gap-1 rounded-[12px] active:bg-black/10">
              <Glyph name={t.key === "kf" ? "Motion" : t.key === "curve" ? "Speed curve" : t.name} size={20} color="#1a1405" /><Text className="text-[11px] font-bold text-[#1a1405]">{words(t.name)}</Text>
            </Pressable>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}
export const SHOT_TOOLS = SHOT_TOOLS_DEF.map(([name, act]) => ({ key: act, name, danger: name === "Delete" }));
export const DOCK = DOCK_CATEGORIES_DEF.map(([key, name]) => ({ key, name }));

/** A tool, opened under the play row (the picture and play stay in view): a choice in it shows at once on the
 * picture; ✕ puts the Reel back as it was when the tool opened, ✓ keeps it; nothing else closes it. */
export function ToolSheet({ tool, onCancel, onKeep, children }: { tool: { key: string; name: string } | null; onCancel: () => void; onKeep: () => void; children: ReactNode }) {
  const words = useStudioText();
  if (!tool) return null;
  return (
    // as VN: the tool's content, then ✕ (left) · its name · ✓ (right) at the very bottom
    <View className="flex-1 border-t border-border">
      <ScrollView className="flex-1" contentContainerClassName="gap-3 px-3 pt-3 pb-3" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        {PANEL_NOTE[tool.key] ? <Text className="text-[12px] leading-[17px] text-muted">{words(PANEL_NOTE[tool.key])}</Text> : null}
        {children}
      </ScrollView>
      <View className="h-[52px] flex-row items-center border-t border-border px-1.5">
        <Pressable onPress={onCancel} accessibilityRole="button" accessibilityLabel={words("Cancel: put it back")} className="h-11 w-11 items-center justify-center rounded-[12px] active:bg-surface-2"><Icon name="close" size={22} color="foreground" /></Pressable>
        <Text numberOfLines={1} className="min-w-0 flex-1 text-center text-[13px] font-bold text-muted">{words(tool.name)}</Text>
        <Pressable onPress={onKeep} accessibilityRole="button" accessibilityLabel={words("Done: keep it")} className="h-11 w-11 items-center justify-center rounded-[12px] active:bg-surface-2"><Icon name="check" size={24} color="accent" /></Pressable>
      </View>
    </View>
  );
}

/** A sheet's choices as chips (the one in use in gold). */
export function Choices({ items, on, onPick, disabledItems = [] }: { items: string[]; on?: string; onPick: (v: string) => void; disabledItems?: readonly string[] }) {
  const words = useStudioText(), [tapped, setTapped] = useState<string | undefined>(undefined);
  const disabled = new Set(disabledItems);
  // the one in use in gold: as the tool says, else the one last tapped (a tool that keeps no choice of its own)
  if (on === undefined) on = tapped;
  return (
    <View className="flex-row flex-wrap gap-2">
      {items.map((x) => {
        const unavailable = disabled.has(x);
        return (
          <Pressable key={x} disabled={unavailable} onPress={() => { setTapped(x); onPick(x); }} accessibilityRole="button" accessibilityState={{ selected: on === x, disabled: unavailable }} className={`min-h-10 justify-center rounded-xl border px-3.5 ${unavailable ? "border-border/50 bg-surface opacity-40" : on === x ? "border-accent bg-accent/10" : "border-border bg-surface-2"}`}>
            <Text className={`text-[12.5px] font-semibold ${unavailable ? "text-muted" : on === x ? "text-accent" : "text-foreground"}`}>{words(x)}{unavailable ? " · Soon" : ""}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** the boards' tabs over a tool (Style · Font · Colour · Animation; Popular · Glitch …): the one open in gold */
export function Tabs({ items, on, onPick }: { items: [string, string][]; on: string; onPick: (k: string) => void }) {
  const words = useStudioText();
  return (
    <View className="flex-row gap-1">
      {items.map(([k, n]) => (
        <Pressable key={k} onPress={() => onPick(k)} accessibilityRole="tab" accessibilityState={{ selected: on === k }}
          className={`h-8 flex-1 items-center justify-center rounded-[10px] ${on === k ? "border border-accent/60 bg-accent/15" : ""}`}>
          <Text className={`text-[12.5px] font-bold ${on === k ? "text-accent" : "text-muted"}`}>{words(n)}</Text>
        </Pressable>
      ))}
    </View>
  );
}
/** square tiles (boards 23, 25, 29, 33): a picture or a big sign on top, its name under it; the chosen one gold */
export type Tile = { k: string; label: string; top?: string; topStyle?: object; img?: string | null; none?: boolean };
export function Tiles({ items, on, onPick, cols = 4 }: { items: Tile[]; on?: string; onPick: (k: string) => void; cols?: number }) {
  const words = useStudioText(), w = `${Math.floor(100 / cols) - 2}%` as const;
  return (
    <View className="flex-row flex-wrap gap-2">
      {items.map((t) => (
        <Pressable key={t.k} onPress={() => onPick(t.k)} accessibilityRole="button" accessibilityState={{ selected: on === t.k }} style={{ width: w }} className="items-center gap-1">
          <View className={`aspect-square w-full items-center justify-center overflow-hidden rounded-[12px] border-2 bg-surface-2 ${on === t.k ? "border-accent" : "border-transparent"}`}>
            {t.img && !t.none ? <Image source={{ uri: t.img }} resizeMode="cover" className="absolute inset-0 h-full w-full" /> : null}
            {t.none ? <Text className="text-[20px] text-muted">⊘</Text> : t.top ? <Text style={t.topStyle} className="text-[18px] font-black text-foreground">{t.top}</Text> : null}
          </View>
          <Text numberOfLines={2} className={`text-center text-[11px] font-bold leading-tight ${on === t.k ? "text-accent" : "text-muted"}`}>{words(t.label)}</Text>
        </Pressable>
      ))}
    </View>
  );
}
/** The library picker of every tool (Filters now; Effects, Transitions, Animations and Keyframes use it too, owner
 * 2026-12-16: one look in all tools), made of the editor's own parts: a search box as the text tools', the categories as
 * Tabs' pills (scrolling), the Tiles. "Recent" first: the last picked, newest first. */
export type LibItem = Tile & { cat: string; find?: string };
export function Library({ items, cats, on, onPick, recent = [] }: { items: LibItem[]; cats: [string, string][]; on?: string; onPick: (k: string) => void; recent?: string[] }) {
  const words = useStudioText(), c = useColors() as unknown as Record<string, string>;
  const [cat, setCat] = useState(() => items.find((t) => t.k === on)?.cat ?? cats[0]?.[0] ?? ""), [q, setQ] = useState("");
  const t = q.trim().toLowerCase();
  const shown = t ? items.filter((x) => `${words(x.label)} ${x.label} ${x.cat} ${x.find ?? ""}`.toLowerCase().includes(t))
    : cat === "recent" ? recent.map((k) => items.find((x) => x.k === k)).filter((x): x is LibItem => !!x) : items.filter((x) => x.cat === cat);
  const tabs: [string, string][] = recent.length ? [["recent", "Recent"], ...cats] : cats;
  return (
    <View className="gap-3">
      <TextInput value={q} onChangeText={setQ} placeholder={words("Search")} placeholderTextColor={c.muted} accessibilityLabel={words("Search")} returnKeyType="search"
        className="h-10 rounded-[12px] border border-border bg-surface-2 px-3.5 text-[13.5px] text-foreground" />
      {!t && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-1" keyboardShouldPersistTaps="handled">
        {tabs.map(([k, n]) => (
          <Pressable key={k} onPress={() => setCat(k)} accessibilityRole="tab" accessibilityState={{ selected: cat === k }}
            className={`h-8 items-center justify-center rounded-[10px] px-3 ${cat === k ? "border border-accent/60 bg-accent/15" : ""}`}>
            <Text className={`text-[12.5px] font-bold ${cat === k ? "text-accent" : "text-muted"}`}>{words(n)}</Text>
          </Pressable>
        ))}
      </ScrollView>}
      {shown.length ? <Tiles items={shown} on={on} onPick={onPick} /> : <Text className="py-4 text-center text-[12.5px] text-muted">{words("Nothing found")}</Text>}
    </View>
  );
}
/** a row with a switch (Auto captions …): its name, a line under it, on / off */
export function SwitchRow({ title, sub, on, onToggle }: { title: string; sub?: string; on: boolean; onToggle: () => void }) {
  const words = useStudioText();
  return (
    <Pressable onPress={onToggle} accessibilityRole="switch" accessibilityState={{ checked: on }} className="flex-row items-center gap-3 rounded-[14px] border border-border bg-surface-2 p-3">
      <View className="flex-1 gap-0.5"><Text className="text-[14px] font-bold text-foreground">{words(title)}</Text>{sub ? <Text className="text-[12px] text-muted">{words(sub)}</Text> : null}</View>
      <View className={`h-6 w-11 justify-center rounded-full px-0.5 ${on ? "bg-accent" : "bg-border"}`}><View className={`h-5 w-5 rounded-full bg-white ${on ? "self-end" : "self-start"}`} /></View>
    </Pressable>
  );
}
/** the shot's own picture (for its Transition / Effect tiles) */
export function useShotPicture(clip: ProjectClip | undefined) { return useThumb(clip?.preview ?? clip?.uri, clip?.kind === "image" ? "image" : "video"); }

/** the boards' small gold heading over a part of a tool (HOW SHUBIX CUTS, MY BRAND · ON EVERY REEL …) */
export function Eyebrow({ children }: { children: string }) {
  const words = useStudioText();
  return <Text className="mt-1 text-[10.5px] font-extrabold uppercase tracking-[1.2px] text-accent">{words(children)}</Text>;
}
/** a card (boards BS-Phone 11): its name, a line under it, a › or what is given on its right; PRO in gold when asked */
export function Card({ title, sub, right, onPress, pro }: { title: string; sub?: string; right?: ReactNode; onPress?: () => void; pro?: boolean }) {
  const words = useStudioText();
  return (
    <Pressable disabled={!onPress} onPress={onPress} accessibilityRole={onPress ? "button" : undefined} className="flex-row items-center gap-2.5 rounded-[14px] bg-surface-2 px-3 py-2.5">
      <View className="flex-1 gap-0.5">
        <View className="flex-row items-center gap-1.5"><Text className="text-[13.5px] font-bold text-foreground">{words(title)}</Text>
          {pro ? <Text className="rounded-[6px] bg-accent/20 px-1.5 py-0.5 text-[9.5px] font-extrabold text-accent">PRO</Text> : null}</View>
        {sub ? <Text className="text-[11.5px] leading-[16px] text-muted">{words(sub)}</Text> : null}
      </View>
      {right ?? (onPress ? <Text className="text-[18px] text-muted">›</Text> : null)}
    </Pressable>
  );
}
/** the boards' gold button, full width */
export function GoldButton({ title, onPress, disabled, busy }: { title: string; onPress: () => void; disabled?: boolean; busy?: boolean }) {
  const words = useStudioText();
  return (
    <Pressable disabled={disabled || busy} onPress={onPress} accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }}
      className={`h-11 items-center justify-center rounded-[13px] bg-accent px-4 ${disabled || busy ? "opacity-50" : ""}`}>
      <Text className="text-[13.5px] font-extrabold text-on-accent">{busy ? "…" : words(title)}</Text>
    </Pressable>
  );
}
