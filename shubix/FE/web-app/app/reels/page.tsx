"use client";

import { Suspense, useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { ReelsPage, type DraftItem, type ReelsTab, type SavedItem } from "@shubix/ui/pages";
import { megabytes, videoQuality } from "@shubix/utils";
import { toast } from "@/lib/toast";
import { AdSlot } from "@/components/organisms/AdSlot";
import { clock, deleteDraft, useDrafts } from "@/lib/drafts";
import { formatRelative } from "@/lib/format";
import { useText } from "@/hooks/useApi";
import { MoreMenu } from "@/components/molecules/MoreMenu";
import { PublishDialog } from "@/components/organisms/PublishDialog";
import { DurationTag, Icon, Photo, Spinner } from "@/components/atoms";
import { WebFoot } from "@/lib/homeKit";
import { cloudReelUrl, deleteCloudReel, listCloudReels, shareCloudReel, type CloudReel, type CloudUsage } from "@/lib/cloudReels";

/** My Reels: the page is Shared/ui pages/reels.tsx, the same as the app's. Here: the website's lists (drafts kept in this
 * browser, saved Reels in the account), the cover, the ⋯ menu, links to watch and download, sharing and publishing. */

/** a Reel's cover: the picture, its length, ▶ on hover */
function Cover({ thumb, dur, children }: { thumb?: string | null; dur: number; children?: ReactNode }) {
  return (
    <span className="group relative block">
      <Photo className="aspect-[3/4] w-full rounded-2xl transition-transform duration-300 group-hover:-translate-y-0.5">
        {/* eslint-disable-next-line @next/next/no-img-element -- a small picture kept with the Reel */}
        {thumb && <img src={thumb} alt="" loading="lazy" />}
        <span className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
        <DurationTag className="bottom-2 left-2">{clock(dur)}</DurationTag>
        <span className="absolute inset-0 grid place-items-center opacity-0 transition-opacity group-hover:opacity-100">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-black/55 text-white backdrop-blur-sm"><Icon name="play" size={18} /></span>
        </span>
      </Photo>
      {children}
    </span>
  );
}
const draftHref = (d: DraftItem) => `/editor?p=${encodeURIComponent(d.id)}`;
function DraftMenu({ d, remove }: { d: DraftItem; remove: () => void }) {
  const text = useText();
  return <MoreMenu label={text("common.more")} items={[
    { label: text("common.open"), icon: "scissors", href: draftHref(d), reload: true },
    { label: text("reels.delete"), icon: "trash", danger: true, onClick: remove },
  ]} />;
}

function MyReels() {
  const text = useText(), params = useSearchParams(), qc = useQueryClient();
  const want = params.get("tab");
  const [tab, setTab] = useState<ReelsTab>(want === "saved" || want === "ready" || want === "drafts" ? want : "all");
  const all = useDrafts(), [gone, setGone] = useState<string[]>([]);
  const drafts: DraftItem[] | null = all && all.filter((d) => !gone.includes(d.id)).map((d) => ({
    id: d.id, name: d.name, thumb: d.thumb, dur: d.dur ?? 0, status: d.status, talk: d.kind === "talk", two: !!d.two,
    edited: formatRelative(new Date(d.updated).toISOString()),
  }));
  const [saved, setSaved] = useState<{ reels: CloudReel[]; usage: CloudUsage } | null>(null);
  const [error, setError] = useState<string | null>(null), [tries, setTries] = useState(0);
  const [publishing, setPublishing] = useState<CloudReel | null>(null);
  useEffect(() => {
    let live = true;
    // always read fresh, but joined with the notification bell's read when both ask at once (one request, not two)
    qc.fetchQuery({ queryKey: ["cloud-reels"], queryFn: listCloudReels, staleTime: 0 }).then((d) => live && (setError(null), setSaved(d)), (e) => live && setError(e instanceof Error ? e.message : text("reels.failed")));
    return () => { live = false; };
  }, [tries]); // eslint-disable-line react-hooks/exhaustive-deps -- text only words the error
  // back from connecting Instagram / YouTube (/api/social/…/callback → /reels?social=…&result=…)
  useEffect(() => {
    const q = new URLSearchParams(location.search), p = q.get("social"), res = q.get("result");
    if (!p || !res) return;
    const name = p === "youtube" ? "YouTube" : "Instagram";
    if (res === "ok") toast.info(`${name} connected. Choose a Reel and press the Publish button on it.`);
    else toast.error(res === "cancelled" ? `${name} was not connected.` : `${name} could not be connected. Please try again.`);
    q.delete("social"); q.delete("result"); history.replaceState(history.state, "", `${location.pathname}${q.size ? `?${q}` : ""}`);
  }, []);
  const find = (r: SavedItem) => saved!.reels.find((x) => x.id === r.id)!;
  const drop = (ids: string[]) => setSaved((d) => d && { reels: d.reels.filter((x) => !ids.includes(x.id)), usage: { ...d.usage, used: Math.max(0, d.usage.used - ids.length) } });
  return (
    <WebFoot>
      <div data-create-music className="contents">
      <ReelsPage
        say={text}
        drafts={drafts}
        saved={saved && { usage: saved.usage, reels: saved.reels.map((r) => ({ id: r.id, name: r.name, thumb: r.thumb, dur: r.dur, shared: r.shared, line: `${videoQuality(r)} · ${megabytes(r.size)}` })) }}
        savedError={error}
        retrySaved={() => setTries((n) => n + 1)}
        tab={tab}
        setTab={(k) => { setTab(k); history.replaceState(null, "", k === "all" ? "/reels" : "/reels?tab=" + k); }}
        Cover={Cover}
        draftHref={draftHref}
        DraftMenu={DraftMenu}
        removeDraft={deleteDraft}
        draftsGone={(ids) => setGone((g) => [...g, ...ids])}
        watchHref={(r) => cloudReelUrl(r.id)}
        downloadHref={(r) => cloudReelUrl(r.id, true)}
        publish={(r) => setPublishing(find(r))}
        share={async (r) => {
          const old = find(r), next = old.shared ? old : await shareCloudReel(r.id, true);
          setSaved((d) => d && { ...d, reels: d.reels.map((x) => (x.id === next.id ? next : x)) });
          const link = new URL(next.shareUrl!, location.origin).toString();
          if (navigator.share && matchMedia("(pointer: coarse)").matches) { await navigator.share({ title: r.name, url: link }).catch(() => {}); return; }
          await navigator.clipboard.writeText(link); return text("reels.copied");
        }}
        removeSaved={async (id) => { await deleteCloudReel(id); }}
        savedGone={drop}
        together={3}
        ad={<AdSlot place="reels" />}
      >
        <PublishDialog key={publishing?.id ?? "none"} reel={publishing} onClose={() => setPublishing(null)} />
      </ReelsPage>
      </div>
    </WebFoot>
  );
}

export default function MyReelsPage() {
  return <Suspense fallback={<Spinner />}><MyReels /></Suspense>;
}
