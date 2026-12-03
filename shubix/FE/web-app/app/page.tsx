"use client";

import { AdSlot } from "@/components/organisms/AdSlot";
import { RichText } from "@/components/molecules/RichText";
import Link from "next/link";
import { useState } from "react";
import { DurationTag, Photo, Skeleton } from "@/components/atoms";
import { ProBanner, Scroller, SectionHeader } from "@/components/molecules";
import { ContinueSection, TemplatesSection, TipsSection } from "@/components/organisms/home/HomeSections";
import { ReviewsSection } from "@/components/organisms/home/ReviewsSection";
import { AppBand, Band, FaqSection, FeaturesSection, FinalCta, HomeFooter, HomeHeader, HomeHero, HowSection, MoreSection, ProblemSection, ReelMarquee, StudioSection, WaysSection, WhoSection, WhySection } from "@/components/organisms/home/HomeStory";
import { useCredits, useFeatures, useMe, useText } from "@/hooks/useApi";
import { useSafeQuery as useQuery } from "@/lib/useSafeQuery";
import { listCloudReels, type CloudReel } from "@/lib/cloudReels";
import { clock, useDrafts } from "@/lib/drafts";

// Home (2026 design, the mockup "Home · computer"): its own top bar, the hero, Reels going by, the ways to make a Reel,
// the person's drafts and saved Reels, then the story of Shubix (the problem, every feature, the studio, why Shubix,
// how it works, who it is for, the rest of the app), tips, reviews, the app, questions, a last call and the footer.

function useSaved(on: boolean) {
  // the same list (and request) as the notification bell's: one read for the page, kept a minute
  const q = useQuery({ queryKey: ["cloud-reels"], queryFn: listCloudReels, enabled: on, staleTime: 60_000, retry: false });
  const reels: CloudReel[] | null = !on ? null : q.data ? q.data.reels : q.isError ? [] : null;
  return reels;
}

/** The Reels saved in My Reels (cloud), as a row. */
function SavedSection({ reels }: { reels: CloudReel[] | null }) {
  const text = useText();
  if (reels === null) return <Skeleton className="h-40 w-full" />;
  if (!reels.length) return null;
  return (
    <section aria-labelledby="saved-h" className="flex flex-col gap-3">
      <SectionHeader id="saved-h" title={text("home.savedTitle")} href="/reels?tab=saved" />
      <Scroller label="Saved Reels" grid="md:grid md:grid-cols-6 md:overflow-visible">
        {reels.slice(0, 6).map((r) => (
          <Link key={r.id} href="/reels?tab=saved" className="group flex w-[31vw] max-w-[150px] shrink-0 snap-start flex-col gap-1.5 md:w-auto md:max-w-none" title={r.name}>
            <Photo className="aspect-[9/16] w-full rounded-2xl">
              {/* eslint-disable-next-line @next/next/no-img-element -- a small picture kept with the Reel */}
              {r.thumb && <img src={r.thumb} alt="" loading="lazy" className="h-full w-full object-cover" />}
              <DurationTag>{clock(r.dur)}</DurationTag>
            </Photo>
            <b className="truncate text-[13px] group-hover:text-accent">{r.name}</b>
          </Link>
        ))}
      </Scroller>
    </section>
  );
}

export default function Home() {
  const text = useText();
  const features = useFeatures();
  const me = useMe();
  const credits = useCredits();
  const [reload, setReload] = useState(0);
  const drafts = useDrafts(reload);
  const signedIn = !me.data?.authEnabled || !!me.data?.user;
  const saved = useSaved(signedIn);
  const paid = credits.data?.enabled && credits.data.plan !== "free";
  const balance = credits.data?.enabled ? credits.data.balance : null;

  // the mockup's page (app/sx.css): its own top bar, full width; the shell keeps the phone's tab bar and menu
  return (
    <div className="sx-root -mb-10 overflow-hidden">
      <div className="sx-aurora"><i /><i /><i /></div>
      <div className="sx-grain" />
      <HomeHeader signedIn={!!me.data?.user} credits={balance} onMenu={() => window.dispatchEvent(new Event("shubix-menu"))} />
      <HomeHero />
      <ReelMarquee />
      <WaysSection features={features} />
      {drafts && drafts.length > 0 && <Band><ContinueSection drafts={drafts} onChange={() => setReload((n) => n + 1)} /></Band>}
      {saved && saved.length > 0 && <Band><SavedSection reels={saved} /></Band>}
      <ProblemSection />
      <Band><AdSlot place="home" /></Band>
      <FeaturesSection features={features} />
      <Band><TemplatesSection /></Band>
      <StudioSection />
      <WhySection />
      <HowSection />
      <Band><AdSlot place="homeEnd" /></Band>
      <WhoSection />
      <MoreSection features={features} />
      <Band><TipsSection /></Band>
      <Band><ReviewsSection /></Band>
      <AppBand />
      {!paid && <Band><ProBanner /></Band>}
      <FaqSection />
      <FinalCta />
      <Band className="pb-8"><section aria-label="About Shubix" className="sx-muted max-w-3xl text-[14px] leading-relaxed"><RichText text={text("home.aboutBody")} /><p className="mt-3 mb-0">{text("home.softwareNote")}</p></section></Band>
      <HomeFooter features={features} />
    </div>
  );
}
