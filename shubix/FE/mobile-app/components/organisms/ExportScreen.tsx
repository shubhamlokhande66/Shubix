import { ReviewPrompt } from "./ReviewPrompt";
import { useAdPlan } from "../molecules/AdBanner";
import { showInterstitial } from "../../lib/ads";
import { useEffect, useState } from "react";
import { Image, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { LinearGradient as Fill } from "expo-linear-gradient";
import { router } from "expo-router";
import { VideoView, useVideoPlayer } from "expo-video";
import { SMALL_BUFFER } from "./CreateFlow";
import * as MediaLibrary from "expo-media-library/legacy";
import * as Sharing from "expo-sharing";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStudioText } from "@mobile/hooks";
import { Directory, File, Paths } from "expo-file-system";
import { planGateAsk, reelFileName } from "@mobile/core/lib/make-flow";
import { noSongTipFor } from "@mobile/video-engine";
import { Button, Chip, IconButton, ThemeLayer, askAction, colors, tell } from "@mobile/ui-mobile";
import { PLAN_NAME, type PlanId } from "@mobile/core/lib/plan-locks";
import { errorMessage } from "@mobile/api-client";
import type { ReelProject } from "@mobile/validations";
import { canUseSharedAndroidRenderer, cancelExport, exportReel, exportReelWithSharedRenderer, nativeExportGaps, type NativeLayerRow } from "../../lib/video";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";
import { notifyAway } from "../../lib/notify";
import { useThumb } from "../../lib/thumbs";
import { engine, keepAwake, type ExportChoice, type ExportOptions } from "../../lib/engine";
import { mobileApi } from "../../lib/api";

/** the exported Reel under the name shown above it ("File name": the Reel's own, as the website's download), not the
 * render's (draft-….mp4 in the gallery: QA 2026-12-18). Moved, not copied (instant for a big file), each export into a
 * folder of its own so two with one name never meet; anything wrong: the file as it was */
