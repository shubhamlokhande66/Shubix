import { useAdPlan } from "../molecules/AdBanner";
import { showInterstitial } from "../../lib/ads";
import { useEffect, useState } from "react";
import { Image, Linking, Modal, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { LinearGradient as Fill } from "expo-linear-gradient";
import { router } from "expo-router";
import { VideoView, useVideoPlayer } from "expo-video";
import { SMALL_BUFFER } from "./CreateFlow";
import * as MediaLibrary from "expo-media-library/legacy";
import * as Sharing from "expo-sharing";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStudioText } from "@mobile/hooks";
import { Button, Chip, IconButton, ThemeLayer, colors, tell } from "@mobile/ui-mobile";
import type { IconName } from "@mobile/ui-core";
import { megabytes } from "@mobile/utils";
import { errorMessage } from "@mobile/api-client";
import type { ReelProject } from "@mobile/validations";
import { canUseSharedAndroidRenderer, cancelExport, exportReel, exportReelWithSharedRenderer, nativeExportGaps, type NativeLayerRow } from "../../lib/video";
import { FlowAnalyse } from "./CreateFlow";
import { notifyAway } from "../../lib/notify";
import { useThumb } from "../../lib/thumbs";
import { engine, keepAwake, type ExportChoice, type ExportOptions } from "../../lib/engine";
import { mobileApi } from "../../lib/api";

// the website's Exporting list: each line done once the Reel is that far
const STEPS: [IconName, string, number][] = [["search", "Preparing clips", 0.02], ["sparkle", "Applying effects", 0.3], ["image", "Rendering video", 0.85], ["music", "Finalizing audio", 1]];
const RES = [["720", "720p"], ["1080", "1080p"], ["4k", "4K"]] as const;
type Made = { uri: string; size: number; caption?: string };

/** Export (the website's Export Your Reel, Exporting and Reel Exported! screens): first the Reel's picture and the choices
 * (quality, frame rate, the size it will be, its file name, the watermark, without the song, Save to My Reels); what the
 * plan does not include is listed and taken out before the export (the app never sends people to buy), then the Reel made
 * into an MP4 on this phone (Cancel stops it), then the Reel to watch, Download, Share and the caption for the post. */

