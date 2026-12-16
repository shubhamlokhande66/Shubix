import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, BackHandler, Easing, Platform, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { router, usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApi, useStudioText, useText } from "@mobile/hooks";
import { Button, FeedbackHost, TaskHost } from "@mobile/ui-mobile";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { tokenStore } from "../../lib/device";
import { mobileApi } from "../../lib/api";
import { AdminCode, adminCodeWanted } from "../organisms/AdminCode";
import { AUTH_PAGES, PUBLIC_PAGES, showTabs } from "@mobile/core/lib/nav";
import { useShownWhole } from "../../lib/wholeShown";
import { DEFAULT_ACCESS, isOpen } from "@mobile/core/lib/access";
import { TopBar } from "../organisms/TopBar";
import { BottomNav } from "../organisms/BottomNav";
import { MenuDrawer } from "../organisms/MenuDrawer";
import { HelpChat } from "../organisms/HelpChat";
import { useNotes } from "../../lib/notify";

/** while the server wakes (20-30 s): three gold dots rising in turn, so the wait is seen to be moving */
function WakeMark() {
  const clock = useRef(new Animated.Value(0)).current;
  useEffect(() => { const run = Animated.loop(Animated.timing(clock, { toValue: 1, duration: 1200, easing: Easing.linear, useNativeDriver: true })); run.start(); return () => run.stop(); }, [clock]);
  return (
    <View className="h-8 flex-row items-end gap-2">
      {[0, 1, 2].map((i) => {
        const at = i / 4, rise = clock.interpolate({ inputRange: [0, at, at + 0.2, at + 0.4, 1].map((v, k, all) => k ? Math.max(v, all[k - 1] + 0.001) : v), outputRange: [0, 0, -14, 0, 0] });
        return <Animated.View key={i} className="h-3 w-3 rounded-full bg-accent" style={{ transform: [{ translateY: rise }] }} />;
      })}
    </View>
  );
}

/** The website's phone frame (FE/web-app/components/templates/AppShell.tsx): the top bar, the page, the bottom bar
 * (not in the studio: /create and /editor keep the screen, as on the website) and the menu. The sign-in pages stand alone.
 * Signed out, the pages the administrator opened (Sign-in rules: Home, the studio, the editor... as on the website) stay
 * open and Make Reel asks for an account; the person's own pages lead to sign in. The page stays mounted under the
 * sign-in screen (one tree for both), so after signing in the studio is where it was. */
export function AppFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname(), { me, refresh } = useApi(), insets = useSafeAreaInsets(), text = useText();
  const shownWhole = useShownWhole(), wasWhole = useRef(false), lastPath = useRef(pathname);   // (before any early return: hooks)
  const words = useStudioText();
  const feedback = <><TaskHost cancel={words("Stop")} cancelReel={words("Discard Reel")} cantCancel={words("Shubix AI is making your Reel now and finishes it. If it fails, no credits are used.")} hide={words("Hide")} words={words} /><FeedbackHost ok={text("common.ok")} cancel={text("common.cancel")} /></>;
  const [menu, setMenu] = useState(false), [noToken, setNoToken] = useState(false), [slow, setSlow] = useState(false);
  const access = useQuery({ queryKey: ["native-access"], queryFn: mobileApi.access, staleTime: 60_000, retry: 1 }).data ?? DEFAULT_ACCESS;
  const authPage = AUTH_PAGES.includes(pathname), open = authPage || PUBLIC_PAGES.includes(pathname) || isOpen(pathname, access);
  // who is signed in is not known yet: no token on this phone means signed out at once; with one, the app waits for the
  // server (a sleeping server wakes in 20-30 s) and offers to try again when it takes too long
  const unknown = me === null && !open, signedOut = (!!me?.authEnabled && !me.user) || (me === null && noToken);
  useNotes(!!me?.user);
  // is this an administrator, and is the daily code due? (the menu's Admin dashboard reads the same answer; 10 minutes)
  const qc = useQueryClient(), adminQ = useQuery({ queryKey: ["native-admin", me?.user?.id], queryFn: mobileApi.adminSession, enabled: !!me?.user, staleTime: 600_000, retry: false });
  useEffect(() => { if (me === null) void tokenStore.get().then((t) => setNoToken(!t)); }, [me]);
  useEffect(() => { setSlow(false); if (!unknown) return; const t = setTimeout(() => setSlow(true), 40_000); return () => clearTimeout(t); }, [unknown]);
  useEffect(() => setMenu(false), [pathname]); // a new page: the menu closes
  // a page that needs an account: the sign-in, then back to it (signed out on it, 2026-11-28)
  useEffect(() => { if (signedOut && !open) router.replace({ pathname: "/login", params: { next: pathname } } as never); }, [signedOut, open]); // eslint-disable-line react-hooks/exhaustive-deps
  // the email's code not entered yet: nothing opens but the code screen (the server refuses the rest too)
  const needsCode = me?.user?.emailVerified === false && !open;
  useEffect(() => { if (needsCode) router.replace("/verify"); }, [needsCode]);
  useEffect(() => {
    if (!menu || Platform.OS === "web") return;
    const handler = BackHandler.addEventListener("hardwareBackPress", () => { setMenu(false); return true; }); // Android back closes the menu
    return () => handler.remove();
  }, [menu]);
  if (needsCode) return <View className="flex-1 items-center justify-center bg-background"><WakeMark /></View>;
  // an administrator whose daily code is due (still signed in): the code first, emailed at once
  if (adminQ.data?.otp && adminCodeWanted() && !open) return <AdminCode onDone={() => void qc.invalidateQueries({ queryKey: ["native-admin"] })} />;
  if (unknown) return (
    <View className="flex-1 items-center justify-center gap-4 bg-background px-6">
      {!slow && <WakeMark />}
      <Text className="text-center text-[13px] text-muted">{text(slow ? "common.offline" : "common.connecting")}</Text>
      {slow && <Button title={text("common.retry")} onPress={() => void refresh()} />}
    </View>
  );
  // making a Reel takes the whole screen, as the website's Beat Reel screens (components/beat/bx.ts ROOT): no top bar,
  // tabs or help button; the screen has its own Back
  // (its bars go when that page has drawn, or at once from another such page: see wholeShown)
  const wholePath = /^\/(create\/(music|photo|copy|talking|vlog)\b|editor\b|create\/story\b)/.test(pathname);
  const whole = wholePath && (wasWhole.current || shownWhole === pathname);
  wasWhole.current = whole;
  // while such a page is still drawing, the bars stay as they were for the page under it (title, tabs, Help button)
  const barPath = wholePath && !whole ? lastPath.current : pathname;
  if (!wholePath || whole) lastPath.current = pathname;
  return (
    <View className="flex-1 bg-background" style={authPage || whole ? { paddingTop: insets.top } : undefined}>
      {!authPage && !whole && <TopBar pathname={barPath} onMenu={() => setMenu(true)} />}
      <View className="flex-1">{children}</View>
      {!authPage && !whole && showTabs(barPath) && <BottomNav pathname={barPath} />}
      {!authPage && <MenuDrawer open={menu} onClose={() => setMenu(false)} pathname={pathname} />}
      {!authPage && !whole && <HelpChat pathname={barPath} bottom={showTabs(barPath) ? 84 : 16} />}
      {feedback}
    </View>
  );
}
