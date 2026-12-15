import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { Crown } from "lucide-react-native";
import { colors, useColors, useTheme } from "@mobile/ui-mobile";
import Svg, { Circle, Path } from "react-native-svg";
import { useCredits } from "../../lib/data";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApi, useText } from "@mobile/hooks";
import { Hairline, IconButton } from "@mobile/ui-mobile";
import { pageMeta } from "@mobile/core/lib/nav";
import { Logo } from "../atoms/Logo";
import { NotificationBell } from "../molecules/NotificationBell";

/** The website's phone top bar (AppShell): menu or back · the logo on Home, else "Shubix · Studio" and the page's
 * title · the page's own buttons. */
export function TopBar({ pathname, onMenu }: { pathname: string; onMenu: () => void }) {
  const text = useText(), insets = useSafeAreaInsets(), { me } = useApi();
  // every page but Home has Back (to the screen before; none: Home), and the menu beside it
  const meta = pageMeta(pathname), home = pathname === "/", back = meta.back ?? (home ? undefined : "/");
  return (
    <View className="flex-row items-center gap-2 border-b border-accent/15 bg-bar/90 px-3.5 pb-2.5" style={{ paddingTop: Math.max(10, insets.top) }}>
      <Hairline />
      <View className="flex-row">
        {back && <IconButton icon="back" look="plain" label={text("common.back")} onPress={() => (router.canGoBack() ? router.back() : router.replace(back as never))} />}
        {/* Home: the website's round .sx-thm menu button (40px, surface-2, line2); other pages: the plain one */}
        {home ? <IconButton icon="menu" size={40} iconSize={19} label={text("common.openMenu")} onPress={onMenu} className="border-foreground/15 bg-surface-2" />
          : <IconButton icon="menu" look="plain" iconSize={22} label={text("common.openMenu")} onPress={onMenu} />}
      </View>
      <View className={`min-w-0 flex-1 ${meta.left || home ? "items-start" : "items-center"}`}>
        {home ? <Logo height={42} /> : <>
          <Text className="mb-1 text-[10px] font-extrabold uppercase tracking-[1.6px] text-accent">{text("nav.eyebrow")}</Text>
          <Text numberOfLines={1} className="text-[14px] font-semibold tracking-[-0.21px] text-foreground">{meta.tk ? text(meta.tk) : meta.title}</Text>
        </>}
      </View>
      {home && <ThemeButton />}
      {!!me?.user && !home && <PlanPill />}
      {!!me?.user && <NotificationBell />}
    </View>
  );
}

/** The plan in the top bar, to your credits. Google Play: a label only, never an upgrade prompt: "Free", or the paid
 * plan's name with a crown. */
function PlanPill() {
  const text = useText(), c = useCredits().data;
  if (!c || !("enabled" in c) || !c.enabled) return null;
  const free = c.plan === "free";
  return (
    <Pressable onPress={() => router.push("/credits")} accessibilityRole="button" accessibilityLabel={text("pricing.yourCredits")}
      className={`h-9 flex-row items-center gap-1.5 rounded-full border px-3 ${free ? "border-border bg-surface" : "border-accent/40 bg-surface-2"}`}>
      <Text className={`text-[13px] font-semibold ${free ? "text-muted" : "text-foreground"}`}>{free ? text("plan.free") : c.planName}</Text>
      {!free && <Crown size={14} color={colors.accent} />}
    </Pressable>
  );
}

/** Home's look button (the website's HomeHeader .sx-thm): a half-filled circle, dark ⇄ light */
function ThemeButton() {
  const text = useText(), { theme, setPref } = useTheme(), look = useColors(), dark = theme === "dark";
  return (
    <Pressable onPress={() => setPref(dark ? "light" : "dark")} accessibilityRole="button" accessibilityLabel={text(dark ? "look.toLight" : "look.toDark")}
      className="h-10 w-10 items-center justify-center rounded-full border bg-surface-2" style={{ borderColor: look.foreground + "29" }}>
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={look.foreground} strokeWidth={2}><Circle cx={12} cy={12} r={8} /><Path d="M12 4a8 8 0 0 1 0 16z" fill={look.foreground} /></Svg>
    </Pressable>
  );
}
