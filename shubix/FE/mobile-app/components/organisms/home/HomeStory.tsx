import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Animated, Easing, Pressable, StyleSheet, View, useWindowDimensions, type ViewStyle } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { LinearGradient as Fill } from "expo-linear-gradient";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import MaskedViewClass from "@react-native-masked-view/masked-view";
import type { ComponentType, ReactElement } from "react";
import { useText } from "@mobile/hooks";
import { Icon, useColors } from "@mobile/ui-mobile";
import type { IconName } from "@mobile/ui-core";
import { linkOn, type Features } from "@mobile/core/lib/features-list";
import { open as openPage } from "../../../lib/navigate";
import { SITE_URL } from "../../../lib/engine";
import { useList } from "../../../lib/data";
import { Logo } from "../../atoms/Logo";
import { FlowGrad } from "../HomeHero";
import { Floaty, Rise, Sheen, TurningRing, useMotionOn } from "./Motion";

/** Home, the website's (FE/web-app/components/organisms/home/HomeStory.tsx and app/sx.css) on the phone, section by
 * section, the same words (Admin → CMS → Home) and order: hero, Reels going by, the ways to make a Reel, the problem,
 * every feature, the studio, why Shubix, how it works, who it is for, the rest of the app, questions, the last call
 * and the footer (owner 2026-12-15: every page as the website's phone view). The website's store band and Go Pro are
 * not here: this is the app, and Google Play's app sells nothing. */

// the app's own pages; the others (About, Guides, Blog, Refunds) open on the website
const APP_PAGES = /^\/(create\/|templates|reels|rewards|brands|voices|trends|explore|contact|privacy|terms|credits|account)/;
const open = (href: string, locked = false) => (href.startsWith("/") && !APP_PAGES.test(href) ? openPage(`${SITE_URL}${href}`) : openPage(href, locked));
const n = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
const MaskedView = MaskedViewClass as unknown as ComponentType<{ style?: object; maskElement: ReactElement; children: ReactElement }>;
const VIOLET = "#8b6cff", PINK = "#ff4f9a", TEAL = "#2ee6b0", GOLD = "#ebc66e";

/** sx.css .s1–.s6: a light in a coloured sky */
// sx.css .s1-.s6: radial-gradient(rx ry at x y, light, transparent) over linear-gradient(180deg, sky0, sky1 [70%])
const SCENES: Record<number, { light: string; at: [number, number]; r: [number, number]; sky: [string, string]; end: number }> = {
  1: { light: "#ffb86b", at: [0.5, 0.3], r: [0.6, 0.4], sky: ["#3b1f5e", "#120a22"], end: 0.7 }, 2: { light: "#2fd6f0", at: [0.4, 0.4], r: [0.5, 0.35], sky: ["#0e3a4f", "#06121a"], end: 1 },
  3: { light: "#ff6fae", at: [0.6, 0.35], r: [0.55, 0.4], sky: ["#4a1030", "#14060f"], end: 1 }, 4: { light: "#c7f26b", at: [0.5, 0.45], r: [0.6, 0.4], sky: ["#1c3a12", "#08120a"], end: 1 },
  5: { light: "#ffd27a", at: [0.45, 0.3], r: [0.55, 0.4], sky: ["#5a3a0e", "#160e05"], end: 1 }, 6: { light: "#9c86ff", at: [0.55, 0.4], r: [0.5, 0.4], sky: ["#221a55", "#0a0818"], end: 1 },
};

