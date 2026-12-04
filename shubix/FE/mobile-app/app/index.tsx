import { useRef, type ComponentRef } from "react";
import { router } from "expo-router";
import { Image, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { LinearGradient as Fill } from "expo-linear-gradient";
import { useApi, useText } from "@mobile/hooks";
import { Badge, Button, DraftCard, Icon, EmptyState, LockBadge, Page, Scroller, SectionHeader, TemplatePoster, TipCard, TipsBanner, colors } from "@mobile/ui-mobile";
import type { IconName } from "@mobile/ui-core";
import { linkOn } from "@mobile/core/lib/features-list";
import { templateTag, type StudioTemplate } from "@mobile/core/lib/studio-templates";
import { clock, formatRelative } from "@mobile/utils";
import { open, openTemplate } from "../lib/navigate";
import { HomeHero } from "../components/organisms/HomeHero";
import { AdBanner } from "../components/molecules/AdBanner";
import { useDraftActions, useDrafts, useFeatures, useList, useLockCheck, usePlanNeed, useSavedReels, useTemplates } from "../lib/data";
import { mobileApi } from "../lib/api";
import { useDraftThumbs } from "../lib/thumbs";
import type { MobileProject } from "../lib/projects";

/** Home (the website's app/page.tsx): the hero, Create Your Reel, Popular Templates, Continue Editing, Saved in My
 * Reels, Tips for Better Reels, Go Pro; the same CMS texts and lists. */
export default function HomeScreen() {
  const text = useText(), { me } = useApi(), width = useWindowDimensions().width;
  const signedIn = !me?.authEnabled || !!me?.user, saved = useSavedReels(signedIn);
  const page = useRef<ComponentRef<typeof ScrollView>>(null), tipsAt = useRef(0);
  return (
    <Page scrollRef={page}>
      <View className="gap-7">
        <HomeHero onCreate={() => open("/create/music")} />
        <CreateSection width={width} />
        <AdBanner place="home" />
        <TemplatesSection width={width} />
        <ContinueSection width={width} />
        {saved && saved.length > 0 && <TipsBanner title={text("home.tipsTitle")} text={text("home.tipsSub")} onPress={() => page.current?.scrollTo({ y: tipsAt.current, animated: true })} />}
        {saved && saved.length > 0 && (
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
        )}
        <AdBanner place="homeEnd" />
        <View onLayout={(e) => { tipsAt.current = e.nativeEvent.layout.y; }}><TipsSection width={width} /></View>
      </View>
    </Page>
  );
}

/** A template card's width on a phone: 31% of the screen, 108–150px (the website's w-[31vw] min/max). */
const templateWidth = (width: number) => Math.min(150, Math.max(108, width * 0.31));

/** The ways to start (and My Reels): the administrator's cards (Admin → CMS → Home), as far as their page is on. Two
 * a row; the Music Reel and a last odd card take the whole row. */
// each way's colours, as the mockups' tiles (FE/web-app/app/sx.css .g-*)
const TILE: Record<string, readonly [string, string]> = { music: ["#7a4dff", "#c13bff"], copy: ["#ff4f9a", "#ff7a59"], talk: ["#1e8bff", "#2fd6f0"], photo: ["#ff8a1f", "#ffc23d"],
  story: ["#13b98a", "#7be36a"], template: ["#b23cff", "#ff4f9a"], recreate: ["#3a3550", "#6b5f8f"], brand: ["#7a4dff", "#c13bff"], neutral: ["#3a3550", "#6b5f8f"] };
function CreateSection({ width }: { width: number }) {
  const text = useText(), features = useFeatures(), lockOf = useLockCheck();
  const cards = useList("home.cards").filter((c) => c.title && c.link && (!c.link.startsWith("/") || linkOn(c.link, features)));
  const column = (width - 32 - 20) / 3;
  return (
    <View className="gap-3">
      <SectionHeader title={text("home.createTitle")} />
      <View className="flex-row flex-wrap gap-2.5">
        {cards.map((card) => {
          const locked = !!lockOf?.(card.link), g = TILE[card.tone || "brand"] ?? TILE.brand;
          return (
            <Pressable key={card.id} onPress={() => open(card.link, locked)} accessibilityRole="button" accessibilityLabel={card.title} style={{ width: column }}
              className="aspect-square overflow-hidden rounded-[18px] p-3 active:scale-95">
              <Fill colors={g} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
              <View className="absolute -right-6 -top-6 h-20 w-20 rounded-full bg-white/15" />
              <View className="h-9 w-9 items-center justify-center rounded-[11px] bg-white/20"><Icon name={(card.icon || "sparkle") as IconName} size={18} color="#fff" /></View>
              <Text numberOfLines={2} className="mt-auto text-[13px] font-extrabold leading-[15px] text-white">{card.title}</Text>
              {locked && <View className="absolute right-2 top-2"><LockBadge card label={text("plan.lockTagApp")} /></View>}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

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
