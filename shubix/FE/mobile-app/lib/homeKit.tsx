import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactElement, type ReactNode } from "react";
import { Animated, Easing, Image, Text, View, useWindowDimensions } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import MaskedViewClass from "@react-native-masked-view/masked-view";
import { setupUi } from "@shubix/ui/tw";
import { HomeKitProvider, type HomeArt, type HomeKit } from "@shubix/ui/home";
import { useText } from "@mobile/hooks";
import { Gold, Icon, useTheme } from "@mobile/ui-mobile";
import type { IconName } from "@mobile/ui-core";
import { linkOn } from "@mobile/core/lib/features-list";
import { Logo } from "../components/atoms/Logo";
import { FlowGrad } from "../components/organisms/HomeHero";
import { Beats, SceneFill, SxButton } from "../components/organisms/home/HomeStory";
import { Aurora, Floaty, GoldPulse, Rise, TurningRing, useMotionOn } from "../components/organisms/home/Motion";
import { open as openPage } from "./navigate";
import { SITE_URL } from "./engine";
import { mobileApi } from "./api";
import { useFeatures, useList, useLockCheck } from "./data";

/** The app's side of the shared Home (Shared/ui/src/home): its CMS texts and lists, the pages that are on, its plan
 * locks, and the moving and painted parts drawn natively (Motion.tsx: native-driver animations, gradients, SVG). */

// the app's own pages (all the website's pages people use; the administrator's stay on the website). Pricing is the app's Credits.
const APP_PAGES = /^\/(create\/|templates|reels|rewards|brands|voices|trends|explore|contact|about|privacy|terms|refunds|delete-account|guides|blog|credits|account)/;
const scrollTo: { fn?: (id: string) => void } = {};
let lockOf: ((href: string) => string) | null = null;
function go(href: string) {
  if (href.startsWith("#")) return scrollTo.fn?.(href.slice(1));
  const to = href === "/pricing" ? "/credits" : href;
  if (to.startsWith("/") && !APP_PAGES.test(to)) return openPage(`${SITE_URL}${to}`);
  openPage(to, !!lockOf?.(to));
}
// the gold behind a shared button, the faint one of Shubix AI's strip, and the glow round an add box
setupUi({ go, Gold: ({ soft, pulse }) => pulse ? <GoldPulse radius={22} /> : soft ? <LinearGradient colors={["rgba(235,198,110,0.16)", "rgba(185,166,255,0.12)"]} start={{ x: 0, y: 0.3 }} end={{ x: 1, y: 0.7 }} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }} /> : <Gold /> });

const MaskedView = MaskedViewClass as unknown as ComponentType<{ style?: object; maskElement: ReactElement; children: ReactElement }>;
/** the CSS angle (0deg: up, 90deg: right) as the gradient's start and end */
function ends(angle: number) {
  const r = ((angle - 90) * Math.PI) / 180, x = Math.cos(r) / 2, y = Math.sin(r) / 2;
  return { start: { x: 0.5 - x, y: 0.5 - y }, end: { x: 0.5 + x, y: 0.5 + y } };
}

function Scene({ n, dim, person = true }: { n: number; dim?: boolean; person?: boolean | "big" }) {
  const [size, setSize] = useState<[number, number]>([0, 0]);
  return (
    <View className="absolute inset-0" style={dim ? { opacity: 0.7 } : undefined} onLayout={(e) => setSize([e.nativeEvent.layout.width, e.nativeEvent.layout.height])}>
      {size[0] > 0 && <SceneFill scene={n} width={size[0]} h={size[1]} dim={dim} person={person} />}
    </View>
  );
}

function Ring({ className, children }: { className?: string; children: ReactNode }) {
  const [size, setSize] = useState<[number, number]>([0, 0]);
  return (
    <View className={className} style={{ borderRadius: 26, padding: 1.5, overflow: "hidden" }} onLayout={(e) => setSize([e.nativeEvent.layout.width, e.nativeEvent.layout.height])}>
      {size[0] > 0 && <TurningRing width={size[0]} height={size[1]} />}
      <View className="bg-bar" style={{ borderRadius: 24.5, overflow: "hidden" }}>{children}</View>
    </View>
  );
}

