import { memo, useEffect, useRef, useState, type ComponentRef, type ReactNode } from "react";
import type { TalkDone } from "@mobile/core/lib/talk-style";
import { TalkDoneCard } from "./TalkStyle";
import { Image, Modal, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useStudioText } from "@mobile/hooks";
import { Glyph, Icon, ThemeLayer } from "@mobile/ui-mobile";
import type { IconName } from "@mobile/ui-core";
import { DOCK_CATEGORIES_DEF, PANEL_NOTE, SHOT_TOOLS_DEF } from "@mobile/core/lib/editor-tools";
import { clipDuration, type ProjectClip, type ReelProject } from "@mobile/validations";
import { buildSpeedRampSegments, type SpeedRampSegment } from "@mobile/video-engine";
import { useThumb } from "../../lib/thumbs";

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
      <Sq icon="close" label={words("Close the editor")} onPress={onBack} />
      <Text numberOfLines={1} className="min-w-0 flex-1 text-[14px] font-bold text-foreground">{title}</Text>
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
      <Pressable onPress={onExport} accessibilityRole="button" accessibilityLabel={words("Export")} className="h-9 justify-center rounded-[11px] bg-accent px-3.5 active:opacity-80"><Text className="text-[13.5px] font-extrabold text-on-accent">{words("Export")}</Text></Pressable>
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
    <View className="gap-2.5 px-4 pb-3 pt-2">
      {two && <View className="flex-row gap-1.5 rounded-[14px] bg-surface-2 p-1">{seg("ai", "✦ Shubix AI")}{seg("mine", "✎ My edit")}</View>}
      <View className="items-center gap-0.5">
        <Text className="text-[21px] font-extrabold text-foreground">{words(two ? (mine ? "My edit" : "Shubix AI") : "Your Reel is ready")}</Text>
        <Text className="text-center text-[12.5px] text-muted">{mmss(dur, false)} · {words(talk ? "{n} shots" : "{n} shots on the beat", { n: String(shots) })} · {words(mine ? "Shubix AI's Reel is kept too" : two ? "as Shubix AI made it" : "made by Shubix AI")}</Text>
      </View>
      {talk && !mine && <TalkDoneCard d={talk} />}
      <Pressable onPress={onExport} accessibilityRole="button" className="h-12 items-center justify-center rounded-[14px] bg-accent"><Text className="text-[15px] font-extrabold text-on-accent">{words(two ? (mine ? "Export my edit" : "Export this one") : "Export")}</Text></Pressable>
      <Pressable onPress={onEdit} accessibilityRole="button" className="h-12 items-center justify-center rounded-[14px] border border-border"><Text className="text-[15px] font-extrabold text-foreground">{words(mine ? "✎ Edit again" : "✎ Edit in the editor")}</Text></Pressable>
      <Text className="text-center text-[11.5px] text-muted">{words(!two ? "Editing makes your own copy. Shubix's Reel stays as it is." : mine ? "Both versions are kept. Pick one above to watch or export it." : "Keeping a new edit replaces My edit. Shubix's Reel stays as it is.")}</Text>
      <View className="flex-row items-center gap-2.5 rounded-[14px] border border-accent/35 bg-accent/10 p-2.5">
        <View className="h-8 w-8 items-center justify-center rounded-[10px] bg-accent"><Text className="text-[14px] font-extrabold text-on-accent">✦</Text></View>
        <View className="flex-1"><Text className="text-[13px] font-bold text-foreground">{words("Want something changed?")}</Text><Text className="text-[11.5px] text-muted">{words("Tell Shubix AI in your words: \"slow the sunset\"")}</Text></View>
        <Pressable onPress={onChat} accessibilityRole="button" className="h-8 items-center justify-center rounded-[10px] bg-accent px-3"><Text className="text-[12px] font-extrabold text-on-accent">{words("✦ Chat")}</Text></Pressable>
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
export function Preview({ playing, aspect, error, box, look, onChat, onToggle, children }: { playing: boolean; aspect: number; error?: string | null; box?: { w: number; h: number }; look?: string; onChat?: () => void; onToggle: () => void; children: ReactNode }) {
  const words = useStudioText(), screen = useWindowDimensions();
  const w = box ? Math.max(60, Math.min(box.w - 24, (box.h - 16) * aspect)) : Math.min(screen.width - 32, screen.height * 0.5 * aspect);
  return (
    <Pressable onPress={onToggle} accessibilityLabel={words(playing ? "Pause" : "Play preview")} className="self-center overflow-hidden rounded-[12px] bg-black" style={{ width: w, aspectRatio: aspect }}>
      {children}
      {error ? <View pointerEvents="none" className="absolute inset-0 items-center justify-center bg-black/70 px-4"><Text className="text-center text-[12px] font-semibold text-white">{error}</Text></View>
        : !playing && <View pointerEvents="none" className="absolute inset-0 items-center justify-center"><View className="h-[54px] w-[54px] items-center justify-center rounded-full bg-black/40"><Icon name="play" size={24} color="#ffffff" /></View></View>}
      {look ? <View pointerEvents="none" className="absolute left-2 top-2 rounded-[6px] bg-black/55 px-[7px] py-[3px]"><Text className="text-[10px] font-extrabold text-white">{look}</Text></View> : null}
      {onChat && <Pressable onPress={onChat} accessibilityRole="button" className="absolute bottom-2 right-2 h-7 justify-center rounded-[10px] bg-accent px-2.5 active:opacity-80"><Text className="text-[11.5px] font-extrabold text-on-accent">✦ {words("Chat with Shubix")}</Text></Pressable>}
    </Pressable>
  );
}