/** sx.css .sx-reel: a Reel drawn as a picture, with a caption (words, then the gold word), a time and a tag */
export function SxReel({ scene, cap, gold, dur, tag, person = true, width, dim = false }: { scene: number; cap?: string; gold?: string; dur?: string; tag?: ReactNode; person?: boolean; width: number; dim?: boolean }) {
  const s = SCENES[scene], h = width * 16 / 9, fs = Math.max(11, Math.min(18, width / 8.5));
  return (
    <View style={{ width, height: h, borderRadius: 16, overflow: "hidden", opacity: dim ? 0.7 : 1 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Fill colors={[s.sky[0], s.sky[1], s.sky[1]]} locations={[0, s.end, 1]} style={StyleSheet.absoluteFill} />
      <Svg style={StyleSheet.absoluteFill} width={width} height={h}>
        <Defs>
          <RadialGradient id={`sc${scene}`} gradientUnits="userSpaceOnUse" cx={width * s.at[0]} cy={h * s.at[1]} fx={width * s.at[0]} fy={h * s.at[1]} rx={width * s.r[0]} ry={h * s.r[1]}>
            <Stop offset={0} stopColor={s.light} stopOpacity={dim ? 0.3 : 1} /><Stop offset={1} stopColor={s.light} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={h} fill={`url(#sc${scene})`} />
      </Svg>
      {person && (
        <View style={{ position: "absolute", left: width * 0.19, bottom: 0, width: width * 0.62, height: h * 0.58, borderTopLeftRadius: width * 0.3, borderTopRightRadius: width * 0.3, overflow: "visible" }}>
          <Fill colors={["rgba(0,0,0,0.15)", "rgba(0,0,0,0.65)"]} style={[StyleSheet.absoluteFill, { borderTopLeftRadius: width * 0.3, borderTopRightRadius: width * 0.3 }]} />
          <View style={{ position: "absolute", left: width * 0.62 * 0.27, top: -h * 0.58 * 0.3, width: width * 0.62 * 0.46, height: width * 0.62 * 0.46, borderRadius: width, backgroundColor: "rgba(0,0,0,0.45)" }} />
        </View>
      )}
      {tag ? <View style={{ position: "absolute", left: 8, top: 8 }}>{tag}</View> : null}
      {(cap || gold) ? (
        <View style={{ position: "absolute", left: 10, right: 10, bottom: "34%", flexDirection: "row", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: 4 }}>
          {cap ? <Text style={{ fontFamily: "Bricolage", fontSize: fs, fontWeight: "900", color: "#fff", textTransform: "uppercase", textAlign: "center", textShadowColor: "rgba(0,0,0,0.45)", textShadowOffset: { width: 0, height: 3 } }}>{cap}</Text> : null}
          {gold ? <Text style={{ fontFamily: "Bricolage", fontSize: fs, fontWeight: "900", color: GOLD, textTransform: "uppercase", backgroundColor: "rgba(0,0,0,0.55)", paddingHorizontal: 5, borderRadius: 6, overflow: "hidden" }}>{gold}</Text> : null}
        </View>
      ) : null}
      {dur ? <Text style={{ position: "absolute", right: 8, bottom: 8, fontSize: 11, fontWeight: "800", color: "#fff", paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: "rgba(0,0,0,0.55)", overflow: "hidden" }}>{dur}</Text> : null}
    </View>
  );
}

/** sx.css .sx-beats: beat bars that move (gold, every third pink, every fifth violet) */
export function Beats({ count, height = 28 }: { count: number; height?: number }) {
  const t = useRef(new Animated.Value(0)).current, on = useMotionOn();
  useEffect(() => { if (!on) return; const a = Animated.loop(Animated.timing(t, { toValue: 1, duration: 1000, easing: Easing.inOut(Easing.ease), useNativeDriver: true })); a.start(); return () => a.stop(); }, [t, on]);
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 3, height }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {n(count).map((i) => {
        const off = i % 2 === 0 ? 0.3 : i % 3 === 0 ? 0.6 : i % 5 === 0 ? 0.15 : 0;
        const scaleY = t.interpolate({ inputRange: [0, 0.5, 1], outputRange: off < 0.3 ? [0.3, 1, 0.3] : off < 0.5 ? [0.65, 0.3, 0.65] : [1, 0.45, 1] });
        return <Animated.View key={i} style={{ width: 4, height, borderRadius: 2, backgroundColor: i % 5 === 0 ? VIOLET : i % 3 === 0 ? PINK : GOLD, transform: [{ scaleY }], transformOrigin: "bottom" }} />;
      })}
    </View>
  );
}

/** sx.css .sx-badge (.live: the teal one with a blinking dot) */
export function SxBadge({ children, live = false, color, bg }: { children: ReactNode; live?: boolean; color?: string; bg?: string }) {
  const look = useColors(), c = live ? TEAL : color ?? look.accent;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, height: 24, paddingHorizontal: 10, borderRadius: 8, alignSelf: "flex-start", backgroundColor: live ? "rgba(46,230,176,0.14)" : bg ?? "rgba(235,198,110,0.14)" }}>
      {live && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: c }} />}
      <Text style={{ fontSize: 11.5, fontWeight: "800", color: c, letterSpacing: 0.2 }}>{children}</Text>
    </View>
  );
}

/** sx.css .sx-btn (-gold: the gold gradient with dark words; -ghost: a line round it) */
/** A Pressable with a plain style (NativeWind's Pressable drops a `style` function: the button lost its size and corners),
 * shrunk a little while pressed as on the website (sx-btn:active). */
export function Press({ style, children, ...rest }: Omit<ComponentProps<typeof Pressable>, "style" | "children"> & { style: ViewStyle | ViewStyle[]; children: ReactNode }) {
  const [down, setDown] = useState(false);
  return <Pressable {...rest} onPressIn={() => setDown(true)} onPressOut={() => setDown(false)} style={[...(Array.isArray(style) ? style : [style]), { transform: [{ scale: down ? 0.97 : 1 }] }]}>{children}</Pressable>;
}

