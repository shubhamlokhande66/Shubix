import { markShown } from "../lib/wholeShown";
import { madeBy } from "@mobile/core/lib/make-flow";
import { usePathname as usePathNow } from "expo-router";
import { FlowGlows } from "../components/organisms/home/Motion";
import type { ImagePickerAsset } from "expo-image-picker";
import type { TalkDone } from "@mobile/core/lib/talk-style";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useThumb } from "../lib/thumbs";
import { BackHandler, Dimensions, Image, PanResponder, Platform, Pressable, ScrollView, Switch, View } from "react-native";
import { Text, TextInput, useKeyboardHeight } from "@mobile/ui-mobile";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useStudioText } from "@mobile/hooks";
import { asksForAllClips } from "@mobile/core/lib/chatSize";
import { Button, IconButton, Segmented, Slider, askAction, confirmAction, tell, useColors } from "@mobile/ui-mobile";
import { errorMessage } from "@mobile/api-client";
import { clipDuration, projectDuration, splitClip, type ChatLine, type ProjectClip, type ReelProject } from "@mobile/validations";
import { evaluateSpeedRamp, recordEdit, slipClip, stepEditHistory } from "@mobile/video-engine";
import { getProject, keepPickedAssets, keepPickedFile, saveProject, setNewReelSeed } from "../lib/projects";
import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library";
import { getThumbnailAsync } from "expo-video-thumbnails";
import { pickSong } from "../lib/songs";
import { mobileApi } from "../lib/api";
import { fetchWithToken } from "../lib/device";
import { picturesFor, sentences, shownUntil, wordAt, type Word } from "../lib/brollAuto";
import { AskShubix, styleFromWords } from "../components/organisms/AskShubix";
import { ExportScreen } from "../components/organisms/ExportScreen";
import { pickInOrder } from "../components/organisms/Gallery";
import { isNativeTransitionSupported, previewSpec, smoothReady, videoEngine } from "../lib/video";
import { ShubixPreviewView, type PreviewRef } from "../modules/shubix-video";
import { type AiPlan, type MyBrand, brandGet, brandSave, engine, onChatStat, quietReading, textsOf } from "../lib/engine";
import { TEXT_TEMPLATES } from "@mobile/core/lib/text-templates";
import { STICKERS as SHAPES } from "@mobile/core/lib/stickers";
import { SFX_REC } from "@mobile/core/lib/sfx-recorded";
import Svg, { Path } from "react-native-svg";
import { FirstTips } from "../components/organisms/FirstTips";
import { OpeningScreen } from "../components/organisms/OpeningScreen";
import { KeepAsk, ReadyPanel } from "../components/organisms/EditorParts";
import { Card, Choices, DOCK, Eyebrow, GoldButton, LeaveAsk, SwitchRow, Tabs, Tiles, useShotPicture, MoreTools, PHONE_SHOT, ShotMenu, Preview, SHOT_TOOLS, StudioBar, Timeline, ToolRow, ToolSheet, Transport } from "../components/organisms/EditorParts";

type Overlay = ReelProject["overlays"][number];
const FILTERS = ["Original", "Golden", "Film", "Noir", "Soft", "Vivid", "Cinematic", "Warm", "Cool", "Teal & Orange", "Sepia", "Matte", "High Contrast", "Faded", "Vintage", "Pastel", "Cyberpunk", "Dreamy", "Black & White", "Soft Focus", "Color Pop", "Muted", "Sunset", "Arctic"];
const TRANSITIONS = ["Cut", "Fade in", "Dissolve", "Whip pan", "Zoom", "Flash", "Glitch", "Dip to black", "Iris", "Soft wipe", "Spin", "Slide left", "Slide right", "Slide up", "Slide down", "Swipe up", "Zoom out", "Blur through", "Card flip", "Luma fade", "Pixelate", "Clock wipe", "Doors", "Ripple", "Film burn", "Drop in", "Bars wipe", "Diamond wipe", "Heart wipe", "Star wipe", "Stripes", "Blinds", "Checkerboard", "Dots", "Noise dissolve", "Split open", "Wave wipe", "Dip to white", "Colour split", "Random tiles", "Zoom blur", "Shake", "Squeeze", "Rotate in", "3D cube", "3D cube (up)", "3D card flip", "3D door swing", "Panels build", "Row panels", "Column panels", "Sliding window"];
const TRANSITION_IDS = ["hard", "fadein", "dissolve", "whip", "zoom", "flash", "glitch", "dip", "iris", "wipe", "spin", "slideleft", "slideright", "slideup", "slidedown", "swipeup", "zoomout", "blur", "flip", "luma", "pixelate", "clock", "doors", "ripple", "burn", "dropin", "bars", "diamond", "heart", "star", "stripes", "blinds", "checker", "dots", "noise", "splith", "wave", "dipwhite", "chroma", "tiles", "zoomblur", "flashblur", "stretch", "shake", "squeeze", "rotatein", "cube", "cubeup", "flip3d", "swing", "panels", "hpanels", "vpanels", "window"];
const EFFECTS = ["None", "Zoom punch", "Soft zoom", "Ken Burns", "Zoom burst", "Slow drift", "Shake", "Beat bounce", "Tilt punch", "Photo snap", "Hook zoom", "Punch-in (jump cut)", "Ken Burns beat", "Box pulse", "Grid pulse", "Strip pulse", "Circle pulse", "Heart pulse", "Star pulse", "Frame in frame", "Mirror", "Kaleidoscope", "Triple split", "VHS retro", "Strobe", "RGB pulse", "Blur pulse", "Film grain", "Light leak", "Rainbow", "Negative", "Halftone", "8-bit pixels", "CRT screen", "Fisheye", "Swirl", "Sketch", "Duotone", "3D zoom", "Soft glow", "Light sweep", "Chromatic", "Digital glitch", "Sparkles", "Bokeh lights", "Snow", "Rain", "Tilt-shift", "Thermal", "X-ray", "Comic", "Radial blur", "Four split"];
const EFFECT_IDS = ["none", "punch", "punch-soft", "pan-soft", "zoomburst", "drift", "shake", "bounce", "tilt", "snap", "hook", "jump", "pan", "boxgrow", "grid", "strips", "circle", "heartbeat", "starbeat", "frame", "mirror", "kaleido", "triple", "vhs", "strobe", "rgbpulse", "blurpulse", "grain", "leak", "rainbow", "negative", "halftone", "pixel8", "crt", "fisheye", "swirl", "sketch", "duotone", "zoom3d", "glow", "shine", "chromatic", "glitchfx", "sparkle", "bokeh", "snow", "rain", "tiltshift", "thermal", "xray", "comic", "radialblur", "quad"];
const VOL_FIELDS: [string, string, number, number, number][] = [["vol", "Clip sound", 0, 2, 0.05], ["mus", "Music under this shot", 0, 2, 0.05], ["fin", "Fade in", 0, 2, 0.1], ["fout", "Fade out", 0, 2, 0.1]];
const STICKERS = ["✨", "🔥", "❤️", "😂", "🎉", "⭐", "👀", "💯", "😍", "🙏", "👑", "💥", "🎵", "📍", "✅", "🚀", "■", "●", "▲", "★", "♥", "◆", "➜", "━", "○", "□"];   // the last ten are shapes (in the text colour)
// the website's tool panels (components/studio/markup.ts): their choices, as its buttons' values and names
const MODES = [["auto", "Auto"], ["smooth", "Smooth"], ["fast", "Fast"]];
const MODE_HELP: Record<string, string> = {
  auto: "Auto: the music decides. Calm parts get longer shots, drops and hits get effects.",
  smooth: "Smooth: fewer, longer shots on the strong beats, soft camera moves, no flashy effects.",
  fast: "Fast: a cut on every beat, a transition on every cut, punches and speed changes on the hits.",
};
// …a look's filter when the phone makes the Reel
// the studio's 36 looks: [its key, the name, the phone preview's nearest filter]
const LOOKS = [["natural", "Natural", "Original"], ["vivid", "Vivid", "Vivid"], ["cine", "Cinematic", "Cinematic"], ["mono", "B&W", "Noir"], ["warmfilm", "Warm film", "Warm"], ["cool", "Cool", "Cool"], ["retro", "Retro", "Vintage"], ["moody", "Moody", "Muted"],
  ["wedding", "Wedding", "Dreamy"], ["golden", "Golden hour", "Golden"], ["tealorange", "Teal & orange", "Teal & Orange"], ["faded", "Faded", "Faded"], ["noir", "Noir", "Noir"], ["sepia", "Sepia", "Sepia"], ["cyber", "Cyber", "Cyberpunk"], ["pastel", "Pastel", "Pastel"],
  ["dramatic", "Dramatic", "High Contrast"], ["summer", "Summer", "Sunset"], ["night", "Night", "Arctic"], ["vintage", "Vintage", "Vintage"], ["matte", "Matte", "Matte"], ["punchy", "Punchy", "Color Pop"], ["forest", "Forest", "Muted"], ["rose", "Rose", "Soft"],
  ["kodak", "Kodak film", "Film"], ["fuji", "Fuji film", "Film"], ["film90", "90s film", "Vintage"], ["chrome", "Classic chrome", "Muted"], ["bolly", "Bollywood", "Vivid"], ["sunglow", "Sunset glow", "Sunset"], ["neon", "Neon nights", "Cyberpunk"], ["moon", "Moonlight", "Arctic"], ["ice", "Ice", "Cool"], ["desert", "Desert", "Warm"], ["silver", "Silver B&W", "Black & White"], ["clean", "Clean bright", "Original"]];
// the studio's text styles, entrances, exits and loops (components/studio/engine.ts OV_STYLES, OV_ANIMS, OV_OUTS, OV_LOOPS)
const TX_STYLES = [["bold", "Bold"], ["box", "Box"], ["neon", "Neon"], ["clean", "Clean"], ["tag", "Tag"], ["outline", "Outline"], ["shadow", "Hard shadow"], ["bubble", "Bubble"], ["glow", "Glow"], ["stack", "Double outline"], ["cutout", "Video in letters"]];
const TX_INS = [["pop", "Pop"], ["fade", "Fade"], ["slide", "Slide up"], ["type", "Typewriter"], ["zoom", "Zoom in"], ["drop", "Drop in"], ["blur", "Blur in"], ["spin", "Spin in"], ["flicker", "Flicker"], ["glitch", "Glitch"], ["none", "None"]];
const TX_OUTS = [["none", "None"], ["fade", "Fade out"], ["pop", "Pop out"], ["slide", "Slide down"], ["zoom", "Zoom out"], ["blur", "Blur out"], ["spin", "Spin out"]];
const TX_LOOPS = [["none", "Still"], ["bounce", "Bounce"], ["spin", "Spin"], ["wiggle", "Wiggle"], ["pulse", "Pulse"], ["float", "Float"], ["swing", "Swing"], ["shake", "Shake"]];
const TX_FONTS = [["auto", "Auto"], ["anton", "Anton"], ["bebas", "Bebas"], ["poppins", "Poppins"], ["montserrat", "Montserrat"], ["mukta", "Mukta"], ["baloo", "Baloo"], ["oswald", "Oswald"], ["bangers", "Bangers"], ["marker", "Marker"], ["pacifico", "Pacifico"], ["lobster", "Lobster"], ["dancing", "Dancing"], ["caveat", "Caveat"], ["playfair", "Playfair"], ["yatra", "Yatra"], ["kalam", "Kalam"], ["rozha", "Rozha"]];
/** each text style's "Aa" on its tile (board 25) */
const TX_LOOK: Record<string, object> = { bold: { color: "#FFD54A" }, box: { backgroundColor: "#fff", color: "#000", paddingHorizontal: 4, borderRadius: 4 }, neon: { color: "#FF6FD8", textShadowColor: "#FF6FD8", textShadowRadius: 6 },
  clean: { fontWeight: "600" }, tag: { backgroundColor: "#FFD54A", color: "#1a1405", paddingHorizontal: 4, borderRadius: 4 }, outline: { color: "transparent", textShadowColor: "#fff", textShadowRadius: 1 },
  shadow: { textShadowColor: "#000", textShadowOffset: { width: 2, height: 2 }, textShadowRadius: 0 }, bubble: { backgroundColor: "#fff", color: "#000", paddingHorizontal: 6, borderRadius: 10 }, glow: { textShadowColor: "#fff", textShadowRadius: 8 } };
/** Effect's kinds (board 29) */
const FX_KINDS: [string, RegExp][] = [["Popular", /^(None|Shake|Photo snap|Zoom punch|Blur|RGB|Light leak|VHS|Hook zoom|Ken Burns|Beat bounce|Soft zoom|Punch-in)/i], ["Glitch", /RGB|glitch|VHS|CRT|8-bit|Chromatic|Strobe|Negative|Shake|X-ray|Thermal|Swirl|Fisheye/i], ["Light", /light|glow|Bokeh|Sparkle|Rainbow|Snow|Rain|Blur|drift|sweep|Tilt-shift/i], ["Retro", /VHS|grain|Halftone|8-bit|CRT|Duotone|Sketch|Comic|Negative|pixel/i], ["All", /./]];
const TX_COLORS = [["#FFFFFF", "White"], ["#111111", "Black"], ["#FFD54A", "Gold"], ["#FF4D6D", "Red"], ["#3DDC84", "Green"], ["#4DA3FF", "Blue"], ["#FF9F1C", "Orange"], ["#C77DFF", "Purple"]];
// the studio's sound effects (its Add buttons): [key, name]
const SOUNDS = [["whoosh", "Whoosh"], ["pop", "Pop"], ["boom", "Boom"], ["click", "Camera click"], ["riser", "Riser"], ["ding", "Ding"], ["swish", "Swish"], ["impact", "Impact"], ["glitch", "Glitch"], ["laser", "Laser"],
  ["heartbeat", "Heartbeat"], ["tick", "Tick"], ["chime", "Chime"], ["drop", "Bass drop"], ["rewind", "Rewind"], ["notify", "Notification"]].concat(Object.entries(SFX_REC).map(([k, v]) => [k, v.name]));
const CANVAS = [["blur", "Blur"], ["color", "Colour"], ["grad", "Gradient"], ["stripes", "Stripes"], ["dots", "Dots"], ["grid", "Grid"], ["checker", "Checker"]];
const CANVAS_COLS = [["#000000", "Black"], ["#FFFFFF", "White"], ["#E85D75", "Pink"], ["#4F7CFF", "Blue"], ["#1DB954", "Green"], ["#FF9F1C", "Orange"], ["#D4B07A", "Gold"]];
/** the website's sliders for one tool: [field, name, min, max, step]; a field is a.b (an object's value) or a.b.n (one
 * point of a list, e.g. a curve); the shot's values are read from the studio, each slider sends its value when let go */
/** the editor's one player: the Reel on the phone's own video engine (modules/shubix-video, Media3), the export's
 * picture, playing, paused or on a scrubbed frame. Its time moves the playhead; a playhead moved by hand moves it. */
function ReelPlayer({ p, look, layers, now, playing, sound, onTime, onEnd, onError, onLoaded }: { onLoaded?: () => void; p: ReelProject; look?: unknown; layers: { native?: unknown }[]; now: number; playing: boolean; sound: boolean; onTime: (t: number) => void; onEnd: () => void; onError: (why: string | null) => void }) {
  const ref = useRef<PreviewRef>(null), told = useRef(now), nowRef = useRef(now); nowRef.current = now;
  // a slowed shot's smooth copy made behind (Smooth slow-mo): the Reel is loaded again with it
  const [smoothN, setSmoothN] = useState(0);
  useEffect(() => smoothReady(() => setSmoothN((n) => n + 1)), []);
  const [loaded, setLoaded] = useState(false), spec = useMemo(() => previewSpec(p, layers, look), [p, layers, look, smoothN]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!spec) return;
    const t = setTimeout(() => { const v = ref.current; if (!v) return; onError(null); told.current = nowRef.current; v.load(spec, nowRef.current).then(() => { setLoaded(true); onLoaded?.(); }).catch((e) => onError(errorMessage(e))); }, loaded ? 250 : 0);
    return () => clearTimeout(t);
  }, [spec]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (loaded) void (playing ? ref.current?.play() : ref.current?.pause())?.catch((e) => onError(errorMessage(e))); }, [playing, loaded]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (loaded) void ref.current?.setMuted(!sound).catch(() => {}); }, [sound, loaded]);
  useEffect(() => { if (loaded && Math.abs(now - told.current) > 0.25) { told.current = now; void ref.current?.seek(now).catch(() => {}); } }, [now, loaded]);
  useEffect(() => { if (!ShubixPreviewView || !spec) onLoaded?.(); }, [spec]); // eslint-disable-line react-hooks/exhaustive-deps
  // the Reel's first picture over the player until it first plays (the player shows nothing while it waits paused; the
  // website's preview shows the first frame)
  const first = p.clips[0], poster = useThumb(first?.uri, first?.kind === "image" ? "image" : "video", (first?.start ?? 0) + 0.1), [started, setStarted] = useState(false);
  useEffect(() => { if (playing) setStarted(true); }, [playing]);
  if (!ShubixPreviewView) return null;
  return <View style={{ flex: 1 }}>
    <ShubixPreviewView ref={ref} style={{ flex: 1 }} onTime={(e) => { if (e.nativeEvent.playing) { told.current = e.nativeEvent.time; onTime(e.nativeEvent.time); } }} onEnded={onEnd} onError={(e) => onError(e.nativeEvent.message)} />
    {!started && poster ? <Image source={{ uri: poster }} resizeMode="cover" pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }} /> : null}
  </View>;
}
type Fine = [string, string, number, number, number?];
const CV_ID = [0, 0.25, 0.5, 0.75, 1];
const ADJUST_FINE: Fine[] = [["bri", "Brightness", -1, 1], ["con", "Contrast", -1, 1], ["sat", "Saturation", -1, 1], ["warm", "Warmth", -1, 1], ["hi", "Highlights", -1, 1], ["sh", "Shadows", -1, 1], ["hue", "Hue", -1, 1], ["sharp", "Sharpen", 0, 1], ["vig", "Vignette", 0, 1]];
const MASK_FINE: Fine[] = [["mk.x", "Across", 0, 1], ["mk.y", "Down", 0, 1], ["mk.w", "Width", 0.05, 1.5], ["mk.h", "Height", 0.05, 1.5], ["mk.a", "Turn", -180, 180, 1], ["mk.f", "Soft edge", 0, 0.3]];
const CURVE_FINE: Fine[] = ["Shadows", "Darks", "Middle", "Lights", "Highlights"].map((n, i) => [`cv.m.${i}`, n, 0, 1] as Fine);
const CROP_FINE: Fine[] = [["zoom", "Zoom", 1, 3, 0.05], ["cx", "Across", 0, 1], ["cy", "Down", 0, 1]];
function FineTune({ fields, patch }: { fields: Fine[]; patch: (v: Record<string, unknown>) => unknown }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [cs, setCs] = useState<Record<string, any> | null>(null);
  useEffect(() => { let live = true; void engine.tool("shotCs").then((c) => { if (live) setCs(c as Record<string, unknown>); }).catch(() => {}); return () => { live = false; }; }, []);
  if (!cs) return null;
  const at = (k: string) => { const [a, b, n] = k.split("."); const v = b === undefined ? cs[a] : n === undefined ? cs[a]?.[b] : (cs[a]?.[b] ?? (a === "cv" ? CV_ID : [0, 0, 0]))[+n];
    return Number(v ?? (a === "cx" || a === "cy" ? 0.5 : a === "zoom" ? 1 : a === "cv" ? CV_ID[+n] : 0)); };
  const set = (k: string, v: number) => { const [a, b, n] = k.split("."); let pt: Record<string, unknown>;
    if (b === undefined) pt = a === "cx" || a === "cy" ? { cx: a === "cx" ? v : at("cx"), cy: a === "cy" ? v : at("cy") } : { [a]: v };
    else if (n === undefined) pt = { [a]: { ...(cs[a] ?? {}), [b]: v } };
    else { const arr = [...(cs[a]?.[b] ?? (a === "cv" ? CV_ID : [0, 0, 0]))]; arr[+n] = v; pt = { [a]: { ...(cs[a] ?? {}), [b]: arr } }; }
    setCs({ ...cs, ...pt }); void patch(pt); };
  const shown = fields.filter(([k]) => !k.startsWith("mk.") || cs.mk);
  return shown.length ? <View className="gap-2 rounded-xl border border-border bg-surface-2 p-3">
    {shown.map(([k, label, min, max, step]) => <Slider key={k} label={label} value={at(k)} min={min} max={max} step={step ?? 0.01} format={(v) => k === "mk.a" ? `${Math.round(v)}°` : k === "fin" || k === "fout" ? `${v.toFixed(1)} s` : k === "zoom" ? `${v.toFixed(2)}×` : min < 0 ? `${v > 0 ? "+" : ""}${Math.round(v * 100)}` : `${Math.round(v * 100)}%`} onDone={(v) => set(k, v)} />)}
  </View> : null;
}
// HSL one colour band at a time (the website's HSL panel): its hue, saturation and lightness
const HSL_BANDS = ["red", "orange", "yellow", "green", "aqua", "blue", "purple", "magenta"];
function HslTune({ patch }: { patch: (v: Record<string, unknown>) => unknown }) {
  const words = useStudioText(), [band, setBand] = useState("blue");
  return <View className="gap-2">
    <Choices items={HSL_BANDS.map((b) => b[0].toUpperCase() + b.slice(1))} on={band[0].toUpperCase() + band.slice(1)} onPick={(v) => setBand(v.toLowerCase())} />
    <FineTune key={band} fields={[[`hsl.${band}.0`, words("Hue"), -1, 1], [`hsl.${band}.1`, words("Saturation"), -1, 1], [`hsl.${band}.2`, words("Lightness"), -1, 1]]} patch={patch} />
  </View>;
}
/** Motion by hand (the website's keyframe sliders): drag the dot to place the shot (or the selected text) at the playhead,
 * then its size, turn and opacity; each change is a keyframe at the playhead. */
