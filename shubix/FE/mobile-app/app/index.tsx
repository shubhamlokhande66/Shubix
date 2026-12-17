import { Aurora, MotionOn } from "../components/organisms/home/Motion";
import { memo, useCallback, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { useFocusEffect } from "expo-router";
import { Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { useApi, useText } from "@mobile/hooks";
import { Badge, DraftCard, LockBadge, Page, TemplatePoster } from "@mobile/ui-mobile";
import { templateTag } from "@mobile/core/lib/studio-templates";
import { clock, formatRelative } from "@mobile/utils";
import { openTemplate } from "../lib/navigate";
import { HomeBody, type HomeCard, type HomeReview, type HomeSaved } from "@shubix/ui/home";
import { AppHome } from "../lib/homeKit";
import { useQuery } from "@tanstack/react-query";
import { AdBanner } from "../components/molecules/AdBanner";
import { useDraftActions, useDrafts, usePlanNeed, useSavedReels, useTemplates } from "../lib/data";
import { mobileApi } from "../lib/api";
import { useDraftThumbs } from "../lib/thumbs";

/** Home: the same page as the website's (FE/web-app/app/page.tsx), written once in Shared/ui/src/home. Here only what
 * the app reads (the drafts on this phone, saved Reels, templates, reviews), its own draft card (its ⋯ menu) and
 * template poster, and its ads. The website's store band and Go Pro are not here: Google Play's app sells nothing. */
/** Home's animations only while Home is on the screen (it stays loaded under the other pages). Its own small part: a
 * change here redraws only the moving parts, not the whole page (flipping it in HomeScreen rebuilt all of Home: 1 s) */
function MotionWhileShown({ children }: { children: ReactNode }) {
  const [moving, setMoving] = useState(true);
  useFocusEffect(useCallback(() => { setMoving(true); return () => setMoving(false); }, []));
  return <MotionOn.Provider value={moving}>{children}</MotionOn.Provider>;
}

/** the drafts on this phone as the app's cards (a press edits, ⋯ its menu) */
function useDraftCards(): HomeCard[] | null {
  const text = useText(), drafts = useDrafts(), { edit, menu } = useDraftActions(), thumbs = useDraftThumbs(drafts);
  return useMemo(() => drafts && drafts.map((draft) => ({
    id: draft.id,
    card: <DraftCard name={draft.title} thumb={thumbs[draft.id]} duration={clock(draft.clips.reduce((sum, c) => sum + (c.end - c.start) / c.speed, 0))}
      edited={text("common.edited", { when: formatRelative(draft.updatedAt) })} onPress={() => edit(draft)} moreLabel={text("common.more")} onMore={() => void menu(draft)} />,
  })), [drafts, thumbs, text, edit, menu]);
}

/** the templates as the app's posters (a template of a higher plan: its lock tag, a press opens the plans) */
function useTemplateCards(): HomeCard[] {
  const text = useText(), templates = useTemplates(), need = usePlanNeed();
  return useMemo(() => templates.slice(0, 6).map((t) => {
    const locked = !!need?.(t.plan);
    return {
      id: t.id,
      card: (
        <Pressable accessibilityLabel={t.name} onPress={() => openTemplate(t, locked)}>
          <TemplatePoster id={t.id} name={t.name} cover={t.cover && mobileApi.absoluteAsset(t.cover)} badge={templateTag(t, text)}
            tag={locked ? <LockBadge card label={text("plan.lockTagApp")} /> : t.isNew ? <Badge tone="dark">{text("templates.newTag")}</Badge> : undefined} />
        </Pressable>
      ),
    };
  }), [templates, need, text]);
}

export default function HomeScreen() {
  const { me } = useApi();
  const signedIn = !me?.authEnabled || !!me?.user, savedReels = useSavedReels(signedIn);
  const saved = useMemo<HomeSaved[] | null>(() => savedReels && savedReels.map((r) => ({ id: r.id, name: r.name, thumb: r.thumb, duration: clock(r.dur) })), [savedReels]);
  const reviewsQ = useQuery({ queryKey: ["public-reviews"], queryFn: mobileApi.publicReviews, staleTime: 5 * 60_000, retry: false });
  const reviews: HomeReview[] = reviewsQ.data?.reviews ?? NO_REVIEWS;
  const drafts = useDraftCards(), templates = useTemplateCards();
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const scroll = useCallback((y: number) => page.current?.scrollTo({ y, animated: true }), []);
  return (
    <MotionWhileShown>
    <Page scrollRef={page} foot={false}>
      {/* the shared sections keep their own 16px sides (the website's): out of the page's */}
      <View className="-mx-4 -mt-4">
        <AppHome scroll={scroll} home>
          <MHomeLights />
          <HomeBody data={{ drafts, saved, templates, reviews }} slots={{ ad: <MAdBanner place="home" />, adEnd: <MAdBanner place="homeEnd" /> }} />
        </AppHome>
      </View>
    </Page>
    </MotionWhileShown>
  );
}

const NO_REVIEWS: HomeReview[] = [];
/** the lights behind the top of Home (the website's .sx-aurora), kept as they are while Home redraws */
const MHomeLights = memo(function HomeLights() { return <Aurora width={useWindowDimensions().width} />; });
const MAdBanner = memo(AdBanner);
