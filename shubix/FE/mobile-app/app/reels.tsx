import { safeMessage } from "@mobile/utils";
import { useEffect, useState, type ReactNode } from "react";
import { router, useLocalSearchParams } from "expo-router";
import { BackHandler, Modal, Pressable, ScrollView, Share, StyleSheet, Vibration, View, useWindowDimensions } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { LinearGradient as Fill } from "expo-linear-gradient";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as MediaLibrary from "expo-media-library/legacy";
import { useVideoPlayer, VideoView } from "expo-video";
import { SMALL_BUFFER } from "../components/organisms/CreateFlow";
import { useText } from "@mobile/hooks";
import { Badge, Button, Card, Chip, EmptyState, Gold, Icon, IconButton, Page, ReelCover, colors, confirmAction, tell, LoaderIcon, ShubixLoader } from "@mobile/ui-mobile";
import type { CloudReel } from "@mobile/types";
import { clock, formatRelative, megabytes, videoQuality } from "@mobile/utils";
import { AdBanner } from "../components/molecules/AdBanner";
import { PublishPanel } from "../components/organisms/PublishPanel";
import { mobileApi } from "../lib/api";
import { useDraftThumbs } from "../lib/thumbs";
import { useDraftActions, useDrafts } from "../lib/data";
import { Beats, Panel } from "../components/organisms/home/HomeStory";
import { open } from "../lib/navigate";
import { removeProject, type MobileProject } from "../lib/projects";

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
          <Text accessibilityRole="header" className="mt-1 font-display text-[30px] font-extrabold leading-[31px] tracking-[-0.9px] text-foreground">{text("nav.reels")}</Text>
          <Text className="mt-1 text-[14px] leading-[21px] text-muted">{text("reels.sub")}</Text>
        </View>
        <View className="flex-row gap-2.5">
          {([
            [text("reels.drafts"), notMade ? String(notMade.length) : "–"],   // (as the Drafts tab: it counted every Reel)
            [text("reels.saved"), saved.data ? String(saved.data.reels.length) : "–"],
            [text("reels.spaceTitle"), saved.data?.usage.limit ? text("reels.space", { used: saved.data.usage.used, limit: saved.data.usage.limit }) : "–"],
          ] as const).map(([label, n]) => (
            <Panel key={label} className="flex-1 p-3">
              <Text numberOfLines={1} className="text-[11.5px] font-semibold text-muted">{label}</Text>
              <Text className="font-display text-[15px] font-extrabold leading-[19px] text-foreground">{n}</Text>
            </Panel>
          ))}
        </View>
        <AdBanner place="reels" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2" accessibilityRole="tablist">
          {([{ value: "all", label: text("reels.all"), count: drafts?.length }, { value: "ready", label: text("reels.ready"), count: ready?.length }, { value: "drafts", label: text("reels.drafts"), count: notMade?.length }, { value: "saved", label: text("reels.saved"), count: saved.data?.reels.length }] as { value: Tab; label: string; count?: number }[]).map((o) => <Chip key={o.value} on={tab === o.value} onPress={() => setTab(o.value)} label={o.label} count={o.count} />)}
        </ScrollView>
        {tab !== "saved" ? <Drafts drafts={shown ?? null} filtered={tab !== "all" && !!drafts?.length} /> : <Saved query={saved} />}
        {/* the trend band: the turning ring, beats, the title and line, the gold button (the website's sx-ring) */}
        <Pressable onPress={() => open("/create/copy")} accessibilityRole="button" style={{ borderRadius: 26, padding: 1.5, overflow: "hidden" }} className="active:opacity-90">
          <Fill colors={["#8b6cff", "#ff4f9a", "#ebc66e", "#2fd6f0"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
          <View className="gap-4 bg-bar p-5" style={{ borderRadius: 24.5 }}>
            <Beats count={8} />
            <View className="gap-1"><Text className="font-display text-[18px] font-extrabold text-foreground">{text("reels.trendTitle")}</Text><Text className="text-[13.5px] text-muted">{text("reels.trendText")}</Text></View>
            <View className="h-9 self-start justify-center overflow-hidden rounded-[14px] px-3.5"><Gold /><Text className="text-[13px] font-bold text-on-accent">{text("reels.trendButton")} →</Text></View>
          </View>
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
/** Choosing many at once (the website's useSelect): Select, tap the Reels (or Select all), delete them in one go. `remove`
 * deletes one; the ones that could not be deleted stay chosen. */
function useSelect(ids: string[], remove: (id: string) => Promise<void>, done: () => void) {
  const [on, setOn] = useState(false), [picked, setPicked] = useState<string[]>([]), [left, setLeft] = useState<number | null>(null);
  const chosen = picked.filter((id) => ids.includes(id)), all = ids.length > 0 && chosen.length === ids.length;
  const stop = () => { setOn(false); setPicked([]); };
  // the phone's Back leaves choosing first (as the gallery), not the page
  useEffect(() => {
    if (!on) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { if (left === null) stop(); return true; });
    return () => sub.remove();
  }, [on, left]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const del = async () => {
    const n = chosen.length;
    if (!n || left !== null) return;
    if (!(await confirmAction({ title: `Delete ${n} Reel${n === 1 ? "" : "s"}?`, body: "They are gone for good. This cannot be undone.", ok: `Delete ${n}`, danger: true }))) return;
    const failed: string[] = [];
    setLeft(n);
    for (const id of chosen) { try { await remove(id); } catch { failed.push(id); } setLeft((x) => (x ?? 1) - 1); }   // one after another (the phone's list is one file)
    setLeft(null); setPicked(failed); done();
    if (failed.length) tell(`${failed.length} of ${n} could not be deleted. Please try again.`, "danger");
    else { tell(`${n} Reel${n === 1 ? "" : "s"} deleted.`, "success"); stop(); }
  };
  const bar = !ids.length ? null : !on
    ? <View className="flex-row justify-end"><Button size="sm" variant="secondary" icon="check" title="Select" onPress={() => setOn(true)} /></View>
    : (
      // one tidy row: ✕ and how many on the left, Select all / none, Delete on the right
      <View className="flex-row items-center gap-2 rounded-2xl border border-accent/30 bg-surface py-2 pl-1.5 pr-2" style={{ shadowColor: "#000", shadowOpacity: 0.08, shadowRadius: 10, shadowOffset: { width: 0, height: 3 }, elevation: 3 }}>
        <IconButton icon="close" look="plain" size={34} iconSize={16} label="Cancel" disabled={left !== null} onPress={stop} />
        <Text numberOfLines={1} className="min-w-0 flex-1 text-[14px] font-bold text-foreground">{left !== null ? `Deleting… ${left} left` : `${chosen.length} selected`}</Text>
        <Pressable onPress={() => setPicked(all ? [] : ids)} disabled={left !== null} accessibilityRole="button" hitSlop={8} className="px-1.5 active:opacity-60">
          <Text className="text-[13px] font-bold text-accent">{all ? "None" : "All"}</Text>
        </Pressable>
        <Button size="sm" variant="danger" icon="trash" loading={left !== null} disabled={!chosen.length} title={chosen.length ? `Delete (${chosen.length})` : "Delete"} onPress={() => void del()} />
      </View>
    );
  // a long press on a Reel (as the phone's gallery): choosing starts with that Reel ticked
  const start = (id: string) => { if (left !== null) return; Vibration.vibrate(15); setOn(true); setPicked((p) => (p.includes(id) ? p : [...p, id])); };
  return { on, bar, has: (id: string) => chosen.includes(id), toggle, start, busy: left !== null };
}
type Select = ReturnType<typeof useSelect>;

/** over a Reel's card while choosing: the whole card is the tick */
function SelectOver({ sel, id, name }: { sel: Select; id: string; name: string }) {
  if (!sel.on) return null;
  const on = sel.has(id);
  return (
    <Pressable onPress={() => sel.toggle(id)} disabled={sel.busy} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`Select ${name}`}
      className={`absolute inset-0 z-10 rounded-2xl ${on ? "border-[3px] border-accent bg-accent/15" : "bg-black/10"}`}>
      <View className={`absolute right-2 top-2 h-7 w-7 items-center justify-center rounded-full border-2 ${on ? "border-white bg-accent" : "border-white bg-black/35"}`}>{on && <Icon name="check" size={15} stroke={3} color="#1a1405" />}</View>
    </Pressable>
  );
}

function Drafts({ drafts, filtered = false }: { drafts: MobileProject[] | null; filtered?: boolean }) {
  const text = useText(), column = useColumn(), { edit, menu } = useDraftActions(), thumbs = useDraftThumbs(drafts);
  const queryClient = useQueryClient();
  const sel = useSelect((drafts ?? []).map((d) => d.id), removeProject, () => void queryClient.invalidateQueries({ queryKey: ["drafts"] }));
  if (drafts === null) return <ShubixLoader size={64} />;
  if (!drafts.length) return filtered ? <Text className="py-8 text-center text-[14px] text-muted">{text("reels.noneHere")}</Text> : <EmptyState icon="projects" title={text("reels.noDrafts")} hint={text("reels.noDraftsText")} action={<MakeReel />} />;
  return (
    <View className="gap-4">
    {sel.bar}
    <View className="flex-row flex-wrap gap-3">
      {drafts.map((draft) => (
        <View key={draft.id} className="min-w-0 gap-2.5" style={{ width: column }}>
          <Pressable onPress={() => edit(draft)} onLongPress={() => sel.start(draft.id)} delayLongPress={450} accessibilityLabel={text("reels.open", { name: draft.title })} accessibilityHint="Hold to select">
            <ReelCover thumb={thumbs[draft.id]} duration={clock(draft.clips.reduce((sum, c) => sum + (c.end - c.start) / c.speed, 0))} />
            <SelectOver sel={sel} id={draft.id} name={draft.title} />
          </Pressable>
          <View className="flex-row items-start gap-1">
            <Pressable onPress={() => edit(draft)} className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-[13.5px] font-bold text-foreground">{draft.title}</Text>
              <View className="min-w-0 flex-row items-center gap-1.5 overflow-hidden">
                {(() => { const [k, bg, fg] = TAG[statusOf(draft)]; return <View className={`rounded-md px-1.5 py-px ${bg}`}><Text className={`text-[10px] font-extrabold uppercase tracking-[0.6px] ${fg}`}>{text(k)}</Text></View>; })()}
                {draft.kind === "talking" && <Badge className="h-[18px] px-1.5" textClassName="text-[10px]">{text("reels.talking")}</Badge>}
                {!!draft.rv?.mine && <Badge className="h-[18px] px-1.5" textClassName="text-[10px]">{text("reels.versions")}</Badge>}
                <Text numberOfLines={1} className="min-w-0 shrink text-[11.5px] text-muted">{text("reels.edited", { when: formatRelative(draft.updatedAt) })}</Text>
              </View>
            </Pressable>
            <IconButton icon="more" look="muted" size={32} label={text("common.more")} onPress={() => void menu(draft)} />
          </View>
        </View>
      ))}
    </View>
    </View>
  );
}

function Saved({ query }: { query: ReturnType<typeof useQuery<Awaited<ReturnType<typeof mobileApi.reels>>>> }) {
  const text = useText(), column = useColumn(), [watching, setWatching] = useState<{ uri: string; name: string } | null>(null);
  const [publishing, setPublishing] = useState<CloudReel | null>(null);
  const sel = useSelect((query.data?.reels ?? []).map((r) => r.id), async (id) => { await mobileApi.deleteReel(id); }, () => void query.refetch());
  if (query.isError) return (
    <Card className="gap-3 border-danger/35"><Text className="text-[13px] text-danger">{safeMessage(query.error instanceof Error ? query.error.message : "", text("reels.failed"))}</Text><Button size="sm" variant="secondary" title={text("common.retry")} onPress={() => void query.refetch()} /></Card>
  );
  if (!query.data) return <ShubixLoader size={64} />;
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
        <View className="gap-4">
          {sel.bar}
          <View className="flex-row flex-wrap gap-3">
            {reels.map((reel) => <View key={reel.id} style={{ width: column }}><SavedCard reel={reel} onWatch={(uri) => setWatching({ uri, name: reel.name })} onChange={() => void query.refetch()} onPublish={() => setPublishing(reel)} over={<SelectOver sel={sel} id={reel.id} name={reel.name} />} onHold={() => sel.start(reel.id)} /></View>)}
          </View>
        </View>
      )}
      {watching && <Player {...watching} onClose={() => setWatching(null)} />}
      <PublishPanel key={publishing?.id ?? "none"} reel={publishing} onClose={() => setPublishing(null)} />
    </View>
  );
}

function SavedCard({ reel, onWatch, onChange, onPublish, over, onHold }: { reel: CloudReel; onWatch: (uri: string) => void; onChange: () => void; onPublish: () => void; over?: ReactNode; onHold?: () => void }) {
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
      <Pressable onPress={() => void watch()} onLongPress={onHold} delayLongPress={450} accessibilityLabel={text("reels.watch", { name: reel.name })} accessibilityHint="Hold to select">
        <ReelCover thumb={reel.thumb && mobileApi.absoluteAsset(reel.thumb)} duration={clock(reel.dur)}>
          {reel.shared && <View className="absolute right-2 top-2"><Badge tone="dark">{text("reels.linkOn")}</Badge></View>}
        </ReelCover>
        {over}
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
      {busy && <LoaderIcon size={20} />}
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
