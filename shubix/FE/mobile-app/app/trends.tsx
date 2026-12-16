import { useQuery } from "@tanstack/react-query";
import { Linking, Pressable, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { Badge, Card, EmptyState, Gold, Icon, Page, ShubixLoader, useColors } from "@mobile/ui-mobile";
import type { IconName } from "@mobile/ui-core";
import { mobileApi } from "../lib/api";
import { SITE_URL } from "../lib/engine";

/** My trends, the website's (FE/web-app/components/organisms/TrendLibrary.tsx; administrators only, lib/nav.ts): what
 * Shubix knows of each kind of Reel, then Learn a new trend, the learning log and the Reels from users. Teaching reads
 * the Reels with the website's studio (window.shubixTeach), so those open on the website. */
const KINDS: [string, string][] = [["wedding", "Wedding"], ["travel", "Travel"], ["festival", "Festival"], ["dance", "Dance"], ["talking", "Talking"], ["product", "Product"],
  ["food", "Food"], ["fitness", "Fitness"], ["vlog", "Vlog"], ["birthday", "Birthday"], ["car", "Car & bike"], ["shop", "Shop & opening"], ["event", "Event & party"], ["other", "Other"]];
const onSite = () => void Linking.openURL(`${SITE_URL}/trends`);

export default function TrendsScreen() {
  const look = useColors();
  const q = useQuery({ queryKey: ["native-style-kinds"], queryFn: mobileApi.styleKinds, retry: false });
  const waiting = useQuery({ queryKey: ["native-style-suggestions"], queryFn: mobileApi.styleSuggestions, retry: false });
  // (the admin's list needs the admin's own sign-in step: not read, "–", never a 0 that is not true)
  const cats = q.data?.categories ?? {}, waitingN = waiting.data?.total ?? 0, waitingShown = waiting.data ? waitingN : "–";
  const known = KINDS.map(([k, n]) => ({ k, n, reels: cats[k]?.shared ?? 0 }));
  const reels = known.reduce((a, x) => a + x.reels, 0), kindsOn = known.filter((x) => x.reels >= 2).length;
  const tile = (icon: IconName, label: string, value: string | number) => (
    // the website's StatTile: the label, the figure under it, its icon in a tile on the right
    <Card key={label} className="flex-row items-center gap-2 p-3">
      <View className="min-w-0 flex-1 gap-0.5">
        <Text numberOfLines={1} className="text-[11px] font-bold text-muted">{label}</Text>
        <Text numberOfLines={1} className="font-display text-[21px] font-extrabold leading-[23px] tracking-[-0.63px] text-foreground">{value}</Text>
      </View>
      <View className="h-10 w-10 items-center justify-center rounded-[12px]" style={{ backgroundColor: look.accent + "24" }}><Icon name={icon} size={18} color="accent" /></View>
    </Card>
  );
  const action = (icon: IconName, title: string, line: string, gold = false, badge?: string) => (
    <Pressable key={title} onPress={onSite} accessibilityRole="button" accessibilityLabel={title}
      className={`flex-row items-center gap-3 rounded-2xl border px-4 py-3.5 ${gold ? "border-accent/50 bg-accent/10" : "border-border bg-surface"} active:opacity-80`}>
      <View className="h-10 w-10 items-center justify-center overflow-hidden rounded-xl" style={gold ? undefined : { backgroundColor: look.accent + "1f" }}>{gold && <Gold />}<Icon name={icon} size={19} color={gold ? "#1a1405" : "accent"} /></View>
      <View className="min-w-0 flex-1"><Text className="text-[15px] font-semibold tracking-[-0.08px] text-foreground">{title}</Text><Text numberOfLines={1} className="text-[12.5px] text-muted">{line}</Text></View>
      {badge && <Badge tone="brand">{badge}</Badge>}
      <Icon name="chevron" size={18} color="muted" />
    </Pressable>
  );
  return (
    <Page>
      <View className="gap-4">
        <View className="gap-1.5">
          <Text accessibilityRole="header" className="font-display text-[28px] font-extrabold leading-[30px] tracking-[-0.84px] text-foreground">My trends</Text>
          <Text className="text-[14px] leading-[22px] text-muted">Teach Shubix from real Reels: each kind&apos;s cuts, pace, transitions and look.</Text>
        </View>
        <View className="gap-2">
          {tile("trend", "Kinds Shubix knows", `${kindsOn} of ${KINDS.length}`)}
          {tile("video", "Reels learned", reels)}
          {tile("user", "Waiting from users", waitingShown)}
        </View>
        <View className="gap-2">
          {action("plus", "Learn a new trend", "Any Reels: Shubix sorts them by kind", true)}
          {action("trend", "Learning log", "What was learned, and what could not be")}
          {action("user", "Reels from users", "Copied and made Reels waiting to teach", false, waitingN ? `${waitingN} waiting` : undefined)}
        </View>
        <Text className="text-[12px] text-muted">Learning reads the Reels on the website (it opens there).</Text>
        <View className="flex-row items-center justify-between gap-2.5">
          <Text accessibilityRole="header" className="font-display text-[17px] font-bold tracking-[-0.17px] text-foreground">What Shubix knows</Text>
          <Text className="text-[12.5px] text-muted">Tap a kind to teach it more</Text>
        </View>
        {q.isLoading ? <ShubixLoader size={56} label="Reading what Shubix knows" /> : q.isError ? <EmptyState icon="trend" title="Could not read what Shubix knows" hint="Please try again." /> : (
          <View className="flex-row flex-wrap gap-2">
            {known.map(({ k, n, reels: r }) => (
              <Pressable key={k} onPress={onSite} accessibilityLabel={`${n}: ${r} Reels learned. Teach more`} style={{ width: "48.5%" }}
                className="items-start gap-1 rounded-2xl border border-border bg-surface px-3.5 py-3 active:opacity-80">
                <Text className="text-[13.5px] font-semibold text-foreground">{n}</Text>
                <Text className="text-[12px] text-muted">{r ? `${r} Reel${r === 1 ? "" : "s"} learned` : "Nothing learned yet"}</Text>
                {r < 2 && <Badge>Needs Reels</Badge>}
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </Page>
  );
}