function KfPad({ time, onSet }: { time: number; onSet: (v: Record<string, number>) => unknown }) {
  const words = useStudioText(), BOX = 150, [v, setV] = useState({ x: 0, y: 0, s: 1, r: 0, o: 1 }), cur = useRef(v), from = useRef({ x: 0, y: 0 });
  cur.current = v;
  useEffect(() => { void engine.tool("kfSeek", { time }).then((row) => {
    const r = row as { a?: number; keyframes?: Array<Record<string, number>> } | null, l = time - (r?.a ?? 0), k = r?.keyframes?.find((f) => Math.abs(f.t - l) < 0.05);
    if (k) setV({ x: k.x ?? 0, y: k.y ?? 0, s: k.s ?? 1, r: k.r ?? 0, o: k.o ?? 1 });
  }).catch(() => {}); }, [time]);
  const clamp = (n: number) => Math.max(-1, Math.min(1, n));
  const pan = useRef(PanResponder.create({ onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { from.current = { x: cur.current.x, y: cur.current.y }; },
    onPanResponderMove: (_, g) => setV((o) => ({ ...o, x: clamp(from.current.x + (g.dx / BOX) * 2), y: clamp(from.current.y + (g.dy / BOX) * 2) })),
    onPanResponderRelease: () => void onSet({ x: cur.current.x, y: cur.current.y }) })).current;
  const set = (k: "s" | "r" | "o", n: number) => { setV((o) => ({ ...o, [k]: n })); void onSet({ [k]: n }); };
  return <View className="gap-2 rounded-xl border border-border bg-surface-2 p-3">
    <Text className="text-[11px] text-muted">{words("Drag the dot to place it at the playhead")}</Text>
    <View {...pan.panHandlers} accessibilityLabel={words("Position")} className="self-center rounded-lg border border-border bg-surface" style={{ width: BOX, height: BOX }}>
      <View pointerEvents="none" className="absolute h-6 w-6 rounded-full border-2 border-white bg-accent" style={{ left: (v.x + 1) / 2 * BOX - 12, top: (v.y + 1) / 2 * BOX - 12 }} />
    </View>
    <Slider label={words("Size")} value={v.s} min={0.2} max={4} step={0.01} format={(n) => `${n.toFixed(2)}×`} onDone={(n) => set("s", n)} />
    <Slider label={words("Turn")} value={v.r} min={-180} max={180} step={1} format={(n) => `${Math.round(n)}°`} onDone={(n) => set("r", n)} />
    <Slider label={words("Opacity")} value={v.o} min={0} max={1} step={0.01} format={(n) => `${Math.round(n * 100)}%`} onDone={(n) => set("o", n)} />
  </View>;
}
const VFX = [["none", "Original"], ["enhance", "Enhance voice"], ["deep", "Deep"], ["chipmunk", "Chipmunk"], ["robot", "Robot"], ["radio", "Radio"], ["echo", "Echo"]];
const CSNDS = [["mute", "Mute it"], ["voices", "Keep voices only"], ["all", "Keep all"]];
const BGS = [["none", "Original"], ["blur", "Blur"]];
const READY_MADE = ["Follow for more", "Save this", "Step 1", "BEFORE", "AFTER", "गणपती बाप्पा मोरया", "शुभ दीपावली", "Happy Diwali"];
const ASPECT: Record<string, number> = { "9:16": 9 / 16, "4:5": 4 / 5, "1:1": 1, "16:9": 16 / 9, "3:4": 3 / 4, "4:3": 4 / 3, "2:1": 2, "2.35:1": 2.35 };
// the tools the phone cannot do yet (they need the video engine the export uses): a line instead of a sheet
const LATER = new Set<string>();
type BulkVisualCommand = { transition?: string; effect?: boolean; unsupportedTransition?: string };
function parseBulkVisualCommand(prompt: string): BulkVisualCommand | null {
  const value = String(prompt || "").trim();
  if (!asksForAllClips(value)) return null;
  const asksTransition = /\btransitions?\b|ट्रांजिशन|ट्रांज़िशन|ट्रान्जिशन|ट्रान्झिशन|संक्रमण|转场|переход/iu.test(value);
  const asksEffect = /\b(?:effects?|effecr|fx)\b|इफेक्ट(?:्स)?|प्रभाव|效果|эффекты/iu.test(value);
  if (!asksTransition && !asksEffect) return null;
  const namedTransition: Array<[string, RegExp]> = [
    ["hard", /\bhard\s*cut\b/i], ["fadein", /\bfade\s*in\b|\bfadein\b/i],
    ["dissolve", /\bdissolve\b/i], ["crossfade", /\bcross[\s-]?fade\b/i], ["whip", /\bwhip(?:\s*pan)?\b/i], ["zoom", /\bzoom(?:\s*through)?\b/i],
    ["flash", /\bflash\b/i], ["glitch", /\bglitch\b/i], ["dip", /\bdip(?:\s*to\s*black)?\b/i],
    ["iris", /\biris\b/i], ["wipe", /\bwipe\b/i], ["spin", /\bspin\b/i],
    ["slideleft", /\b(?:slide|push)\s*left\b/i], ["slideright", /\b(?:slide|push)\s*right\b/i],
    ["bars", /\bbars?\b/i], ["diamond", /\bdiamond\b/i], ["heart", /\bheart\b/i], ["star", /\bstar\b/i],
  ];
  const matchedTransition = asksTransition ? namedTransition.find(([, pattern]) => pattern.test(value))?.[0] : undefined;
  const transition = asksTransition ? (matchedTransition ?? "fadein") : undefined;
  const unsupportedTransition = transition && !isNativeTransitionSupported(transition) ? transition : undefined;
  return { ...(unsupportedTransition ? { unsupportedTransition } : transition ? { transition } : {}), ...(asksEffect ? { effect: true } : {}) };
}

// …and Export needs the video engine, which a development or Play Store build has (Expo Go has not)

/** The editor (the website's studio editor on a phone): the Reel saved on this phone, played shot by shot with its
 * song; the timeline and the tools change it, every change is kept (undo), and it saves itself as it goes. */
const SP_LO = 0.25, SP_HI = 4;
const spPos = (v: number) => (Math.log(Math.min(SP_HI, Math.max(SP_LO, v)) / SP_LO) / Math.log(SP_HI / SP_LO)) * 100;
const spOf = (x: number) => { const v = SP_LO * Math.pow(SP_HI / SP_LO, x / 100); return Math.abs(v - 1) < 0.04 ? 1 : Math.round(v * 20) / 20; };
const spTxt = (v: number) => (v < 1 ? v.toFixed(2).replace(/0$/, "") : v.toFixed(1).replace(/\.0$/, "")) + "×";
/** a shot's row, as VN (and the website's phone editor): Trim, Effect, Split, Delete, a line, the rest of the shot's tools; no More */
const SHOT_ROW = [
  ...PHONE_SHOT.filter((t) => t.key !== "more"),
  ...SHOT_TOOLS.filter((t) => !PHONE_SHOT.some((x) => x.key === t.key) && t.key !== "extract").map((t, i) => ({ key: t.key, name: t.name, glyph: t.name, gap: i === 0 })),
];

type Ver = NonNullable<ReelProject["rv"]>["ai"];
/** one version of the Reel (Your Reel is ready): its shots, texts and the studio's choices */
const verOf = (p: ReelProject): Ver => ({ clips: p.clips, overlays: p.overlays, ...(p.studio !== undefined ? { studio: p.studio } : {}), ...(p.settings ? { settings: p.settings as Record<string, unknown> } : {}) });
const verBack = (v: Ver): Partial<ReelProject> => ({ clips: v.clips, overlays: v.overlays, studio: v.studio, settings: v.settings as ReelProject["settings"] });
const sameVer = (a: Ver, b: Ver) => JSON.stringify([a.clips, a.overlays, a.settings ?? null]) === JSON.stringify([b.clips, b.overlays, b.settings ?? null]);

