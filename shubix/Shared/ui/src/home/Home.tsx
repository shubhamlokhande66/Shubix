import type { ReactNode } from "react";
import { ContinueSection, ReviewsSection, SavedSection, TemplatesSection, TipsSection, type HomeCard, type HomeReview, type HomeSaved } from "./mine";
import { AboutSection, Band, FaqSection, FeaturesSection, FinalCta, HomeFooter, HomeHero, HowSection, MoreSection, ProblemSection, ReelMarquee, StudioSection, WaysSection, WhoSection, WhySection } from "./sections";

/** What each platform reads for Home (its own requests): the drafts on the device and the Reels saved in My Reels
 * (each row left out while there is none), the templates (a draft's card and a template's poster are the platform's
 * own, finished), the approved reviews. The tips are the admin's list (HomeKit.list). */
export interface HomeData { drafts?: HomeCard[] | null; saved?: HomeSaved[] | null; templates: HomeCard[]; reviews: HomeReview[] }

/** The parts only one platform has: its ads (AdSense, AdMob), the website's store band and Go Pro (the app sells
 * nothing in Google Play). Each one is left out when not given. */
export interface HomeSlots { ad?: ReactNode; adEnd?: ReactNode; app?: ReactNode; pro?: ReactNode }

/** Home, in its one order for the website and the app: the hero, Reels going by, the ways to make a Reel, your drafts
 * and saved Reels, the problem, every feature, templates, the studio, why Shubix, how it works, who it is for, the rest
 * of the app, tips, reviews, the app, Go Pro, questions, the last call, About and the footer. */
export function HomeBody({ data, slots }: { data: HomeData; slots: HomeSlots }) {
  const band = (part?: ReactNode) => (part ? <Band>{part}</Band> : null);
  return (
    <>
      <HomeHero />
      <ReelMarquee />
      <WaysSection />
      {data.drafts?.length ? <Band><ContinueSection drafts={data.drafts} /></Band> : null}
      {data.saved?.length ? <Band><SavedSection reels={data.saved} /></Band> : null}
      <ProblemSection />
      {band(slots.ad)}
      <FeaturesSection />
      <Band><TemplatesSection templates={data.templates} /></Band>
      <StudioSection />
      <WhySection />
      <HowSection />
      {band(slots.adEnd)}
      <WhoSection />
      <MoreSection />
      <Band><TipsSection /></Band>
      {data.reviews.length ? <Band><ReviewsSection reviews={data.reviews} /></Band> : null}
      {slots.app}
      {band(slots.pro)}
      <FaqSection />
      <FinalCta />
      <AboutSection />
      <HomeFooter />
    </>
  );
}
