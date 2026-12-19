"use client";

import { AdSlot } from "@/components/organisms/AdSlot";
import { useState } from "react";
import { ProBanner } from "@/components/molecules";
import { DraftCard } from "@/components/molecules/DraftCard";
import { TemplateCard } from "@/components/molecules/TemplateCard";
import { confirmAction } from "@/components/molecules/ConfirmDialog";
import { HomeBody, type HomeCard, type HomeReview, type HomeSaved } from "@shubix/ui/home";
import { WebHome } from "@/lib/homeKit";
import { AppBand, HomeHeader } from "@/components/organisms/home/HomeStory";
import { useCredits, useMe, useText } from "@/hooks/useApi";
import { api } from "@/lib/api";
import { useSafeQuery as useQuery } from "@/lib/useSafeQuery";
import { listCloudReels } from "@/lib/cloudReels";
import { clock, deleteDraft, draftPreview, useDrafts, type Draft } from "@/lib/drafts";
import { formatRelative } from "@/lib/format";
import { useTemplates } from "@/lib/useTemplates";

// Home (2026 design): its own top bar, then the page shared with the Android app (Shared/ui/src/home). Here only what
// the website reads (the drafts in this browser, saved Reels, templates, reviews) and its own parts: the draft's card
// (its video plays, its ⋯ menu), the template's poster, the ads, the store band and Go Pro.

function useSaved(on: boolean): HomeSaved[] | null {
  // the same list (and request) as the notification bell's: one read for the page, kept a minute
  const q = useQuery({ queryKey: ["cloud-reels"], queryFn: listCloudReels, enabled: on, staleTime: 60_000, retry: false });
  return q.data ? q.data.reels.map((r) => ({ id: r.id, name: r.name, thumb: r.thumb, duration: clock(r.dur) })) : null;
}

function useReviews(): HomeReview[] {
  const q = useQuery({ queryKey: ["public-reviews"], queryFn: api.publicReviews, staleTime: 5 * 60_000, retry: false });
  return q.data?.reviews ?? [];
}

/** the drafts as the website's cards: the video plays, ⋯ opens or deletes */
function useDraftCards(drafts: Draft[] | null, changed: () => void): HomeCard[] | null {
  const text = useText();
  if (!drafts) return null;
  async function remove(d: Draft) {
    if (await confirmAction({ title: text("reels.deleteDraftTitle", { name: d.name }), body: text("reels.deleteDraftText"), ok: text("reels.delete"), danger: true })) {
      await deleteDraft(d.id);
      changed();
    }
  }
  return drafts.map((d) => {
    const href = `/editor?p=${encodeURIComponent(d.id)}`;
    return {
      id: d.id,
      card: <DraftCard href={href} name={d.name} thumb={d.thumb} preview={() => draftPreview(d.id)} duration={clock(d.dur)}
        edited={text("common.edited", { when: formatRelative(new Date(d.updated).toISOString()) })}
        menu={[{ label: text("common.open"), icon: "scissors", href, reload: true }, { label: text("reels.delete"), icon: "trash", danger: true, onClick: () => void remove(d) }]} />,
    };
  });
}

export default function Home() {
  const me = useMe();
  const credits = useCredits();
  const [reload, setReload] = useState(0);
  const signedIn = !me.data?.authEnabled || !!me.data?.user;
  const drafts = useDraftCards(useDrafts(reload), () => setReload((n) => n + 1));
  const saved = useSaved(signedIn), reviews = useReviews(), { templates } = useTemplates();
  const paid = credits.data?.enabled && credits.data.plan !== "free";
  const balance = credits.data?.enabled ? credits.data.balance : null;

  // the mockup's page (app/sx.css): its own top bar, full width; the shell keeps the phone's tab bar and menu
  return (
    <div className="sx-root -mb-10 overflow-hidden">
      <div className="sx-aurora"><i /><i /><i /></div>
      <div className="sx-grain" />
      <HomeHeader signedIn={!!me.data?.user} credits={balance} onMenu={() => window.dispatchEvent(new Event("shubix-menu"))} />
      <WebHome>
        <HomeBody
          data={{ drafts, saved, reviews, templates: templates.slice(0, 6).map((t) => ({ id: t.id, card: <TemplateCard t={t} compact /> })) }}
          slots={{ ad: <AdSlot place="home" />, adEnd: <AdSlot place="homeEnd" />, app: <AppBand />, pro: paid ? undefined : <ProBanner /> }}
        />
      </WebHome>
    </div>
  );
}