export function SxButton({ title, onPress, ghost = false, large = false }: { title: string; onPress: () => void; ghost?: boolean; large?: boolean }) {
  const look = useColors(), [w, setW] = useState(0);
  return (
    <Press onPress={onPress} accessibilityRole="button" accessibilityLabel={title} onLayout={(e) => setW(e.nativeEvent.layout.width)}
      style={[{ minHeight: large ? 56 : 44, paddingHorizontal: large ? 28 : 20, borderRadius: 14, alignItems: "center", justifyContent: "center", overflow: "hidden", alignSelf: "flex-start" },
        ghost ? { borderWidth: 1, borderColor: look.foreground + "29" } : { shadowColor: GOLD, shadowOpacity: 0.6, shadowRadius: 15, elevation: 6 }]}>
      {!ghost && <Fill colors={["#f5d88e", "#ebc66e", "#c99a3b"]} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} />}
      {!ghost && <Sheen width={w} />}
      <Text style={{ fontSize: large ? 17 : 15, fontWeight: "700", color: ghost ? look.foreground : "#1a1405" }}>{title}</Text>
    </Press>
  );
}

export const Eyebrow = ({ children, center = false }: { children: string; center?: boolean }) => <Text className={`text-[12px] font-extrabold uppercase tracking-[1.7px] text-accent ${center ? "text-center" : ""}`}>{children}</Text>;
export const H2 = ({ children, size = 28, center = false }: { children: string; size?: number; center?: boolean }) => (
  <Text accessibilityRole="header" className={`font-display font-extrabold text-foreground ${center ? "text-center" : ""}`} style={{ fontSize: size, lineHeight: size * 1.12, letterSpacing: -0.5 }}>{children}</Text>
);
export const Muted = ({ children, size = 16, center = false }: { children: string; size?: number; center?: boolean }) => <Text className={`text-muted ${center ? "text-center" : ""}`} style={{ fontSize: size, lineHeight: size * 1.65 }}>{children}</Text>;
/** sx.css .sx-panel: the surface card with a faint line */
export const Panel = ({ children, className = "", style }: { children: ReactNode; className?: string; style?: object }) => {
  const look = useColors();
  return <View className={`rounded-[18px] bg-surface ${className}`} style={[{ borderWidth: 1, borderColor: look.foreground + "17" }, style]}>{children}</View>;
};

/** the website's hero on a phone: the live tag, the title (its second line in the gold-pink-violet gradient), the
 * words, Make my first Reel and How it works, the three steps, then the Reels and the beat card */