export default function EditorScreen() {
  const pathNow = usePathNow();   // (this page has drawn: the app's bars go, see wholeShown)
  const { id, made, broll } = useLocalSearchParams<{ id: string; made?: string; broll?: string }>(), words = useStudioText(), look = useColors(), kb = useKeyboardHeight(), winH = Dimensions.get("window").height;
  const [p, setP] = useState<ReelProject | null>(null), [selected, setSelected] = useState(0), [playing, setPlaying] = useState(false), [local, setLocal] = useState(0);
  const [mixing, setMixing] = useState(false), [full, setFull] = useState(false);
  // no "Reading your clips" popup over the editor (its Opening page and timeline show it), only while it is on screen
  useFocusEffect(useCallback(() => { quietReading(true); return () => quietReading(false); }, []));
  const [playError, setPlayError] = useState<string | null>(null);
  // the Opening your Reel page (OpeningScreen) until the preview has the Reel the first time; at most 90 s (never for ever)
  const [opened, setOpened] = useState(false), [openTry, setOpenTry] = useState(0);
  useEffect(() => { const t = setTimeout(() => setOpened(true), 90_000); return () => clearTimeout(t); }, [openTry]);
  const [aiPlan, setAiPlan] = useState<AiPlan | null | undefined>(undefined);
  const [exporting, setExporting] = useState<ReelProject | null>(null), [sound, setSound] = useState(true), [saved, setSaved] = useState(true), [tool, setTool] = useState<{ key: string; name: string } | null>(null), [allTools, setAllTools] = useState(false), [chatBusy, setChatBusy] = useState(false), [chatStatus, setChatStatus] = useState(""), [review, setReview] = useState(false), [planLocked, setPlanLocked] = useState<string[]>([]), [draft, setDraft] = useState("");
  const [studioLayers, setStudioLayers] = useState<Array<{ index: number; id: number; t0: number; t1: number; x: number; y: number; scale: number; opacity: number; rotation: number; mask: string; blend: string; follow: string; followOffsetX: number; followOffsetY: number; maskWidth: number; maskHeight: number; maskThreshold: number; maskFeather: number; maskAngle: number; maskInverted: boolean; chromaKey: boolean; chromaColor: string; chromaTolerance: number; native?: unknown }>>([]), [studioLayerIndex, setStudioLayerIndex] = useState(0);
  const [canvasCol, setCanvasCol] = useState("#4F7CFF");
  const [ttsVoices, setTtsVoices] = useState<Array<{ key: string; label: string }>>([]), [ttsVoice, setTtsVoice] = useState(""), [voiceDraft, setVoiceDraft] = useState("");
  const [captionSettings, setCaptionSettings] = useState({ enabled: false, language: "", translation: "", style: "pop" });
  const undo = useRef<ReelProject[]>([]), redo = useRef<ReelProject[]>([]), keyframeClipboard = useRef<NonNullable<ProjectClip["keyframes"]>>([]);
  const [gone, setGone] = useState(false);
  useEffect(() => { void getProject(id).then((x) => { if (x) setP(x); else setGone(true); }); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (tool?.key !== "voice" || !p?.studio || !engine.holds(p.id)) return;
    void engine.tool("ttsVoices").then((r) => {
      const voices = Array.isArray(r) ? r as typeof ttsVoices : [];
      setTtsVoices(voices); setTtsVoice((old) => voices.some((v) => v.key === old) ? old : voices[0]?.key ?? "");
    }).catch(() => setTtsVoices([]));
  }, [tool?.key, p?.id]);
  useEffect(() => {
    if (tool?.key !== "captions" || !p?.studio || !engine.holds(p.id)) return;
    void engine.tool("state").then((r) => {
      const settings = (r as { settings?: Record<string, unknown> }).settings ?? {};
      setCaptionSettings({ enabled: !!settings.capsOn, language: String(settings.caplang ?? ""), translation: String(settings.captr ?? ""), style: String(settings.textStyle ?? "pop") });
    }).catch(() => {});
  }, [tool?.key, p?.id]);
  // what Shubix AI planned for this Reel, shown in Ask Shubix (read when the Reel opens, and again after each answer)
  // the Reel's look (its colour grade) as the studio holds it: the player draws it as the export does
  const [reelLook, setReelLook] = useState<unknown>(null);
  useEffect(() => { if (p?.studio && engine.holds(p.id)) void engine.look().then(setReelLook); else setReelLook(null); }, [p?.id, p?.studio, p?.settings?.look]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (p?.studio && engine.holds(p.id)) { void engine.aiPlan().then(keepPlan).catch(() => setAiPlan(p?.aiPlan)); aiHistory(); } else setAiPlan(p?.aiPlan ?? undefined); }, [p?.id, p?.studio]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!p?.studio || !engine.holds(p.id)) { setStudioLayers([]); return; }
    void engine.tool("layerList").then((r) => setStudioLayers(Array.isArray(r) ? r as typeof studioLayers : [])).catch(() => setStudioLayers([]));
  }, [tool?.key, p?.id, p?.studio]);
  // Keep the hidden Studio renderer in step with native edits and history navigation.
  // Serialize sync calls so a slow earlier edit cannot overwrite a newer timeline state.
  const studioSync = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    if (!p?.studio || !engine.holds(p.id)) return;
    let active = true;
    const timer = setTimeout(() => {
      studioSync.current = studioSync.current
        .catch(() => undefined)
        .then(async () => {
          if (!active) return;
          await engine.edit(p);
        })
        .catch((error) => {
          if (active) console.warn("Studio edit sync deferred until export:", error);
        });
    }, 220);
    return () => { active = false; clearTimeout(timer); };
  }, [p]);

  // saves itself a moment after each change, and only after a change: a Reel opened and left as it was keeps its time
  // (it said "Edited just now" for a draft only opened: QA 2026-12-18), as the website's studio save (lastSig)
  const savedAs = useRef<{ id: string; sig: string } | null>(null);
  useEffect(() => {
    if (!p) return;
    const sigOf = () => { const { updatedAt: _when, ...rest } = p; return JSON.stringify(rest); };
    if (savedAs.current?.id !== p.id) { savedAs.current = { id: p.id, sig: sigOf() }; setSaved(true); return; }   // opened: as it was saved
    // compared once the changes settle (400 ms), not on every step of a slider: the editor stays smooth
    const t = setTimeout(() => {
      const sig = sigOf(); if (savedAs.current?.sig === sig) return setSaved(true);
      setSaved(false);
      void saveProject({ ...p, updatedAt: new Date().toISOString() }).then(() => { savedAs.current = { id: p.id, sig }; setSaved(true); }).catch((e) => tell(errorMessage(e), "danger"));
    }, 400);
    return () => clearTimeout(t);
  }, [p]);
  const back = useCallback(() => { setPlaying(false); router.back(); }, []);
  const [leaving, setLeaving] = useState(false), [keeping, setKeeping] = useState(false);
  /* Your Reel is ready (owner, 2026-12-12, as the website's): after Making, Shubix's Reel shows first (Export / Edit in the
   * editor); the editor edits a copy and Shubix's stays (p.rv); ✕ after a change asks Keep your edit?; a kept edit is a
   * second version. A Talking Reel opens in the editor as before. */
  // ✦ Chat on Your Reel is ready (owner, 2026-12-17, as the website's): the chat as a sheet over it, not the editor; it
  // changes a copy, and closed, a change is kept as My edit (Shubix's Reel stays), no change leaves the Reel as it was
  const [readyChat, setReadyChat] = useState(false);
  const ready = !!p?.rv && (!p.rv.open || readyChat);
  const rvFirst = useRef(false);
  useEffect(() => {
    if (!p || rvFirst.current) return;
    rvFirst.current = true;
    // (a Talking Reel too, 2026-12-14; not one getting its pictures for what is said: they are added in the editor)
    if (made === "1" && !p.rv && (p.kind !== "talking" || broll !== "1")) { setP((o) => o ? { ...o, rv: { on: "ai", from: "ai", ai: verOf(o) } } : o); setPlaying(true); }
  }, [p, made]);
  const leaveAsk = () => {
    if (p?.rv?.open) {
      // nothing changed: straight back to Your Reel is ready, which shows it. No message: here it was a popup with OK, and
      // leaving then asked again (Leave the editor?): two popups in a row, QA 2026-12-18; the website's is a passing note
      if (sameVer(verOf(p), p.rv.open)) { setPlaying(false); setP((o) => o?.rv ? { ...o, rv: { ...o.rv, open: undefined } } : o); }
      else setKeeping(true);
      return;
    }
    setLeaving(true);
  };
  const editCopy = (chat = false) => {
    if (!p?.rv) return;
    setPlaying(false);
    const cur = verOf(p), rv = p.rv;
    setP({ ...p, rv: { ...rv, from: rv.on, open: cur, ...(rv.on === "mine" ? { mine: cur } : { ai: cur }) } });
    undo.current = []; redo.current = [];
    tell(words("This is your copy. Shubix's Reel stays as it is."), "success");
    if (chat) setTool({ key: "ask", name: "Ask Shubix" });
  };
  const chatOnReady = () => {
    if (!p?.rv) return;
    setPlaying(false);
    if (!p.rv.open) { const cur = verOf(p), rv = p.rv; setP({ ...p, rv: { ...rv, from: rv.on, open: cur, ...(rv.on === "mine" ? { mine: cur } : { ai: cur }) } }); undo.current = []; redo.current = []; }
    setReadyChat(true);
  };
  const chatOnReadyDone = () => {
    setReadyChat(false); setReview(false);
    if (!p?.rv?.open) return;
    if (!sameVer(verOf(p), p.rv.open)) return keepEdit();
    setP((o) => o?.rv ? { ...o, rv: { ...o.rv, open: undefined } } : o);
  };
  const keepEdit = () => {
    setKeeping(false); setPlaying(false);
    setP((o) => o?.rv ? { ...o, rv: { ...o.rv, mine: verOf(o), on: "mine", open: undefined } } : o);
    undo.current = []; redo.current = [];
    tell(words("Your edit is kept. Shubix's Reel is kept too."), "success");
  };
  const throwEdit = () => {
    setKeeping(false); setPlaying(false);
    const from = p?.rv?.from;
    setP((o) => o?.rv?.open ? { ...o, ...verBack(o.rv.open), rv: { ...o.rv, on: o.rv.from, open: undefined } } : o);
    undo.current = []; redo.current = []; synced.current = null; setSelected(0); setLocal(0);
    tell(words(from === "mine" ? "Your changes were thrown away. My edit is as it was." : "Your edit was thrown away. Shubix's Reel is as it was."), "info");
  };
  const showVersion = (w: "ai" | "mine") => {
    setPlaying(false); setSelected(0); setLocal(0); synced.current = null;
    setP((o) => {
      const rv = o?.rv; if (!o || !rv || rv.on === w) return o;
      const to = w === "mine" ? rv.mine : rv.ai; if (!to) return o;
      const cur = verOf(o);
      return { ...o, ...verBack(to), rv: { ...rv, on: w, ...(rv.on === "mine" ? { mine: cur } : { ai: cur }) } };
    });
  };
  const [picked, setPicked] = useState(false), [more, setMore] = useState(false), [shotMenu, setShotMenu] = useState(false), [smoothOn, setSmoothOn] = useState(false);
  const [stageBox, setStageBox] = useState<{ w: number; h: number } | null>(null);
  // Android's back: a tool open is cancelled (its ✕), else Leave the editor? as the ✕ at the top
  const backPress = useRef<() => void>(() => {});
  useEffect(() => { if (Platform.OS === "web") return; const h = BackHandler.addEventListener("hardwareBackPress", () => { backPress.current(); return true; }); return () => h.remove(); }, []);

  const clips = p?.clips ?? [], clip = clips[selected], total = projectDuration(clips);
  const shotPic = useShotPicture(clip), [txTab, setTxTab] = useState("style"), [fxKind, setFxKind] = useState("Popular");
  const before = clips.slice(0, selected).reduce((t, c) => t + clipDuration(c), 0), now = before + local;
  // the editor's changes reach the studio, a moment after the last one (it makes the AI's next steps from them)
  const synced = useRef<ReelProject | null>(null);
  useEffect(() => {
    if (playing || !p?.studio || !engine.holds(p.id) || synced.current === p) return;
    const t = setTimeout(() => { synced.current = p; void engine.edit(p).catch(() => false); }, 250);
    return () => clearTimeout(t);
  }, [playing, p]);

  const change = (next: Partial<ReelProject>) => setP((old) => { if (!old) return old; const history = recordEdit(undo.current, old, 30); undo.current = history.undo; redo.current = history.redo; return { ...old, ...next, studio: next.studio ?? (old.studio && !("audioUri" in next) && !("overlays" in next)) }; }); // the song or the texts changed: the phone's export makes it (the clips' changes go back to the studio: engine.edit)
  // Ask Shubix and Shubix AI's history, kept with the Reel (not an edit: undo leaves it); what Shubix AI did is added from the studio
  const addChat = (add: (l: ChatLine[]) => ChatLine[]) => setP((old) => old ? { ...old, chat: add(old.chat ?? []).slice(-40) } : old);
  // the plan shown, and kept with the Reel: opened again (from My Reels, after the app was closed) Ask Shubix still shows it
  // Ask Shubix's progress line, in its panel (the editor stays usable while it changes the Reel)
  useEffect(() => onChatStat(setChatStatus), []);
  // what this plan does not export, said in the editor as soon as the Reel has it (not first at Export): the review with ChatGPT
  useEffect(() => {
    if (!p?.studio || !engine.holds(p.id)) { setPlanLocked([]); return; }
    let live = true; const t = setTimeout(() => void engine.exportOptions({}).then((o) => { if (live) setPlanLocked((o.locked || []).map((x) => x.name)); }).catch(() => undefined), 600);
    return () => { live = false; clearTimeout(t); };
  }, [p]); // eslint-disable-line react-hooks/exhaustive-deps
  const keepPlan = (plan: AiPlan | null) => { setAiPlan(plan ?? undefined); if (plan && plan.lines.length) setP((old) => old ? { ...old, aiPlan: plan } : old); };
  const aiHistory = () => void engine.history().then((h) => addChat((l) => { const seen = new Set(l.map((m) => m.at + m.text)); return [...l, ...h.filter((m) => !seen.has(m.at + m.text))].sort((a, b) => a.at - b.at); })).catch(() => {});
  // a tool opened: the Reel as it is now (here and in the studio), for its ✕
  const toolStart = useRef<{ p: ReelProject; undo: ReelProject[]; redo: ReelProject[]; sets: { box: string; value: string | boolean; attr?: string }[]; studio: boolean } | null>(null);
  useEffect(() => {
    if (!tool) { toolStart.current = null; return; }
    if (toolStart.current || !p) return;
    const held = !!p.studio && engine.holds(p.id);
    toolStart.current = { p, undo: undo.current, redo: redo.current, sets: [], studio: held };
    if (held) void engine.keepPoint();
  }, [tool?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  const toolKeep = () => { toolStart.current = null; setTool(null); };
  const toolCancel = async () => {
    const s = toolStart.current; toolStart.current = null; setTool(null);
    if (!s) return;
    if (s.studio && engine.holds(s.p.id)) {
      // the styles chosen (each rebuilt the Reel), set back last first; then the studio's shots, texts and layers as they were
      for (const x of [...s.sets].reverse()) await engine.set(s.p, x.box, x.value, x.attr).catch(() => null);
      await engine.backToPoint().catch(() => null);
      const m = s.p.settings ?? {};
      void engine.tool("audioMix", { ...(m.musicVolume !== undefined ? { mvol: m.musicVolume } : {}), ...(m.musicFadeIn !== undefined ? { mfin: m.musicFadeIn } : {}), ...(m.musicFadeOut !== undefined ? { mfout: m.musicFadeOut } : {}) }).catch(() => undefined);
    }
    undo.current = s.undo; redo.current = s.redo; synced.current = null;
    setP(s.p); setSelected((i) => Math.min(i, Math.max(0, s.p.clips.length - 1)));
  };
  backPress.current = () => { if (full) setFull(false); else if (readyChat) chatOnReadyDone(); else if (tool) void toolCancel(); else if (keeping) setKeeping(false); else if (leaving) setLeaving(false); else if (p && ready) setLeaving(true);   /* as the website: Your Reel is ready asks first too (Leave the editor?) */ else if (p) leaveAsk(); else back(); };
  const setClips = (next: ProjectClip[]) => { change({ clips: next }); setSelected((i) => Math.min(i, Math.max(0, next.length - 1))); };
  const patch = (x: Partial<ProjectClip>) => clip && setClips(clips.map((c, i) => (i === selected ? { ...c, ...x } : c)));
  const setMusicMix = async (patch: { musicVolume?: number; musicFadeIn?: number; musicFadeOut?: number; musicDucking?: boolean; musicDuckLevel?: number }) => {
    if (!p) return;
    const next = { ...p.settings, ...patch };
    change({ settings: next });
    if (p.studio && engine.holds(p.id)) {
      try {
        await engine.tool("audioMix", {
          ...(patch.musicVolume !== undefined ? { mvol: patch.musicVolume } : {}),
          ...(patch.musicFadeIn !== undefined ? { mfin: patch.musicFadeIn } : {}),
          ...(patch.musicFadeOut !== undefined ? { mfout: patch.musicFadeOut } : {}),
        });
      } catch (e) { tell(errorMessage(e), "danger"); }
    }
  };
  const studioPatch = async (value: Record<string, unknown>) => {
    if (!p || !p.studio || !engine.holds(p.id)) return tell(words("This advanced tool needs a Reel made by Shubix Studio."), "info");
    try { await engine.tool("seek", { time: now }); await engine.tool("shotSet", { patch: value }); tell(words("Applied to this shot"), "success"); }
    catch (e) { tell(errorMessage(e), "danger"); }
  };
  // every shot (Apply to all shots): the shot's start, then its style, one by one in the studio
  const studioStyleAll = async (kind: "transition" | "effect", value: string) => {
    if (!p || !p.studio || !engine.holds(p.id)) return;
    try { let t = 0; for (const [k, c] of clips.entries()) { if (!(kind === "transition" && k === 0)) { await engine.tool("seek", { time: t + 0.05 }); await engine.tool("shotStyle", { kind, value }); } t += clipDuration(c); } await engine.tool("seek", { time: now }); }
    catch (e) { tell(errorMessage(e), "danger"); }
  };
  const studioStyle = async (kind: "transition" | "effect", value: string) => {
    if (!p || !p.studio || !engine.holds(p.id)) return tell(words("This tool needs a Reel made by Shubix Studio."), "info");
    try { await engine.tool("seek", { time: now }); await engine.tool("shotStyle", { kind, value }); }
    catch (e) { tell(errorMessage(e), "danger"); }
  };
  const copyKeyframes = () => {
    keyframeClipboard.current = clip?.keyframes?.map((frame) => ({ ...frame })) ?? [];
    tell(words(keyframeClipboard.current.length ? "Keyframes copied" : "This shot has no keyframes to copy"), keyframeClipboard.current.length ? "success" : "info");
  };
  const pasteKeyframes = () => {
    const frames = keyframeClipboard.current;
    if (!frames?.length) return tell(words("Copy keyframes from another shot first"), "info");
    if (!clip) return;
    const maxTime = clipDuration(clip);
    patch({ keyframes: frames.map((frame) => ({ ...frame, t: Math.min(maxTime, frame.t), ...(frame.bezier ? { bezier: [...frame.bezier] as [number, number, number, number] } : {}) })) });
    tell(words("Keyframes pasted to this shot"), "success");
  };
  const studioKeyframe = async (values: Record<string, number>) => {
    if (!p || !p.studio || !engine.holds(p.id)) return tell(words("Keyframes need a Reel made by Shubix Studio."), "info");
    try { await engine.tool("kfSeek", { time: now }); const result = await engine.tool("kfSet", { values }); if (Array.isArray(result.keyframes)) patch({ keyframes: result.keyframes as ProjectClip["keyframes"] }); tell(words("Keyframe added at the playhead"), "success"); }
    catch (e) { tell(errorMessage(e), "danger"); }
  };
  const go = (i: number) => { setSelected(Math.max(0, Math.min(clips.length - 1, i))); setLocal(0); };
  // a place on the timeline: the shot there and the time in it
  const seek = (t: number) => { let i = 0, start = 0; while (i < clips.length - 1 && start + clipDuration(clips[i]) <= t) start += clipDuration(clips[i++]); setSelected(i); setLocal(t - start); };
  // Timeline edge drags edit the source window, while keeping keyframes and speed-ramp
  // coordinates local to the newly trimmed clip.
  const trimTimelineClip = (index: number, edge: "start" | "end", deltaTimeline: number) => {
    const target = clips[index];
    if (!target || !Number.isFinite(deltaTimeline) || Math.abs(deltaTimeline) < 0.01) return;
    const sourceLength = target.end - target.start, outputLength = clipDuration(target);
    const averageRate = sourceLength / Math.max(0.001, outputLength);
    const sourceDelta = deltaTimeline * averageRate;
    let next: ProjectClip;
    if (edge === "start") {
      const nextStart = Math.min(target.end - 0.2, Math.max(0, target.start + Math.max(0, sourceDelta)));
      const removedSource = nextStart - target.start;
      if (removedSource < 0.01) return;
      const removedOutput = removedSource / averageRate;
      const ramp = target.speedRamp?.length ? [
        { time: 0, speed: evaluateSpeedRamp(target.speedRamp, removedSource, sourceLength, target.speed), easing: "linear" as const },
        ...target.speedRamp.filter((point) => point.time > removedSource + 0.001 && point.time < sourceLength).map((point) => ({ ...point, time: point.time - removedSource })),
      ] : undefined;
      next = { ...target, start: nextStart,
        ...(ramp?.length ? { speedRamp: ramp } : {}),
        ...(target.keyframes ? { keyframes: target.keyframes.filter((frame) => frame.t >= removedOutput).map((frame) => ({ ...frame, t: frame.t - removedOutput })) } : {}),
      };
    } else {
      const nextEnd = Math.max(target.start + 0.2, Math.min(target.sourceDuration, target.end + sourceDelta));
      const addedOrRemoved = nextEnd - target.end;
      if (Math.abs(addedOrRemoved) < 0.01) return;
      const nextSourceLength = nextEnd - target.start;
      const ramp = target.speedRamp?.length ? [
        ...target.speedRamp.filter((point) => point.time < nextSourceLength - 0.001),
        { time: nextSourceLength, speed: evaluateSpeedRamp(target.speedRamp, nextSourceLength, sourceLength, target.speed), easing: "linear" as const },
      ] : undefined;
      next = { ...target, end: nextEnd, ...(ramp?.length ? { speedRamp: ramp } : {}),
        ...(target.keyframes ? { keyframes: target.keyframes.filter((frame) => frame.t <= clipDuration({ ...target, end: nextEnd }) + 0.001) } : {}),
      };
    }
    const updated = clips.map((item, i) => i === index ? next : item);
    setClips(updated);
    if (index === selected) setLocal((time) => Math.min(time, Math.max(0, clipDuration(next) - 0.02)));
  };
  // Long-press a clip and drag it along the timeline to reorder the shot sequence.
  const moveTimelineClip = (index: number, deltaTimeline: number) => {
    const moving = clips[index];
    if (!moving || !Number.isFinite(deltaTimeline) || Math.abs(deltaTimeline) < 0.05) return;
    const oldStart = clips.slice(0, index).reduce((sum, item) => sum + clipDuration(item), 0);
    const dropCenter = oldStart + clipDuration(moving) / 2 + deltaTimeline;
    const remaining = clips.filter((_, i) => i !== index);
    let cursor = 0, insertAt = 0;
    for (const item of remaining) {
      if (dropCenter > cursor + clipDuration(item) / 2) insertAt++;
      cursor += clipDuration(item);
    }
    if (insertAt === index) return;
    const reordered = [...remaining.slice(0, insertAt), moving, ...remaining.slice(insertAt)];
    setClips(reordered);
    setSelected(insertAt);
    setLocal(0);
  };
  const addStudioTts = async () => {
    if (!p || !p.studio || !engine.holds(p.id)) return tell(words("Voice tools need a Reel made by Shubix Studio."), "info");
    if (!voiceDraft.trim() || !ttsVoice) return tell(words("Enter the words and choose a voice first."), "info");
    try {
      await engine.tool("seek", { time: now });
      await engine.tool("ttsAdd", { text: voiceDraft.trim(), voice: ttsVoice });
      setVoiceDraft(""); tell(words("Voice track added at the playhead"), "success");
    } catch (e) { tell(errorMessage(e), "danger"); }
  };
  // the caption lines as the player and the export draw them (settings.caps), read again after any caption change
  const syncCaps = async () => { const caps = await engine.caps(); setP((o) => o ? { ...o, settings: { ...o.settings, caps } } : o); };
  const setStudioCaptions = async (enabled: boolean, language = captionSettings.language, translation = captionSettings.translation) => {
    if (!p || !p.studio || !engine.holds(p.id)) return tell(words("Caption tools need a Reel made by Shubix Studio."), "info");
    try {
      const result = await engine.tool("captions", { enabled, language, translation });
      setCaptionSettings((old) => ({ ...old, enabled, language, translation, ...(result && typeof result === "object" && "language" in result ? { language: String(result.language ?? language), translation: String(result.translation ?? translation) } : {}) }));
      await syncCaps();
      tell(words(enabled ? "Captions updated" : "Captions turned off"), "success");
    } catch (e) { tell(errorMessage(e), "danger"); }
  };
  const refreshStudioLayers = async () => {
    const result = await engine.tool("layerList");
    const list = Array.isArray(result) ? result as typeof studioLayers : [];
    setStudioLayers(list);
    void engine.tool("finishState").then((f) => setFin(f as { bars: boolean; tint: boolean; bw: boolean })).catch(() => {});
    return list;
  };
  const addStudioLayer = async () => {
    if (!p || !p.studio || !engine.holds(p.id)) return tell(words("Overlay layers need a Reel made by Shubix Studio."), "info");
    const assets = await pickInOrder({ kind: "both", limit: 8 });
    if (!assets?.length) return;
    try {
      const files = await keepPickedAssets(`${p.id}-layer-${Date.now()}`, assets);
      for (const file of files) await engine.addLayer(file.uri, file.name);
      const list = await refreshStudioLayers(), index = Math.max(0, list.length - 1);
      setStudioLayerIndex(index); await engine.tool("layerSelect", { index });
      tell(words("Overlay layer added"), "success");
    } catch (e) { tell(errorMessage(e), "danger"); }
  };
  // an AI picture (B-roll): a few words → the server makes the picture (/api/studio/broll, credits), kept on the phone and
  // put on the whole frame at the playhead, as the website's "AI picture"
  const [picDraft, setPicDraft] = useState(""), [picBusy, setPicBusy] = useState(false);
  const addAiPicture = async () => {
    if (!p || !p.studio || !engine.holds(p.id)) return tell(words("Overlay layers need a Reel made by Shubix Studio."), "info");
    const prompt = picDraft.trim();
    if (prompt.length < 3) return tell(words("Describe the picture in a few words."), "info");
    setPicBusy(true);
    try {
      const made = await mobileApi.aiPicture(prompt), uri = `${FileSystem.documentDirectory}ai-picture-${Date.now()}.jpg`;
      await FileSystem.writeAsStringAsync(uri, made.image.split(",")[1] ?? "", { encoding: FileSystem.EncodingType.Base64 });
      await engine.addLayer(uri, "AI picture.jpg");
      const list = await refreshStudioLayers(), index = Math.max(0, list.length - 1);
      setStudioLayerIndex(index); await engine.tool("layerSelect", { index });
      for (const [key, value] of [["x", 0.5], ["y", 0.5], ["s", 1], ["fin", 0.25], ["fout", 0.25]] as const) await engine.tool("layerSet", { key, value });
      setPicDraft(""); tell(words("AI picture added"), "success");
    } catch (e) { tell(errorMessage(e), "danger"); }
    setPicBusy(false);
  };
  // a Talking Reel's pictures for what is said (the website's "Pictures for what you say"): free stock photos first, an
  // AI picture only when none fits, each in the moment its word is said (lib/brollAuto.ts)
  const [autoPicBusy, setAutoPicBusy] = useState(false);
  const autoPictures = async () => {
    if (!p || !p.studio || !engine.holds(p.id)) return tell(words("Overlay layers need a Reel made by Shubix Studio."), "info");
    setAutoPicBusy(true);
    try {
      const info = await engine.tool("talkWords") as { talk: boolean; aspect: string; len: number; words: Word[] };
      if (!info.talk) throw new Error(words("Pictures for what you say are for Talking Reels."));
      if (!info.words.length) throw new Error(words("Turn on captions first, then the pictures."));
      const segs = sentences(info.words).filter((s) => s.end - s.start >= 1);
      if (segs.length < 2) throw new Error(words("This talk is too short for pictures."));
      const plan = await mobileApi.brollPlan(segs.slice(0, 80).map((s) => ({ i: s.i, text: s.text.slice(0, 200) })), picturesFor(info.len || segs[segs.length - 1].end));
      const used: string[] = []; let done = 0, free = 0;
      for (const pick of plan.picks) {
        const s = segs.find((x) => x.i === pick.i); if (!s) continue;
        let image = "", credit = "";
        if (pick.search) { try { const st = await mobileApi.brollStock(pick.search, info.aspect, used); image = st.image; credit = st.credit; used.push(st.id); free++; } catch { /* an AI picture instead */ } }
        if (!image) image = (await mobileApi.aiPicture(pick.prompt, info.aspect)).image;
        const uri = `${FileSystem.documentDirectory}broll-${Date.now()}-${done}.jpg`;
        await FileSystem.writeAsStringAsync(uri, image.split(",")[1] ?? "", { encoding: FileSystem.EncodingType.Base64 });
        const at = wordAt(pick.word, s, info.words);
        const r = await engine.tool("brollPlace", { path: uri.replace(/^file:\/\//, ""), name: "B-roll.jpg", t0: at, t1: shownUntil(at, s, info.len || s.end + 3), credit }) as { ok: boolean };
        if (r.ok) done++;
      }
      await refreshStudioLayers();
      if (!done) throw new Error(words("The pictures could not be made. Please try again."));
      tell(`${done} ${words(done > 1 ? "pictures added over what you say" : "picture added over what you say")}${free ? ` (${free} ${words("free")})` : ""}`, "success");
    } catch (e) { tell(errorMessage(e), "danger"); }
    setAutoPicBusy(false);
  };
  // "Pictures for what you say" chosen before the Reel was made (the Talking Reel's settings): added by themselves, once
  const brollAsked = useRef(made === "1" && broll === "1");
  useEffect(() => {
    if (!brollAsked.current || !p || !p.studio || !engine.holds(p.id)) return;
    brollAsked.current = false; void autoPictures();
  }, [p]); // eslint-disable-line react-hooks/exhaustive-deps
  // My brand (the @handle and logo on every Reel: a logo in the corner, an end card) and the finish toggles
  const [myBrand, setMyBrand] = useState<MyBrand>({ handle: "", logoPath: null, mark: true, end: true });
  const [fin, setFin] = useState<{ bars: boolean; tint: boolean; bw: boolean }>({ bars: false, tint: false, bw: false });
  useEffect(() => { void brandGet().then((b) => { if (b) setMyBrand(b); }); }, []);
  const keepBrand = async (b: MyBrand) => {
    setMyBrand(b);
    try { await brandSave(b); await refreshStudioLayers(); } catch (e) { tell(errorMessage(e), "danger"); }
  };
  const pickLogo = async () => {
    const assets = await pickInOrder({ kind: "image", limit: 1 });
    if (!assets?.length) return;
    try { const [file] = await keepPickedAssets(`brand-logo-${Date.now()}`, assets.slice(0, 1)); await keepBrand({ ...myBrand, logoPath: decodeURIComponent(file.uri.replace(/^file:\/\//, "")), logoW: assets[0].width || 512, logoH: assets[0].height || 512 }); tell(words("Logo kept for your Reels"), "success"); }
    catch (e) { tell(errorMessage(e), "danger"); }
  };
  const setFinish = async (what: "bars" | "tint" | "bw") => {
    if (!p || !p.studio || !engine.holds(p.id)) return tell(words("This needs a Reel made by Shubix Studio."), "info");
    try { const r = await engine.tool("finish", { what, on: !fin[what] }) as { on?: typeof fin }; if (r.on) setFin(r.on); await refreshStudioLayers(); } catch (e) { tell(errorMessage(e), "danger"); }
  };
  // Pop out: the subject of the best shot cut out, growing over the shot before it (the brain's subjectPop)
  const [popBusy, setPopBusy] = useState(false);
  const popOut = async () => {
    if (!p || !p.studio || !engine.holds(p.id)) return tell(words("Layer editing needs a Reel made by Shubix Studio."), "info");
    setPopBusy(true);
    try {
      const r = await engine.tool("subjectPop") as { ok?: boolean };
      const list = await refreshStudioLayers();
      if (r?.ok) { setStudioLayerIndex(Math.max(0, list.length - 1)); tell(words("The subject pops out before its shot"), "success"); }
    } catch (e) { tell(errorMessage(e), "danger"); }
    setPopBusy(false);
  };
  const studioLayerAction = async (op: string, args: Record<string, unknown> = {}) => {
    if (!p || !p.studio || !engine.holds(p.id)) return tell(words("Layer editing needs a Reel made by Shubix Studio."), "info");
    try {
      if (op !== "layerList" && op !== "layerAdd") await engine.tool("layerSelect", { index: studioLayerIndex });
      const result = await engine.tool(op, args);
      if (op === "layerList") setStudioLayers(Array.isArray(result) ? result as typeof studioLayers : []);
      else { await refreshStudioLayers(); if (op === "layerDelete") setStudioLayerIndex((i) => Math.max(0, i - 1)); }
    } catch (e) { tell(errorMessage(e), "danger"); }
  };
  const studioKeyframeAction = async (op: "kfEase" | "kfRemove" | "kfClear" | "kfStep", args: Record<string, unknown> = {}) => {
    if (!p || !p.studio || !engine.holds(p.id)) return tell(words("Keyframe controls need a Reel made by Shubix Studio."), "info");
    try {
      await engine.tool("kfSeek", { time: now });
      const result = await engine.tool(op, args);
      if (Array.isArray(result.keyframes)) patch({ keyframes: result.keyframes as ProjectClip["keyframes"] });
      else if (op === "kfClear") patch({ keyframes: undefined });
      if (op === "kfStep" && typeof result.time === "number") seek(result.time);
      if (op !== "kfStep") tell(words("Keyframe updated"), "success");
    } catch (e) { tell(errorMessage(e), "danger"); }
  };

  async function addClips(replace = false) {
    const assets = await pickInOrder({ kind: "both", limit: replace ? 1 : 30 }); // in the order tapped
    if (!assets?.length || !p) return;
    // a Reel made by Shubix AI: other clips are a new Reel, made (and charged) only when Make Reel is pressed in Create; no
    // popup here, and this Reel stays as it is in My Reels
    if (p.studio && (await engine.aiOn().catch(() => false))) {
      const own = [...new Map(clips.map((c) => [c.uri, c])).values()].map((c) => ({ uri: c.uri, type: c.kind === "image" ? "image" : "video", duration: c.sourceDuration * 1000, fileName: c.name, width: 0, height: 0 }) as ImagePickerAsset);
      const picked = replace && clip ? own.map((a) => (a.uri === clip.uri ? assets[0] : a)) : [...own, ...assets];
      setNewReelSeed({ media: picked.slice(0, 30), song: p.audioUri ? { uri: p.audioUri, name: p.audioName ?? "Song", duration: p.music?.duration ?? 0 } : null, start: p.settings?.start ?? 0, length: p.settings?.length ?? 0 });
      router.push(`/create/${p.kind ?? "music"}`);
      return;
    }
    try {
      const got = await keepPickedAssets(`${p.id}-${Date.now()}`, assets);
      setClips(replace && clip ? clips.map((c, i) => (i === selected ? { ...got[0], id: c.id } : c)) : [...clips, ...got]);
    } catch (e) { tell(errorMessage(e), "danger"); }
  }
  // the Reel as it was before an Ask Shubix change or another mix: Earlier versions in Ask Shubix (the last 5, kept with
  // the Reel, so they are there when it is opened again)
  const versions = p?.versions ?? [];
  const keepVersion = (label: string) => setP((old) => old ? { ...old, versions: [...(old.versions ?? []), { at: Date.now(), label: label.slice(0, 80), clips: old.clips, overlays: old.overlays, ...(old.studio ? { studio: true } : {}) }].slice(-5) } : old);
  async function mixVideo() {
    if (!p || clips.length < 2 || mixing) return;
    keepVersion(words("Before another mix"));
    if (p.studio && !engine.holds(p.id)) {
      return tell(words("Reopen this Reel from Fast Studio to create another mix without losing its advanced effects."));
    }
    setMixing(true); setPlaying(false);
    try {
      if (engine.holds(p.id)) {
        const result = await engine.remix();
        if (!result.ok) throw new Error("Studio could not create another mix. Please try again.");
        change({ clips: result.clips });
        if (result.overlays) setP((old) => old ? { ...old, overlays: result.overlays!, studio: old.studio } : old);
      } else {
        // A saved draft may be reopened after the hidden Studio session has ended.
        // Still offer an on-device alternate cut instead of hiding or disabling Mix Video.
        const reordered = clips.length > 2 ? [...clips.slice(1), clips[0]] : [...clips].reverse();
        const effectChoices = ["punch-soft", "pan-soft", "drift", "bounce", "tilt"];
        setClips(reordered.map((item, index) => ({
          ...item,
          transition: index === 0 ? "fadein" : index % 2 ? "dissolve" : "slideleft",
          effect: effectChoices[index % effectChoices.length],
        })));
      }
      setSelected(0); setLocal(0);
      tell(words("A new video mix is ready. No AI credits used."), "success");
    } catch (error) {
      tell(errorMessage(error), "danger");
    } finally {
      setMixing(false);
    }
  }

  // a Shubix song (Add music → Shubix songs): downloaded once, then the Reel's song, as one picked from the phone
  const [shotPicks, setShotPicks] = useState<Record<string, string>>({});
  const [library, setLibrary] = useState<{ id: string; name: string; artist: string }[] | null>(null), [soundTab, setSoundTab] = useState("fx"), [photoTab, setPhotoTab] = useState("size");
  // a new song (boards Phone-7 / Desk-11): the cuts move onto its beats, or the shots keep their lengths
  const recutAsk = async () => !clips.length || (await askAction({ title: words("Cut your shots on the new beats?"), body: words("Shubix can move every cut onto the beats of the new song. Your text, photos and sounds stay."), ok: words("Cut on the new beats"), cancel: words("Keep my cuts") })) === 0;
  async function pickLibrarySong(id: string, name: string) {
    if (!p) return;
    try { tell(words("Getting the song…"), "info"); const got = await fetchWithToken(mobileApi.absoluteAsset(`/api/songs/${id}/file`), `song-${id}.mp3`);
      const uri = await keepPickedFile(p.id, got, `${name}.mp3`); if (p.studio && engine.holds(p.id)) await engine.song(uri, name, !(await recutAsk())); change({ audioUri: uri, audioName: name }); setTool(null); }
    catch (e) { tell(errorMessage(e), "danger"); }
  }
  async function chooseSong() {
    if (!p) return;
    try { const s = await pickSong(); if (s) { const uri = await keepPickedFile(p.id, s.uri, `${s.name}.m4a`); if (p.studio && engine.holds(p.id)) await engine.song(uri, s.name, !(await recutAsk())); change({ audioUri: uri, audioName: s.name }); } } catch (e) { tell(errorMessage(e), "danger"); }
  }
  async function removeShot() {
    if (clips.length === 1) return tell(words("A Reel needs at least one shot."), "info");
    if (await confirmAction({ title: words("Delete this shot?"), ok: words("Delete"), danger: true })) setClips(clips.filter((_, i) => i !== selected));
  }
  // the text being edited (the Text panel): its settings change as on the website's text editor
  const [txSel, setTxSel] = useState(""), txt = p?.overlays.find((o) => o.id === txSel);
  const setTx = (patch: Partial<Overlay>) => p && txt && change({ overlays: p.overlays.map((o) => (o.id === txt.id ? { ...o, ...patch, ...("text" in patch ? { ph: undefined } : {}) } : o)) });
  const addText = (text: string, extra: Partial<Overlay> = {}) => {
    if (!text.trim() || !p) return;
    if (now >= total - 0.05) return tell(words("Move the playhead before the end of the Reel to add text."), "info");
    const start = Math.max(0, now), end = Math.min(total, start + 3);
    if (end - start < 0.1) return tell(words("There is not enough time left in this Reel for a text overlay."), "info");
    change({ overlays: [...p.overlays, { id: `t-${Date.now()}`, text: text.trim(), start, end, color: "#FFFFFF", size: 36, ...extra } as Overlay] });
    setDraft("");
  };

  /** a tool from the row, or a clip tool: what it changes straight away, else its sheet */
  /** a choice in a tool as the website makes it: in the studio when it holds this Reel (`box`/`attr`: its button, or
   * its input `box`), else on the phone (`here`: what the phone does with it) */
  async function choose(key: keyof NonNullable<ReelProject["settings"]>, value: string | boolean, box: string, attr?: string, here?: () => Partial<ReelProject>) {
    if (!p) return;
    const settings = { ...p.settings, [key]: value }, was = p.settings?.[key];
    if (toolStart.current && p.studio && (typeof was === "string" || typeof was === "boolean") && was !== value && !toolStart.current.sets.some((x) => x.box === box && x.attr === attr)) toolStart.current.sets.push({ box, value: was, attr });
    try {
      const next = p.studio ? await engine.set(p, box, value, attr) : null;
      if (next) return change({ clips: next, settings });
    } catch (e) { return tell(errorMessage(e), "danger"); }
    change({ ...here?.(), settings, studio: false });
  }
  const Seg = ({ k, items, box, attr, here }: { k: "mode" | "look" | "tstyle" | "csnd" | "bg"; items: string[][]; box: string; attr: string; here?: (v: string) => Partial<ReelProject> }) =>
    <Segmented small value={String(p?.settings?.[k] ?? items[0][0])} onChange={(v) => void choose(k, v, box, attr, here && (() => here(v)))} options={items.map(([value, label]) => ({ value, label: words(label) }))} />;
  // the shot tools' choices, kept per shot while the editor is open (the gold one); a line of help; Apply to all shots
  const pk = (t: string) => shotPicks[`${t}:${selected}`], setPk = (t: string, v: string) => setShotPicks((o) => ({ ...o, [`${t}:${selected}`]: v }));
  const Hint = ({ children }: { children: string }) => <Text className="text-[12px] leading-[17px] text-muted">{words(children)}</Text>;
  const AllShots = ({ onPress }: { onPress: () => void }) => <Pressable onPress={onPress} accessibilityRole="button" className="self-center py-1"><Text className="text-[12.5px] font-bold text-muted">{words("Apply to all shots")}</Text></Pressable>;
  const Label = ({ children }: { children: string }) => <Text className="text-[11px] font-bold uppercase tracking-[1px] text-muted">{words(children)}</Text>;
  const touch = p?.settings?.touch ?? true;

  // Cover (as VN): the picture of the shot under the playhead, at that moment, saved to the phone's gallery
  async function saveCover() {
    let cursor = 0, c = clips[clips.length - 1], into = 0;
    for (const x of clips) { const d = clipDuration(x); if (now < cursor + d) { c = x; into = now - cursor; break; } cursor += d; }
    if (!c) return;
    try {
      const d = clipDuration(c) || 1, part = Math.max(0, Math.min(1, into / d)), at = c.reverse ? c.end - part * (c.end - c.start) : c.start + part * (c.end - c.start);
      const uri = c.kind === "image" ? c.uri : (await getThumbnailAsync(c.uri, { time: Math.round(at * 1000), quality: 0.95 })).uri;
      if (!(await MediaLibrary.requestPermissionsAsync(true)).granted) return tell(words("Allow Shubix to save to your photos, then try again."), "danger");
      await MediaLibrary.createAssetAsync(uri); tell(words("Cover saved to your phone"), "success");
    } catch { tell(words("The cover could not be saved. Try another moment."), "danger"); }
  }
  function use(key: string, name: string) {
    if (chatBusy) return tell(words("Shubix is changing your Reel. You can edit again when it's done."), "info");
    // the editor is open and free: every tool for everyone (plans limit export only: 4K, 60 fps, the watermark)
    if (LATER.has(key)) return tell(words("{tool} comes with the phone's video engine, in the Play Store app.", { tool: words(name) }), "info");
    if (!clip) return;
    const s = clip.end - clip.start;
    switch (key) {
      // as VN: exactly at the playhead (its moment of the clip's footage), as many times as wanted; the playhead stays there
      case "split": { const out = clipDuration(clip), at = clip.start + (out > 0 ? local / out : 0.5) * (clip.end - clip.start);
        const r = splitClip(clip, `${clip.id}-${Date.now()}`, at); if (!r) return tell(words("Move the playhead inside the shot to split it there."), "info");
        setClips(clips.flatMap((c, i) => (i === selected ? r : [c]))); setLocal(0); setSelected(selected + 1); return; }
      case "dup": setClips([...clips.slice(0, selected + 1), { ...clip, id: `${clip.id}-${Date.now()}` }, ...clips.slice(selected + 1)]); return go(selected + 1);
      case "freeze": return patch({ speed: 0.25 });
      case "other": case "slip": {
        const slipped = slipClip({
          id: clip.id, start: 0, duration: s, sourceStart: clip.start, sourceEnd: clip.end,
        }, 1, clip.sourceDuration);
        const nextStart = slipped.sourceStart ?? clip.start;
        if (Math.abs(nextStart - clip.start) < 0.001) return tell(words("This clip has no other moment."), "info");
        return patch({ start: nextStart, end: slipped.sourceEnd ?? nextStart + s });
      }
      case "rev": return patch({ reverse: !clip.reverse });
      case "rot": return patch({ rotation: (clip.rotation + 90) % 360 });
      case "fh": return patch({ mirror: !clip.mirror });
      case "fv": return patch({ flip: !clip.flip });
      case "fit": return patch({ fit: clip.fit === "cover" ? "contain" : "cover" });
      case "reset": return patch({ speed: 1, reverse: false, muted: false, volume: 1, filter: "Original", transition: "Cut", rotation: 0, mirror: false, flip: false, fit: "cover", start: 0, end: clip.sourceDuration });
      case "delete": void removeShot(); return;
    }
    setTool({ key, name });
  }

  function sheet() {
    if (!tool || !p) return null;
    switch (tool.key) {
      case "media": return <View className="gap-2"><Button full icon="plus" title={words("Add clips")} onPress={() => void addClips()} /><Button full variant="secondary" icon="refresh" title={words("Replace this shot")} onPress={() => void addClips(true)} /><Button full variant="danger" icon="trash" title={words("Delete this shot")} onPress={() => void removeShot()} /></View>;
      case "stickers": return (
        <View className="gap-3">
          {/* Shubix's own stickers (the same shapes as the website and the export), then emoji and signs */}
          <View className="flex-row flex-wrap gap-2">{Object.entries(SHAPES).map(([k, s]) => (
            <Pressable key={k} onPress={() => addText(s.name, { emoji: true, stk: k, color: s.color })} accessibilityLabel={words(s.name)} className="h-12 w-12 items-center justify-center rounded-xl border border-border bg-surface-2 active:opacity-80">
              <Svg viewBox="-6 -6 112 112" width={30} height={30}><Path d={s.d} fill={s.color} fillRule="evenodd" stroke={s.color === "#FFFFFF" ? "#111" : "#fff"} strokeWidth={8} /></Svg>
            </Pressable>))}</View>
          <Choices items={STICKERS} onPick={(t) => addText(t)} />
        </View>);
      // board 32: a photo on top, tapped: Size · Opacity · Animation · Mask, Delete (the studio's own layer)
      case "photo": { const layer = studioLayers.find((x) => x.index === studioLayerIndex); if (!layer) return <Text className="text-[12.5px] text-muted">{words("Tap a photo on the timeline.")}</Text>;
        return <View className="gap-3">
          <Tabs items={[["size", "Size"], ["op", "Opacity"], ["anim", "Animation"], ["mask", "Mask"]]} on={photoTab} onPick={setPhotoTab} />
          {photoTab === "size" && <Slider key={`s${layer.index}`} label={words("Size")} value={layer.scale} min={0.05} max={1.5} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onDone={(v) => void studioLayerAction("layerSet", { key: "s", value: v })} />}
          {photoTab === "op" && <Slider key={`o${layer.index}`} label={words("Opacity")} value={layer.opacity} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onDone={(v) => void studioLayerAction("layerSet", { key: "op", value: v })} />}
          {photoTab === "anim" && <Tiles cols={4} items={[["none", "None"], ["in", "Fade in"], ["out", "Fade out"], ["both", "Both"]].map(([k, n]) => ({ k, label: n }))} onPick={(k) => void (async () => {
            await studioLayerAction("layerSet", { key: "fin", value: k === "in" || k === "both" ? 0.5 : 0 }); await studioLayerAction("layerSet", { key: "fout", value: k === "out" || k === "both" ? 0.5 : 0 }); })()} />}
          {photoTab === "mask" && <Tiles items={[["none", "None"], ["circle", "Circle"], ["rect", "Rectangle"], ["heart", "Heart"], ["star", "Star"], ["diamond", "Diamond"], ["hexagon", "Hexagon"], ["triangle", "Triangle"]].map(([k, n]) => ({ k, label: n, none: k === "none" }))}
            on={layer.mask || "none"} onPick={(mask) => void studioLayerAction("layerSet", { key: "mask", value: mask })} />}
          <View className="flex-row gap-2">
            <Button className="flex-1" variant="secondary" title={words("More")} onPress={() => { setTool({ key: "layers", name: "Layers" }); }} />
            <Button className="flex-1" variant="danger" title={words("Delete")} onPress={() => { void studioLayerAction("layerDelete"); setTool(null); }} />
          </View>
        </View>; }
      // board 27: + on the Music track
      case "addmusic": return (
        <View className="gap-2">
          {([["Your songs", "A song from your phone", () => void chooseSong()],
            ["Shubix songs", "Free to use songs picked for Reels", () => { if (!library) void mobileApi.librarySongs().then((r) => setLibrary(r.songs)).catch((e) => tell(errorMessage(e), "danger")); else setLibrary(null); }],
            ["From a video", "Use the sound of one of your videos", () => use("extract", "Extract audio")]] as [string, string, () => void][]).map(([t, sub, go]) => (
            <Pressable key={t} onPress={go} accessibilityRole="button" className="flex-row items-center gap-3 rounded-[14px] border border-border bg-surface-2 p-3.5">
              <View className="flex-1 gap-0.5"><Text className="text-[14px] font-bold text-foreground">{words(t)}</Text><Text className="text-[12px] text-muted">{words(sub)}</Text></View>
              <Text className="text-[18px] text-muted">›</Text>
            </Pressable>))}
          {library?.map((x) => (
            <Pressable key={x.id} onPress={() => void pickLibrarySong(x.id, x.name)} className="flex-row items-center gap-3 rounded-[12px] px-3 py-2.5 active:bg-accent/10">
              <Text className="text-[16px] text-accent">♪</Text>
              <View className="flex-1"><Text numberOfLines={1} className="text-[13.5px] font-bold text-foreground">{x.name}</Text><Text numberOfLines={1} className="text-[11.5px] text-muted">{x.artist}</Text></View>
              <Text className="text-[12.5px] font-bold text-accent">{words("Use")}</Text>
            </Pressable>))}
          <Text className="text-[11.5px] leading-[16px] text-muted">{words("A new song: Shubix finds its beats and can cut your shots on them again.")}</Text>
        </View>
      );
      // board 28: + on the Sounds track: effects, record, AI voice
      case "addsound": return (
        <View className="gap-3">
          <Tabs items={[["fx", "Effects"], ["rec", "Record"], ["ai", "AI voice"]]} on={soundTab} onPick={(k) => { if (k === "fx") setSoundTab(k); else use("voice", "Voice"); }} />
          {SOUNDS.map(([kind, n]) => (
            <View key={kind} className="flex-row items-center gap-3 rounded-[12px] border border-border bg-surface-2 px-3 py-2.5">
              <Text className="flex-1 text-[13.5px] font-bold text-foreground">{words(n)}</Text>
              <Pressable onPress={() => void (async () => {
                if (!p.studio || !engine.holds(p.id)) return tell(words("This tool needs a Reel made by Shubix Studio."), "info");
                try { await engine.edit(p); const r = await engine.tool("sfx", { kind, time: now }) as { ok?: boolean }; tell(words(r?.ok ? "Sound added" : "This sound is not available"), r?.ok ? "success" : "info"); }
                catch (e) { tell(errorMessage(e), "danger"); }
              })()} className="rounded-[10px] border border-accent/60 px-3 py-1.5"><Text className="text-[12.5px] font-bold text-accent">{words("Add")}</Text></Pressable>
            </View>))}
          <Text className="text-[11.5px] text-muted">{words("It is added at the playhead. Record and AI voice are in the Voice tools.")}</Text>
        </View>
      );
      case "look": return (
        <View className="gap-3">
          {/* board 24: the Reel's looks as tiles on the shot's picture (the chosen one gold), the shot's own filter, touch-ups */}
          <Tiles items={LOOKS.map(([k, n]) => ({ k, label: n, img: shotPic }))} on={p.settings?.look ?? "vivid"}
            onPick={(v) => void choose("look", v, "look", "data-l", () => ({ clips: clips.map((c) => ({ ...c, filter: LOOKS.find((l) => l[0] === v)![2] })) }))} />
          <Label>Filter on this shot</Label>
          <Choices items={FILTERS} on={clip?.filter} onPick={(filter) => patch({ filter })} />
          <SwitchRow title="Shubix touch-ups" sub="Fit wide clips, fix dark shots, keep voices" on={touch} onToggle={() => void choose("touch", !touch, "aitouch")} />
        </View>
      );
      // boards BS-Phone 11: how Shubix cuts, then Match a Reel's style (its own flow: a new Reel from a Reel you like)
      case "style": return <View className="gap-2.5"><Eyebrow>How Shubix cuts</Eyebrow>
        <Seg k="mode" items={MODES.map(([k, n]) => [k, k === "auto" ? "Shubix AI" : n])} box="mode" attr="data-m" here={(v) => ({ clips: clips.map((c) => ({ ...c, speed: v === "fast" ? 1.25 : v === "smooth" ? 0.8 : 1 })) })} />
        <Text className="text-[12px] leading-[17px] text-muted">{words(MODE_HELP[p.settings?.mode ?? "auto"])}</Text>
        <Card title="✦ Match a Reel's style" sub="A new Reel that copies the cuts, moves and texts of a Reel you like" onPress={() => router.push("/create/copy")} />
      </View>;
      // every shot in one list (boards BS-Phone 11): its time, transition and effect, its speed; the picked one gold
      case "shots": { let at = 0; const f = (t: number) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, "0")}`; return <View className="gap-2">
        <Text className="text-[12px] leading-[17px] text-muted">{words("Every shot of the Reel, on the beat. Tap one to change it.")}</Text>
        {clips.map((c, i) => { const a0 = at, d = clipDuration(c); at += d; const on = i === selected; return (
          <Pressable key={c.id} onPress={() => go(i)} accessibilityRole="button" accessibilityState={{ selected: on }}
            className={`flex-row items-center gap-2.5 rounded-[13px] p-2 ${on ? "border-[1.5px] border-accent bg-accent/10" : "bg-surface-2"}`}>
            <View className="h-10 w-10 items-center justify-center rounded-[10px] bg-surface"><Text className="text-[12px] font-extrabold text-foreground">{i + 1}</Text></View>
            <View className="flex-1"><Text className="text-[13px] font-bold text-foreground">{words("Shot")} {i + 1} · {f(a0)}–{f(a0 + d)}</Text>
              <Text numberOfLines={1} className="text-[11px] text-muted">{[c.transition ?? "Cut", c.effect && c.effect !== "None" ? c.effect : "", c.filter && c.filter !== "Original" ? c.filter : ""].filter(Boolean).map((x) => words(x)).join(" · ")}</Text></View>
            <Text className="text-[11px] text-muted">{+(c.speed ?? 1).toFixed(2)}×</Text>
          </Pressable>); })}
        <GoldButton title="+ Add a shot" onPress={() => void addClips()} />
      </View>; }
      case "music": return (
        <View className="gap-2">
          <Text className="text-[13px] text-foreground">{p.audioName ?? words("No song yet")}</Text>
          <Button full icon="music" title={words(p.audioUri ? "Change the song or its part" : "Add your song")} onPress={() => void chooseSong()} />
          <Button full variant="secondary" icon="plus" title={words("Add or change clips")} onPress={() => void addClips()} />
          <View className="gap-2 rounded-xl border border-border bg-surface-2 p-3">
            <Label>Music track volume</Label>
            <Choices items={["0%", "25%", "50%", "75%", "100%"]} on={`${Math.round((p.settings?.musicVolume ?? 1) * 100)}%`} onPick={(v) => void setMusicMix({ musicVolume: Number(v.replace("%", "")) / 100 })} />
            <Text className="text-[11px] text-muted">{words("Music volume is applied to both playback and MP4 export.")}</Text>
            <Label>Music fade in</Label>
            <Choices items={["Off", "0.5s", "1s", "2s", "3s"]} on={String(p.settings?.musicFadeIn ?? 0) === "0" ? "Off" : String(p.settings?.musicFadeIn) + "s"} onPick={(v) => void setMusicMix({ musicFadeIn: v === "Off" ? 0 : Number(v.replace("s", "")) })} />
            <Label>Music fade out</Label>
            <Choices items={["Off", "0.5s", "1s", "2s", "3s"]} on={String(p.settings?.musicFadeOut ?? (p.studio ? 0.8 : 0)) === "0" ? "Off" : String(p.settings?.musicFadeOut ?? (p.studio ? 0.8 : 0)) + "s"} onPick={(v) => void setMusicMix({ musicFadeOut: v === "Off" ? 0 : Number(v.replace("s", "")) })} />
            {!p.studio && <>
              <Label>Auto duck music under clip audio</Label>
              <Choices items={["Off", "Light", "Strong"]} on={!p.settings?.musicDucking ? "Off" : (p.settings?.musicDuckLevel ?? 0.35) >= 0.5 ? "Light" : "Strong"} onPick={(v) => void setMusicMix({ musicDucking: v !== "Off", musicDuckLevel: v === "Light" ? 0.6 : 0.28 })} />
              <Text className="text-[11px] text-muted">{words("Lowers the song while original clip audio is audible, then smoothly restores it.")}</Text>
            </>}
          </View>
          <View className="mt-1 gap-1.5 rounded-xl border border-border bg-surface-2 p-3">
            <Text className="text-[13px] font-semibold text-foreground">{words("Your clips have their own sound")}</Text>
            <Text className="text-[12px] leading-[17px] text-muted">{words("Wind, traffic, people talking… Choose what the Reel keeps under the song.")}</Text>
            <Seg k="csnd" items={CSNDS} box="csnd" attr="data-c" here={(v) => ({ clips: clips.map((c) => ({ ...c, muted: v === "mute" })) })} />
          </View>
          {p.studio && <View className="gap-2 rounded-xl border border-border bg-surface-2 p-3">
            <Label>Sound effects (at the playhead)</Label>
            <Choices items={SOUNDS.map((s) => s[1])} onPick={(v) => void (async () => {
              if (!engine.holds(p.id)) return tell(words("This tool needs a Reel made by Shubix Studio."), "info");
              const kind = SOUNDS.find((s) => s[1] === v)![0];
              try { await engine.edit(p); const r = await engine.tool("sfx", { kind, time: now }) as { ok?: boolean }; tell(words(r?.ok ? "Sound added" : "This sound is not available"), r?.ok ? "success" : "info"); }
              catch (e) { tell(errorMessage(e), "danger"); }
            })()} />
          </View>}
          {p.studio && <View className="gap-2 rounded-xl border border-border bg-surface-2 p-3">
            <Label>Your beat markers (a cut can land on each)</Label>
            <Choices items={["Add marker here", "Remove marker here", "Remove all markers"]} onPick={(v) => void (async () => {
              if (!engine.holds(p.id)) return tell(words("This tool needs a Reel made by Shubix Studio."), "info");
              try { const next = await engine.mark(p, v.startsWith("Add") ? "add" : v.startsWith("Remove marker") ? "del" : "clear", now);
                if (next) { setP((old) => old ? { ...old, clips: next } : old); tell(words("Done: the cuts follow your markers"), "success"); } else tell(words("Nothing changed"), "info"); }
              catch (e) { tell(errorMessage(e), "danger"); }
            })()} />
            <Label>Voice effect (on your recorded voiceover)</Label>
            <Choices items={VFX.map((x) => x[1])} onPick={(v) => void (async () => {
              if (!engine.holds(p.id)) return tell(words("This tool needs a Reel made by Shubix Studio."), "info");
              try { await engine.set(p, "vfx", VFX.find((x) => x[1] === v)![0], "data-f"); tell(words("Voice effect applied"), "success"); } catch (e) { tell(errorMessage(e), "danger"); }
            })()} />
          </View>}
          {p.audioUri && <Button full variant="danger" icon="trash" title={words("Remove music")} onPress={() => change({ audioUri: undefined, audioName: undefined })} />}
          {clip && <>
            <Label>Selected shot audio volume</Label>
            <Choices items={["0%", "25%", "50%", "75%", "100%", "125%", "150%", "200%"]} on={`${Math.round((clip.volume ?? 1) * 100)}%`} onPick={(v) => patch({ volume: Number(v.replace("%", "")) / 100, muted: v === "0%" })} />
            <Button full variant="secondary" title={words(clip.muted ? "Turn the clip's sound on" : "Mute the clip's sound")} onPress={() => patch({ muted: !clip.muted })} />
            {p.studio && <Button full variant="secondary" title={words("Enhance this shot's voice")} onPress={() => void studioPatch({ enh: true })} />}
          </>}
        </View>
      );
      case "text": return (
        <View className="gap-3">
          {/* board 25: the text's field, then Style · Font · Colour · Animation, its tiles; nothing chosen: add one */}
          {txt ? <>
            {!(txt as { emoji?: boolean }).emoji && <TextInput key={txt.id} defaultValue={(txt as { ph?: boolean }).ph ? "" : txt.text} onChangeText={(v) => setTx({ text: v.slice(0, 300) })} placeholder={words("Write your text")} placeholderTextColor={look.muted} maxLength={300}
              className="h-12 rounded-[12px] border border-accent/60 bg-surface-2 px-3 text-[15px] font-bold text-foreground" />}
            <Tabs items={(txt as { emoji?: boolean }).emoji ? [["anim", "Animation"]] : [["style", "Style"], ["font", "Font"], ["colour", "Colour"], ["anim", "Animation"]]} on={(txt as { emoji?: boolean }).emoji ? "anim" : txTab} onPick={setTxTab} />
            {txTab === "style" && !(txt as { emoji?: boolean }).emoji && <Tiles items={TX_STYLES.map(([k, n]) => ({ k, label: n, top: "Aa", topStyle: TX_LOOK[k] }))} on={txt.style ?? "bold"} onPick={(k) => setTx({ style: k })} />}
            {txTab === "font" && !(txt as { emoji?: boolean }).emoji && <>
              <Tiles cols={3} items={TX_FONTS.map(([k, n]) => ({ k, label: n, top: "Aa" }))} on={txt.font ?? "auto"} onPick={(k) => setTx({ font: k === "auto" ? undefined : k })} />
              <Label>Size</Label><Choices items={["Small", "Medium", "Large", "Huge"]} on={txt.size <= 26 ? "Small" : txt.size <= 40 ? "Medium" : txt.size <= 60 ? "Large" : "Huge"} onPick={(v) => setTx({ size: ({ Small: 24, Medium: 36, Large: 54, Huge: 80 } as Record<string, number>)[v] })} />
            </>}
            {txTab === "colour" && !(txt as { emoji?: boolean }).emoji && <View className="flex-row flex-wrap gap-2.5">{TX_COLORS.map(([c, n]) => (
              <Pressable key={c} onPress={() => setTx({ color: c })} accessibilityLabel={words(n)} accessibilityState={{ selected: txt.color === c }}
                className={`h-9 w-9 rounded-full border ${txt.color === c ? "border-2 border-accent" : "border-border"}`} style={{ backgroundColor: c }} />))}</View>}
            {(txTab === "anim" || (txt as { emoji?: boolean }).emoji) && <>
              <Label>In</Label><Tiles cols={3} items={TX_INS.map(([k, n]) => ({ k, label: n }))} on={txt.anim ?? "pop"} onPick={(k) => setTx({ anim: k })} />
              <Label>Out</Label><Tiles cols={3} items={TX_OUTS.map(([k, n]) => ({ k, label: n }))} on={txt.out ?? "none"} onPick={(k) => setTx({ out: k })} />
              <Label>Keeps moving</Label><Choices items={TX_LOOPS.map((x) => x[1])} on={TX_LOOPS.find((x) => x[0] === (txt.loop ?? "none"))?.[1]} onPick={(v) => setTx({ loop: TX_LOOPS.find((x) => x[1] === v)![0] })} />
            </>}
            <View className="flex-row gap-2"><Button className="flex-1" variant="secondary" icon="plus" title={words("Another text")} onPress={() => { setTxSel(""); }} />
              <Button className="flex-1" variant="danger" title={words("Delete")} onPress={() => { change({ overlays: p.overlays.filter((o) => o.id !== txt.id) }); setTxSel(""); }} /></View>
          </> : <>
            <TextInput value={draft} onChangeText={setDraft} placeholder={words("Type your text")} placeholderTextColor={look.muted} maxLength={80} className="h-12 rounded-[12px] border border-border bg-surface-2 px-4 text-[14px] text-foreground" />
            <View className="flex-row gap-2"><Button className="flex-1" icon="plus" disabled={!draft.trim()} title={words("Text")} onPress={() => addText(draft)} /><Button className="flex-1" variant="secondary" icon="plus" title={words("Sticker")} onPress={() => setTool({ key: "stickers", name: "Stickers" })} /></View>
            <Label>Ready-made</Label>
            <Choices items={READY_MADE} onPick={addText} />
          {p.studio && <>
            <Label>Text templates (at the playhead)</Label>
            <Choices items={Object.values(TEXT_TEMPLATES).map((t) => t.name)} onPick={(v) => void (async () => {
              if (!engine.holds(p.id)) return tell(words("This tool needs a Reel made by Shubix Studio."), "info");
              const key = Object.keys(TEXT_TEMPLATES).find((k) => TEXT_TEMPLATES[k].name === v)!;
              try { await engine.edit(p); const r = await engine.tool("template", { key, time: now }) as { ok?: boolean; state?: { overlays?: unknown } }; const list = textsOf(r?.state?.overlays);
                if (r?.ok && list) setP((old) => old ? { ...old, overlays: list } : old); tell(words(r?.ok ? "Template added: tap a text to change its words" : "This template is not available"), r?.ok ? "success" : "info"); }
              catch (e) { tell(errorMessage(e), "danger"); }
            })()} />
          </>}
            {p.overlays.length > 0 && <Label>Your texts</Label>}
            {p.overlays.map((o) => <Pressable key={o.id} onPress={() => setTxSel(o.id)} className="flex-row items-center gap-2 rounded-[12px] border border-border bg-surface-2 px-3 py-2.5"><Text numberOfLines={1} className="flex-1 text-[13.5px] font-bold text-foreground">{o.text || words("Write your text")}</Text><Text className="text-[12px] text-accent">{words("Edit")} ›</Text></Pressable>)}
          </>}
        </View>
      );
      case "bg": return <View className="gap-2.5"><Text className="text-[12px] leading-[17px] text-muted">{words("What is behind the person: Shubix finds them in each shot and changes only what is behind.")}</Text>
        <Tiles items={BGS.map(([k, n]) => ({ k, label: n, img: shotPic, none: k === "none" }))} on={p.settings?.bg ?? "none"} onPick={(v) => void choose("bg", v, "bgmode", "data-b")} /></View>;
      case "captions": return <View className="gap-3">
        {/* board 33: Auto captions, the caption styles, the language */}
        <SwitchRow title="Auto captions" sub="From the voice in your clips" on={captionSettings.enabled} onToggle={() => void setStudioCaptions(!captionSettings.enabled)} />
        <Tiles items={[["pop", "Word pop", "WOW"], ["clean", "Clean", "Aa"], ["box", "Box", "Aa"], ["karaoke", "Karaoke", "la la"], ["bold", "Bold", "GO"]].map(([k, n, t]) => ({ k, label: n, top: t }))} on={captionSettings.style} onPick={(style) => {
          setCaptionSettings((old) => ({ ...old, style })); void engine.tool("captionStyle", { style }).then(syncCaps).catch((e) => tell(errorMessage(e), "danger"));
        }} />
        <Label>Spoken language</Label>
        <Choices items={["Detect automatically", "Hindi", "Marathi", "English", "Gujarati", "Punjabi", "Bengali", "Tamil", "Telugu"]} on={captionSettings.language ? ({ hi: "Hindi", mr: "Marathi", en: "English", gu: "Gujarati", pa: "Punjabi", bn: "Bengali", ta: "Tamil", te: "Telugu" } as Record<string, string>)[captionSettings.language] : "Detect automatically"} onPick={(v) => {
          const language = ({ "Detect automatically": "", Hindi: "hi", Marathi: "mr", English: "en", Gujarati: "gu", Punjabi: "pa", Bengali: "bn", Tamil: "ta", Telugu: "te" } as Record<string, string>)[v];
          void setStudioCaptions(captionSettings.enabled, language, captionSettings.translation);
        }} />
        <Label>Translation</Label>
        <Choices items={["Off", "Hindi", "Marathi", "English", "Hinglish"]} on={captionSettings.translation ? ({ hi: "Hindi", mr: "Marathi", en: "English", hinglish: "Hinglish" } as Record<string, string>)[captionSettings.translation] : "Off"} onPick={(v) => {
          const translation = ({ Off: "", Hindi: "hi", Marathi: "mr", English: "en", Hinglish: "hinglish" } as Record<string, string>)[v];
          void setStudioCaptions(captionSettings.enabled, captionSettings.language, translation);
        }} />
      </View>;
      // boards BS-Phone 11: the AI voice in its card (the app has no voiceover recording yet)
      case "voice": return <View className="gap-2.5">
        <Eyebrow>Text to speech · AI voice</Eyebrow>
        <View className="gap-2 rounded-[14px] bg-surface-2 p-3">
          <TextInput value={voiceDraft} onChangeText={setVoiceDraft} multiline placeholder={words("Type what the voice should say…")} placeholderTextColor={look.muted} className="min-h-[88px] rounded-xl border border-border bg-surface px-3 py-2 text-foreground" />
          <Choices items={ttsVoices.map((v) => v.label)} on={ttsVoices.find((v) => v.key === ttsVoice)?.label} onPick={(label) => setTtsVoice(ttsVoices.find((v) => v.label === label)?.key ?? "")} />
          <GoldButton title="Add at the playhead" disabled={!voiceDraft.trim() || !ttsVoice} onPress={() => void addStudioTts()} />
        </View>
        <Text className="text-[11.5px] leading-[16px] text-muted">{words("The voice is mixed into the Reel and saved with it.")}</Text>
        <Pressable onPress={() => void engine.tool("ttsClear").then(() => tell(words("Generated speech removed"), "success")).catch((e) => tell(errorMessage(e), "danger"))} accessibilityRole="button" className="self-center py-1">
          <Text className="text-[12.5px] font-bold text-muted">{words("Remove the AI voice")}</Text></Pressable>
      </View>;
      // the photos on top, the finish, your brand (tabs, as the boards); "This photo": every setting of the one picked
      case "layers": return <View className="gap-3">
        <View className="gap-2">
          <GoldButton title="+ Add a video or photo on top" onPress={() => void addStudioLayer()} />
          <Text className="text-[11.5px] leading-[16px] text-muted">{words("It starts at the playhead: picture in picture, split screen, a logo.")}</Text>
        </View>
        <Eyebrow>My brand · on every Reel</Eyebrow>
        <View className="gap-2">
          <View className="flex-row items-center gap-2.5 rounded-[14px] bg-surface-2 px-3 py-2.5">
            <Pressable onPress={() => void pickLogo()} accessibilityRole="button" accessibilityLabel={words(myBrand.logoPath ? "Change logo" : "Add logo")} className="h-10 w-10 items-center justify-center overflow-hidden rounded-[10px] bg-surface">
              {myBrand.logoPath ? <Image source={{ uri: myBrand.logoPath }} resizeMode="contain" className="h-full w-full" /> : <Text className="text-[9.5px] font-extrabold text-muted">LOGO</Text>}</Pressable>
            <TextInput defaultValue={myBrand.handle} onEndEditing={(e) => void keepBrand({ ...myBrand, handle: e.nativeEvent.text.trim().slice(0, 40) })} placeholder="@yourname" placeholderTextColor={look.muted} autoCapitalize="none" maxLength={40} className="h-10 flex-1 rounded-xl border border-border bg-surface px-3 text-[14px] text-foreground" />
            {!!myBrand.logoPath && <Pressable onPress={() => void keepBrand({ ...myBrand, logoPath: null })} accessibilityRole="button"><Text className="text-[12px] font-bold text-muted">{words("Remove")}</Text></Pressable>}
          </View>
          <SwitchRow title="My logo" sub="Small in the corner of the Reel" on={!!myBrand.mark} onToggle={() => void keepBrand({ ...myBrand, mark: !myBrand.mark })} />
          <SwitchRow title="End card" sub={'My logo, my @handle and "Follow for more"'} on={!!myBrand.end} onToggle={() => void keepBrand({ ...myBrand, end: !myBrand.end })} />
        </View>
        <Eyebrow>Made by AI</Eyebrow>
        <View className="gap-2">
          <Card title="Pop out the subject" sub="A car, a bike or a person cut out of a shot, growing until the Reel cuts to it" onPress={popBusy ? undefined : () => void popOut()} right={popBusy ? <Text className="text-muted">…</Text> : undefined} />
          <TextInput value={picDraft} onChangeText={setPicDraft} maxLength={400} multiline placeholder={words("AI picture: describe it (a chai stall in the rain at night…)")} placeholderTextColor={look.muted}
            className="min-h-[64px] rounded-2xl border border-border bg-surface px-4 py-3 text-sm text-foreground" />
          <GoldButton title="Make the AI picture and add it here" busy={picBusy} onPress={() => void addAiPicture()} />
          <Card title="Pictures for what you say" sub="Talking Reels: Shubix AI shows a picture as the word is said" onPress={autoPicBusy ? undefined : () => void autoPictures()} right={autoPicBusy ? <Text className="text-muted">…</Text> : undefined} />
          <Text className="text-[11px] leading-[16px] text-muted">{words("Layers are composited by the Studio renderer for export. The Android preview currently shows the base shot and text overlays; complex layer blends and masks are visible in the final Studio render.")}</Text>
        </View>
        <Eyebrow>Finish</Eyebrow>
        <View className="gap-2">
          {([["bars", "Cinematic bars", "Black bars over and under the picture"], ["tint", "Colour flash on the beat", "A short flash of colour on the strong beats"], ["bw", "B&W until the drop", "Black and white, then colour when the song drops"]] as const).map(([k, label, sub]) => <SwitchRow key={k} title={label} sub={sub} on={!!fin[k]} onToggle={() => void setFinish(k)} />)}
        </View>
        {studioLayers.length > 0 && <Eyebrow>Your layers</Eyebrow>}
        {studioLayers.length > 0 && <View className="gap-2">
          <Choices items={studioLayers.map((layer) => `Layer ${layer.index + 1}`)} on={`Layer ${studioLayerIndex + 1}`} onPick={(v) => {
            const index = Math.max(0, Number(v.replace("Layer ", "")) - 1); setStudioLayerIndex(index);
            void engine.tool("layerSelect", { index }).catch((e) => tell(errorMessage(e), "danger"));
          }} />
          <Label>Position and transform</Label>
          <Choices items={["Move left", "Move right", "Move up", "Move down", "Scale up", "Scale down", "Rotate left", "Rotate right", "Opacity 50%", "Opacity 100%"]} onPick={(v) => {
            const layer = studioLayers.find((x) => x.index === studioLayerIndex);
            const values: Record<string, [string, number]> = {
              "Move left": ["x", Math.max(0, (layer?.x ?? 0.5) - 0.05)], "Move right": ["x", Math.min(1, (layer?.x ?? 0.5) + 0.05)],
              "Move up": ["y", Math.max(0, (layer?.y ?? 0.5) - 0.05)], "Move down": ["y", Math.min(1, (layer?.y ?? 0.5) + 0.05)],
              "Scale up": ["s", Math.min(1.5, (layer?.scale ?? 0.5) + 0.05)], "Scale down": ["s", Math.max(0.05, (layer?.scale ?? 0.5) - 0.05)],
              "Rotate left": ["r", (layer?.rotation ?? 0) - 5], "Rotate right": ["r", (layer?.rotation ?? 0) + 5],
              "Opacity 50%": ["op", 0.5], "Opacity 100%": ["op", 1],
            };
            const [key, value] = values[v]; void studioLayerAction("layerSet", { key, value });
          }} />
          <Label>Mask and blend</Label>
          <Choices items={["No mask", "Circle mask", "Radial mask", "Rectangle mask", "Polygon mask", "Linear mask", "Mirror mask", "Luma mask", "Star mask", "Heart mask", "Triangle mask", "Diamond mask", "Hexagon mask"]} on={({ none: "No mask", circle: "Circle mask", radial: "Radial mask", rect: "Rectangle mask", polygon: "Polygon mask", line: "Linear mask", mirror: "Mirror mask", luma: "Luma mask", star: "Star mask", heart: "Heart mask", triangle: "Triangle mask", diamond: "Diamond mask", hexagon: "Hexagon mask" } as Record<string, string>)[studioLayers.find((x) => x.index === studioLayerIndex)?.mask ?? "none"] ?? "No mask"} onPick={(v) => {
            const mask = ({ "No mask": "none", "Circle mask": "circle", "Radial mask": "radial", "Rectangle mask": "rect", "Polygon mask": "polygon", "Linear mask": "line", "Mirror mask": "mirror", "Luma mask": "luma", "Star mask": "star", "Heart mask": "heart", "Triangle mask": "triangle", "Diamond mask": "diamond", "Hexagon mask": "hexagon" } as Record<string, string>)[v];
            void (async () => { await studioLayerAction("layerSet", { key: "mask", value: mask }); if (mask === "luma") { await studioLayerAction("layerSet", { key: "mk.th", value: 0.5 }); await studioLayerAction("layerSet", { key: "mk.f", value: 0.12 }); } })();
          }} />
          <Label>Mask refinement</Label>
          <Choices items={["Mask smaller", "Mask larger", "More feather", "Less feather", "Rotate mask", "Invert mask", "Reset mask"]} onPick={(v) => {
            const layer = studioLayers.find((x) => x.index === studioLayerIndex);
            if (v === "Mask smaller") void studioLayerAction("layerSet", { key: "mk.w", value: Math.max(0.1, (layer?.maskWidth ?? 0.8) - 0.1) });
            else if (v === "Mask larger") void studioLayerAction("layerSet", { key: "mk.w", value: Math.min(1, (layer?.maskWidth ?? 0.8) + 0.1) });
            else if (v === "More feather") void studioLayerAction("layerSet", { key: "mk.f", value: Math.min(0.5, (layer?.maskFeather ?? 0.12) + 0.05) });
            else if (v === "Less feather") void studioLayerAction("layerSet", { key: "mk.f", value: Math.max(0, (layer?.maskFeather ?? 0.12) - 0.05) });
            else if (v === "Rotate mask") void studioLayerAction("layerSet", { key: "mk.a", value: (layer?.maskAngle ?? 0) + 15 });
            else if (v === "Invert mask") void studioLayerAction("layerSet", { key: "mk.inv", value: !layer?.maskInverted });
            else void (async () => { await studioLayerAction("layerSet", { key: "mk.w", value: 0.8 }); await studioLayerAction("layerSet", { key: "mk.h", value: 0.8 }); await studioLayerAction("layerSet", { key: "mk.th", value: 0.5 }); await studioLayerAction("layerSet", { key: "mk.f", value: 0.12 }); await studioLayerAction("layerSet", { key: "mk.a", value: 0 }); await studioLayerAction("layerSet", { key: "mk.inv", value: false }); })();
          }} />
          {studioLayers.find((x) => x.index === studioLayerIndex)?.mask === "luma" && <>
            <Label>Luma threshold</Label>
            <Choices items={["Reveal brighter areas", "Reveal darker areas", "Increase threshold", "Decrease threshold"]} onPick={(v) => {
              const layer = studioLayers.find((x) => x.index === studioLayerIndex);
              if (v === "Reveal brighter areas") void studioLayerAction("layerSet", { key: "mk.inv", value: false });
              else if (v === "Reveal darker areas") void studioLayerAction("layerSet", { key: "mk.inv", value: true });
              else if (v === "Increase threshold") void studioLayerAction("layerSet", { key: "mk.th", value: Math.min(0.95, (layer?.maskThreshold ?? 0.5) + 0.05) });
              else void studioLayerAction("layerSet", { key: "mk.th", value: Math.max(0.05, (layer?.maskThreshold ?? 0.5) - 0.05) });
            }} />
          </>}
          <Label>Chroma key</Label>
          <Choices items={["Off", "Green screen", "Blue screen"]} on={studioLayers.find((x) => x.index === studioLayerIndex)?.chromaKey ? (studioLayers.find((x) => x.index === studioLayerIndex)?.chromaColor === "#0000FF" ? "Blue screen" : "Green screen") : "Off"} onPick={(v) => {
            if (v === "Off") void studioLayerAction("layerSet", { key: "key", value: { on: false, c: "#00FF00", tol: 0.35 } });
            else void studioLayerAction("layerSet", { key: "key", value: { on: true, c: v === "Blue screen" ? "#0000FF" : "#00FF00", tol: 0.35 } });
          }} />
          <Choices items={["Normal", "Multiply", "Screen", "Overlay", "Soft light", "Hard light", "Color dodge", "Color burn", "Difference", "Exclusion", "Hue", "Saturation", "Color", "Luminosity", "Alpha matte", "Inverted matte"]} on={({ "source-over": "Normal", multiply: "Multiply", screen: "Screen", overlay: "Overlay", "soft-light": "Soft light", "hard-light": "Hard light", "color-dodge": "Color dodge", "color-burn": "Color burn", difference: "Difference", exclusion: "Exclusion", hue: "Hue", saturation: "Saturation", color: "Color", luminosity: "Luminosity", matte: "Alpha matte", "matte-inv": "Inverted matte" } as Record<string, string>)[studioLayers.find((x) => x.index === studioLayerIndex)?.blend ?? "source-over"] ?? "Normal"} onPick={(v) => {
            const blend = ({ Normal: "source-over", Multiply: "multiply", Screen: "screen", Overlay: "overlay", "Soft light": "soft-light", "Hard light": "hard-light", "Color dodge": "color-dodge", "Color burn": "color-burn", Difference: "difference", Exclusion: "exclusion", Hue: "hue", Saturation: "saturation", Color: "color", Luminosity: "luminosity", "Alpha matte": "matte", "Inverted matte": "matte-inv" } as Record<string, string>)[v];
            void studioLayerAction("layerSet", { key: "blend", value: blend });
          }} />
          <Label>Face tracking</Label>
          <Choices items={["Off", "Follow face", "Nudge left", "Nudge right", "Nudge up", "Nudge down"]} on={studioLayers.find((x) => x.index === studioLayerIndex)?.follow === "face" ? "Follow face" : "Off"} onPick={(v) => {
            const layer = studioLayers.find((x) => x.index === studioLayerIndex);
            if (v === "Off") void studioLayerAction("layerSet", { key: "follow", value: "none" });
            else if (v === "Follow face") void (async () => { await studioLayerAction("layerSet", { key: "follow", value: "face" }); await studioLayerAction("layerSet", { key: "followOffsetX", value: 0 }); await studioLayerAction("layerSet", { key: "followOffsetY", value: -0.12 }); })();
            else if (v === "Nudge left") void studioLayerAction("layerSet", { key: "followOffsetX", value: (layer?.followOffsetX ?? 0) - 0.03 });
            else if (v === "Nudge right") void studioLayerAction("layerSet", { key: "followOffsetX", value: (layer?.followOffsetX ?? 0) + 0.03 });
            else if (v === "Nudge up") void studioLayerAction("layerSet", { key: "followOffsetY", value: (layer?.followOffsetY ?? -0.12) - 0.03 });
            else void studioLayerAction("layerSet", { key: "followOffsetY", value: (layer?.followOffsetY ?? -0.12) + 0.03 });
          }} />
          <Text className="text-[11px] text-muted">{words("Follows the detected face in the base shot. Tracking uses available face-analysis frames.")}</Text>
          <Label>Layer fade and audio</Label>
          <Choices items={["Fade in 0.5s", "Fade out 0.5s", "No fade", "Mute layer audio", "Layer audio 50%", "Layer audio 100%"]} onPick={(v) => {
            if (v === "Fade in 0.5s") void studioLayerAction("layerSet", { key: "fin", value: 0.5 });
            else if (v === "Fade out 0.5s") void studioLayerAction("layerSet", { key: "fout", value: 0.5 });
            else if (v === "No fade") void (async () => { await studioLayerAction("layerSet", { key: "fin", value: 0 }); await studioLayerAction("layerSet", { key: "fout", value: 0 }); })();
            else if (v === "Mute layer audio") void studioLayerAction("layerSet", { key: "vol", value: 0 });
            else void studioLayerAction("layerSet", { key: "vol", value: v === "Layer audio 50%" ? 0.5 : 1 });
          }} />
          <Label>Layer timing</Label>
          <Choices items={["Start at playhead", "End at playhead", "Show entire Reel"]} onPick={(v) => {
            const layer = studioLayers.find((x) => x.index === studioLayerIndex);
            if (v === "Start at playhead") void studioLayerAction("layerSet", { key: "t0", value: now });
            else if (v === "End at playhead") void studioLayerAction("layerSet", { key: "t1", value: Math.max(now, (layer?.t0 ?? 0) + 0.3) });
            else void (async () => { await studioLayerAction("layerSet", { key: "t0", value: 0 }); await studioLayerAction("layerSet", { key: "t1", value: total }); })();
          }} />
          <Button full variant="danger" title={words("Delete selected layer")} onPress={() => void studioLayerAction("layerDelete")} />
        </View>}
      </View>;
      case "canvas": return <View className="gap-2">
        <Choices items={["Fill", "Fit"]} on={clip?.fit === "contain" ? "Fit" : "Fill"} onPick={(v) => patch({ fit: v === "Fit" ? "contain" : "cover" })} />
        {p.studio && <><Label>Behind a fitted picture</Label>
          <Choices items={CANVAS.map((c) => c[1])} onPick={(v) => { const k = CANVAS.find((c) => c[1] === v)![0]; void studioPatch({ fit: true, bg: k === "blur" ? "blur" : k, ...(k === "blur" ? {} : { bgc: canvasCol }) }); }} />
          <Choices items={CANVAS_COLS.map((c) => c[1])} on={CANVAS_COLS.find((c) => c[0] === canvasCol)?.[1]} onPick={(v) => setCanvasCol(CANVAS_COLS.find((c) => c[1] === v)![0])} /></>}
      </View>;
      case "crop": return <View className="gap-2"><Choices items={["Fill", "Fit"]} on={clip?.fit === "contain" ? "Fit" : "Fill"} onPick={(v) => patch({ fit: v === "Fit" ? "contain" : "cover" })} />{p.studio && <FineTune key={`z${selected}`} fields={CROP_FINE} patch={studioPatch} />}</View>;
      // Speed as board BS-Phone 22 (the website's too): Normal / Speed curve, the speed big, the shot's length before → after,
      // one slider 0.25× … 4×, Smooth slow-mo, Apply to all shots
      case "sp": { const sp = clip?.speed ?? 1, orig = clip ? Math.max(0, clip.end - clip.start) : 0, tab = "h-9 flex-1 items-center justify-center rounded-[11px]";
        return <View className="gap-3">
        {/* as VN: underlined tabs, "Duration 2.10s → 4.20s" (the new one in gold), the speed on the slider */}
        <View className="flex-row">
          <View className={tab}><Text className="text-[14px] font-bold text-foreground">{words("Regular")}</Text><View className="absolute bottom-0 h-[3px] w-5 rounded-full bg-foreground" /></View>
          <Pressable accessibilityRole="button" onPress={() => setTool({ key: "curve", name: "Speed curve" })} className={tab}><Text className="text-[14px] font-bold text-muted">{words("Curve")}</Text></Pressable>
        </View>
        {orig > 0 ? <Text className="text-[13.5px] font-semibold text-foreground">{words("Duration")} {orig.toFixed(2)}s → <Text className="text-accent">{(orig / sp).toFixed(2)}s</Text></Text> : null}
        <Slider key={`sp${selected}`} label={words("Speed")} value={spPos(sp)} min={0} max={100} step={0.5} format={(x) => spTxt(spOf(x))} onDone={(x) => patch({ speed: spOf(x), speedRamp: undefined })} />
        <View className="h-3.5">{[0.25, 0.5, 1, 2, 4].map((x) => <Text key={x} className="absolute -ml-2 text-[10px] font-bold text-muted" style={{ left: `${spPos(x)}%` }}>{x}×</Text>)}</View>
        {p.studio ? <View className="flex-row items-center gap-3 rounded-[14px] bg-surface-2 px-3.5 py-3">
          <View className="min-w-0 flex-1"><Text className="text-[13px] font-bold text-foreground">{words("Smooth slow-mo")}</Text><Text className="text-[11px] text-muted">{words("Makes new frames so slow shots don't stutter")}</Text></View>
          <Switch value={smoothOn} onValueChange={(on) => { setSmoothOn(on); void studioPatch({ smooth: on ? 1 : 0 }); }} />
        </View> : null}
        <Pressable accessibilityRole="button" onPress={() => { setClips(clips.map((c) => ({ ...c, speed: sp, speedRamp: undefined }))); tell(words("Applied to all shots"), "success"); }} className="items-center py-1">
          <Text className="text-[12.5px] font-bold text-accent">{words("Apply to all shots")}</Text>
        </Pressable>
      </View>; }
      // boards BS-Phone 11: ready-made moves as tiles, then keyframes at the playhead (◀ ◆ Add keyframe ▶)
      case "motion": { const MOVES: [string, string, Record<string, number>][] = [["Zoom in", "⤢", { s: 1.2 }], ["Zoom out", "⤡", { s: 0.85 }], ["Slide left", "←", { x: -0.08 }], ["Slide right", "→", { x: 0.08 }],
          ["Move up", "↑", { y: -0.08 }], ["Move down", "↓", { y: 0.08 }], ["Rotate", "↻", { r: 8 }], ["Fade", "◐", { o: 0.45 }], ["Reset frame", "⊘", { x: 0, y: 0, s: 1, r: 0, o: 1 }]];
        const EASE: Record<string, string> = { Smooth: "inOut", Linear: "lin", "Ease in": "inQuad", "Ease out": "outCubic", Overshoot: "outBack", "Fast stop": "outExpo", Bezier: "bezier", Hold: "hold" };
        const small = "h-[38px] w-11 items-center justify-center rounded-[12px] border border-border bg-surface-2";
        return <View className="gap-2.5">
        <Text className="text-[12px] leading-[17px] text-muted">{words("Move, zoom, turn or fade a shot over time. Shubix adds moves on the beat by itself; change them here.")}</Text>
        <Eyebrow>Ready-made moves</Eyebrow>
        <Tiles items={MOVES.map(([n, top]) => ({ k: n, label: n, top }))} onPick={(v) => void studioKeyframe(MOVES.find((m) => m[0] === v)![2])} />
        <Eyebrow>Keyframes · at the playhead</Eyebrow>
        <View className="flex-row gap-2">
          <Pressable onPress={() => void studioKeyframeAction("kfStep", { direction: -1 })} accessibilityRole="button" accessibilityLabel={words("Previous keyframe")} className={small}><Text className="text-foreground">◀</Text></Pressable>
          <View className="flex-1"><GoldButton title="◆ Add keyframe" onPress={() => void studioKeyframe({})} /></View>
          <Pressable onPress={() => void studioKeyframeAction("kfStep", { direction: 1 })} accessibilityRole="button" accessibilityLabel={words("Next keyframe")} className={small}><Text className="text-foreground">▶</Text></Pressable>
        </View>
        <View className="flex-row flex-wrap justify-center gap-x-4 gap-y-1">
          {([["Copy", copyKeyframes], ["Paste", pasteKeyframes], ["Delete ◆", () => void studioKeyframeAction("kfRemove")], ["Clear all", () => void studioKeyframeAction("kfClear")]] as [string, () => void][]).map(([n, f]) => (
            <Pressable key={n} onPress={f} disabled={n === "Paste" && !keyframeClipboard.current.length} accessibilityRole="button" className="py-1"><Text className={`text-[12.5px] font-bold text-muted ${n === "Paste" && !keyframeClipboard.current.length ? "opacity-40" : ""}`}>{words(n)}</Text></Pressable>))}
        </View>
        {p.studio && engine.holds(p.id) && <KfPad key={`k${selected}`} time={now} onSet={studioKeyframe} />}
        <Eyebrow>Ease into the keyframe</Eyebrow>
        <Choices items={Object.keys(EASE)} onPick={(v) => void studioKeyframeAction("kfEase", { easing: EASE[v] })} />
      </View>; }
      case "tr": case "fx": {
        // boards 23, 29: tiles on the shot's own picture, the chosen one gold; Effect's kinds; Apply to all shots
        const tr = tool.key === "tr", names = tr ? TRANSITIONS : EFFECTS, ids = tr ? TRANSITION_IDS : EFFECT_IDS, cur = (tr ? clip?.transition : clip?.effect) ?? (tr ? "hard" : "none");
        const shown = names.map((n, k) => ({ n, id: ids[k] })).filter((x) => tr || x.id === cur || FX_KINDS.find((f) => f[0] === fxKind)![1].test(x.n));
        const set = (id: string) => { patch(tr ? { transition: id } : { effect: id }); void studioStyle(tr ? "transition" : "effect", id); };
        return <View className="gap-3">
          {!tr && <Tabs items={FX_KINDS.map(([k]) => [k, k] as [string, string])} on={fxKind} onPick={setFxKind} />}
          <Tiles items={shown.map((x) => ({ k: x.id, label: x.id === "hard" || x.id === "none" ? "None" : x.n, img: shotPic, none: x.id === "hard" || x.id === "none" }))} on={cur} onPick={set} />
          <Pressable onPress={() => { setClips(clips.map((c, k) => (tr && k === 0 ? c : { ...c, ...(tr ? { transition: cur } : { effect: cur }) }))); void studioStyleAll(tr ? "transition" : "effect", cur); tell(words("Applied to all shots"), "success"); }}
            className="items-center py-1"><Text className="text-[12.5px] font-bold text-accent">{words("Apply to all shots")}</Text></Pressable>
          {!tr && <Text className="text-center text-[11.5px] text-muted">{words("On the beat: the effect hits on the song's beats in this shot.")}</Text>}
        </View>;
      }
      case "adjust": return <View className="gap-2">{p.studio && <FineTune key={`a${selected}`} fields={ADJUST_FINE} patch={studioPatch} />}<Choices items={["Reset colour", "Brighten", "More contrast", "Warm cinematic", "Vivid colour", "Matte film"]} onPick={(v) => {
        const values: Record<string, Record<string, number>> = {
          "Reset colour": { bri: 0, con: 0, sat: 0, warm: 0, hi: 0, sh: 0, hue: 0, sharp: 0, vig: 0 },
          Brighten: { bri: 0.18, sh: 0.2 }, "More contrast": { con: 0.22, hi: -0.08 },
          "Warm cinematic": { warm: 0.28, con: 0.12, vig: 0.18 }, "Vivid colour": { sat: 0.28, sharp: 0.12 },
          "Matte film": { con: -0.12, sat: -0.16, sh: 0.18, vig: 0.22 },
        }; void studioPatch(values[v]);
      }} /></View>;
      // boards BS-Phone 12 (the shot tools in All tools): ready-made curves as tiles, Apply to all shots
      case "curve": { const C: Record<string, { a: number; b: number; c: number; d: number; e: number }> = {
          None: { a: 1, b: 1, c: 1, d: 1, e: 1 }, Montage: { a: 1.8, b: 2.4, c: 1, d: 2.4, e: 1.8 }, "Hero moment": { a: 1.8, b: 1.2, c: 0.45, d: 0.7, e: 1.8 },
          Bullet: { a: 0.45, b: 0.8, c: 2.8, d: 2.2, e: 1.4 }, Smooth: { a: 0.85, b: 0.95, c: 1, d: 1.05, e: 1.15 } };
        const TOP: Record<string, string> = { None: "", Montage: "⇅", "Hero moment": "◡", Bullet: "◠", Smooth: "～" }, cur = pk("curve");
        return <View className="gap-2.5"><Hint>A speed that changes inside the shot: fast, slow at its best moment, fast again.</Hint>
          <Tiles items={Object.keys(C).map((n) => ({ k: n, label: n, top: TOP[n], none: n === "None" }))} on={cur} onPick={(v) => { setPk("curve", v); void studioPatch({ curve: C[v] }); }} />
          {cur && <AllShots onPress={() => void studioPatch({ curve: C[cur], all: true })} />}</View>; }
      case "kf": return <View className="gap-2.5"><Hint>Pause where the change starts and add a keyframe; move the playhead, change the shot (Adjust, Volume, Crop, Mask) and add another. The shot glides between them.</Hint>
        <GoldButton title="◆ Add keyframe" onPress={() => void studioPatch({ kxOp: "add" })} />
        <View className="flex-row justify-center gap-5">
          <Pressable onPress={() => void studioPatch({ kxOp: "del" })} accessibilityRole="button" className="py-1"><Text className="text-[12.5px] font-bold text-muted">{words("Delete ◆")}</Text></Pressable>
          <Pressable onPress={() => void studioPatch({ kxOp: "clear" })} accessibilityRole="button" className="py-1"><Text className="text-[12.5px] font-bold text-muted">{words("Clear all")}</Text></Pressable>
        </View></View>;
      case "smooth": { const V: Record<string, number> = { Off: 0, Light: 0.4, Smooth: 0.75, Smoothest: 1 }, cur = pk("smooth");
        return <View className="gap-2.5"><Hint>Makes new frames between the real ones, so a slowed shot plays smooth, not in jumps.</Hint>
          <Segmented small value={cur ?? ""} onChange={(v) => { setPk("smooth", v); void studioPatch({ smooth: V[v] }); }} options={Object.keys(V).map((v) => ({ value: v, label: words(v) }))} />
          {cur && <AllShots onPress={() => void studioPatch({ smooth: V[cur], all: true })} />}</View>; }
      case "stab": { const V: Record<string, number> = { Off: 0, Light: 0.25, Balanced: 0.55, Strong: 0.85 }, cur = pk("stab");
        return <View className="gap-2.5"><Hint>Takes the shake out of a shot filmed by hand. Stronger crops a little more.</Hint>
          <Segmented small value={cur ?? ""} onChange={(v) => { setPk("stab", v); void studioPatch({ stab: V[v] }); }} options={Object.keys(V).map((v) => ({ value: v, label: words(v) }))} />
          {cur && <AllShots onPress={() => void studioPatch({ stab: V[cur], all: true })} />}</View>; }
      case "beauty": { const V: Record<string, number> = { Off: 0, Natural: 0.2, Soft: 0.45, Smooth: 0.7 }, cur = pk("beauty");
        return <View className="gap-2.5"><Hint>Smooth skin and brighter faces, only where Shubix finds a face.</Hint>
          <Segmented small value={cur ?? ""} onChange={(v) => { setPk("beauty", v); void studioPatch({ beauty: V[v] }); }} options={Object.keys(V).map((v) => ({ value: v, label: words(v) }))} />
          <Slider key={`b${selected}${cur}`} label={words("Strength")} value={V[cur ?? "Natural"]} min={0} max={1} step={0.05} format={(n) => `${Math.round(n * 100)}%`} onDone={(n) => void studioPatch({ beauty: n })} />
          {cur && <AllShots onPress={() => void studioPatch({ beauty: V[cur], all: true })} />}</View>; }
      case "fade": { const cur = pk("fade") ?? "Both", len = Number(pk("fadelen") ?? 0.5);
        const at = (k: string, l: number) => ({ fin: k === "Fade in" || k === "Both" ? l : 0, fout: k === "Fade out" || k === "Both" ? l : 0 });
        return <View className="gap-2.5">
          <Tiles items={["No fade", "Fade in", "Fade out", "Both"].map((n) => ({ k: n, label: n, top: ({ "No fade": "", "Fade in": "◢", "Fade out": "◣", Both: "◆" } as Record<string, string>)[n], none: n === "No fade" }))} on={pk("fade")} onPick={(v) => { setPk("fade", v); void studioPatch(at(v, len)); }} />
          <Slider key={`f${selected}`} label={words("Length")} value={len} min={0.1} max={1} step={0.05} format={(n) => `${n.toFixed(2)} s`} onDone={(n) => { setPk("fadelen", String(n)); void studioPatch(at(cur, n)); }} />
          <AllShots onPress={() => void studioPatch({ ...at(cur, len), all: true })} /></View>; }
      case "mosaic": { const size = Number(pk("mzsize") ?? 0.4), mz = (w: number) => ({ x: 0.5 - w / 2, y: 0.25, w, h: w * 0.62, s: 0.035 });
        return <View className="gap-2.5"><Hint>Hide a face, a number plate or a logo in small squares.</Hint>
          <Tiles items={[{ k: "none", label: "None", none: true }, { k: "px", label: "Squares", img: shotPic, top: "▦" }]} on={pk("mosaic")} onPick={(v) => { setPk("mosaic", v); void studioPatch({ mz: v === "none" ? null : mz(size) }); }} />
          {pk("mosaic") === "px" && <Slider key={`m${selected}`} label={words("Size")} value={size} min={0.15} max={0.9} step={0.05} format={(n) => `${Math.round(n * 100)}%`} onDone={(n) => { setPk("mzsize", String(n)); void studioPatch({ mz: mz(n) }); }} />}</View>; }
      case "lens": { const Z: Record<string, number> = { Off: 0, "1.5×": 1.5, "2×": 2, "3×": 3 }, cur = pk("lens"), r = Number(pk("lensr") ?? 0.18);
        const mg = (z: number, rr: number) => ({ mg: z ? { x: 0.5, y: 0.45, r: rr, z } : null });
        return <View className="gap-2.5"><Hint>A round lens that zooms into one part of the picture.</Hint>
          <Segmented small value={cur ?? ""} onChange={(v) => { setPk("lens", v); void studioPatch(mg(Z[v], r)); }} options={Object.keys(Z).map((v) => ({ value: v, label: words(v) }))} />
          {cur && cur !== "Off" && <Slider key={`l${selected}`} label={words("Size")} value={r} min={0.08} max={0.35} step={0.01} format={(n) => `${Math.round(n * 100)}%`} onDone={(n) => { setPk("lensr", String(n)); void studioPatch(mg(Z[cur], n)); }} />}</View>; }
      // a mask on the shot (the website's Clip tools -> Mask): the shot shows inside the shape, black around it
      case "mask": return <View className="gap-2">{p.studio && <FineTune key={`m${selected}`} fields={MASK_FINE} patch={studioPatch} />}<Choices items={["Circle", "Rectangle", "Heart", "Star", "Split", "Filmstrip", "Invert", "Remove mask"]} onPick={(v) => {
        if (v === "Remove mask") return void studioPatch({ mk: null });
        if (v === "Invert") return void (async () => { const c = await engine.tool("shotCs").catch(() => null) as { mk?: Record<string, unknown> | null } | null; if (c?.mk) void studioPatch({ mk: { ...c.mk, inv: !c.mk.inv } }); })();
        const s = ({ Circle: "circle", Rectangle: "rect", Heart: "heart", Star: "star", Split: "split", Filmstrip: "film" } as Record<string, string>)[v];
        void studioPatch({ mk: { s, x: 0.5, y: 0.5, w: 0.7, h: s === "film" ? 0.5 : 0.7, a: 0, f: 0.04, inv: false, c: "#000000" } });
      }} /></View>;
      // green screen on the shot (the website's Clip tools -> Chroma key): the colour goes, black shows behind
      case "chroma": { const cur = pk("chroma"), tol = Number(pk("cktol") ?? 0.35), C: Record<string, string> = { Green: "#00FF00", Blue: "#0000FF" };
        const ck = (k: string | undefined, t: number) => ({ ck: !k || k === "Off" ? null : { c: C[k], tol: t, bg: "#000000" } });
        return <View className="gap-2.5"><Hint>Takes out a green or blue screen behind the person.</Hint>
          <Tiles items={[{ k: "Off", label: "Off", none: true }, { k: "Green", label: "Green", top: "●", topStyle: { color: "#1fbf4a" } }, { k: "Blue", label: "Blue", top: "●", topStyle: { color: "#2f6cf0" } }]} on={cur} onPick={(v) => { setPk("chroma", v); void studioPatch(ck(v, tol)); }} />
          {cur && cur !== "Off" && <Slider key={`c${selected}`} label={words("Strength")} value={tol} min={0.05} max={0.9} step={0.05} format={(n) => `${Math.round(n * 100)}%`} onDone={(n) => { setPk("cktol", String(n)); void studioPatch(ck(cur, n)); }} />}</View>; }
      // Curves and HSL (the website's Clip tools): ready-made curves, and one colour band at a time
      case "curves": return <View className="gap-2">{p.studio && <FineTune key={`c${selected}`} fields={CURVE_FINE} patch={studioPatch} />}<Choices items={["More contrast", "Faded film", "Brighter mids", "Moody", "Cross process", "Reset curves"]} onPick={(v) => void studioPatch({ cv: ({
        "More contrast": { m: [0, 0.18, 0.5, 0.82, 1] }, "Faded film": { m: [0.1, 0.3, 0.52, 0.76, 0.94] }, "Brighter mids": { m: [0, 0.32, 0.6, 0.83, 1] },
        Moody: { m: [0, 0.2, 0.45, 0.72, 0.95], b: [0.05, 0.28, 0.52, 0.75, 0.97] }, "Cross process": { r: [0, 0.2, 0.55, 0.85, 1], g: [0, 0.25, 0.52, 0.8, 1], b: [0.12, 0.3, 0.48, 0.66, 0.85] },
      } as Record<string, unknown>)[v] ?? null })} /></View>;
      case "hsl": return <View className="gap-2">{p.studio && <HslTune key={`h${selected}`} patch={studioPatch} />}<Choices items={["Bluer sky", "Warm skin", "Greener leaves", "Only red in colour", "Teal & orange", "Reset HSL"]} onPick={(v) => void studioPatch({ hsl: ({
        "Bluer sky": { blue: [0, 0.45, -0.1], aqua: [0.1, 0.3, 0] }, "Warm skin": { orange: [-0.05, 0.15, 0.1], red: [0.05, -0.1, 0.05] }, "Greener leaves": { green: [0, 0.5, -0.05], yellow: [0.15, 0.2, 0] },
        "Only red in colour": { orange: [0, -1, 0], yellow: [0, -1, 0], green: [0, -1, 0], aqua: [0, -1, 0], blue: [0, -1, 0], purple: [0, -1, 0], magenta: [0, -0.6, 0] },
        "Teal & orange": { green: [0.35, -0.2, 0], aqua: [0.1, 0.3, 0], blue: [-0.15, 0.2, -0.1], orange: [0, 0.3, 0.05], yellow: [-0.2, 0.1, 0] },
      } as Record<string, unknown>)[v] ?? null })} /></View>;
      case "border": { const B: Record<string, string> = { "Fine white": "#ffffff", "Gold frame": "#d4b07a", "Soft frame": "#f3ede3" }, cur = pk("border"), w = Number(pk("bdw") ?? 0.05);
        const bd = (k: string | undefined, ww: number) => !k || k === "None" ? { fit: false, bd: 0 } : { fit: true, bd: ww, bdc: B[k] };
        return <View className="gap-2.5">
          <Tiles items={["None", ...Object.keys(B)].map((n) => ({ k: n, label: n, none: n === "None", top: n === "None" ? "" : "▢", topStyle: { color: B[n] } }))} on={cur} onPick={(v) => { setPk("border", v); void studioPatch(bd(v, w)); }} />
          {cur && cur !== "None" && <Slider key={`d${selected}`} label={words("Width")} value={w} min={0.01} max={0.15} step={0.005} format={(n) => `${Math.round(n * 100)}%`} onDone={(n) => { setPk("bdw", String(n)); void studioPatch(bd(cur, n)); }} />}
          {cur && <AllShots onPress={() => void studioPatch({ ...bd(cur, w), all: true })} />}</View>; }
      case "extract": return <Button full icon="music" title={words("Extract clip audio")} onPress={() => void (async () => {
        try { await engine.tool("seek", { time: now }); await engine.tool("shotExtract"); tell(words("Audio extracted"), "success"); }
        catch (e) { tell(errorMessage(e), "danger"); }
      })()} />;
      // board 30: the clip's own sound, the music under this shot, its fades (sliders, as the website's Volume)
      case "vol": return p.studio && engine.holds(p.id) ? <FineTune key={`v${selected}`} fields={VOL_FIELDS} patch={studioPatch} /> : <View className="gap-2 rounded-xl border border-border bg-surface-2 p-3"><Slider key={`cv${selected}`} label={words("Clip sound")} value={clip?.muted ? 0 : clip?.volume ?? 1} min={0} max={2} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onDone={(volume) => patch({ volume, muted: volume === 0 })} /></View>;
      case "trim": return clip && (
        <View className="gap-2">
          <Text className="text-center text-[13px] text-muted">{clip.start.toFixed(1)}s – {clip.end.toFixed(1)}s · {(clip.end - clip.start).toFixed(1)}s</Text>
          <View className="flex-row gap-2"><Button className="flex-1" variant="secondary" title={words("Start later")} onPress={() => patch({ start: Math.min(clip.end - 0.3, clip.start + 0.25) })} /><Button className="flex-1" variant="secondary" title={words("End sooner")} onPress={() => patch({ end: Math.max(clip.start + 0.3, clip.end - 0.25) })} /></View>
          <View className="flex-row gap-2"><Button className="flex-1" variant="secondary" title={words("Start sooner")} onPress={() => patch({ start: Math.max(0, clip.start - 0.25) })} /><Button className="flex-1" variant="secondary" title={words("End later")} onPress={() => patch({ end: Math.min(clip.sourceDuration, clip.end + 0.25) })} /></View>
        </View>
      );
    }
    return null;
  }

  if (!p) return <OpeningScreen at="find" failed={gone} fresh={!!made} />;
  const aspect = ASPECT[p.settings?.aspect ?? "9:16"];
  // Undo (the button, and Undo under an Ask Shubix change): the studio's own history for a Reel it holds, else the phone's
  const redoNow = async () => {
    if (p.studio && engine.holds(p.id)) {
      try {
        const studioStep = await engine.redo();
        if (studioStep.ok) {
          setP((old) => old ? { ...old, clips: studioStep.clips, ...(studioStep.overlays ? { overlays: studioStep.overlays } : {}) } : old);
          setSelected((i) => Math.min(i, Math.max(0, studioStep.clips.length - 1)));
          // Restore the layer list from Studio's history along with the clip state.
          try {
            const layers = await engine.tool("layerList");
            if (Array.isArray(layers)) {
              setStudioLayers(layers as typeof studioLayers);
              setStudioLayerIndex((index) => Math.max(0, Math.min(index, layers.length - 1)));
            }
          } catch (error) { console.warn("Studio layers could not be refreshed after redo:", error); }
          return;
        }
      } catch (error) { console.warn("Studio redo unavailable; using phone history:", error); }
    }
    const step = stepEditHistory(undo.current, redo.current, p, "redo", 30);
    if (step) { undo.current = step.undo; redo.current = step.redo; setP(step.current); }
  };
  const undoNow = async () => {
            if (p.studio && engine.holds(p.id)) {
              try {
                const studioStep = await engine.undo();
                if (studioStep.ok) {
                  setP((old) => old ? { ...old, clips: studioStep.clips, ...(studioStep.overlays ? { overlays: studioStep.overlays } : {}) } : old);
                  setSelected((i) => Math.min(i, Math.max(0, studioStep.clips.length - 1)));
                  // Layers live in the hidden Studio document, not ReelProject. Refresh their
                  // native controls after history navigation so masks/transforms don't look stale.
                  try {
                    const layers = await engine.tool("layerList");
                    if (Array.isArray(layers)) {
                      setStudioLayers(layers as typeof studioLayers);
                      setStudioLayerIndex((index) => Math.max(0, Math.min(index, layers.length - 1)));
                    }
                  } catch (error) { console.warn("Studio layers could not be refreshed after undo:", error); }
                  return;
                }
              } catch (error) { console.warn("Studio undo unavailable; using phone history:", error); }
            }
            const step = stepEditHistory(undo.current, redo.current, p, "undo", 30);
            if (step) { undo.current = step.undo; redo.current = step.redo; setP(step.current); }
          };
  const askEl = (
          <AskShubix sheet plan={aiPlan} planned={aiPlan === undefined ? undefined : !!aiPlan} log={p.chat ?? []} onLog={addChat} status={chatStatus} review={review} versions={versions} shotPics={aiPlan && aiPlan.lines.length === clips.length ? clips.map((c) => ({ uri: c.uri, kind: c.kind, at: Math.max(0.1, c.start) })) : undefined} onVersion={(i) => { const v = versions[i]; if (!v) return; setReview(false); keepVersion(words("Before going back")); change({ clips: v.clips, overlays: v.overlays, studio: v.studio }); setSelected(0); tell(words("Your Reel is back to this version. Undo brings the last one back."), "info"); }}
            onKeep={() => setReview(false)} onUndo={() => { setReview(false); void undoNow().then(() => addChat((l) => [...l, { at: Date.now(), me: false, text: words("Undone: your Reel is back as it was before this change.") }])); }} onAsk={async (t) => {
            // a Reel the studio made and still holds: Shubix AI itself (the website's chat: its credit question asked here,
            // its plan applied there, the clips back here); otherwise the phone's own changes below
            if (p.studio && engine.holds(p.id)) {
              try {
                setReview(false); setChatBusy(true); keepVersion(words("Before “{ask}”", { ask: t.slice(0, 40) }));
                const r = await engine.chat(p, t).finally(() => setChatBusy(false));
                if (r) {
                  if (r.clips) setReview(true);
                  void engine.aiPlan().then(keepPlan).catch(() => {}); aiHistory();
                  if (r.clips) { const next = r.clips; setP((old) => old ? { ...old, clips: next, ...(r.overlays ? { overlays: r.overlays } : {}), studio: true } : old); setSelected(0); }
                  return r.answer;
                }
              } catch (e) { return errorMessage(e); }
            }
            const bulk = parseBulkVisualCommand(t);
            if (bulk?.unsupportedTransition) {
              return words("{transition} is not available in the current Android export engine yet. I did not change your clips. Choose Fade in, Whip pan, Zoom, Flash, Spin, Slide, Blur or Swipe up instead.", { transition: words(bulk.unsupportedTransition) });
            }
            if (bulk && clips.length) {
              const effectChoices = ["punch-soft", "pan-soft", "drift", "bounce", "tilt"];
              let previous = "";
              setClips(clips.map((c, i) => {
                const patch: Partial<ProjectClip> = {};
                if (bulk.transition) patch.transition = bulk.transition;
                if (bulk.effect) {
                  const choice = effectChoices.find((item) => item !== previous) ?? effectChoices[0];
                  patch.effect = choice; previous = choice;
                }
                return { ...c, ...patch };
              }));
              const applied = [bulk.transition ? "transitions" : "", bulk.effect ? "effects" : ""].filter(Boolean).join(" and ");
              return words("Done ✓ Applied {applied} to all {count} clips on this device. No AI credits used.", { applied: words(applied), count: clips.length });
            }
            const style = styleFromWords(t);
            if (!style) return words("This Reel is edited on your phone, so I can switch its style or apply transitions and effects to every clip.");
            setClips(clips.map((c) => ({ ...c, speed: style === "fast" ? 1.25 : 0.8 })));
            return words("Done ✓ I used {style} (on your phone).", { style: words(style === "fast" ? "the Fast style" : "the Smooth style") });
          }} />
  );
  const startExport = () => { if (chatBusy) return tell(words("Shubix is changing your Reel. You can export when it's done."), "info"); if (!videoEngine.ready) return tell(words("Export needs the Shubix app (Expo Go has no video engine). Your Reel is saved on this phone."), "info"); setPlaying(false); setExporting(p);
        // the creator's changes after Shubix made it (this editor's Undo steps): Admin's "Kept as Shubix made it"
        void mobileApi.reelLog(p.id, { step: "export", msg: `Export started · ${p.clips.length} shots`, data: { changes: undo.current.length, opened: made !== "1", platform: "android", shots: p.clips.length } }).catch(() => undefined); };
  return (
    <View className="flex-1 bg-background" onLayout={() => markShown(pathNow)}>
      {ready && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0 }}><FlowGlows width={Dimensions.get("window").width} /></View>}
      {ready && (
        <View className="h-14 flex-row items-center gap-3 px-3">
          <Pressable onPress={() => setLeaving(true)} accessibilityRole="button" accessibilityLabel={words("Close")} className="h-9 w-9 items-center justify-center rounded-[11px] bg-foreground/[0.08]"><Text className="text-[15px] text-foreground">✕</Text></Pressable>
          <Text numberOfLines={1} className="flex-1 font-display text-[17px] font-extrabold text-foreground">{words("Your Reel is ready")}</Text>
        </View>
      )}
      {planLocked.length > 0 && (
        <Pressable onPress={() => router.push("/credits")} accessibilityRole="button" className="flex-row items-center gap-2 border-b border-accent/25 bg-accent/10 px-4 py-2">
          <Text className="flex-1 text-[12px] text-foreground">{words(planLocked.length > 1 ? "{n} effects aren't included in your plan. They'll be left out of the exported video: {list}" : "1 effect isn't included in your plan. It'll be left out of the exported video: {list}", { n: String(planLocked.length), list: planLocked.join(", ") })}</Text>
          <Text className="text-[12px] font-semibold text-accent">{words("See plans")}</Text>
        </Pressable>
      )}
      {!tool && !ready && <StudioBar title={p.title} mine={!!p.rv?.open} onBack={leaveAsk} onExport={startExport} look={p.settings?.look ?? "vivid"} looks={LOOKS.map(([k, n]) => [k, n] as [string, string])}
        onLook={(v) => void choose("look", v, "look", "data-l", () => ({ clips: clips.map((c) => ({ ...c, filter: LOOKS.find((l) => l[0] === v)![2] })) }))} />}
      {/* the picture, as big as the space allows; the play row; then a tool opened (✕ / ✓) or the timeline and the tools */}
      <View style={full && !ready ? { position: "absolute", left: 0, right: 0, top: 0, bottom: 0, zIndex: 60, backgroundColor: "#000" } : tool || ready ? { flex: 1, minHeight: 0 } : { flex: 1, minHeight: "28%" }} className={ready ? "justify-center px-4 pt-1" : full ? "justify-center" : "justify-center bg-black/25 px-3 py-2"} onLayout={(e) => { const { width: w, height: h } = e.nativeEvent.layout; setStageBox((b) => b && b.w === w && b.h === h ? b : { w, h }); }}>
          <Preview ready={ready ? (p.rv?.on === "mine" ? words(madeBy({ free: !!p.settings?.free, mine: true, two: true }).badge) : madeBy({ free: !!p.settings?.free, mine: false, two: false }).badge) : undefined} look={LOOKS.find((l) => l[0] === p.settings?.look)?.[1]} onChat={() => setTool({ key: "ask", name: "Ask Shubix" })} playing={playing} aspect={aspect} error={playError} box={stageBox ?? undefined} onToggle={() => setPlaying(!playing)}><ReelPlayer p={p} look={reelLook} layers={studioLayers} now={now} playing={playing} sound={sound} onTime={seek} onEnd={() => { setPlaying(false); seek(0); }} onError={setPlayError} onLoaded={() => setOpened(true)} /></Preview>
          {full && !ready && <Pressable onPress={() => setFull(false)} accessibilityRole="button" accessibilityLabel={words("Exit full screen")} hitSlop={8} style={{ position: "absolute", top: 16, right: 16 }} className="h-10 w-10 items-center justify-center rounded-full bg-black/55"><Text className="text-[16px] font-bold text-white">✕</Text></Pressable>}
      </View>
      {ready && p.rv ? <ReadyPanel two={!!p.rv.mine} on={p.rv.on} free={!!p.settings?.free} dur={total} shots={clips.length} beat={p.kind !== "story"} talk={p.kind === "talking" ? (p.settings as { talkDone?: TalkDone } | undefined)?.talkDone : undefined} onShow={showVersion} onExport={startExport} onEdit={() => editCopy()} onChat={chatOnReady} /> : <>
      <Transport onFull={() => setFull(true)} canUndo={!!undo.current.length || (!!p.studio && engine.holds(p.id))} canRedo={!!redo.current.length || (!!p.studio && engine.holds(p.id))} onUndo={() => void undoNow()} onRedo={() => void redoNow()} now={now} total={total} playing={playing} sound={sound} onPrev={() => go(selected - 1)} onToggle={() => setPlaying(!playing)} onNext={() => go(selected + 1)} onSound={() => setSound(!sound)} />
      {tool ? (
        <View style={{ height: kb ? Math.max(260, winH - kb - 180) : "42%", marginBottom: kb }}><ToolSheet tool={tool} onCancel={() => (tool.key === "ask" ? toolKeep() : void toolCancel())} onKeep={toolKeep}>{tool.key === "ask" ? askEl : sheet()}</ToolSheet></View>
      ) : (<>
        {/* as tall as its tracks (the website: up to 58%), the song never under the tools */}
        <ScrollView style={{ flexGrow: 0, flexShrink: 1, maxHeight: "58%" }} className="border-t border-foreground/[0.08]" showsVerticalScrollIndicator={false}>
          <Timeline clips={clips} selected={selected} overlays={p.overlays} studioLayers={studioLayers} onLayer={(index) => { setStudioLayerIndex(index); void engine.tool("layerSelect", { index }).catch(() => {}); setTool({ key: "photo", name: "Photo" }); }} song={p.audioName} now={now} playing={playing} onSelect={(i) => { if (picked && i === selected) return setShotMenu(true); go(i); setPicked(true); }} onSeek={seek} onTrim={trimTimelineClip} onMove={moveTimelineClip} onAddClip={() => void addClips()} onText={() => setTool({ key: "text", name: "Text" })} onVoice={() => setTool({ key: "addsound", name: "Add a sound" })} onMusic={() => setTool({ key: "addmusic", name: "Add music" })} onSong={() => setTool({ key: "music", name: "Music" })} />
        </ScrollView>
        {/* the tools' bar (the website's phone editor): Ask Shubix and every tool; a shot tapped: its own tools, ‹ back */}
        <View className="h-[72px] justify-center border-t border-foreground/[0.08]">
          {picked
            ? <ToolRow onBack={() => setPicked(false)} items={SHOT_ROW} onPress={(k) => use(k, SHOT_TOOLS.find((x) => x.key === k)?.name ?? k)} />
            : <ToolRow items={[{ key: "ask", name: "Ask Shubix", icon: "sparkle", accent: true }, ...DOCK]} onPress={(k) => { if (k === "ask") return setTool({ key: "ask", name: "Ask Shubix" }); use(k, DOCK.find((x) => x.key === k)?.name ?? k); }} />}
        </View>
        <ShotMenu open={shotMenu} onPick={(k, n) => { setShotMenu(false); use(k, n); }} onClose={() => setShotMenu(false)} />
        <MoreTools open={more} title={`${words("Shot")} ${selected + 1}`} items={SHOT_TOOLS.filter((t) => !PHONE_SHOT.some((x) => x.key === t.key) && t.key !== "extract")} onPick={(k, n) => { setMore(false); use(k, n); }} onClose={() => setMore(false)} />
      </>)}
      </>}
      {!ready && <FirstTips />}
      <ExportScreen reel={exporting ? p : null} format={p.settings?.aspect ?? "9:16"} onFormat={(a) => void choose("aspect", a, "aspect", "data-a", () => ({}))} onClose={() => setExporting(null)} />
      {/* board 37: after a Shubix AI change, with the chat closed: what happened and Undo */}
      {ready && readyChat && (
        <View className="absolute inset-x-0 bottom-0 bg-background" style={{ height: kb ? Math.max(260, winH - kb - 120) : "62%", marginBottom: kb }}>
          <ToolSheet tool={{ key: "ask", name: "Ask Shubix" }} onCancel={chatOnReadyDone} onKeep={chatOnReadyDone}>{askEl}</ToolSheet>
        </View>
      )}
      {review && tool?.key !== "ask" && !readyChat && (
        <View pointerEvents="box-none" className="absolute inset-x-3 bottom-24 flex-row items-center gap-2.5 rounded-[16px] border border-border bg-surface p-2.5 pl-3 shadow-lg">
          <View className="h-7 w-7 items-center justify-center rounded-full bg-accent"><Text className="text-[13px] font-black text-on-accent">✓</Text></View>
          <Text numberOfLines={2} className="flex-1 text-[13px] font-bold text-foreground">{words("Shubix changed your Reel")}</Text>
          <Pressable onPress={() => { setReview(false); void undoNow().then(() => addChat((l) => [...l, { at: Date.now(), me: false, text: words("Undone: your Reel is back as it was before this change.") }])); }} className="rounded-[11px] border border-accent/60 px-3 py-2"><Text className="text-[13px] font-extrabold text-accent">{words("Undo")}</Text></Pressable>
          <Pressable onPress={() => setReview(false)} accessibilityLabel={words("Keep")} className="h-9 w-9 items-center justify-center rounded-[11px] bg-surface-2"><Text className="text-[14px] text-foreground">✕</Text></Pressable>
        </View>
      )}
      <KeepAsk open={keeping} onStay={() => setKeeping(false)} onKeep={keepEdit} onThrow={throwEdit} />
      <LeaveAsk open={leaving} onStay={() => setLeaving(false)} onLeave={() => { setLeaving(false); back(); }} />
      {!opened && <OpeningScreen at="clips" fresh={!!made} name={p.title} clips={p.clips.length} seconds={projectDuration(p.clips)} failed={!!playError} onRetry={() => { setPlayError(null); setOpenTry((n) => n + 1); setP((o) => (o ? { ...o } : o)); }} />}
    </View>
  );
}
