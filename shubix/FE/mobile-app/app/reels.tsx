import { safeMessage } from "@mobile/utils";
import { useEffect, useState, type ReactNode } from "react";
import { useLocalSearchParams } from "expo-router";
import { Modal, Share, View } from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as MediaLibrary from "expo-media-library/legacy";
import { useVideoPlayer, VideoView } from "expo-video";
import { ReelsPage, type DraftItem, type ReelsTab } from "@shubix/ui/pages";
import { SMALL_BUFFER } from "../components/organisms/CreateFlow";
import { useText } from "@mobile/hooks";
import { IconButton, Page, ReelCover, tell } from "@mobile/ui-mobile";
import type { CloudReel } from "@mobile/types";
import { clock, formatRelative, megabytes, videoQuality } from "@mobile/utils";
import { AdBanner } from "../components/molecules/AdBanner";
import { PublishPanel } from "../components/organisms/PublishPanel";
import { mobileApi } from "../lib/api";
import { useDraftThumbs } from "../lib/thumbs";
import { useDraftActions, useDrafts } from "../lib/data";
import { AppHome } from "../lib/homeKit";
import { removeProject, type MobileProject } from "../lib/projects";

/** My Reels: the page is Shared/ui pages/reels.tsx, the website's. Here: the app's lists (drafts kept on the phone, saved
 * Reels in the account), the cover, the ⋯ menu, watching in a player, saving to the gallery, sharing and publishing. */

/** what a Reel on this phone is (board BS-Phone 10): Manual (the + sheet's Manual edit), Ready (made by Shubix: it opens on
 * Your Reel is ready), Draft (anything else, not made by Shubix) */
const statusOf = (d: MobileProject): DraftItem["status"] => d.manual ? "manual" : d.rv || d.studio ? "ready" : "draft";

export default function ReelsScreen() {
  const text = useText(), list = useDrafts(), qc = useQueryClient(), { edit, menu } = useDraftActions(), thumbs = useDraftThumbs(list);
  const want = useLocalSearchParams<{ tab?: string }>().tab;
  const [tab, setTab] = useState<ReelsTab>(want === "saved" || want === "ready" || want === "drafts" ? want : "all");
  const saved = useQuery({ queryKey: ["cloud-reels"], queryFn: mobileApi.reels, staleTime: 0, retry: false });
  const [watching, setWatching] = useState<{ uri: string; name: string } | null>(null), [publishing, setPublishing] = useState<CloudReel | null>(null);
  // back from connecting Instagram or YouTube in the browser (shubix://reels?tab=saved&social=…&result=…)
  const { social, result } = useLocalSearchParams<{ social?: string; result?: string }>();
  useEffect(() => {
    if (!social || !result) return;
    const name = social === "youtube" ? "YouTube" : "Instagram";
    tell(result === "ok" ? `${name} connected. Choose a Reel and press its Publish button.` : result === "cancelled" ? `${name} was not connected.` : `${name} could not be connected. Please try again.`, result === "ok" ? "info" : "danger");
    setTab("saved");
  }, [social, result]);
  const byId = (id: string) => list?.find((d) => d.id === id);
  const reel = (id: string) => saved.data!.reels.find((r) => r.id === id)!;
  const drafts: DraftItem[] | null = list && list.map((d) => ({
    id: d.id, name: d.title, thumb: thumbs[d.id], dur: d.clips.reduce((sum, c) => sum + (c.end - c.start) / c.speed, 0), status: statusOf(d),
    talk: d.kind === "talking", two: !!d.rv?.mine, edited: formatRelative(d.updatedAt),
  }));
  const file = (id: string) => mobileApi.downloadReel(id);
  return (
    <Page>
      <AppHome>
        <ReelsPage
          say={text}
          drafts={drafts}
          saved={saved.data ? { usage: saved.data.usage, reels: saved.data.reels.map((r) => ({ id: r.id, name: r.name, thumb: r.thumb && mobileApi.absoluteAsset(r.thumb), dur: r.dur, shared: r.shared, line: `${videoQuality(r)} · ${megabytes(r.size)}` })) } : null}
          savedError={saved.isError ? safeMessage(saved.error instanceof Error ? saved.error.message : "", text("reels.failed")) : null}
          retrySaved={() => void saved.refetch()}
          tab={tab}
          setTab={setTab}
          Cover={Cover}
          openDraft={(d) => { const p = byId(d.id); if (p) edit(p); }}
          DraftMenu={({ d }) => <IconButton icon="more" look="muted" size={32} label={text("common.more")} onPress={() => { const p = byId(d.id); if (p) void menu(p); }} />}
          removeDraft={removeProject}
          draftsGone={() => void qc.invalidateQueries({ queryKey: ["drafts"] })}
          watch={async (r) => setWatching({ uri: await file(r.id), name: r.name })}
          download={async (r) => {
            if (!(await MediaLibrary.requestPermissionsAsync(true)).granted) throw new Error(text("reels.failed"));
            await MediaLibrary.saveToLibraryAsync(await file(r.id)); return text("reels.downloaded");
          }}
          publish={(r) => setPublishing(reel(r.id))}
          share={async (r) => {
            const old = reel(r.id), next = old.shared ? old : await mobileApi.shareReel(r.id, true);
            if (!old.shared) void saved.refetch();
            await Share.share({ title: r.name, message: mobileApi.absoluteAsset(next.shareUrl!) });
          }}
          removeSaved={async (id) => { await mobileApi.deleteReel(id); }}
          savedGone={() => void saved.refetch()}
          ad={<AdBanner place="reels" />}
        >
          {watching && <Player {...watching} onClose={() => setWatching(null)} />}
          <PublishPanel key={publishing?.id ?? "none"} reel={publishing} onClose={() => setPublishing(null)} />
        </ReelsPage>
      </AppHome>
    </Page>
  );
}

function Cover({ thumb, dur, children }: { thumb?: string | null; dur: number; children?: ReactNode }) {
  return <ReelCover thumb={thumb ?? undefined} duration={clock(dur)}>{children}</ReelCover>;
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
