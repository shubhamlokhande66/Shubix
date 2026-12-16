import { router } from "expo-router";
import { Pressable, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { Crown, Sparkles } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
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
          <Text numberOfLines={1} className="font-display text-[15px] font-semibold tracking-[-0.23px] text-foreground">{meta.tk ? text(meta.tk) : meta.title}</Text>
        </>}
      </View>
      {home && <ThemeButton />}
      {!!me?.user && !home && <PlanPill />}
      {!!me?.user && <NotificationBell />}
    </View>
  );
}

/** The plan in the top bar, to your credits (the website's ProPill, compact on inner pages): a 36 px circle, the plan's
 * sign in a 28 px gold disc: Pro a crown on a deeper gold with a gold ring, Editor a sparkle with a pale gold ring,
 * Free a crown on gold in a plain ring. Google Play: a label to your credits, never an upgrade prompt. */
function PlanPill() {
  const text = useText(), c = useCredits().data;
  if (!c || !("enabled" in c) || !c.enabled) return null;
  const id = String(c.plan ?? "").toLowerCase(), tier = id === "free" ? "free" : id === "pro" || id === "business" ? "pro" : "editor";
  const ring = tier === "pro" ? ["#fde68a", "#f5c84c", "#d4932c"] : tier === "editor" ? ["#f0d99b", "#d2b66e", "#a98a4a"] : null;
  const disc = tier === "pro" ? ["#fde68a", "#f5c84c", "#c98a1f"] : ["#f5d88e", "#ebc66e", "#d9a441"];
  const ink = tier === "pro" ? "#3a2604" : "#1a1405";
  const inner = (
    <View className="h-[34px] w-[34px] items-center justify-center rounded-full bg-surface">
      <LinearGradient colors={disc as [string, string, string]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center" }}>
        {tier === "editor" ? <Sparkles size={14} color={ink} strokeWidth={2.3} /> : <Crown size={14} color={ink} strokeWidth={2.3} />}
      </LinearGradient>
    </View>
  );
  return (
    <Pressable onPress={() => router.push("/credits")} accessibilityRole="button" accessibilityLabel={tier === "free" ? text("plan.free") : text("nav.planSuffix", { plan: c.planName ?? "" })}
      style={tier === "pro" ? { shadowColor: "#d4932c", shadowOpacity: 0.75, shadowRadius: 9, shadowOffset: { width: 0, height: 6 }, elevation: 6, borderRadius: 18 } : undefined}>
      {ring ? <LinearGradient colors={ring as [string, string, string]} start={{ x: 0, y: 0.2 }} end={{ x: 1, y: 0.8 }} style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" }}>{inner}</LinearGradient>
        : <View className="h-9 w-9 items-center justify-center rounded-full border border-border">{inner}</View>}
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