/** The play row (the website's phone editor): the time, the shot before, play, the shot after; undo, redo and the sound
 * as icons. */
export function Transport({ now, total, playing, sound, canUndo, canRedo, onPrev, onToggle, onNext, onSound, onUndo, onRedo, onCover }: { onCover?: () => void; now: number; total: number; playing: boolean; sound: boolean; canUndo: boolean; canRedo: boolean; onPrev: () => void; onToggle: () => void; onNext: () => void; onSound: () => void; onUndo: () => void; onRedo: () => void }) {
  const words = useStudioText();
  return (
    <View className="h-11 flex-row items-center gap-1 px-3">
      <Text className="text-[12px] font-semibold text-foreground">{mmss(now)}</Text><Text className="text-[12px] text-muted"> / {mmss(total)}</Text>
      {/* as VN and the website: the Reel's cover, the picture where the playhead is, saved to the phone */}
      {onCover ? <Pressable onPress={onCover} accessibilityRole="button" accessibilityLabel={words("Save the picture here as the cover")} className="ml-1.5 h-[30px] flex-row items-center gap-1 rounded-[9px] border border-border px-2 active:opacity-70">
        <Glyph name="Border" size={13} /><Text className="text-[11.5px] font-bold text-foreground">{words("Cover")}</Text>
      </Pressable> : null}
      <View className="flex-1" />
      <Sq icon="prev" label={words("Previous shot")} size={32} onPress={onPrev} />
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityLabel={words(playing ? "Pause" : "Play preview")} className="h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-accent active:opacity-80">
        <Icon name={playing ? "pause" : "play"} size={15} color="onAccent" />
      </Pressable>
      <Sq icon="next" label={words("Next shot")} size={32} onPress={onNext} />
      <View className="flex-1" />
      <Sq icon="undo" label={words("Undo")} size={32} disabled={!canUndo} onPress={onUndo} />
      <Sq icon="redo" label={words("Redo")} size={32} disabled={!canRedo} onPress={onRedo} />
      <Pressable onPress={onSound} accessibilityRole="switch" accessibilityLabel={words(sound ? "Sound on" : "Sound off")} accessibilityState={{ checked: sound }} hitSlop={4}
        className={`h-8 w-8 items-center justify-center rounded-[11px] ${sound ? "bg-surface-2" : "bg-surface-2 opacity-60"}`}>
        <Glyph name="Music" size={15} color={sound ? "accent" : "muted"} />
      </Pressable>
    </View>
  );
}