/** sx.css .sx-marquee: the Reels going by, slowly, without end (two copies of the row, moved by one) */
function Marquee({ width, children }: { width: number; children: ReactNode }) {
  const x = useRef(new Animated.Value(0)).current, on = useMotionOn(), count = Array.isArray(children) ? children.length / 2 : 6, one = count * width;
  useEffect(() => { if (!on) return; const a = Animated.loop(Animated.timing(x, { toValue: -one, duration: 38000, easing: Easing.linear, useNativeDriver: true })); a.start(); return () => a.stop(); }, [x, one, on]);
  return (
    <MaskedView maskElement={<LinearGradient colors={["transparent", "#000", "#000", "transparent"]} locations={[0, 0.08, 0.92, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />}>
      <Animated.View style={{ flexDirection: "row", gap: 14, transform: [{ translateX: x }] }}>{children}</Animated.View>
    </MaskedView>
  );
}

function AuroraHere() { return <Aurora width={useWindowDimensions().width} />; }

const art: HomeArt = {
  Scene,
  Fill: ({ colors, angle = 180, className }) => <LinearGradient colors={colors as [string, string, ...string[]]} {...ends(angle)} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }} className={className} />,
  Ring,
  Floaty: ({ delay, className, style, children }) => <View className={className} style={style}><Floaty delay={delay}>{children}</Floaty></View>,
  Rise: ({ step, className, children }) => <View className={className}><Rise step={step}>{children}</Rise></View>,
  Beats: ({ count, height, className }) => <View className={className}><Beats count={count} height={height} /></View>,
  Marquee,
  GradText: ({ children, style }) => <FlowGrad text={children} style={{ fontFamily: "Bricolage", fontWeight: "800", ...(style as object) }} />,
  // a box round the button: the button keeps its own width, its place is the section's (centred in the last call)
  Button: ({ title, href, onPress, ghost, large }) => <View><SxButton title={title} ghost={ghost} large={large} onPress={onPress ?? (() => href && go(href))} /></View>,
  Aurora: AuroraHere,
  Icon: ({ name, size, color }) => <Icon name={(name || "sparkle") as IconName} size={size} color={color} />,
  Logo: ({ height }) => <Logo height={height} />,
  Img: ({ src }) => <Image source={{ uri: mobileApi.absoluteAsset(src) }} className="absolute inset-0 h-full w-full" resizeMode="cover" />,
  // the website's gold stars to the rating, the rest muted
  Stars: ({ value }) => <Text style={{ fontSize: 16, lineHeight: 18, letterSpacing: 2 }} className="text-accent">{"★".repeat(Math.round(value))}<Text className="text-muted">{"★".repeat(5 - Math.round(value))}</Text></Text>,
};

/** puts the app's kit round a shared Home part (Home itself, and the footer under every page). `scroll`: Home's
 * scroll to a part of it (How it works); `home`: Home itself, which shows the admin's lists (the footer shows none) */
export function AppHome({ children, scroll, home }: { children: ReactNode; scroll?: (y: number) => void; home?: boolean }) {
  const text = useText(), features = useFeatures(), cards = useList("home.cards"), tips = useList("home.tips"), locks = useLockCheck(), light = useTheme().theme === "light";
  const at = useRef<Record<string, number>>({});
  lockOf = locks;
  if (scroll) scrollTo.fn = (id) => { const y = at.current[id]; if (y !== undefined) scroll(y); };
  const kit = useMemo<HomeKit>(() => ({
    text, art, light,
    list: (id) => (!home ? [] : id === "home.cards" ? cards : id === "home.tips" ? tips : []),
    on: (href) => linkOn(href, features),
    lock: (href) => (locks?.(href) ? text("plan.lockTagApp") : null),
    anchor: (id, y) => { at.current[id] = y; },
  }), [text, cards, tips, home, features, locks, light]);
  return <HomeKitProvider kit={kit}>{children}</HomeKitProvider>;
}