export function StoryHero({ onHow }: { onHow: () => void }) {
  const text = useText(), width = useWindowDimensions().width, art = Math.min(560, width - 32);
  return (
    <View className="gap-5 pb-4 pt-6">
      <Rise style={{ alignSelf: "flex-start" }}><SxBadge live>{text("home.heroTag")}</SxBadge></Rise>
      <Rise step={1}><View accessibilityRole="header">
        <Text className="font-display font-extrabold text-foreground" style={{ fontSize: 38, lineHeight: 37, letterSpacing: -0.76 }}>{text("home.hero1")}</Text>
        <FlowGrad text={`${text("home.hero2")} ${text("home.hero3")}`} style={{ fontFamily: "Bricolage", fontWeight: "800", fontSize: 38, lineHeight: 37, letterSpacing: -0.76 }} />
      </View></Rise>
      <Rise step={2}><Muted>{text("home.heroText")}</Muted></Rise>
      <Rise step={3}><View className="flex-row flex-wrap gap-3">
        <SxButton large title={text("home.heroButton")} onPress={() => open("/create/music")} />
        <SxButton large ghost title={text("home.howEyebrow")} onPress={onHow} />
      </View></Rise>
      <Rise step={4}><View className="flex-row flex-wrap gap-x-5 gap-y-2">{n(3).map((i) => <Text key={i} className="text-[13px] text-muted">✓ {text(`home.step${i}`)}</Text>)}</View></Rise>
      <View style={{ height: 440, width: art, alignSelf: "center" }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Floaty style={{ position: "absolute", left: art * 0.25, top: 0, borderRadius: 26, padding: 1.5, overflow: "hidden" }}>
          <TurningRing width={Math.min(250, art * 0.48)} height={(Math.min(250, art * 0.48) - 23) * 16 / 9 + 23} />
          <View className="bg-bar" style={{ borderRadius: 24.5, padding: 10 }}>
            <SxReel scene={3} cap={text("home.cmp1a")} dur="0:24" width={Math.min(250, art * 0.48) - 23} tag={<SxBadge>{text("home.f1Tag")}</SxBadge>} />
          </View>
        </Floaty>
        <Floaty delay={2000} style={{ position: "absolute", left: 0, top: 440 * 0.22 }}><View style={{ transform: [{ rotate: "-6deg" }] }}><SxReel scene={2} cap="Goa" gold="vlog" dur="0:18" width={Math.min(170, art * 0.31)} /></View></Floaty>
        <Floaty delay={4000} style={{ position: "absolute", right: 0, top: 440 * 0.13 }}><View style={{ transform: [{ rotate: "5deg" }] }}><SxReel scene={5} cap="3" gold="tips" dur="0:31" width={Math.min(180, art * 0.33)} /></View></Floaty>
        <View className="absolute bottom-6 flex-row items-center gap-3.5 rounded-[18px] border border-foreground/10 bg-foreground/5 px-4 py-3.5" style={{ left: art * 0.04 }}>
          <Beats count={10} />
          <View><Text className="text-[14px] font-bold text-foreground">{text("home.heroBpm")}</Text><Text className="text-[12px] text-muted">{text("home.heroCuts")}</Text></View>
        </View>
      </View>
    </View>
  );
}

const MARQUEE: [number, string, string, string, boolean][] = [[1, "Shaadi", "highlights", "0:29", true], [4, "Gym", "PR", "0:15", false], [6, "Café", "opening", "0:22", true], [2, "Trek to", "Kedarkantha", "0:40", false], [5, "Recipe in", "60 s", "0:58", true], [3, "Garba", "night", "0:19", false]];
/** sx.css .sx-marquee: the Reels going by, slowly, without end */
export function ReelMarquee() {
  const x = useRef(new Animated.Value(0)).current, one = MARQUEE.length * (150 + 14), on = useMotionOn();
  useEffect(() => { if (!on) return; const a = Animated.loop(Animated.timing(x, { toValue: -one, duration: 38000, easing: Easing.linear, useNativeDriver: true })); a.start(); return () => a.stop(); }, [x, one, on]);
  return (
    <View className="-mx-4 overflow-hidden pb-10 pt-2" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {/* mask-image: linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent) */}
      <MaskedView maskElement={<Fill colors={["transparent", "#000", "#000", "transparent"]} locations={[0, 0.08, 0.92, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flex: 1 }} />}>
        <Animated.View style={{ flexDirection: "row", gap: 14, transform: [{ translateX: x }] }}>
          {[...MARQUEE, ...MARQUEE].map(([s, c, g, d, p], i) => <SxReel key={i} scene={s} cap={c} gold={g} dur={d} person={p} width={150} />)}
        </Animated.View>
      </MaskedView>
    </View>
  );
}

// sx.css .g-*: each way's colours
const WAY: Record<string, readonly [string, string]> = { music: ["#7a4dff", "#c13bff"], copy: ["#ff4f9a", "#ff7a59"], talk: ["#1e8bff", "#2fd6f0"], photo: ["#ff8a1f", "#ffc23d"],
  story: ["#13b98a", "#7be36a"], template: ["#b23cff", "#ff4f9a"], recreate: ["#3a3550", "#6b5f8f"], brand: ["#7a4dff", "#c13bff"], neutral: ["#3a3550", "#6b5f8f"] };
/** the ways to make a Reel (Admin → CMS → Home → Create Your Reel): sx.css .sx-way, two a row, icon, title and line */
export function WaysSection({ features, lockOf }: { features: Features; lockOf: ((href: string) => string) | null }) {
  const text = useText(), width = useWindowDimensions().width, col = (width - 32 - 12) / 2;
  const cards = useList("home.cards").filter((c) => c.title && c.link && (!c.link.startsWith("/") || linkOn(c.link, features)));
  if (!cards.length) return null;
  return (
    <View className="gap-4 py-6">
      <H2 size={26}>{text("home.createTitle")}</H2>
      <View className="flex-row flex-wrap gap-3">
        {cards.map((c) => {
          const g = WAY[c.tone || "brand"] ?? WAY.music, locked = !!lockOf?.(c.link);
          return (
            <Press key={c.id} onPress={() => open(c.link, locked)} accessibilityRole="button" accessibilityLabel={c.title}
              style={{ width: col, minHeight: 150, borderRadius: 18, overflow: "hidden", paddingTop: 76, paddingHorizontal: 18, paddingBottom: 18, justifyContent: "flex-end", gap: 4 }}>
              <Fill colors={g} start={{ x: 0.1, y: 0 }} end={{ x: 0.9, y: 1 }} style={StyleSheet.absoluteFill} />
              <View style={{ position: "absolute", width: 160, height: 160, right: -50, top: -50, borderRadius: 80, backgroundColor: "rgba(255,255,255,0.18)" }} />
              <View style={{ position: "absolute", left: 18, top: 18, width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.2)" }}>
                <Icon name={(c.icon || "sparkle") as IconName} size={22} color="#fff" />
              </View>
              <Text className="font-display text-[19px] font-extrabold text-white" style={{ letterSpacing: -0.2 }}>{c.title}</Text>
              {!!c.text && <Text className="text-[13px] text-white/90">{c.text}</Text>}
              {locked && <View className="absolute right-3 top-3 rounded-[8px] bg-black/40 px-2 py-0.5"><Text className="text-[11px] font-bold text-white">{text("plan.lockTagApp")}</Text></View>}
            </Press>
          );
        })}
      </View>
    </View>
  );
}

export function ProblemSection() {
  const text = useText();
  return (
    <View className="items-center gap-4 py-12">
      <Eyebrow center>{text("home.probEyebrow")}</Eyebrow>
      <H2 size={26} center>{text("home.probTitle")}</H2>
      <Muted center>{text("home.probText")}</Muted>
      <View className="mt-2.5 w-full gap-4">
        {n(3).map((i) => (
          <Panel key={i} className="p-[22px]">
            <Text className="font-display text-[30px] font-extrabold text-accent">{text(`home.prob${i}Big`)}</Text>
            <Text className="mt-1.5 text-[14px] leading-[22px] text-muted">{text(`home.prob${i}Text`)}</Text>
          </Panel>
        ))}
      </View>
    </View>
  );
}

const ROW = [{ href: "/create/music", color: "#a48fff", bg: "rgba(139,108,255,0.18)" }, { href: "/create/copy", color: "#ff6fa8", bg: "rgba(255,79,154,0.16)" }, { href: "/create/vlog", color: "#22b3cc", bg: "rgba(47,214,240,0.14)" }];
function RowArt({ i, width }: { i: number; width: number }) {
  const text = useText(), w = Math.min(160, width * 0.42);
  if (i === 1) return (
    <Panel className="items-center gap-4 rounded-[28px] p-[22px]">
      <View className="flex-row gap-3.5"><SxReel scene={1} cap="On" gold="beat" width={w} /><View style={{ marginTop: 30 }}><SxReel scene={3} cap="The" gold="drop" width={w} /></View></View>
      <Beats count={16} height={40} />
    </Panel>
  );
  if (i === 2) return (
    <Panel className="flex-row items-center justify-center gap-3.5 rounded-[28px] p-[22px]">
      <SxReel scene={3} width={Math.min(150, width * 0.36)} tag={<SxBadge color="#f6f3ec" bg="rgba(0,0,0,0.6)">{text("home.cmpHead2")}</SxBadge>} />
      <Text className="font-display text-[30px] font-extrabold text-accent">→</Text>
      <SxReel scene={5} width={Math.min(150, width * 0.36)} tag={<SxBadge>Shubix</SxBadge>} />
    </Panel>
  );
  const big = Math.min(230, width * 0.55);
  return (
    <Panel className="items-center rounded-[28px] p-[22px]">
      <View>
        <SxReel scene={6} width={big} />
        <View className="absolute inset-x-0 flex-row items-center justify-center gap-1" style={{ top: big * 16 / 9 * 0.22 }}>
          <Text className="font-display text-[22px] font-black uppercase text-white">3</Text>
          <Text className="rounded-lg bg-[#ebc66e] px-2 font-display text-[22px] font-black uppercase text-[#1a1405]">tips</Text>
        </View>
        <View className="absolute items-center" style={{ left: big * 0.1, right: big * 0.1, bottom: big * 16 / 9 * 0.16 }}>
          <Text className="rounded-[8px] bg-[rgba(17,17,17,0.85)] px-2.5 py-1 text-[14px] font-extrabold text-white">subah <Text className="text-[#ebc66e] underline">jaldi</Text> utho</Text>
        </View>
      </View>
    </Panel>
  );
}

export function FeaturesSection({ features }: { features: Features }) {
  const text = useText(), width = useWindowDimensions().width - 32;
  const rows = n(3).filter((i) => linkOn(ROW[i - 1].href, features));
  const small = [{ i: 4, href: "/create/photo", color: "#e58a2e", bg: "rgba(255,154,61,0.16)" }, { i: 5, href: "/create/story", color: "#1fb489", bg: "rgba(46,230,176,0.14)" }, { i: 6, href: "/templates", color: "#b06ae8", bg: "rgba(178,60,255,0.16)" }].filter((c) => linkOn(c.href, features));
  return (
    <View>
      <View className="gap-3.5 pb-5 pt-14">
        <Eyebrow>{text("home.featEyebrow")}</Eyebrow>
        <H2>{text("home.featTitle")}</H2>
        <Muted>{text("home.featSub")}</Muted>
      </View>
      {rows.map((i) => (
        <View key={i} className="gap-8 py-[30px]">
          <View className="items-start gap-3.5">
            <SxBadge color={ROW[i - 1].color} bg={ROW[i - 1].bg}>{`0${i} · ${text(`home.f${i}Tag`)}`}</SxBadge>
            <H2 size={24}>{text(`home.f${i}Title`)}</H2>
            <Muted>{text(`home.f${i}Text`)}</Muted>
            <View className="gap-2">{n(4).map((p) => <Text key={p} className="text-[15px] text-foreground">✓ {text(`home.f${i}P${p}`)}</Text>)}</View>
            <SxButton title={text(`home.f${i}Button`)} onPress={() => open(ROW[i - 1].href)} />
          </View>
          <RowArt i={i} width={width} />
        </View>
      ))}
      {small.length > 0 && (
        <View className="gap-4 pb-[50px] pt-[30px]">
          {small.map(({ i, href, color, bg }) => (
            <Pressable key={i} onPress={() => open(href)} accessibilityRole="link">
              <Panel className="gap-2.5 p-[22px]">
                <SxBadge color={color} bg={bg}>{`0${i} · ${text(`home.f${i}Tag`)}`}</SxBadge>
                <Text className="font-display text-[22px] font-extrabold text-foreground">{text(`home.f${i}Title`)}</Text>
                <Text className="text-[14px] leading-[23px] text-muted">{text(`home.f${i}Text`)}</Text>
              </Panel>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

export function StudioSection() {
  const text = useText(), look = useColors();
  return (
    <View className="gap-10 py-10">
      <View className="gap-3.5">
        <Eyebrow>{text("home.studioEyebrow")}</Eyebrow>
        <H2 size={26}>{text("home.studioTitle")}</H2>
        <Muted>{text("home.studioText")}</Muted>
        <View className="gap-2.5">{n(8).map((t) => <Text key={t} className="text-[14px] text-foreground">✓ {text(`home.studioT${t}`)}</Text>)}</View>
      </View>
      <Panel className="gap-3 rounded-[26px] p-4" style={{}}>
        <View className="flex-row gap-3">
          <SxReel scene={2} cap="Best" gold="sunset" width={130} />
          <View className="flex-1 gap-2">
            <View className="self-end rounded-[14px] rounded-br-[4px] bg-[rgba(235,198,110,0.16)] px-3 py-2"><Text className="text-[13px] text-accent">{text("home.studioAsk")}</Text></View>
            <View className="rounded-[14px] rounded-bl-[4px] bg-surface-2 px-3 py-2"><Text className="text-[13px] text-foreground">{text("home.studioReply")}</Text></View>
          </View>
        </View>
        <View className="gap-1.5">
          <View className="h-9 flex-row gap-1 overflow-hidden rounded-lg">
            {([[1, 3], [2, 2], [3, 4], [4, 2], [5, 3]] as const).map(([s, w]) => <Fill key={s} colors={[SCENES[s].light, SCENES[s].sky[0]]} style={{ flex: w, borderRadius: 6 }} />)}
          </View>
          <View className="h-6 flex-row items-center gap-[2px] overflow-hidden rounded-md" style={{ backgroundColor: look.raised }}>
            {n(48).map((k) => <View key={k} style={{ flex: 1, height: 4 + ((k * 37) % 17), borderRadius: 1, backgroundColor: k % 7 === 0 ? PINK : GOLD, opacity: 0.8 }} />)}
          </View>
        </View>
      </Panel>
    </View>
  );
}

export function WhySection({ onLayout }: { onLayout?: (y: number) => void }) {
  const text = useText(), look = useColors(), line = look.foreground + "17";
  return (
    <View className="gap-6 py-14" onLayout={(e) => onLayout?.(e.nativeEvent.layout.y)}>
      <View className="items-center gap-3"><Eyebrow center>{text("home.whyEyebrow")}</Eyebrow><H2 center>{text("home.whyTitle")}</H2></View>
      <View className="gap-4">{n(6).map((i) => <Panel key={i} className="gap-2 p-[22px]"><Text className="text-[17px] font-bold text-foreground">{text(`home.why${i}Title`)}</Text><Text className="text-[14px] leading-[23px] text-muted">{text(`home.why${i}Text`)}</Text></Panel>)}</View>
      <Panel className="overflow-hidden rounded-[22px]">
        <View className="flex-row" style={{ borderBottomWidth: 1, borderColor: line }}>
          <Text className="flex-1 px-4 py-3.5 text-[13px] font-extrabold text-foreground">{text("home.cmpHead1")}</Text>
          <Text className="flex-1 px-3 py-3.5 text-[13px] font-extrabold text-muted">{text("home.cmpHead2")}</Text>
          <Text className="flex-1 px-3 py-3.5 text-[13px] font-extrabold text-accent">{text("home.cmpHead3")}</Text>
        </View>
        {n(5).map((r) => (
          <View key={r} className="flex-row" style={{ borderBottomWidth: r < 5 ? 1 : 0, borderColor: line }}>
            <Text className="flex-1 px-4 py-3 text-[13px] font-semibold text-foreground">{text(`home.cmp${r}a`)}</Text>
            <Text className="flex-1 px-3 py-3 text-[13px] text-muted">{text(`home.cmp${r}b`)}</Text>
            <Text className={`flex-1 px-3 py-3 text-[13px] ${r === 5 ? "font-extrabold text-accent" : "text-foreground"}`}>{text(`home.cmp${r}c`)}</Text>
          </View>
        ))}
      </Panel>
    </View>
  );
}

export function HowSection({ onLayout }: { onLayout?: (y: number) => void }) {
  const text = useText(), width = useWindowDimensions().width - 32, w = (width - 44 - 14) / 2;
  return (
    <View className="gap-10 py-10" onLayout={(e) => onLayout?.(e.nativeEvent.layout.y)}>
      <View className="gap-4">
        <Eyebrow>{text("home.howEyebrow")}</Eyebrow>
        <H2 size={26}>{text("home.howTitle")}</H2>
        <View className="gap-3">{n(3).map((i) => (
          <Panel key={i} className="flex-row items-center gap-4 px-[18px] py-4">
            <Text className="font-display text-[28px] font-extrabold text-accent">{i}</Text>
            <View className="flex-1"><Text className="font-bold text-foreground">{text(`home.how${i}Title`)}</Text><Text className="text-[14px] text-muted">{text(`home.how${i}Text`)}</Text></View>
          </Panel>
        ))}</View>
      </View>
      <Panel className="gap-3.5 overflow-hidden rounded-[26px] p-[22px]">
        <Eyebrow>{`${text("home.howBefore")} → ${text("home.howAfter")}`}</Eyebrow>
        <View className="flex-row gap-3.5">
          <SxReel scene={2} width={w} dim tag={<SxBadge color="#aba6bc" bg="rgba(0,0,0,0.6)">{text("home.howBefore")}</SxBadge>} />
          <SxReel scene={2} cap="Best" gold="sunset" dur="0:21" width={w} tag={<SxBadge>{text("home.howAfter")}</SxBadge>} />
        </View>
      </Panel>
    </View>
  );
}

export function WhoSection() {
  const text = useText();
  return (
    <View className="gap-5 py-12">
      <View className="gap-2"><Eyebrow>{text("home.whoEyebrow")}</Eyebrow><H2 size={26}>{text("home.whoTitle")}</H2></View>
      <View className="gap-3.5">{n(4).map((i) => <Panel key={i} className="gap-2 p-5"><Text className="text-[16px] font-bold text-foreground">{text(`home.who${i}Title`)}</Text><Text className="text-[13px] leading-[21px] text-muted">{text(`home.who${i}Text`)}</Text></Panel>)}</View>
    </View>
  );
}

/** the rest of the app: Invite & earn, My Reels, Brands, Voices, Trends, Guides (as far as each is on) */
export function MoreSection({ features }: { features: Features }) {
  const text = useText();
  const cards = ([
    ["/rewards", "gift", text("nav.rewardsLink"), text("home.more1Text")], ["/reels", "reels", text("nav.reels"), text("home.more2Text")],
    ["/brands", "star", text("nav.brands"), text("home.more3Text")], ["/voices", "mic", text("nav.voices"), text("home.more4Text")],
    ["/trends", "trend", text("home.more5Title"), text("home.more5Text")], ["/guides", "book", text("legal.guides"), text("home.more6Text")],
  ] as [string, IconName, string, string][]).filter(([href]) => linkOn(href, features));
  if (!cards.length) return null;
  return (
    <View className="gap-5 py-10">
      <View className="gap-2"><Eyebrow>{text("home.moreEyebrow")}</Eyebrow><H2 size={26}>{text("home.moreTitle")}</H2></View>
      <View className="gap-3.5">
        {cards.map(([href, icon, title, line]) => (
          <Pressable key={href} onPress={() => open(href)} accessibilityRole="link" accessibilityLabel={title}>
            <Panel className="flex-row items-start gap-3.5 p-[18px]">
              <View className="h-11 w-11 items-center justify-center rounded-[14px] bg-accent/15"><Icon name={icon} size={21} color="accent" /></View>
              <View className="flex-1 gap-1"><Text className="text-[15px] font-bold text-foreground">{title} →</Text><Text className="text-[13px] leading-[21px] text-muted">{line}</Text></View>
            </Panel>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** a list of questions (texts `${prefix}${i}Q` / `A`), the first open: the website's sx-faq details */
export function FaqList({ prefix, count }: { prefix: string; count: number }) {
  const text = useText(), [openOne, setOpen] = useState<number | null>(1);
  return (
    <>
      {n(count).map((i) => (
        <Pressable key={i} onPress={() => setOpen(openOne === i ? null : i)} accessibilityRole="button" accessibilityState={{ expanded: openOne === i }}>
          <Panel className="px-5 py-4">
            <View className="flex-row items-center justify-between gap-3">
              <Text className="flex-1 font-bold text-foreground">{text(`${prefix}${i}Q`)}</Text>
              <Text className="text-[22px] text-accent" style={{ transform: [{ rotate: openOne === i ? "45deg" : "0deg" }] }}>+</Text>
            </View>
            {openOne === i && <Text className="mt-2 text-[14px] leading-[24px] text-muted">{text(`${prefix}${i}A`)}</Text>}
          </Panel>
        </Pressable>
      ))}
    </>
  );
}

/** questions, the first one open (the website's details/summary): + turns to × when open */
export function FaqSection() {
  const text = useText(), [openOne, setOpen] = useState<number | null>(1);
  return (
    <View className="gap-3.5 py-12">
      <Eyebrow>{text("home.faqEyebrow")}</Eyebrow>
      <H2 size={26}>{text("home.faqTitle")}</H2>
      {n(6).map((i) => (
        <Pressable key={i} onPress={() => setOpen(openOne === i ? null : i)} accessibilityRole="button" accessibilityState={{ expanded: openOne === i }}>
          <Panel className="px-5 py-4">
            <View className="flex-row items-center justify-between gap-3">
              <Text className="flex-1 font-bold text-foreground">{text(`home.faq${i}Q`)}</Text>
              <Text className="text-[22px] text-accent" style={{ transform: [{ rotate: openOne === i ? "45deg" : "0deg" }] }}>+</Text>
            </View>
            {openOne === i && <Text className="mt-2 text-[14px] leading-[24px] text-muted">{text(`home.faq${i}A`)}</Text>}
          </Panel>
        </Pressable>
      ))}
    </View>
  );
}

/** the last call: a turning ring of colour round the bar's colour, beats, the title, the line and Make a Reel */
export function FinalCta() {
  const text = useText();
  return (
    <View className="pb-[72px] pt-[30px]">
      <View style={{ borderRadius: 26, padding: 1.5, overflow: "hidden" }}>
        <Fill colors={[VIOLET, PINK, GOLD, "#2fd6f0", VIOLET]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View className="items-center gap-[18px] overflow-hidden bg-bar px-6 py-12" style={{ borderRadius: 24.5 }}>
          <Beats count={14} height={40} />
          <H2 center>{text("home.ctaTitle")}</H2>
          <Muted center>{text("home.ctaText")}</Muted>
          <View className="items-center"><SxButton large title={text("home.ctaButton")} onPress={() => open("/create/music")} /></View>
        </View>
      </View>
    </View>
  );
}

export function HomeFooter({ features }: { features: Features }) {
  const text = useText(), look = useColors();
  const on = ([href]: [string, string]) => linkOn(href, features);
  const cols: [string, [string, string][]][] = [
    [text("home.footMake"), ([["/create/music", text("nav.music")], ["/create/copy", text("nav.copy")], ["/create/vlog", text("nav.vlog")], ["/create/photo", text("nav.photo")], ["/create/story", text("nav.story")]] as [string, string][]).filter(on)],
    [text("home.footLearn"), ([["/guides", text("legal.guides")], ["/blog", "Blog"], ["/trends", text("home.more5Title")], ["/templates", text("nav.templates")]] as [string, string][]).filter(on)],
    [text("home.footCompany"), [["/about", text("legal.about")], ["/credits", text("legal.pricing")], ["/contact", text("legal.contact")], ["/privacy", text("legal.privacy")], ["/terms", text("legal.terms")], ["/refunds", text("legal.refunds")]]],
  ];
  return (
    <View className="-mx-4 flex-row flex-wrap gap-y-6 px-4 py-10" style={{ borderTopWidth: 1, borderColor: look.foreground + "17" }}>
      <View className="w-full gap-2.5"><Logo height={34} /><Text className="text-[13px] leading-[21px] text-muted">{text("home.footLine")}</Text></View>
      {cols.map(([title, links]) => (
        <View key={title} className="w-1/2 gap-2 pr-3">
          <Text className="text-[14px] font-bold text-foreground">{title}</Text>
          {links.map(([href, label]) => <Pressable key={href} onPress={() => open(href)} accessibilityRole="link"><Text className="text-[14px] text-muted">{label}</Text></Pressable>)}
        </View>
      ))}
    </View>
  );
}

/** a section of the app's own (drafts, saved Reels, templates, tips, reviews): sx.css Band */
export const Band = ({ children }: { children: ReactNode }) => <View className="py-4">{children}</View>;