const HEAD = 104; // the tracks' heads
const Head = ({ glyph, name, h, onAdd }: { glyph: string; name: string; h: number; onAdd?: () => void }) => {
  const words = useStudioText();
  return (
    <View className="flex-row items-center gap-1.5 pr-1.5" style={{ height: h }}>
      <Glyph name={glyph} size={15} color="muted" /><Text numberOfLines={1} className="flex-1 text-[11px] font-semibold text-foreground">{words(name)}</Text>
      {onAdd && <Pressable onPress={onAdd} accessibilityLabel={words("Add")} hitSlop={6} className="h-6 w-6 items-center justify-center rounded-full bg-surface-2"><Icon name="plus" size={13} /></Pressable>}
    </View>
  );
};
const LANES: [string, string, number][] = [["Media", "Video", 52], ["Text", "Text", 36], ["Voice", "Voice", 36], ["Music", "Music", 36]];
// a clip's picture, drawn once (the timeline redraws on every frame of a zoom)
const ClipPicture = memo(function ClipPicture({ uri, kind }: { uri: string; kind: ProjectClip["kind"] }) { const t = useThumb(uri, kind); return t ? <Image source={{ uri: t }} className="h-full w-full" resizeMode="cover" /> : null; });
const ZoomButton = ({ label, text, onPress }: { label: string; text: string; onPress: () => void }) => (
  <Pressable onPress={onPress} accessibilityLabel={label} className="h-8 min-w-8 items-center justify-center rounded-lg border border-border px-1.5"><Text className="text-[13px] font-bold text-foreground">{text}</Text></Pressable>
);


/** A clip block with independent left/right trim gestures. */
function TimelineClip({ clip, index, selected, width, px, onSelect, onTrim, onMove }: {
  clip: ProjectClip; index: number; selected: boolean; width: number; px: number;
  onSelect: () => void; onTrim: (edge: "start" | "end", deltaSeconds: number) => void; onMove: (deltaSeconds: number) => void;
}) {
  const words = useStudioText();
  const moveGesture = Gesture.Pan().activateAfterLongPress(250).runOnJS(true).onEnd((event) => {
    if (Math.abs(event.translationX) >= 8) onMove(event.translationX / Math.max(1, px));
  });
  const trimGesture = (edge: "start" | "end") => Gesture.Pan()
    .runOnJS(true)
    .onEnd((event) => {
      if (Math.abs(event.translationX) >= 3) onTrim(edge, event.translationX / Math.max(1, px));
    });
  return (
    <View className={`mr-[2px] h-[52px] overflow-hidden rounded-lg ${selected ? "border-2 border-accent" : ""}`} style={{ width: Math.max(24, width), backgroundColor: CLIP_COL[index % CLIP_COL.length] }}>
      <GestureDetector gesture={moveGesture}>
        <Pressable onPress={onSelect} accessibilityLabel={`${words("Shot")} ${index + 1}`} className="absolute inset-0 justify-end">
          <View className="absolute inset-0 opacity-70"><ClipPicture uri={clip.uri} kind={clip.kind} /></View>
          <Text numberOfLines={1} className="px-1.5 pb-1 text-[9px] font-semibold text-white">{clipDuration(clip).toFixed(1)}s{clip.speed !== 1 ? ` · ${clip.speed}×` : ""}</Text>
        </Pressable>
      </GestureDetector>
      <GestureDetector gesture={trimGesture("start")}>
        <View accessibilityLabel={words("Trim start")} className="absolute bottom-0 left-0 top-0 w-3 border-r-2 border-white/90 bg-black/35" />
      </GestureDetector>
      <GestureDetector gesture={trimGesture("end")}>
        <View accessibilityLabel={words("Trim end")} className="absolute bottom-0 right-0 top-0 w-3 border-l-2 border-white/90 bg-black/35" />
      </GestureDetector>
    </View>
  );
}

/** The timeline (the website's phone timeline, as VN): its head (the time, clips and layers, zoom − / + and Fit), the
 * tracks' heads, and the tracks sliding under the playhead in the middle: playing moves them, a swipe scrubs (`onSeek`),
 * two fingers or − / + zoom. A tap on a clip selects it. */
