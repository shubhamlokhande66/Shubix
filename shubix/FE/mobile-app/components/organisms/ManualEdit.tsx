import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { router } from "expo-router";
import type { ImagePickerAsset } from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQueryClient } from "@tanstack/react-query";
import { useText } from "@mobile/hooks";
import { Button, Icon, tell } from "@mobile/ui-mobile";
import { errorMessage } from "@mobile/api-client";
import { forgetKeptFiles, keepPickedAssets, saveProject } from "../../lib/projects";
import { pickInOrder } from "./Gallery";
import { Thumb } from "./CreateFlow";

/** Manual edit (the + sheet's second way, the website's /create/manual, board Phone-1, 2026-12-13): videos and photos
 * picked in the order they should play go on the timeline whole, each with its own sound; no song, nothing cut by
 * Shubix. "Open the editor" keeps them with a new Reel and opens it. */
const PHOTO_SECONDS = 5;   // as a photo kept in a Reel (lib/projects keepPickedAssets)
const MAX_SECONDS = 180;
const secsOf = (m: ImagePickerAsset) => (m.type === "image" ? PHOTO_SECONDS : Math.max(0.5, (m.duration || 5000) / 1000));
const fmt = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

export function ManualEdit() {
  const text = useText(), insets = useSafeAreaInsets(), queryClient = useQueryClient();
  const [media, setMedia] = useState<ImagePickerAsset[]>([]), [busy, setBusy] = useState(false);
  const total = media.reduce((t, m) => t + secsOf(m), 0);
  const add = async () => {
    const got = await pickInOrder({ kind: "both", limit: Math.max(1, 30 - media.length) });
    if (got?.length) setMedia((was) => [...was, ...got.filter((g) => !was.some((w) => w.uri === g.uri))]);
  };
  const move = (i: number, by: number) => setMedia((was) => { const j = i + by; if (j < 0 || j >= was.length) return was; const n = [...was]; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const nameOf = (m: ImagePickerAsset, i: number) => m.fileName ?? `${i + 1}`;

  async function open() {
    if (!media.length || busy) return;
    setBusy(true);
    const id = `reel-${Date.now()}`;
    try {
      // the clips whole, in this order, up to 3 minutes (a longer one is cut where the Reel ends)
      let at = 0;
      const clips = (await keepPickedAssets(id, media)).flatMap((c) => {
        if (at >= MAX_SECONDS - 0.1) return [];
        const len = Math.min(c.end - c.start, MAX_SECONDS - at); at += len;
        return [{ ...c, end: c.start + len }];
      });
      const when = new Date().toISOString();
      await saveProject({ id, title: text("manual.title"), kind: "music", clips, overlays: [], studio: false, manual: true, createdAt: when, updatedAt: when, status: "draft", settings: { start: 0, length: Math.round(at) } });
      await queryClient.invalidateQueries({ queryKey: ["drafts"] });
      tell(text("manual.ready"), "success");
      router.replace({ pathname: "/editor", params: { id } });
    } catch (e) {
      forgetKeptFiles(id); setBusy(false);
      tell(errorMessage(e) || text("manual.failed"), "danger");
    }
  }

  return (
    <View className="flex-1 bg-background">
      <ScrollView contentContainerClassName="gap-4 px-4 pb-44 pt-4" showsVerticalScrollIndicator={false}>
        <View className="flex-row items-center gap-3">
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} accessibilityRole="button" accessibilityLabel={text("common.back")} className="h-11 w-11 items-center justify-center rounded-full border border-border">
            <Icon name="back" size={18} color="foreground" />
          </Pressable>
          <Text accessibilityRole="header" className="flex-1 font-display text-[22px] font-extrabold text-foreground">{text("manual.title")}</Text>
        </View>
        <Text className="text-[13.5px] text-muted">{media.length ? text("manual.clips") : text("manual.empty")}</Text>
        {!media.length ? (
          <Pressable onPress={add} accessibilityRole="button" accessibilityLabel={text("manual.add")}
            className="min-h-[240px] items-center justify-center gap-2 rounded-[22px] border-2 border-dashed border-accent/55 bg-accent/5 p-6">
            <View className="h-14 w-14 items-center justify-center rounded-2xl bg-accent"><Icon name="plus" size={26} stroke={2.4} color="onAccent" /></View>
            <Text className="text-[16px] font-bold text-foreground">{text("manual.add")}</Text>
          </Pressable>
        ) : (
          <View className="flex-row flex-wrap gap-2">
            {media.map((m, i) => (
              <View key={m.uri} className="aspect-[3/4] w-[31.5%] overflow-hidden rounded-[14px] border border-border bg-raised">
                <Thumb uri={m.uri} kind={m.type === "image" ? "image" : "video"} />
                <View className="absolute left-1.5 top-1.5 h-6 w-6 items-center justify-center rounded-full bg-accent"><Text className="text-[11.5px] font-extrabold text-on-accent">{i + 1}</Text></View>
                <Pressable onPress={() => setMedia((was) => was.filter((x) => x.uri !== m.uri))} accessibilityRole="button" accessibilityLabel={text("manual.remove", { name: nameOf(m, i) })}
                  className="absolute right-1 top-1 h-8 w-8 items-center justify-center rounded-full bg-black/60"><Icon name="close" size={14} stroke={2.2} color="#fff" /></Pressable>
                <View className="absolute inset-x-0 bottom-0 flex-row items-center gap-1 bg-black/55 p-1.5">
                  <Pressable disabled={!i} onPress={() => move(i, -1)} accessibilityRole="button" accessibilityLabel={text("manual.left", { name: nameOf(m, i) })} className={`h-7 w-7 items-center justify-center rounded-full bg-black/45 ${i ? "" : "opacity-30"}`}><Icon name="prev" size={13} color="#fff" /></Pressable>
                  <Text className="flex-1 text-center text-[11px] font-bold text-white">{fmt(secsOf(m))}</Text>
                  <Pressable disabled={i === media.length - 1} onPress={() => move(i, 1)} accessibilityRole="button" accessibilityLabel={text("manual.right", { name: nameOf(m, i) })} className={`h-7 w-7 items-center justify-center rounded-full bg-black/45 ${i === media.length - 1 ? "opacity-30" : ""}`}><Icon name="next" size={13} color="#fff" /></Pressable>
                </View>
              </View>
            ))}
            <Pressable onPress={add} accessibilityRole="button" accessibilityLabel={text("manual.addMore")} className="aspect-[3/4] w-[31.5%] items-center justify-center gap-1 rounded-[14px] border-2 border-dashed border-border">
              <Icon name="plus" size={20} color="muted" /><Text className="text-[12.5px] font-bold text-muted">{text("manual.addMore")}</Text>
            </Pressable>
          </View>
        )}
        {!!media.length && (
          <View className="gap-1 rounded-[16px] border border-border bg-raised p-3.5">
            <Text className="text-[14px] font-bold text-foreground">{text("manual.sum", { n: String(media.length), len: fmt(Math.min(total, MAX_SECONDS)) })}</Text>
            <Text className="text-[12.5px] text-muted">{text("manual.how")}</Text>
            {total > MAX_SECONDS && <Text className="text-[12.5px] font-semibold text-warning">{text("manual.long")}</Text>}
          </View>
        )}
        <Pressable onPress={() => router.replace("/create/music")} accessibilityRole="link" className="flex-row flex-wrap gap-1">
          <Text className="text-[12.5px] text-muted">{text("manual.auto")}</Text><Text className="text-[12.5px] font-extrabold text-accent">{text("manual.autoLink")}</Text>
        </Pressable>
      </ScrollView>
      <View className="absolute inset-x-0 bottom-0 gap-1.5 border-t border-border bg-bar px-4 pt-3" style={{ paddingBottom: Math.max(12, insets.bottom + 8) }}>
        <Button title={text("manual.open")} onPress={open} full loading={busy} disabled={!media.length} />
        <Text className="text-center text-[11.5px] text-muted">{text("manual.free")}</Text>
      </View>
    </View>
  );
}