async function namedAs<T extends { uri: string }>(r: T, name?: string): Promise<T> {
  const clean = name?.replace(/[\\/:*?"<>|]+/g, "").trim();
  if (!clean) return r;
  try {
    const dir = new Directory(Paths.cache, "exports", String(Date.now())); dir.create({ intermediates: true, idempotent: true });
    // (a plain path stays a plain path: My Reels reads it as one)
    const plain = !r.uri.startsWith("file:"), from = new File(plain ? `file://${r.uri}` : r.uri);
    const to = new File(dir, clean); await from.move(to);
    if (!to.exists) return r;
    return { ...r, uri: plain ? decodeURIComponent(to.uri.replace(/^file:\/\//, "")) : to.uri };
  } catch { return r; }
}

/** Exporting's ring (board BS-Phone 9, the same as Making's): gold progress round a dark circle with the Shubix scene */
function ExportRing({ pct }: { pct: number }) {
  const size = 200, band = 12, r = (size - band) / 2, len = 2 * Math.PI * r;
  return (
    <View className="mt-5 items-center justify-center self-center" style={{ width: size, height: size }}>
      <Svg width={size} height={size} style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <Defs><RadialGradient id="xscene" cx="40%" cy="40%" r="55%"><Stop offset="0" stopColor="#2fd6f0" stopOpacity={0.7} /><Stop offset="1" stopColor="#0e3a4f" stopOpacity={0.7} /></RadialGradient></Defs>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="rgba(255,255,255,0.08)" strokeWidth={band} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke="#ebc66e" strokeWidth={band} fill="none" strokeDasharray={len} strokeDashoffset={len * (1 - Math.max(0, Math.min(1, pct)))} />
        <Circle cx={size / 2} cy={size / 2} r={88} fill="#0a0910" />
        <Circle cx={size / 2} cy={size / 2} r={88} fill="url(#xscene)" />
      </Svg>
      <Text className="font-display text-[40px] font-extrabold text-white" style={{ textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 20, textShadowOffset: { width: 0, height: 4 } }}>{Math.round(pct * 100)}%</Text>
    </View>
  );
}
/** the board's buttons: gold (dark words) or outlined */
function Btn({ title, gold, onPress, h = 46 }: { title: string; gold?: boolean; onPress: () => void; h?: number }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={{ height: h }}
      className={`flex-1 items-center justify-center rounded-[14px] px-2 active:opacity-80 ${gold ? "bg-accent" : "border border-border"}`}>
      <Text numberOfLines={1} className={`font-extrabold ${h < 46 ? "text-[13px]" : "text-[15px]"} ${gold ? "text-onAccent" : "text-foreground"}`}>{title}</Text>
    </Pressable>
  );
}
const RES = [["720", "720p"], ["1080", "1080p"], ["4k", "4K"]] as const;
type Made = { uri: string; size: number; caption?: string };
/** the Reel's length as the board writes it (0:27) */
const secondsOf = (p: ReelProject | null) => p?.clips.reduce((a, c) => a + (c.end - c.start) / (c.speed || 1), 0) ?? 0;
const clock = (p: ReelProject | null) => { const t = Math.round(secondsOf(p)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`; };

/** Export (the website's Export Your Reel, Exporting and Reel Exported! screens): first the Reel's picture and the choices
 * (quality, frame rate, the size it will be, its file name, the watermark, without the song, Save to My Reels); what the
 * plan does not include is listed and taken out before the export (the app never sends people to buy), then the Reel made
 * into an MP4 on this phone (Cancel stops it), then the Reel to watch, Download, Share and the caption for the post. */

/** Format (board 38): the shape the Reel is posted in; it is edited 1:1 */
/** the studio's export sizes (engine/brain/host.ts XQ) */
const QUALITY = { "720": { scale: 2 / 3, bitrate: 6e6 }, "1080": { scale: 1, bitrate: 12e6 }, "4k": { scale: 2, bitrate: 35e6 } };
const FORMATS: [string, string][] = [["9:16", "Reels"], ["1:1", "Post"], ["4:5", "Feed"], ["16:9", "YouTube"]];
const RATIO: Record<string, number> = { "9:16": 9 / 16, "1:1": 1, "4:5": 4 / 5, "16:9": 16 / 9 };
export function ExportScreen({ reel, format, onFormat, onClose }: { reel: ReelProject | null; format?: string; onFormat?: (a: string) => void; onClose: () => void }) {
  const words = useStudioText(), insets = useSafeAreaInsets();
  const [step, setStep] = useState<"choose" | "make" | "done">("choose"), [allowed, setAllowed] = useState<ExportOptions | null>(null);
  // the file's name: the Reel's own, as the website's (Shared/core make-flow.ts reelFileName), shown at once and kept by the file
  const fileName = reelFileName(reel?.title);
  const [choice, setChoice] = useState<Required<Omit<ExportChoice, "fixLocked" | "seconds">>>({ res: "1080", fps: 30, noWatermark: false, noSong: false, myReels: false });   // (Save to My Reels off for every Reel: the person turns it on, owner 2026-12-12)
  const [checking, setChecking] = useState(false);   // the finished video read back (export check): said, not a still 99%
  const [pct, setPct] = useState(0), [done, setDone] = useState<Made | null>(null), [saved, setSaved] = useState(false), [notice, setNotice] = useState(""), [songTip, setSongTip] = useState(""), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  const player = useVideoPlayer(done?.uri ?? null, (p) => { p.bufferOptions = SMALL_BUFFER; p.loop = true; if (done) p.play(); });
  const first = reel?.clips[0], picture = useThumb(first?.uri, first?.kind === "image" ? "image" : "video");
  // the plans with ads: a full-screen ad once the Reel is made (never while editing)
  const { ads, adPlan } = useAdPlan(), full = Platform.OS === "android" ? ads.data?.admob?.interstitial ?? "" : "";
  const studio = !!reel?.studio, locked = allowed?.locked ?? [];
  // a new Reel: its choices first (a Studio Reel), the others start at once
  const rid = reel?.id;   // (the same Reel with another Format: its choices stay)
  useEffect(() => { if (!reel) return; setDone(null); setSaved(false); setNotice(""); setFailed(false); setPct(0); setAllowed(null); setStep(reel.studio ? "choose" : "make"); }, [rid]); // eslint-disable-line react-hooks/exhaustive-deps
  // what the plan allows, the size and the name, for these choices (the studio on this phone answers: no request to the server)
  useEffect(() => { if (reel?.studio && step === "choose") void engine.exportOptions({ ...choice, seconds: secondsOf(reel) }).then(setAllowed).catch(() => setAllowed(null)); }, [reel, step, choice]);
  useEffect(() => {
    if (!reel || step !== "make") return;
    let live = true;
    setPct(0); setDone(null); setSaved(false); setNotice(""); setFailed(false); setSongTip("");
    // A Studio Reel uses the Studio renderer, so its layers, masks, effects and keyframes survive the export.
    // Without the song: the song is left out (the clips' own sound too: a Reel's voice comes from the studio's mix)
    const silent = (p: ReelProject): ReelProject => ({ ...p, audioUri: undefined, clips: p.clips.map((c) => ({ ...c, muted: true })) });
    const make = async (): Promise<Made> => {
      if (reel.studio) {
        const held = engine.holds(reel.id);
        if (!held || !(await engine.edit(reel))) {
          // a Reel opened again after the app was closed (the studio holds only the Reel it made since), or changed so the studio cannot take it back: the phone's own
          // renderer makes it from the saved Reel, with the plan's rules (watermark, quality, frame rate) as the studio
          // applies them (engine/brain/host.ts exportPlan). It refused before: "Reopen this Reel from Fast Studio" (2026-12-16)
          const o = allowed ?? await engine.exportOptions(choice).catch(() => null);
          const res = (([choice.res, "1080", "720"] as const).find((r) => o && !o.res[r]?.locked) ?? "720") as keyof typeof QUALITY;
          const fps = choice.fps > 30 && (!o || o.fps60Locked) ? 30 : choice.fps;
          const plan = { watermark: !(o?.watermarkOff && choice.noWatermark), fps, bitrate: QUALITY[res].bitrate * (fps > 30 ? 1.5 : 1), scale: QUALITY[res].scale };
          // (also when the studio cannot take the phone's changes back: its layers still go in)
          const rows = held ? await engine.tool("layerList").catch(() => []) : [], layers = Array.isArray(rows) ? rows as NativeLayerRow[] : [];
          return exportReel(choice.noSong ? silent(reel) : reel, (p) => live && setPct(p), { mix: null, layers, plan });
        }
        // the Reel's sound from the brain, the picture and its layers from the phone's export
        const { path, plan, tip } = await engine.exportMix(`${reel.id}-mix.wav`, { ...choice, fixLocked: true }); // the person saw the list and chose Export
        if (tip) setSongTip(tip);
        const rows = await engine.tool("layerList"), layers = Array.isArray(rows) ? rows as NativeLayerRow[] : [];
        const gaps = nativeExportGaps(reel, layers);
        if (gaps.length) tell(words("This export leaves out: {gaps}", { gaps: gaps.join(", ") }), "info");
        // the video read back and checked against the edit; a renderer fault (a stalled decoder, black where footage
        // belongs, a short file) is made once more. A finished Reel is never thrown away: a second miss keeps it.
        const once = () => exportReel(choice.noSong && !path ? silent(reel) : reel, (p) => live && setPct(p), { mix: path, layers, plan });
        const checked = async (made: Made, take: number) => {
          if (live) setChecking(true);
          const v = (await engine.checkExport(made.uri).catch(() => null).finally(() => { if (live) setChecking(false); }))?.verdict ?? null;
          if (v && !v.ok) void mobileApi.reelLog(reel.id, { step: "export", msg: `Export check (take ${take}): ${v.problems.map((x) => x.msg).join(" ")}`.slice(0, 500), data: { ...v, take } }).catch(() => undefined);
          return v;
        };
        const made = await once(), first = await checked(made, 1);
        if (!first?.retake || !live) return made;
        tell(words("Fixing a glitch in the video…"), "info"); setPct(0);
        const again = await once(), second = await checked(again, 2);
        // (said where, not "a part may not look right": the review with ChatGPT, 2026-11-20)
        if (second && !second.ok) { const at = second.problems.find((x) => typeof x.at === "number")?.at, what = second.problems[0]?.code;
          tell(typeof at === "number" ? words(what === "frozen" ? "Your Reel is ready. Check it at {t}: the picture may stop there." : "Your Reel is ready. Check it at {t}: it may go dark there.", { t: `${Math.floor(at / 60)}:${String(Math.floor(at % 60)).padStart(2, "0")}` }) : words("Your Reel is ready. Watch it once before you share it: its length came out a little different."), "info"); }
        return again;
      }
      const what = choice.noSong ? silent(reel) : reel;
      if (choice.noSong && reel.audioName) setSongTip(noSongTipFor({ song: reel.audioName, start: reel.settings?.start ?? 0 }));   // (video-engine songTip.ts, as the studio's)
      if (canUseSharedAndroidRenderer(what)) return exportReelWithSharedRenderer(what, (p) => live && setPct(p));
      return exportReel(what, (p) => live && setPct(p));
    };
    keepAwake(true, words("Shubix is exporting your Reel"));
    const run = make();
    void run.catch(() => undefined).finally(() => keepAwake(false));
    run.then(async (made) => {
      if (!live) return;
      const r = await namedAs(made, fileName);
      setPct(1); setDone(r); setStep("done"); if (adPlan && full) void showInterstitial(full); notifyAway(words("Reel Exported!"), words("Your Reel is ready"), "/reels");
      if (reel.studio && allowed?.myReels && choice.myReels) void engine.saveToMyReels(r.uri, fileName).then(() => tell(words("Saved to My Reels"), "success")).catch((e) => tell(errorMessage(e), "danger"));
      // saved to the gallery at once when allowed (a Photos permission error never undoes the export)
      try {
        if ((await MediaLibrary.requestPermissionsAsync(true)).granted) { await MediaLibrary.createAssetAsync(r.uri); if (live) { setSaved(true); tell(words("Saved to your phone"), "success"); } }
        else if (live) setNotice(words("Your Reel is ready. Allow Photos access to save it to your gallery."));
      } catch { if (live) setNotice(words("Your Reel is ready. You can still share it or save it later.")); }
    }).catch((e) => {
      // the video engine's own words ("Muxer error") are for the Reel's log; the person reads ours
      const engineFault = (e as { code?: string } | null)?.code === "E_EXPORT";
      if (engineFault) void mobileApi.reelLog(reel.id, { step: "export", msg: `Export failed: ${errorMessage(e)}`.slice(0, 500), data: { platform: "android", shots: reel.clips.length } }).catch(() => undefined);
      if (live) { tell(engineFault ? words("The video could not be made on this phone. Please try again.") : errorMessage(e), "danger"); setNotice(words("Export failed. Your draft is still saved. Try again when you are ready.")); setFailed(true); } });
    return () => { live = false; };
  }, [step, attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cancel (and Android back) while it is made: stopped, back to the Reel
  const cancel = () => { void cancelExport(); onClose(); };
  const download = async () => {
    if (!done) return;
    try {
      if (!(await MediaLibrary.requestPermissionsAsync(true)).granted) return tell(words("Allow Shubix to save to your Photos in the phone's settings."), "info");
      await MediaLibrary.createAssetAsync(done.uri); setSaved(true); tell(words("Saved to your phone"), "success");
    } catch { tell(words("Couldn't save to Photos. Your exported video is still available to Share."), "danger"); }
  };
  // the plan a locked choice needs, by its name (as the website: 4K is Pro, 1080p and 60 fps are Editor); it said "Pro" for all
  const pro = (on?: boolean, need: PlanId = "creator") => (on ? ` · ${PLAN_NAME[need]}` : "");
  const planOf = (need: string) => PLAN_NAME[need as PlanId] ?? need;
  // Export with things the plan does not include: asked first, as the website's export (planGate): Upgrade Now (the plans,
  // the Reel kept) or take them out and export. It exported at once before, the 1080p a Free plan does not have taken out
  // without a word (owner 2026-12-17)
  const go = async () => {
    if (!locked.length) return setStep("make");
    const g = planGateAsk(locked);   // (Shared/core make-flow.ts, the website's planGate words)
    const v = await askAction({ title: words(g.title), body: g.list.map((x) => `• ${x}`).join("\n") + "\n" + words(g.note), ok: words(g.ok), cancel: words(g.upgrade) });
    if (v === 0) setStep("make"); else if (v === 1) router.push("/credits");
  };
  const set = (patch: Partial<typeof choice>) => setChoice((c) => ({ ...c, ...patch }));
  const label = (s: string) => <Text className="px-1 text-[11px] font-bold uppercase tracking-[2px] text-muted">{words(s)}</Text>;
  const toggle = (title: string, sub: string, on: boolean, change: (v: boolean) => void, disabled = false) => (
    <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3">
      <View className="min-w-0 flex-1"><Text className="text-[14px] font-semibold text-foreground">{title}</Text>{!!sub && <Text className="text-[12px] text-muted">{sub}</Text>}</View>
      <Switch value={on} onValueChange={change} disabled={disabled} trackColor={{ true: colors.accent }} />
    </View>
  );
  return (
    <>
    <Modal visible={!!reel} animationType="slide" onRequestClose={step === "make" && !failed ? cancel : onClose} statusBarTranslucent>
      <ThemeLayer className="bg-background">
        <ScrollView contentContainerClassName="gap-4 px-5" contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }}>
          {step === "choose" ? (
            <>
              <View className="flex-row items-center justify-between"><Text className="text-[22px] font-semibold text-foreground">{words("Export Your Reel")}</Text><IconButton icon="close" label={words("Close")} size={40} onPress={onClose} /></View>
              <View className="h-[220px] self-center overflow-hidden rounded-2xl bg-black" style={{ aspectRatio: RATIO[format ?? ""] ?? 9 / 16 }}>{picture && <Image source={{ uri: picture }} resizeMode="cover" className="h-full w-full" />}</View>
              {onFormat && <>{label("Format")}
                <View className="flex-row gap-2">{FORMATS.map(([a, n]) => (
                  <Pressable key={a} onPress={() => onFormat(a)} accessibilityRole="radio" accessibilityState={{ checked: format === a }}
                    className={`min-h-[50px] flex-1 items-center justify-center rounded-[12px] border ${format === a ? "border-accent bg-accent/15" : "border-border bg-surface-2"}`}>
                    <Text className={`text-[13.5px] font-bold ${format === a ? "text-accent" : "text-foreground"}`}>{a}</Text><Text className="text-[10.5px] font-semibold text-muted">{words(n)}</Text>
                  </Pressable>))}</View></>}
              {label("Quality")}
              <View className="flex-row flex-wrap gap-2">{RES.filter(([r]) => !allowed?.res[r].off).map(([r, name]) => <Chip key={r} label={name + pro(allowed?.res[r].locked, r === "4k" ? "pro" : "creator")} on={choice.res === r} onPress={() => set({ res: r })} />)}</View>
              {label("Frame rate")}
              <View className="flex-row flex-wrap gap-2">{([25, 30, 60] as const).map((f) => <Chip key={f} label={`${f} fps${f === 60 ? pro(allowed?.fps60Locked) : ""}`} on={choice.fps === f} onPress={() => set({ fps: f })} />)}</View>
              {!!allowed?.size && <Text className="px-1 text-[12.5px] text-muted">{allowed.size}</Text>}
              {!!reel?.studio && <Text className="px-1 text-[12.5px] text-muted">{words("File name")}: <Text className="font-semibold text-foreground">{fileName}</Text></Text>}
              {toggle(words("Remove Watermark"), allowed && !allowed.watermarkOff ? words("Paid plans can remove the watermark") : "", choice.noWatermark, (v) => set({ noWatermark: v }), !!allowed && !allowed.watermarkOff)}
              {allowed?.myReels && toggle(words("Save to My Reels"), allowed.myReelsNote, choice.myReels, (v) => set({ myReels: v }))}
              {toggle(words("Without the song"), words("Instagram may mute a song it has not cleared for your account. To use Instagram's own music, export without the song and add it there."), choice.noSong, (v) => set({ noSong: v }))}
              {locked.length > 0 && (
                <View className="gap-1 rounded-2xl border border-accent/30 bg-accent/5 px-4 py-3">
                  <Text className="text-[14px] font-semibold text-foreground">{words("Your Reel uses features your plan does not include")}</Text>
                  {locked.map((x) => <Text key={x.name} className="text-[12.5px] text-muted">• {x.name} · {planOf(x.need)}</Text>)}
                  <Text className="mt-1 text-[12px] text-muted">{words("They are taken out when you export.")}</Text>
                </View>
              )}
              <Button full size="xl" icon="download" title={words("Export to phone")} onPress={() => void go()} />
            </>
          ) : step === "make" ? (
            // board BS-Phone 9, Exporting: the ring, what is made (quality · frame rate · length), Cancel export at the bottom
            <>
              <Text className="font-display text-[17px] font-extrabold text-foreground">{words("Exporting")}</Text>
              <ExportRing pct={pct} />
              <View className="items-center gap-1"><Text className="text-center font-display text-[23px] font-extrabold text-foreground">{words("Shubix is exporting your Reel")}</Text><Text className="text-center text-[13.5px] text-muted">{checking ? words("Checking every second of your Reel…") : words("This may take a few moments. Please keep this screen open.")}</Text></View>
              <View className="self-center rounded-lg bg-accent/15 px-2.5 py-1"><Text className="text-[11.5px] font-extrabold text-accent">{`${choice.res === "4k" ? "4K" : choice.res + "p"} · ${choice.fps} fps · ${clock(reel)}`}</Text></View>
              <View className="flex-row items-center gap-3 rounded-[14px] border border-border bg-surface px-3 py-2.5">
                <View className="h-5 w-9 flex-row items-end gap-[3px]">{[0.5, 0.9, 0.6, 1, 0.7].map((h, i) => <View key={i} className={`w-1 rounded-sm ${i === 2 ? "bg-[#ff4f9a]" : "bg-accent"}`} style={{ height: `${h * 100}%` }} />)}</View>
                <Text className="flex-1 text-[12.5px] text-muted">{words("Written straight to your phone, any length: nothing is lost if it takes a while.")}</Text>
              </View>
              {!!notice && <Text accessibilityRole="alert" className="text-center text-[12px] text-danger">{notice}</Text>}
              <View className="mt-6 gap-2">
                {failed
                  ? <><Btn gold h={52} title={words("Try export again")} onPress={() => setAttempt((n) => n + 1)} /><Btn h={52} title={words("Back to your Reel")} onPress={onClose} /></>
                  : <Btn h={52} title={words("Cancel export")} onPress={cancel} />}
              </View>
            </>
          ) : done && (
            // board BS-Phone 9, Reel Exported!: the Reel in the colour ring, Share / Instagram / Download, the caption, then
            // Make another Reel or back to this one
            <>
              <View className="flex-row items-center gap-3"><IconButton icon="back" label={words("Back to your Reel")} size={38} onPress={onClose} /><Text className="font-display text-[17px] font-extrabold text-foreground">{words("Reel Exported!")}</Text></View>
              <View className="self-center rounded-[22px] p-[1.5px]" style={{ width: 196, aspectRatio: 9 / 16 }}>
                <Fill colors={["#8b6cff", "#ff4f9a", "#ebc66e", "#2fd6f0"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 22 }]} />
                <View className="flex-1 rounded-[20.5px] bg-background p-[3.5px]"><View className="flex-1 overflow-hidden rounded-[17px] bg-black"><VideoView player={player} surfaceType="textureView" nativeControls contentFit="cover" style={{ flex: 1 }} /></View></View>
              </View>
              <Text className="text-center font-display text-[23px] font-extrabold text-foreground">{words("Your Reel is ready")}</Text>
              {!!notice && <Text accessibilityRole="alert" className="text-center text-[12px] text-muted">{notice}</Text>}
              {!!songTip && (
                <View className="gap-2 rounded-2xl border border-accent/30 bg-accent/5 px-4 py-3">
                  <Text className="text-[14px] font-semibold text-foreground">{words("Add the song in Instagram")}</Text>
                  <Text selectable className="text-[13px] leading-5 text-foreground">{songTip.charAt(0).toUpperCase() + songTip.slice(1)}</Text>
                  <Button size="sm" variant="secondary" icon="music" title={words("Open Instagram")} onPress={() => void Linking.openURL("https://www.instagram.com/")} />
                </View>
              )}
              <View className="flex-row gap-2">
                <Btn gold title={words("Share")} onPress={() => void Sharing.shareAsync(done.uri, { mimeType: "video/mp4" })} />
                <Btn title="Instagram" onPress={() => void Sharing.shareAsync(done.uri, { mimeType: "video/mp4", dialogTitle: "Instagram" })} />
                <Btn title={words(saved ? "Saved" : "Download")} onPress={() => void download()} />
              </View>
              {!!done.caption && (
                <View className="gap-1.5 rounded-[14px] border border-border bg-surface p-3">
                  <Text className="text-[13px] font-bold text-muted">{words("Caption for your Post")}</Text>
                  <Text selectable className="text-[13px] leading-5 text-muted">{done.caption}</Text>
                  <Pressable accessibilityRole="button" onPress={() => void Clipboard.setStringAsync(done.caption!).then(() => tell(words("Copied ✓"), "success"))}><Text className="text-[13px] font-extrabold text-foreground">{words("Copy caption")}</Text></Pressable>
                </View>
              )}
              <View className="flex-row gap-2">
                <Btn h={42} title={words("Make another Reel")} onPress={() => { onClose(); router.push("/create/music"); }} />
                <Btn h={42} title={words("Back to your Reel")} onPress={onClose} />
              </View>
            </>
          )}
        </ScrollView>
      </ThemeLayer>
    </Modal>
    {/* board BS-Phone 9: How was your Reel?, a moment after the export */}
    <ReviewPrompt reelId={done && reel ? reel.id : null} />
    </>
  );
}