export function Timeline({ clips, selected, overlays, studioLayers = [], song, now, playing, onSelect, onSeek, onTrim, onMove, onAddClip, onText, onVoice, onMusic, onSong, onLayer }: { onSong?: () => void; clips: ProjectClip[]; selected: number; overlays: { id: string; text: string; start: number; end: number }[]; studioLayers?: { index: number; t0: number; t1: number }[]; song?: string; now: number; playing: boolean; onSelect: (i: number) => void; onSeek: (t: number) => void; onTrim: (i: number, edge: "start" | "end", deltaSeconds: number) => void; onMove: (i: number, deltaSeconds: number) => void; onAddClip: () => void; onText: () => void; onVoice: () => void; onMusic: () => void; onLayer?: (index: number) => void }) {
  const words = useStudioText(), total = clips.reduce((t, c) => t + clipDuration(c), 0), laneDefs = [...LANES, ...(studioLayers.length ? [["Layers", "Layers", 36] as [string, string, number]] : [])];
  const [px, setPx] = useState(34), [view, setView] = useState(240), [snapEnabled, setSnapEnabled] = useState(true), scroller = useRef<ComponentRef<typeof ScrollView>>(null), dragging = useRef(false), pinchFrom = useRef(34);
  const clamp = (to: number) => Math.max(8, Math.min(160, to)), frame = useRef(0), want = useRef(34);
  // zooming follows the fingers once a frame, and − / + / Fit glide there over a few frames
  const zoom = (to: number, glide = false) => {
    want.current = clamp(to); cancelAnimationFrame(frame.current);
    const step = () => setPx((x) => { const next = glide ? x + (want.current - x) * 0.35 : want.current; if (Math.abs(next - want.current) > 0.3) frame.current = requestAnimationFrame(step); return Math.abs(next - want.current) > 0.3 ? next : want.current; });
    frame.current = requestAnimationFrame(step);
  };
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  // the Reel follows the playhead while it plays, and when the time changes from elsewhere
  useEffect(() => { if (!dragging.current) scroller.current?.scrollTo({ x: now * px, animated: false }); }, [now, px]);
  const snapTime = (time: number) => {
    if (!snapEnabled) return time;
    let cursor = 0, nearest = time, distance = Math.max(0.06, 10 / px);
    for (const item of clips) {
      const end = cursor + clipDuration(item);
      for (const edge of [cursor, end]) { const delta = Math.abs(edge - time); if (delta < distance) { distance = delta; nearest = edge; } }
      cursor = end;
    }
    return nearest;
  };
  const pinch = Gesture.Pinch().runOnJS(true).onStart(() => { pinchFrom.current = px; }).onUpdate((e) => zoom(pinchFrom.current * e.scale));
  return (
    <View className="mx-4 mt-3 overflow-hidden rounded-[18px] border border-border bg-surface">
      <View className="flex-row items-center gap-1.5 border-b border-border px-3 py-2.5">
        <View className="h-8 w-8 items-center justify-center rounded-[10px] bg-accent/10"><Glyph name="Shots" size={16} color="accent" /></View>
        <View className="min-w-0 flex-1"><Text className="text-[14px] font-semibold text-foreground">{words("Timeline")}</Text><Text numberOfLines={1} className="text-[11px] text-muted">{mmss(now)} / {mmss(total)} · {clips.length} {words(clips.length === 1 ? "clip" : "clips")}</Text></View>
        <ZoomButton label={words("Zoom out")} text="−" onPress={() => zoom(px / 1.5, true)} />
        <Text className="w-10 text-center text-[11px] font-semibold text-muted">{Math.round((px / 34) * 100)}%</Text>
        <ZoomButton label={words("Zoom in")} text="+" onPress={() => zoom(px * 1.5, true)} />
        <ZoomButton label={words("Toggle snapping")} text={snapEnabled ? "Snap ✓" : "Snap"} onPress={() => setSnapEnabled((value) => !value)} />
        <ZoomButton label={words("Fit")} text={words("Fit")} onPress={() => { if (total) zoom((view - 24) / total, true); }} />
      </View>
      <View className="flex-row py-2.5 pl-3">
        <View style={{ width: HEAD }} className="gap-1.5 border-r border-border">{laneDefs.map(([g, n, h], i) => <Head key={n} glyph={g} name={n} h={h} onAdd={[onAddClip, onText, onVoice, onMusic, () => onLayer?.(studioLayers[0]?.index ?? 0)][i]} />)}</View>
        <GestureDetector gesture={pinch}>
          <View className="flex-1" onLayout={(e) => setView(e.nativeEvent.layout.width)}>
            <ScrollView ref={scroller} horizontal showsHorizontalScrollIndicator={false} scrollEventThrottle={16} contentContainerStyle={{ paddingHorizontal: view / 2 }}
              onScrollBeginDrag={() => { dragging.current = true; }} onMomentumScrollEnd={() => { dragging.current = false; }}
              onScrollEndDrag={(e) => { if (!e.nativeEvent.velocity?.x) dragging.current = false; }}
              onScroll={(e) => { if (dragging.current && !playing) onSeek(snapTime(Math.max(0, Math.min(total, e.nativeEvent.contentOffset.x / px)))); }}>
              <View className="gap-1.5">
                <View className="h-[52px] flex-row">{clips.map((c, i) => (
                  <TimelineClip key={c.id} clip={c} index={i} selected={i === selected}
                    width={Math.max(24, clipDuration(c) * px - 2)} px={px} onSelect={() => onSelect(i)}
                    onTrim={(edge, delta) => onTrim(i, edge, delta)} onMove={(delta) => onMove(i, delta)} />
                ))}</View>
                <View className="h-9" style={{ width: total * px }}>{overlays.length ? overlays.map((o) => (
                  <Pressable key={o.id} onPress={onText} className="absolute h-8 justify-center overflow-hidden rounded-md border border-[#665276] bg-[#5a4766]/50 px-1.5" style={{ left: o.start * px, width: Math.max(24, (o.end - o.start) * px) }}><Text numberOfLines={1} className="text-[10px] text-foreground">{o.text}</Text></Pressable>
                )) : <Pressable onPress={onText} accessibilityRole="button" className="h-8 justify-center rounded-md bg-surface-2 px-2.5" style={{ width: Math.max(view / 2, total * px) }}><Text numberOfLines={1} className="text-[11px] font-semibold text-muted">{words("Tap to add text")}</Text></Pressable>}</View>
                <View className="h-9"><Pressable onPress={onVoice} accessibilityRole="button" className="h-8 justify-center rounded-md bg-surface-2 px-2.5" style={{ width: Math.max(view / 2, total * px) }}><Text numberOfLines={1} className="text-[11px] font-semibold text-muted">{words("Tap to add your voice")}</Text></Pressable></View>
                {studioLayers.length > 0 && <View className="h-9" style={{ width: total * px }}>{studioLayers.map((layer) => (
                  <Pressable key={layer.index} onPress={() => onLayer?.(layer.index)} className="absolute h-8 justify-center overflow-hidden rounded-md border border-[#8a6b36] bg-[#8a6b36]/40 px-1.5" style={{ left: Math.max(0, layer.t0) * px, width: Math.max(24, (Math.max(layer.t0 + 0.25, layer.t1) - layer.t0) * px) }}>
                    <Text numberOfLines={1} className="text-[10px] text-foreground">{words("Overlay")} {layer.index + 1}</Text>
                  </Pressable>
                ))}</View>}
                <View className="h-9"><Pressable onPress={song && onSong ? onSong : onMusic} className={`h-8 flex-row items-center gap-1 overflow-hidden rounded-md px-2 ${song ? "border border-[#476452] bg-[#476452]/40" : "bg-surface-2"}`} style={{ width: Math.max(song ? 110 : view / 2, total * px) }}>
                  {song ? <><Glyph name="Music" size={12} color="#9fc2a6" /><Text numberOfLines={1} className="text-[10px] text-foreground">{song}</Text></> : <Text numberOfLines={1} className="text-[11px] font-semibold text-muted">{words("Tap to add music")}</Text>}
                </Pressable></View>
              </View>
            </ScrollView>
            <View pointerEvents="none" className="absolute bottom-0 top-0 w-0.5 bg-accent" style={{ left: view / 2 - 1 }}><View className="-ml-[4px] h-2.5 w-2.5 rounded-full bg-accent" /></View>
          </View>
        </GestureDetector>
      </View>
    </View>
  );
}

/** A row of tool tiles (the clip's tools, or the tools' row): the sign over the name; a plan's tool its plan's tag. */
export function ToolRow({ items, on, onPress, onBack }: { items: { key: string; name: string; glyph?: string; icon?: IconName; accent?: boolean; tag?: string; danger?: boolean; gap?: boolean }[]; on?: string; onPress: (key: string) => void; onBack?: () => void }) {
  const words = useStudioText();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="items-center gap-0.5 px-1 py-1">
      {onBack && <View className="mr-0.5"><Sq icon="back" label={words("Back to the tools")} size={40} onPress={onBack} /></View>}
      {items.map((t) => {
        const lit = on === t.key;
        return (
          <View key={t.key} className="flex-row items-center">{t.gap ? <View className="mx-1 h-9 w-px bg-border" /> : null}
          <Pressable onPress={() => onPress(t.key)} accessibilityRole="button" accessibilityState={{ selected: lit }} className="min-h-[60px] w-[64px] items-center justify-center gap-1 rounded-[12px] px-1 active:bg-surface-2">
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
