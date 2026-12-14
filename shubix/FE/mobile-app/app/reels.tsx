import { safeMessage } from "@mobile/utils";
import { useEffect, useState } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { ActivityIndicator, Modal, Pressable, Share, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { LinearGradient as Fill } from "expo-linear-gradient";
import { useQuery } from "@tanstack/react-query";
import * as MediaLibrary from "expo-media-library/legacy";
import { useVideoPlayer, VideoView } from "expo-video";
import { SMALL_BUFFER } from "../components/organisms/CreateFlow";
import { useText } from "@mobile/hooks";
import { Badge, Button, Card, EmptyState, Gold, Icon, IconButton, Page, ReelCover, Segmented, colors, confirmAction, tell } from "@mobile/ui-mobile";
import type { CloudReel } from "@mobile/types";
import { clock, formatRelative, megabytes, videoQuality } from "@mobile/utils";
import { AdBanner } from "../components/molecules/AdBanner";
import { PublishPanel } from "../components/organisms/PublishPanel";
import { mobileApi } from "../lib/api";
import { useDraftThumbs } from "../lib/thumbs";
import { useDraftActions, useDrafts } from "../lib/data";
import { open } from "../lib/navigate";
import type { MobileProject } from "../lib/projects";

/** My Reels (the website's app/reels/page.tsx): Drafts are the Reels being made, kept on this phone; Saved are the
 * finished Reels kept in the account (watch, save to the phone, share a link, delete). Every text: Admin → CMS → My Reels. */
export default function ReelsScreen() {
  const text = useText(), drafts = useDrafts();
  // All, Ready (made by Shubix), Drafts (never made): the Reels on this phone; Saved: the ones exported to the account
  const want = useLocalSearchParams<{ tab?: string }>().tab;
  const [tab, setTab] = useState<Tab>(want === "saved" || want === "ready" || want === "drafts" ? want : "all");
  const ready = drafts?.filter((d) => statusOf(d) !== "draft"), notMade = drafts?.filter((d) => statusOf(d) === "draft");
  const shown = tab === "ready" ? ready : tab === "drafts" ? notMade : drafts;
  const saved = useQuery({ queryKey: ["cloud-reels"], queryFn: mobileApi.reels, staleTime: 0, retry: false });
  // back from connecting Instagram or YouTube in the browser (shubix://reels?tab=saved&social=…&result=…)
  const { social, result } = useLocalSearchParams<{ social?: string; result?: string }>();
  useEffect(() => {
    if (!social || !result) return;
    const name = social === "youtube" ? "YouTube" : "Instagram";
    tell(result === "ok" ? `${name} connected. Choose a Reel and press its Publish button.` : result === "cancelled" ? `${name} was not connected.` : `${name} could not be connected. Please try again.`, result === "ok" ? "info" : "danger");
    setTab("saved");
  }, [social, result]);
  return (
    <Page>
      <View className="gap-4">
        {/* the mockup "My Reels": welcome, the big title, three numbers, then the tabs; the trend band at the end */}
        <View className="gap-1">
          <Text className="text-[11px] font-extrabold uppercase tracking-[1.8px] text-accent">{text("reels.welcome")}</Text>
          <Text className="font-display text-[30px] leading-[34px] tracking-[-0.8px] text-foreground">{text("nav.reels")}</Text>
          <Text className="text-[13.5px] leading-[19.6px] text-muted">{text("reels.sub")}</Text>
        </View>
        <View className="flex-row gap-2.5">
          {([
            [text("reels.drafts"), notMade ? String(notMade.length) : "–"],   // (as the Drafts tab: it counted every Reel)
            [text("reels.saved"), saved.data ? String(saved.data.reels.length) : "–"],
            [text("reels.spaceTitle"), saved.data?.usage.limit ? `${saved.data.usage.used}/${saved.data.usage.limit}` : "–"],
          ] as const).map(([label, n]) => (
            <View key={label} className="flex-1 gap-0.5 rounded-[18px] border border-foreground/10 bg-surface px-3 py-3">
              <Text className="font-display text-[22px] text-foreground">{n}</Text>
              <Text numberOfLines={1} className="text-[11.5px] font-semibold text-muted">{label}</Text>
            </View>
          ))}
        </View>
        <AdBanner place="reels" />
        <Segmented value={tab} onChange={setTab} options={[{ value: "all", label: text("reels.all"), count: drafts?.length }, { value: "ready", label: text("reels.ready"), count: ready?.length }, { value: "drafts", label: text("reels.drafts"), count: notMade?.length }, { value: "saved", label: text("reels.saved"), count: saved.data?.reels.length }]} />
        {tab !== "saved" ? <Drafts drafts={shown ?? null} filtered={tab !== "all" && !!drafts?.length} /> : <Saved query={saved} />}
        <Pressable onPress={() => open("/create/copy")} accessibilityRole="button" className="gap-2 overflow-hidden rounded-[22px] border border-accent/30 p-4 active:opacity-80">
          <Fill colors={["rgba(139,108,255,.28)", "rgba(255,79,154,.2)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <Text className="text-[17px] font-extrabold text-foreground">{text("reels.trendTitle")}</Text>
          <Text className="text-[13px] text-muted">{text("reels.trendText")}</Text>
          <Text className="text-[13px] font-extrabold text-accent">{text("reels.trendButton")} →</Text>
        </Pressable>
      </View>
    </Page>
  );
}

const MakeReel = () => { const text = useText(); return <Button icon="plus" title={text("reels.makeReel")} onPress={() => open("/create/music")} />; };
/** Two a row, 12px apart. */
const useColumn = () => (useWindowDimensions().width - 32 - 12) / 2;

type Tab = "all" | "ready" | "drafts" | "saved";
/** what a Reel on this phone is (board BS-Phone 10): Manual (the + sheet's Manual edit), Ready (made by Shubix: it opens on
 * Your Reel is ready), Draft (anything else, not made by Shubix) */
const statusOf = (d: MobileProject): "ready" | "draft" | "manual" => d.manual ? "manual" : d.rv || d.studio ? "ready" : "draft";
const TAG = { ready: ["reels.tagReady", "bg-success/15", "text-success"], draft: ["reels.tagDraft", "bg-accent/15", "text-accent"], manual: ["reels.tagManual", "bg-[#b9a6ff]/15", "text-[#b9a6ff]"] } as const;
function Drafts({ drafts, filtered = false }: { drafts: MobileProject[] | null; filtered?: boolean }) {
  const text = useText(), column = useColumn(), { edit, menu } = useDraftActions(), thumbs = useDraftThumbs(drafts);
  if (drafts === null) return <ActivityIndicator color={colors.accent} />;
  if (!drafts.length) return filtered ? <Text className="py-8 text-center text-[14px] text-muted">{text("reels.noneHere")}</Text> : <EmptyState icon="projects" title={text("reels.noDrafts")} hint={text("reels.noDraftsText")} action={<MakeReel />} />;
  return (
    <View className="flex-row flex-wrap gap-3">
      {drafts.map((draft) => (
        <View key={draft.id} className="min-w-0 gap-2" style={{ width: column }}>
          <Pressable onPress={() => edit(draft)} accessibilityLabel={text("reels.open", { name: draft.title })}>
            <ReelCover thumb={thumbs[draft.id]} duration={clock(draft.clips.reduce((sum, c) => sum + (c.end - c.start) / c.speed, 0))} />
          </Pressable>
          <View className="flex-row items-start gap-1">
            <Pressable onPress={() => edit(draft)} className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-[13.5px] font-bold text-foreground">{draft.title}</Text>
              <View className="flex-row items-center gap-1.5">
                {(() => { const [k, bg, fg] = TAG[statusOf(draft)]; return <View className={`rounded-md px-1.5 py-px ${bg}`}><Text className={`text-[10px] font-extrabold uppercase tracking-[0.6px] ${fg}`}>{text(k)}</Text></View>; })()}
                {draft.kind === "talking" && <Badge className="h-[18px] px-1.5" textClassName="text-[10px]">{text("reels.talking")}</Badge>}
                {!!draft.rv?.mine && <Badge className="h-[18px] px-1.5" textClassName="text-[10px]">{text("reels.versions")}</Badge>}
                <Text numberOfLines={1} className="text-[11.5px] text-muted">{text("reels.edited", { when: formatRelative(draft.updatedAt) })}</Text>
              </View>
            </Pressable>
            <IconButton icon="more" look="muted" size={32} label={text("common.more")} onPress={() => void menu(draft)} />
          </View>
        </View>
      ))}
    </View>
  );
}

function Saved({ query }: { query: ReturnType<typeof useQuery<Awaited<ReturnType<typeof mobileApi.reels>>>> }) {
  const text = useText(), column = useColumn(), [watching, setWatching] = useState<{ uri: string; name: string } | null>(null);
  const [publishing, setPublishing] = useState<CloudReel | null>(null);
  if (query.isError) return (
    <Card className="gap-3 border-danger/35"><Text className="text-[13px] text-danger">{safeMessage(query.error instanceof Error ? query.error.message : "", text("reels.failed"))}</Text><Button size="sm" variant="secondary" title={text("common.retry")} onPress={() => void query.refetch()} /></Card>
  );
  if (!query.data) return <ActivityIndicator color={colors.accent} />;
  const { reels, usage } = query.data, share = Math.min(100, (usage.used / Math.max(1, usage.limit)) * 100);
  return (
    <View className="gap-4">
      <Card className="gap-2.5">
        <View className="flex-row items-baseline justify-between gap-2">
          <Text className="text-[14px] font-bold text-foreground">{text("reels.spaceTitle")}</Text>
          <Text className="text-[12.5px] text-muted">{text("reels.space", { used: usage.used, limit: usage.limit })}</Text>
        </View>
        <View className="h-2 overflow-hidden rounded-full bg-surface-2">
          <View className={`h-full overflow-hidden rounded-full ${share > 85 ? "bg-warning" : ""}`} style={{ width: `${Math.max(share, usage.used ? 3 : 0)}%` }}>{share <= 85 && <Gold />}</View>
        </View>
        {!!usage.keepDays && <Text className="text-[11.5px] text-muted">{text("reels.keepDays", { days: usage.keepDays })}</Text>}
      </Card>
      {!reels.length ? <EmptyState icon="upload" title={text("reels.noSaved")} hint={text("reels.noSavedText")} action={<MakeReel />} /> : (
        <View className="flex-row flex-wrap gap-3">
          {reels.map((reel) => <View key={reel.id} style={{ width: column }}><SavedCard reel={reel} onWatch={(uri) => setWatching({ uri, name: reel.name })} onChange={() => void query.refetch()} onPublish={() => setPublishing(reel)} /></View>)}
        </View>
      )}
      {watching && <Player {...watching} onClose={() => setWatching(null)} />}
      <PublishPanel key={publishing?.id ?? "none"} reel={publishing} onClose={() => setPublishing(null)} />
    </View>
  );
}

function SavedCard({ reel, onWatch, onChange, onPublish }: { reel: CloudReel; onWatch: (uri: string) => void; onChange: () => void; onPublish: () => void }) {
  const text = useText(), [busy, setBusy] = useState(false), [note, setNote] = useState<string | null>(null);
  const flash = (s: string) => { setNote(s); setTimeout(() => setNote(null), 2500); };
  const run = async (work: () => Promise<void>) => { setBusy(true); try { await work(); } catch (e) { flash(safeMessage(e instanceof Error ? e.message : "", text("reels.failed"))); } finally { setBusy(false); } };
  const file = () => mobileApi.downloadReel(reel.id);
  const watch = () => run(async () => onWatch(await file()));
  const save = () => run(async () => {
    if (!(await MediaLibrary.requestPermissionsAsync(true)).granted) throw new Error(text("reels.failed"));
    await MediaLibrary.saveToLibraryAsync(await file()); flash(text("reels.downloaded"));
  });
  const shareLink = () => run(async () => {
    const next = reel.shared ? reel : await mobileApi.shareReel(reel.id, true);
    if (!reel.shared) onChange();
    await Share.share({ title: reel.name, message: mobileApi.absoluteAsset(next.shareUrl!) });
  });
  const remove = async () => { if (await confirmAction({ title: text("reels.deleteDraftTitle", { name: reel.name }), body: text("reels.deleteSavedText"), ok: text("reels.delete"), danger: true })) void run(async () => { await mobileApi.deleteReel(reel.id); onChange(); tell(text("reels.deleted", { name: reel.name }), "success"); }); };
  return (
    <View className="min-w-0 gap-2">
      <Pressable onPress={() => void watch()} accessibilityLabel={text("reels.watch", { name: reel.name })}>
        <ReelCover thumb={reel.thumb && mobileApi.absoluteAsset(reel.thumb)} duration={clock(reel.dur)}>
          {reel.shared && <View className="absolute right-2 top-2"><Badge tone="dark">{text("reels.linkOn")}</Badge></View>}
        </ReelCover>
      </Pressable>
      <View className="min-w-0">
        <Text numberOfLines={1} className="text-[13.5px] font-bold text-foreground">{reel.name}</Text>
        <Text numberOfLines={1} className="text-[11.5px] text-muted">{videoQuality(reel)} · {megabytes(reel.size)}</Text>
      </View>
      <View className="flex-row items-center gap-1 rounded-xl border border-border bg-surface p-1">
        <IconButton icon="download" look="plain" size={32} iconSize={15} disabled={busy} label={`${text("reels.download")} ${reel.name}`} onPress={() => void save()} className="flex-1 rounded-lg" />
        <IconButton icon="send" look="plain" size={32} iconSize={15} disabled={busy} label={`Publish ${reel.name} to Instagram or YouTube`} onPress={onPublish} className="flex-1 rounded-lg" />
        <IconButton icon="share" look="plain" size={32} iconSize={15} disabled={busy} label={`${text("reels.share")}: ${reel.name}`} onPress={() => void shareLink()} className="flex-1 rounded-lg" />
        <IconButton icon="trash" look="danger" size={32} iconSize={15} disabled={busy} label={`${text("reels.delete")} ${reel.name}`} onPress={remove} className="flex-1 rounded-lg" />
      </View>
      {busy && <ActivityIndicator size="small" color={colors.accent} />}
      {note && <Text className="text-[11.5px] font-semibold text-accent">{note}</Text>}
    </View>
  );
}

/** A saved Reel playing over the page, with a close button. */
function Player({ uri, name, onClose }: { uri: string; name: string; onClose: () => void }) {
  const text = useText(), player = useVideoPlayer(uri, (p) => { p.bufferOptions = SMALL_BUFFER; p.loop = true; p.play(); });
  return (
    <Modal visible animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View className="flex-1 bg-black">
        <VideoView player={player} surfaceType="textureView" nativeControls contentFit="contain" style={{ flex: 1 }} accessibilityLabel={name} />
        <View className="absolute right-4 top-12"><IconButton icon="close" label={text("common.close")} onPress={onClose} /></View>
      </View>
    </Modal>
  );
}
