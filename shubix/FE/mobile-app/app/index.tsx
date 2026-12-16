import { Aurora, MotionOn } from "../components/organisms/home/Motion";
import { memo, useCallback, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { useFocusEffect } from "expo-router";
import { Image, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { useApi, useText } from "@mobile/hooks";
import { Badge, Button, DraftCard, EmptyState, LockBadge, Page, Scroller, SectionHeader, TemplatePoster, TipCard } from "@mobile/ui-mobile";
import type { IconName } from "@mobile/ui-core";
import { templateTag } from "@mobile/core/lib/studio-templates";
import { clock, formatRelative } from "@mobile/utils";
import { open, openTemplate } from "../lib/navigate";
import { Band, FaqSection, FeaturesSection, FinalCta, HomeFooter, HowSection, MoreSection, ProblemSection, ReelMarquee, StoryHero, StudioSection, WaysSection, WhoSection, WhySection } from "../components/organisms/home/HomeStory";
import { useQuery } from "@tanstack/react-query";
import { AdBanner } from "../components/molecules/AdBanner";
import { useDraftActions, useDrafts, useFeatures, useList, useLockCheck, usePlanNeed, useSavedReels, useTemplates } from "../lib/data";
import { mobileApi } from "../lib/api";
import { useDraftThumbs } from "../lib/thumbs";

/** Home, the website's (FE/web-app/app/page.tsx) on the phone, in its order: the hero, Reels going by, the ways to make
 * a Reel, your drafts and saved Reels, the problem, every feature, templates, the studio, why Shubix, how it works, who
 * it is for, the rest of the app, tips, reviews, questions, the last call, About and the footer (owner 2026-12-15:
 * every page as the website's phone view). The same CMS texts and lists. */
/** Home's parts, each kept as it is while what it shows stays the same: coming back to Home rebuilt every part (1 s) */
const MAurora = memo(Aurora);
const MStoryHero = memo(StoryHero);
const MReelMarquee = memo(ReelMarquee);
const MWaysSection = memo(WaysSection);
const MProblemSection = memo(ProblemSection);
const MFeaturesSection = memo(FeaturesSection);
const MStudioSection = memo(StudioSection);
const MWhySection = memo(WhySection);
const MHowSection = memo(HowSection);
const MWhoSection = memo(WhoSection);
const MMoreSection = memo(MoreSection);
const MFaqSection = memo(FaqSection);
const MFinalCta = memo(FinalCta);
const MHomeFooter = memo(HomeFooter);
const MAdBanner = memo(AdBanner);

/** Home's animations only while Home is on the screen (it stays loaded under the other pages). Its own small part: a
 * change here redraws only the moving parts, not the whole page (flipping it in HomeScreen rebuilt all of Home: 1 s) */
function MotionWhileShown({ children }: { children: ReactNode }) {
  const [moving, setMoving] = useState(true);
  useFocusEffect(useCallback(() => { setMoving(true); return () => setMoving(false); }, []));
  return <MotionOn.Provider value={moving}>{children}</MotionOn.Provider>;
}

export default function HomeScreen() {
  const text = useText(), { me } = useApi(), width = useWindowDimensions().width, features = useFeatures(), lockOf = useLockCheck();
  const signedIn = !me?.authEnabled || !!me?.user, saved = useSavedReels(signedIn), drafts = useDrafts();
  const page = useRef<ComponentRef<typeof ScrollView>>(null), howAt = useRef(0);
  const onHow = useCallback(() => page.current?.scrollTo({ y: howAt.current, animated: true }), []), onHowAt = useCallback((y: number) => { howAt.current = y; }, []);
  return (
    <MotionWhileShown>
    <Page scrollRef={page} foot={false}>
      <MAurora width={width} />
      <MStoryHero onHow={onHow} />
      <MReelMarquee />
      <MWaysSection features={features} lockOf={lockOf} />
      {!!drafts?.length && <Band><MContinueSection width={width} /></Band>}
      {saved && saved.length > 0 && (
        <Band>
          <View className="gap-3">
            <SectionHeader title={text("home.savedTitle")} more={text("home.seeAll")} onPress={() => open("/reels")} />
            <Scroller label={text("home.savedTitle")} step={templateWidth(width)}>
              {saved.slice(0, 6).map((reel) => (
                <Pressable key={reel.id} onPress={() => open("/reels")} accessibilityLabel={reel.name} style={{ width: templateWidth(width) }} className="gap-1.5">
                  <View className="aspect-[9/16] w-full overflow-hidden rounded-2xl border border-border bg-surface-2">
                    {reel.thumb && <Image source={{ uri: mobileApi.absoluteAsset(reel.thumb) }} className="h-full w-full" resizeMode="cover" />}
                    <Badge tone="dark" className="absolute bottom-2 right-2">{clock(reel.dur)}</Badge>
                  </View>
                  <Text numberOfLines={1} className="text-[13px] font-bold text-foreground">{reel.name}</Text>
                </Pressable>
              ))}
            </Scroller>
          </View>
        </Band>
      )}
      <MProblemSection />
      <Band><MAdBanner place="home" /></Band>
      <MFeaturesSection features={features} />
      <Band><MTemplatesSection width={width} /></Band>
      <MStudioSection />
      <MWhySection />
      <MHowSection onLayout={onHowAt} />
      <Band><MAdBanner place="homeEnd" /></Band>
      <MWhoSection />
      <MMoreSection features={features} />
      <Band><MTipsSection width={width} /></Band>
      <Band><MReviewsSection width={width} /></Band>
      <MFaqSection />
      <MFinalCta />
      <Band>
        <View accessibilityLabel="About Shubix" className="gap-3 pb-4">
          {!!text("home.aboutBody") && <Text className="text-[14px] leading-[23px] text-muted">{text("home.aboutBody").replace(/\*\*|__/g, "")}</Text>}
          <Text className="text-[14px] leading-[23px] text-muted">{text("home.softwareNote")}</Text>
        </View>
      </Band>
      <MHomeFooter features={features} />
    </Page>
    </MotionWhileShown>
  );
}

/** what creators say: the reviews an administrator approved (the website's ReviewsSection); nothing until there is one */
function ReviewsSection({ width }: { width: number }) {
  const q = useQuery({ queryKey: ["public-reviews"], queryFn: mobileApi.publicReviews, staleTime: 5 * 60_000, retry: false }), reviews = q.data?.reviews ?? [];
  if (!reviews.length) return null;
  const w = Math.min(320, width * 0.78);
  return (
    <View className="gap-3">
      <SectionHeader title="What creators say" />
      <Scroller label="What creators say" step={w}>
        {reviews.map((r) => (
          <View key={r.id} style={{ width: w }} className="gap-2 rounded-2xl border border-border bg-surface p-4">
            <Text className="text-[16px] text-accent">{"★".repeat(Math.round(r.rating))}<Text className="text-muted">{"★".repeat(5 - Math.round(r.rating))}</Text></Text>
            <Text className="text-[14px] leading-[22px] text-foreground">“{r.comment}”</Text>
            <Text className="mt-auto text-[12.5px] font-bold text-muted">{r.name}</Text>
          </View>
        ))}
      </Scroller>
    </View>
  );
}

/** A template card's width on a phone: 31% of the screen, 108–150px (the website's w-[31vw] min/max). */
const templateWidth = (width: number) => Math.min(150, Math.max(108, width * 0.31));

function TemplatesSection({ width }: { width: number }) {
  const text = useText(), templates = useTemplates(), need = usePlanNeed(), step = templateWidth(width);
  return (
    <View className="gap-3">
      <SectionHeader title={text("home.templatesTitle")} more={text("home.seeAll")} onPress={() => open("/templates")} />
      <Scroller label={text("home.templatesTitle")} step={step}>
        {templates.slice(0, 6).map((t) => {
          const locked = !!need?.(t.plan);
          return (
            <Pressable key={t.id} style={{ width: step }} accessibilityLabel={t.name} onPress={() => openTemplate(t, locked)}>
                <TemplatePoster id={t.id} name={t.name} cover={t.cover && mobileApi.absoluteAsset(t.cover)} badge={templateTag(t, text)}
                  tag={locked ? <LockBadge card label={text("plan.lockTagApp")} /> : t.isNew ? <Badge tone="dark">{text("templates.newTag")}</Badge> : undefined} />
            </Pressable>
          );
        })}
      </Scroller>
    </View>
  );
}

/** The drafts on this phone, newest first: a row of cards, or the empty card with the first step. */
function ContinueSection({ width }: { width: number }) {
  const text = useText(), drafts = useDrafts(), { edit, menu } = useDraftActions(), thumbs = useDraftThumbs(drafts), step = Math.min(200, width * 0.44);
  return (
    <View className="gap-3">
      <SectionHeader title={text("home.continueTitle")} more={text("home.seeAll")} onPress={drafts?.length ? () => open("/reels") : undefined} />
      {drafts === null ? (
        <View className="flex-row gap-3 overflow-hidden">
          {[0, 1, 2].map((i) => <View key={i} className="gap-2" style={{ width: step }}><View className="aspect-[4/3] rounded-2xl bg-surface-2" /><View className="h-3.5 w-2/3 rounded bg-surface-2" /><View className="h-3 w-1/2 rounded bg-surface-2" /></View>)}
        </View>
      ) : drafts.length ? (
        <Scroller label={text("home.continueTitle")} step={step}>
          {drafts.slice(0, 10).map((draft) => (
            <View key={draft.id} style={{ width: step }}>
              <DraftCard name={draft.title} thumb={thumbs[draft.id]} duration={clock(draft.clips.reduce((sum, c) => sum + (c.end - c.start) / c.speed, 0))}
                edited={text("common.edited", { when: formatRelative(draft.updatedAt) })} onPress={() => edit(draft)} moreLabel={text("common.more")}
                onMore={() => void menu(draft)} />
            </View>
          ))}
        </Scroller>
      ) : (
        <EmptyState icon="video" title={text("home.emptyTitle")} hint={text("home.emptyText")} action={<Button icon="plus" title={text("home.emptyButton")} onPress={() => open("/create/music")} />} />
      )}
    </View>
  );
}

/** The administrator's tips (Admin → CMS → Home → Tips for Better Reels), two a row. */
function TipsSection({ width }: { width: number }) {
  const text = useText(), tips = useList("home.tips").filter((tip) => tip.title);
  return (
    <View className="gap-3">
      <SectionHeader title={text("home.tipsTitle")} />
      <View className="flex-row flex-wrap gap-2.5">
        {tips.map((tip, i) => <TipCard key={tip.id} n={i + 1} icon={(tip.icon || "bulb") as IconName} color={tip.color || "accent"} title={tip.title} text={tip.text} width={(width - 32 - 10) / 2} />)}
      </View>
    </View>
  );
}

const MTemplatesSection = memo(TemplatesSection), MTipsSection = memo(TipsSection), MReviewsSection = memo(ReviewsSection), MContinueSection = memo(ContinueSection);
