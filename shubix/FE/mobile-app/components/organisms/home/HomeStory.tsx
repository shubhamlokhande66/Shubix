import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import { Animated, Easing, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { LinearGradient as Fill } from "expo-linear-gradient";
import Svg, { Defs, RadialGradient, Rect, Stop } from "react-native-svg";
import { useText } from "@mobile/hooks";
import { useColors } from "@mobile/ui-mobile";
import { Sheen, useMotionOn } from "./Motion";

/** The website's Home looks (FE/web-app/app/sx.css) as the app's own atoms, for the app's other pages (Create, Templates,
 * My Reels). Home itself is shared with the website: Shared/ui/src/home (its app side: FE/mobile-app/lib/homeKit.tsx). */

const n = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
const VIOLET = "#8b6cff", PINK = "#ff4f9a", TEAL = "#2ee6b0", GOLD = "#ebc66e";

/** sx.css .s1–.s6: a light in a coloured sky */
// sx.css .s1-.s6: radial-gradient(rx ry at x y, light, transparent) over linear-gradient(180deg, sky0, sky1 [70%])
const SCENES: Record<number, { light: string; at: [number, number]; r: [number, number]; sky: [string, string]; end: number }> = {
  1: { light: "#ffb86b", at: [0.5, 0.3], r: [0.6, 0.4], sky: ["#3b1f5e", "#120a22"], end: 0.7 }, 2: { light: "#2fd6f0", at: [0.4, 0.4], r: [0.5, 0.35], sky: ["#0e3a4f", "#06121a"], end: 1 },
  3: { light: "#ff6fae", at: [0.6, 0.35], r: [0.55, 0.4], sky: ["#4a1030", "#14060f"], end: 1 }, 4: { light: "#c7f26b", at: [0.5, 0.45], r: [0.6, 0.4], sky: ["#1c3a12", "#08120a"], end: 1 },
  5: { light: "#ffd27a", at: [0.45, 0.3], r: [0.55, 0.4], sky: ["#5a3a0e", "#160e05"], end: 1 }, 6: { light: "#9c86ff", at: [0.55, 0.4], r: [0.5, 0.4], sky: ["#221a55", "#0a0818"], end: 1 },
};

/** sx.css .sx-reel .scene .s1-.s6 and .sx-person: the Reel picture's sky and the person in it, filling a box of width x h
 * (the shared Home's Scene: FE/mobile-app/lib/homeKit.tsx) */
export function SceneFill({ scene, width, h, dim = false, person = true }: { scene: number; width: number; h: number; dim?: boolean; person?: boolean | "big" }) {
  const s = SCENES[scene], pw = person === "big" ? 0.74 : 0.62, ph = person === "big" ? 0.7 : 0.58;
  return (
    <>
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
        <View style={{ position: "absolute", left: width * (1 - pw) / 2, bottom: 0, width: width * pw, height: h * ph, borderTopLeftRadius: width * pw * 0.48, borderTopRightRadius: width * pw * 0.48, overflow: "visible" }}>
          <Fill colors={["rgba(0,0,0,0.15)", "rgba(0,0,0,0.65)"]} style={[StyleSheet.absoluteFill, { borderTopLeftRadius: width * pw * 0.48, borderTopRightRadius: width * pw * 0.48 }]} />
          <View style={{ position: "absolute", left: width * pw * 0.27, top: -h * ph * 0.3, width: width * pw * 0.46, height: width * pw * 0.46, borderRadius: width, backgroundColor: "rgba(0,0,0,0.45)" }} />
        </View>
      )}
    </>
  );
}

/** sx.css .sx-reel: a Reel drawn as a picture, with a caption (words, then the gold word), a time and a tag */
export function SxReel({ scene, cap, gold, dur, tag, person = true, width, dim = false }: { scene: number; cap?: string; gold?: string; dur?: string; tag?: ReactNode; person?: boolean; width: number; dim?: boolean }) {
  const h = width * 16 / 9, fs = Math.max(11, Math.min(18, width / 8.5));
  return (
    <View style={{ width, height: h, borderRadius: 16, overflow: "hidden", opacity: dim ? 0.7 : 1 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <SceneFill scene={scene} width={width} h={h} dim={dim} person={person} />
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