export function ExportScreen({ reel, onClose }: { reel: ReelProject | null; onClose: () => void }) {
  const words = useStudioText(), insets = useSafeAreaInsets();
  const [step, setStep] = useState<"choose" | "make" | "done">("choose"), [allowed, setAllowed] = useState<ExportOptions | null>(null);
  const [choice, setChoice] = useState<Required<Omit<ExportChoice, "fixLocked">>>({ res: "1080", fps: 30, noWatermark: false, noSong: false, myReels: true });
  const [pct, setPct] = useState(0), [done, setDone] = useState<Made | null>(null), [saved, setSaved] = useState(false), [notice, setNotice] = useState(""), [songTip, setSongTip] = useState(""), [failed, setFailed] = useState(false), [attempt, setAttempt] = useState(0);
  const player = useVideoPlayer(done?.uri ?? null, (p) => { p.bufferOptions = SMALL_BUFFER; p.loop = true; if (done) p.play(); });
  const first = reel?.clips[0], picture = useThumb(first?.uri, first?.kind === "image" ? "image" : "video");
  // the plans with ads: a full-screen ad once the Reel is made (never while editing)
  const { ads, adPlan } = useAdPlan(), full = Platform.OS === "android" ? ads.data?.admob?.interstitial ?? "" : "";
  const studio = !!reel?.studio, locked = allowed?.locked ?? [];
  // a new Reel: its choices first (a Studio Reel), the others start at once
  useEffect(() => { if (!reel) return; setDone(null); setSaved(false); setNotice(""); setFailed(false); setPct(0); setAllowed(null); setStep(reel.studio ? "choose" : "make"); }, [reel]);
  // what the plan allows, the size and the name, for these choices (the studio on this phone answers: no request to the server)
  useEffect(() => { if (reel?.studio && step === "choose") void engine.exportOptions(choice).then(setAllowed).catch(() => setAllowed(null)); }, [reel, step, choice]);
  useEffect(() => {
    if (!reel || step !== "make") return;
    let live = true;
    setPct(0); setDone(null); setSaved(false); setNotice(""); setFailed(false); setSongTip("");
    // A Studio Reel uses the Studio renderer, so its layers, masks, effects and keyframes survive the export.
    // Without the song: the song is left out (the clips' own sound too: a Reel's voice comes from the studio's mix)
    const silent = (p: ReelProject): ReelProject => ({ ...p, audioUri: undefined, clips: p.clips.map((c) => ({ ...c, muted: true })) });
    const make = async (): Promise<Made> => {
      if (reel.studio) {
        if (!engine.holds(reel.id)) throw new Error("The original Studio editing session is not available. Reopen this Reel from Fast Studio before exporting so its advanced effects and layers are preserved.");
        if (!(await engine.edit(reel))) throw new Error("Studio could not sync this edit. Your advanced effects have been kept; reopen the Reel in Fast Studio and try Export again.");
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
          const v = (await engine.checkExport(made.uri).catch(() => null))?.verdict ?? null;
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
      if (choice.noSong && reel.audioName) setSongTip(`in Instagram tap "Add audio" and choose "${reel.audioName.replace(/\.[^.]+$/, "")}" — start it at ${Math.floor((reel.settings?.start ?? 0) / 60)}:${String(Math.floor((reel.settings?.start ?? 0) % 60)).padStart(2, "0")}.`);
      if (canUseSharedAndroidRenderer(what)) return exportReelWithSharedRenderer(what, (p) => live && setPct(p));
      return exportReel(what, (p) => live && setPct(p));
    };
    keepAwake(true, words("Shubix is exporting your Reel"));
    const run = make();
    void run.catch(() => undefined).finally(() => keepAwake(false));
    run.then(async (r) => {
      if (!live) return;
      setPct(1); setDone(r); setStep("done"); if (adPlan && full) void showInterstitial(full); notifyAway(words("Reel Exported!"), words("Your Reel is ready"), "/reels");
      if (reel.studio && allowed?.myReels && choice.myReels) void engine.saveToMyReels(r.uri, allowed.fileName).then(() => tell(words("Saved to My Reels"), "success")).catch((e) => tell(errorMessage(e), "danger"));
      // saved to the gallery at once when allowed (a Photos permission error never undoes the export)
      try {
        if ((await MediaLibrary.requestPermissionsAsync(true)).granted) { await MediaLibrary.createAssetAsync(r.uri); if (live) setSaved(true); }
        else if (live) setNotice(words("Your Reel is ready. Allow Photos access to save it to your gallery."));
      } catch { if (live) setNotice(words("Your Reel is ready. You can still share it or save it later.")); }
    }).catch((e) => { if (live) { tell(errorMessage(e), "danger"); setNotice(words("Export failed. Your draft is still saved. Try again when you are ready.")); setFailed(true); } });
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
  const pro = (on?: boolean) => (on ? " · Pro" : "");
  const set = (patch: Partial<typeof choice>) => setChoice((c) => ({ ...c, ...patch }));
  const label = (s: string) => <Text className="px-1 text-[11px] font-bold uppercase tracking-[2px] text-muted">{words(s)}</Text>;
  const toggle = (title: string, sub: string, on: boolean, change: (v: boolean) => void, disabled = false) => (
    <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3">
      <View className="min-w-0 flex-1"><Text className="text-[14px] font-semibold text-foreground">{title}</Text>{!!sub && <Text className="text-[12px] text-muted">{sub}</Text>}</View>
      <Switch value={on} onValueChange={change} disabled={disabled} trackColor={{ true: colors.accent }} />
    </View>
  );
  return (
    <Modal visible={!!reel} animationType="slide" onRequestClose={step === "make" && !failed ? cancel : onClose} statusBarTranslucent>
      <ThemeLayer className="bg-background">
        <ScrollView contentContainerClassName="gap-4 px-5" contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 20 }}>
          {step === "choose" ? (
            <>
              <View className="flex-row items-center justify-between"><Text className="text-[22px] font-semibold text-foreground">{words("Export Your Reel")}</Text><IconButton icon="close" label={words("Close")} size={40} onPress={onClose} /></View>
              <View className="h-[220px] self-center overflow-hidden rounded-2xl bg-black" style={{ aspectRatio: 9 / 16 }}>{picture && <Image source={{ uri: picture }} resizeMode="cover" className="h-full w-full" />}</View>
              {label("Quality")}
              <View className="flex-row flex-wrap gap-2">{RES.filter(([r]) => !allowed?.res[r].off).map(([r, name]) => <Chip key={r} label={name + pro(allowed?.res[r].locked)} on={choice.res === r} onPress={() => set({ res: r })} />)}</View>
              {label("Frame rate")}
              <View className="flex-row flex-wrap gap-2">{([25, 30, 60] as const).map((f) => <Chip key={f} label={`${f} fps${f === 60 ? pro(allowed?.fps60Locked) : ""}`} on={choice.fps === f} onPress={() => set({ fps: f })} />)}</View>
              {!!allowed?.size && <Text className="px-1 text-[12.5px] text-muted">{allowed.size}</Text>}
              {!!allowed?.fileName && <Text className="px-1 text-[12.5px] text-muted">{words("File name")}: <Text className="font-semibold text-foreground">{allowed.fileName}</Text></Text>}
              {toggle(words("Remove Watermark"), allowed && !allowed.watermarkOff ? words("Paid plans can remove the watermark") : "", choice.noWatermark, (v) => set({ noWatermark: v }), !!allowed && !allowed.watermarkOff)}
              {allowed?.myReels && toggle(words("Save to My Reels"), allowed.myReelsNote, choice.myReels, (v) => set({ myReels: v }))}
              {toggle(words("Without the song"), words("Instagram may mute a song it has not cleared for your account. To use Instagram's own music, export without the song and add it there."), choice.noSong, (v) => set({ noSong: v }))}
              {locked.length > 0 && (
                <View className="gap-1 rounded-2xl border border-accent/30 bg-accent/5 px-4 py-3">
                  <Text className="text-[14px] font-semibold text-foreground">{words("Your Reel uses features your plan does not include")}</Text>
                  {locked.map((x) => <Text key={x.name} className="text-[12.5px] text-muted">• {x.name} · {x.need}</Text>)}
                  <Text className="mt-1 text-[12px] text-muted">{words("They are taken out when you export.")}</Text>
                </View>
              )}
              <Button full size="xl" icon="download" title={words(locked.length ? "Take them out and export" : "Export to phone")} onPress={() => setStep("make")} />
            </>
          ) : step === "make" ? (
            <>
              <FlowAnalyse title="Exporting" pct={pct} done={STEPS.filter(([, , at]) => pct >= at).length} status={words("Making your Reel…")} sub={words("This may take a few moments. Please keep this screen open.")} steps={STEPS.map(([i, t]) => [i, t])} />
              {!!notice && <Text accessibilityRole="alert" className="text-center text-[12px] text-danger">{notice}</Text>}
              {failed
                ? <><Button full title={words("Try export again")} onPress={() => setAttempt((n) => n + 1)} /><Button full variant="secondary" title={words("Back to your Reel")} onPress={onClose} /></>
                : <Button full variant="secondary" title={words("Cancel export")} onPress={cancel} />}
            </>
          ) : done && (
            <>
              <IconButton icon="back" label={words("Back to your Reel")} size={40} onPress={onClose} />
              {/* the mockup's "Reel ready · share": the Reel in the colour ring, its title, share to an app, the caption, make another */}
              <View className="self-center rounded-[24px] p-[2px]" style={{ height: 384, aspectRatio: 9 / 16 }}>
                <Fill colors={["#8b6cff", "#ff4f9a", "#ebc66e", "#2fd6f0"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 24 }]} />
              <View className="flex-1 overflow-hidden rounded-[22px] bg-black"><VideoView player={player} surfaceType="textureView" nativeControls contentFit="contain" style={{ flex: 1 }} /></View></View>
              <Text className="text-center font-display text-[28px] tracking-[-0.6px] text-foreground">{words("Your Reel is ready")}</Text>
              <View className="items-center gap-1"><Text className="text-[14px] font-semibold text-muted">{words(saved ? "Saved to your phone" : "Ready to share")}</Text><Text className="text-[12.5px] text-muted">{megabytes(done.size)}</Text>{!!notice && <Text accessibilityRole="alert" className="text-center text-[12px] text-muted">{notice}</Text>}</View>
              {!!songTip && (
                <View className="gap-2 rounded-2xl border border-accent/30 bg-accent/5 px-4 py-3">
                  <Text className="text-[14px] font-semibold text-foreground">{words("Add the song in Instagram")}</Text>
                  <Text selectable className="text-[13px] leading-5 text-foreground">{songTip.charAt(0).toUpperCase() + songTip.slice(1)}</Text>
                  <Button size="sm" variant="secondary" icon="music" title={words("Open Instagram")} onPress={() => void Linking.openURL("https://www.instagram.com/")} />
                </View>
              )}
              <View className="flex-row justify-center gap-4">
                {([["IG", "Instagram", ["#f58529", "#dd2a7b", "#8134af"]], ["▶", "YouTube", ["#ff0000", "#c4302b"]], ["WA", "WhatsApp", ["#25d366", "#128c7e"]], ["⋯", words("More"), ["#3a3550", "#6b5f8f"]]] as const).map(([mark, name, g]) => (
                  <Pressable key={name} accessibilityRole="button" accessibilityLabel={`${words("Share")}: ${name}`} onPress={() => void Sharing.shareAsync(done.uri, { mimeType: "video/mp4" })} className="items-center gap-1.5 active:scale-95">
                    <View className="h-14 w-14 items-center justify-center overflow-hidden rounded-[18px]"><Fill colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} /><Text className="text-[15px] font-extrabold text-white">{mark}</Text></View>
                    <Text className="text-[11.5px] font-semibold text-muted">{name}</Text>
                  </Pressable>
                ))}
              </View>
              <Button full size="xl" icon="upload" title={words("Share")} onPress={() => void Sharing.shareAsync(done.uri, { mimeType: "video/mp4" })} />
              <Button full size="lg" variant="secondary" icon={saved ? "check" : "download"} title={words(saved ? "Saved to Photos" : "Download")} onPress={() => void download()} />
              {!!done.caption && (
                <View className="gap-2 rounded-2xl border border-border bg-surface px-4 py-3">
                  <Text className="text-[14px] font-semibold text-foreground">{words("Caption for your Post")}</Text>
                  <Text selectable className="text-[13px] leading-5 text-foreground">{done.caption}</Text>
                  <Button variant="secondary" size="sm" title={words("Copy caption")} onPress={() => void Clipboard.setStringAsync(done.caption!).then(() => tell(words("Copied ✓"), "success"))} />
                </View>
              )}
              <Button full size="lg" variant="secondary" icon="plus" title={words("Make another Reel")} onPress={() => { onClose(); router.push("/create/music"); }} />
            </>
          )}
        </ScrollView>
      </ThemeLayer>
    </Modal>
  );
}
