import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Easing, StyleSheet, View, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, Path, Pattern, RadialGradient, Rect, Stop } from "react-native-svg";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "@mobile/ui-mobile";

/* The website's moving parts of Home (FE/web-app/app/sx.css), the same timings: .sx-aurora, .sx-grain, .sx-rise / .sx-d1-4,
 * .sx-floaty. Native-driver animations only (smooth while the JS thread is busy). */

/** Home on the screen: its endless animations run only then (Home stays loaded under the other pages; its loops kept
 * the phone busy there, and every change of the look redrew them) */
export const MotionOn = createContext(true);
export const useMotionOn = () => useContext(MotionOn);

function useLoop(ms: number, opts: { delay?: number; alternate?: boolean; ease?: (t: number) => number } = {}) {
  const v = useRef(new Animated.Value(0)).current, on = useMotionOn();
  useEffect(() => {
    if (!on) return;
    const ease = opts.ease ?? Easing.inOut(Easing.ease);
    const go = Animated.timing(v, { toValue: 1, duration: ms, easing: ease, useNativeDriver: true });
    const a = Animated.loop(opts.alternate ? Animated.sequence([go, Animated.timing(v, { toValue: 0, duration: ms, easing: ease, useNativeDriver: true })]) : go);
    // a negative CSS delay starts part-way through: set the value there first
    if (opts.delay) v.setValue((((opts.delay / ms) % 1) + 1) % 1);
    a.start();
    return () => a.stop();
  }, [v, ms, on]); // eslint-disable-line react-hooks/exhaustive-deps
  return v;
}

/** one blurred light of .sx-aurora: a disc of `size` with blur(80px), as the same radial gradient drawn once into a picture
 * (assets/glow, white, tinted here): the GPU only moves it; the SVG gradient was redrawn on every frame (Home at 6 fps) */
const LIGHTS: Record<number, number> = { 520: require("../../../assets/glow/light-520.png"), 420: require("../../../assets/glow/light-420.png"), 380: require("../../../assets/glow/light-380.png") };
function Light({ size, color, opacity, style, delay }: { size: number; color: string; opacity: number; style: ViewStyle; delay: number }) {
  const t = useLoop(18000, { alternate: true, delay });
  const pad = 120, box = size + pad * 2;
  const tx = t.interpolate({ inputRange: [0, 1], outputRange: [0, 60] }), ty = t.interpolate({ inputRange: [0, 1], outputRange: [0, 40] });
  const sc = t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.15] });
  return (
    <Animated.Image source={LIGHTS[size] ?? LIGHTS[420]} tintColor={color} fadeDuration={0} pointerEvents="none"
      style={[{ position: "absolute", width: box, height: box, opacity, transform: [{ translateX: tx }, { translateY: ty }, { scale: sc }] }, style as object]} />
  );
}

/** .sx-aurora + .sx-grain: the three slow lights behind the top of Home, and the fine dots over them */
export function Aurora({ width }: { width: number }) {
  const light = useTheme().theme === "light";
  const k = light ? 0.16 / 0.55 : 1;
  return (
    // the top of the page only: the lights are there, and a page-long drawing would be a bitmap too big for the phone
    <View pointerEvents="none" style={{ position: "absolute", left: -16, right: -16, top: 0, height: 1200, overflow: "hidden" }}>
      <Light size={520} color="#5b3df5" opacity={0.55 * k} delay={0} style={{ left: -120 - 120, top: -160 - 120 }} />
      <Light size={420} color="#c2307a" opacity={0.55 * k} delay={6000} style={{ right: -100 - 120, top: 40 - 120 }} />
      <Light size={380} color="#8a6a20" opacity={0.35 * k} delay={11000} style={{ left: width * 0.4 - 120, top: 300 - 120 }} />
      <Svg style={StyleSheet.absoluteFill} opacity={light ? 0.03 : 0.06}>
        <Defs>
          <Pattern id="grain" width={3} height={3} patternUnits="userSpaceOnUse">
            <Circle cx={1.5} cy={1.5} r={1} fill={light ? "rgba(23,20,31,0.6)" : "rgba(255,255,255,0.7)"} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#grain)" />
      </Svg>
    </View>
  );
}

/** .sx-rise (.sx-d1-4 = step 1-4): rises 18px and fades in once, .8s cubic-bezier(.2,.8,.2,1), 80ms a step */
export function Rise({ step = 0, children, style }: { step?: number; children: ReactNode; style?: ViewStyle }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(t, { toValue: 1, duration: 800, delay: step * 80, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true }).start(); }, [t, step]);
  return <Animated.View style={[style, { opacity: t, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }]}>{children}</Animated.View>;
}

/** .sx-floaty: drifts to (-14px, 12px) and back every 6s; `delay` as the website's negative animation-delay */
export function Floaty({ delay = 0, children, style }: { delay?: number; children: ReactNode; style?: ViewStyle | ViewStyle[] }) {
  const t = useLoop(3000, { alternate: true, delay });
  return (
    <Animated.View renderToHardwareTextureAndroid style={[...(Array.isArray(style) ? style : style ? [style] : []), { transform: [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [0, -14] }) }, { translateY: t.interpolate({ inputRange: [0, 1], outputRange: [0, 12] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** .sx-btn-gold::after: a band of light crossing the gold button, 3.2s, crossing in the first 60% */
export function Sheen({ width }: { width: number }) {
  const t = useRef(new Animated.Value(0)).current, on = useMotionOn();
  useEffect(() => {
    if (!on) return;
    const a = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 1, duration: 1920, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.delay(1280),
      Animated.timing(t, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]));
    a.start();
    return () => a.stop();
  }, [t, on]);
  if (!width) return null;
  return (
    <Animated.View renderToHardwareTextureAndroid pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [-1.2 * width, 1.2 * width] }) }] }]}>
      <LinearGradient colors={["transparent", "rgba(255,255,255,0.55)", "transparent"]} locations={[0.3, 0.5, 0.7]} start={{ x: 0, y: 0.41 }} end={{ x: 1, y: 0.59 }} style={StyleSheet.absoluteFill} />
    </Animated.View>
  );
}

/* a conic gradient (#8b6cff, #ff4f9a, #ebc66e, #2fd6f0, #8b6cff) as thin wedges: Android has no conic gradient */
const CONIC = ["#8b6cff", "#ff4f9a", "#ebc66e", "#2fd6f0", "#8b6cff"];
const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
function conicAt(f: number) {
  const p = f * (CONIC.length - 1), i = Math.min(CONIC.length - 2, Math.floor(p)), k = p - i;
  const a = hex(CONIC[i]), b = hex(CONIC[i + 1]);
  return `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(",")})`;
}
export function Conic({ size, from = 0 }: { size: number; from?: number }) {
  const r = size / 2, N = 72;
  return (
    <Svg width={size} height={size}>
      {Array.from({ length: N }, (_, i) => {
        // CSS conic: 0deg points up, clockwise
        const a0 = ((from + (i / N) * 360 - 90) * Math.PI) / 180, a1 = ((from + ((i + 1.2) / N) * 360 - 90) * Math.PI) / 180;
        return <Path key={i} d={`M${r},${r} L${r + r * Math.cos(a0)},${r + r * Math.sin(a0)} A${r},${r} 0 0 1 ${r + r * Math.cos(a1)},${r + r * Math.sin(a1)} Z`} fill={conicAt((i + 0.5) / N)} />;
      })}
    </Svg>
  );
}

/** the website's Help button (globals.css .helpfab): a colour ring turning round a dark glass button every 5s, a soft
 * violet pulse every 2.6s, and the green "online" dot */
/** The help button turns and pulses for 10 s when a page opens, then rests: turning without end redrew the whole screen
 * up to 120 times a second on every page (the app felt slow, a change of look most of all) */
export function HelpFab({ size = 56 }: { size?: number }) {
  const [moving, setMoving] = useState(true);
  useEffect(() => { const t = setTimeout(() => setMoving(false), 10_000); return () => clearTimeout(t); }, []);
  return <MotionOn.Provider value={moving}><HelpFabLook size={size} /></MotionOn.Provider>;
}
function HelpFabLook({ size }: { size: number }) {
  const turn = useLoop(5000, { ease: Easing.linear }), pulse = useLoop(2600, { ease: Easing.out(Easing.ease) });
  const spin = turn.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  return (
    <View style={{ width: size, height: size }}>
      {/* the pulse: a violet ring growing 14px and fading (box-shadow 0 0 0 0 -> 14px) */}
      <Animated.View pointerEvents="none" renderToHardwareTextureAndroid style={{ position: "absolute", left: 0, top: 0, width: size, height: size, borderRadius: size / 2, backgroundColor: "rgba(139,108,255,0.45)",
        opacity: pulse.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, 0, 0] }), transform: [{ scale: pulse.interpolate({ inputRange: [0, 0.7, 1], outputRange: [1, (size + 28) / size, (size + 28) / size] }) }] }} />
      <View style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", shadowColor: "#8b6cff", shadowOpacity: 0.75, shadowRadius: 18, shadowOffset: { width: 0, height: 16 }, elevation: 10 }}>
        <Animated.View renderToHardwareTextureAndroid style={{ width: size, height: size, transform: [{ rotate: spin }] }}><Conic size={size} /></Animated.View>
        <View style={{ position: "absolute", left: 2.5, top: 2.5, width: size - 5, height: size - 5, borderRadius: size, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
          <Svg style={StyleSheet.absoluteFill}>
            <Defs><RadialGradient id="fab" cx="30%" cy="20%" r="80%"><Stop offset={0} stopColor="#2a2140" /><Stop offset={1} stopColor="#121019" /></RadialGradient></Defs>
            <Rect width="100%" height="100%" fill="url(#fab)" />
          </Svg>
          <Svg width={26} height={26} viewBox="0 0 24 24" fill="none">
            <Path d="M4 11.5C4 7.36 7.58 4 12 4s8 3.36 8 7.5S16.42 19 12 19c-.98 0-1.92-.16-2.8-.46L5 20l1.2-3.3C4.84 15.37 4 13.52 4 11.5Z" fill="#fff" fillOpacity={0.18} stroke="#fff" strokeWidth={1.8} strokeLinejoin="round" />
            <Circle cx={8.6} cy={11.5} r={1.15} fill="#fff" /><Circle cx={12} cy={11.5} r={1.15} fill="#fff" /><Circle cx={15.4} cy={11.5} r={1.15} fill="#fff" />
            <Path d="M19.2 2.2l.45 1.15 1.15.45-1.15.45-.45 1.15-.45-1.15-1.15-.45 1.15-.45z" fill="#fff" />
          </Svg>
        </View>
      </View>
      <View className="border-background" style={{ position: "absolute", right: 2, top: 2, width: 12, height: 12, borderRadius: 6, borderWidth: 2, backgroundColor: "#3ccf7a" }} />
    </View>
  );
}

/** .sx-ring's colours behind a box of width x height: the conic gradient, turning once every `ms` (sx-turn 6s) */
export function TurningRing({ width, height, ms = 6000 }: { width: number; height: number; ms?: number }) {
  const t = useLoop(ms, { ease: Easing.linear }), d = Math.ceil(Math.hypot(width, height));
  return (
    <Animated.View renderToHardwareTextureAndroid pointerEvents="none" style={{ position: "absolute", left: (width - d) / 2, top: (height - d) / 2, width: d, height: d, transform: [{ rotate: t.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }}>
      <Conic size={d} />
    </Animated.View>
  );
}

/* the Create flow's moving parts (FE/web-app/app/globals.css bx*) */

/** bxrise: up 12px and in, .6s, once (a card arriving) */
export function RiseIn({ children, style, ms = 600 }: { children: ReactNode; style?: ViewStyle | ViewStyle[]; ms?: number }) {
  const t = useRef(new Animated.Value(0)).current;
  useEffect(() => { Animated.timing(t, { toValue: 1, duration: ms, easing: Easing.out(Easing.ease), useNativeDriver: true }).start(); }, [t, ms]);
  return <Animated.View style={[...(Array.isArray(style) ? style : style ? [style] : []), { opacity: t, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>{children}</Animated.View>;
}

/** bxpulse / bxglow: a gold ring breathing out to 6px round its parent (box-shadow 0 0 0 6px); `strength` .08 or .2 */
export function GoldPulse({ radius, strength = 0.08, ms = 2400 }: { radius: number; strength?: number; ms?: number }) {
  const t = useLoop(ms / 2, { alternate: true });
  return <Animated.View renderToHardwareTextureAndroid pointerEvents="none" style={{ position: "absolute", left: -6, top: -6, right: -6, bottom: -6, borderRadius: radius + 6, borderWidth: 6, borderColor: `rgba(235,198,110,${strength})`, opacity: t }} />;
}

/** bxspin: turns once every `ms` */
export function Spin({ ms = 4000, children, style }: { ms?: number; children: ReactNode; style?: ViewStyle }) {
  const t = useLoop(ms, { ease: Easing.linear });
  return <Animated.View renderToHardwareTextureAndroid style={[style, { transform: [{ rotate: t.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] }]}>{children}</Animated.View>;
}

/** bxscan: a gold band of light moving down its parent every 2s (top -30% to 100%), the band 24% high */
export function Scan({ height, ms = 2000 }: { height: number; ms?: number }) {
  const t = useLoop(ms, { ease: Easing.linear });
  return (
    <Animated.View renderToHardwareTextureAndroid pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: 0, height: height * 0.24, zIndex: 1, transform: [{ translateY: t.interpolate({ inputRange: [0, 1], outputRange: [-0.3 * height, height] }) }] }}>
      <LinearGradient colors={["transparent", "rgba(235,198,110,0.35)", "transparent"]} style={{ flex: 1 }} />
    </Animated.View>
  );
}

/** the create screens' soft glows (the website's bx.ts AURORA + GLOWS): violet top left, pink top right, gold in the
 * middle; a colour fading out from its centre, behind everything (still, as on the website's phones) */
export function FlowGlows({ width }: { width: number }) {
  const light = useTheme().theme === "light", a = 0.7;
  const glows: [string, number, number, number, number][] = [
    ["#5b3df5", 520, -120, -160, light ? 0.16 : 0.55],
    ["#c2307a", 420, width + 100 - 420, 40, light ? 0.16 : 0.55],
    ["#8a6a20", 380, width * 0.4, 300, light ? 0.16 : 0.35],
  ];
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
      {glows.map(([c, s, x, y, o], i) => (
        <Svg key={i} width={s} height={s} style={{ position: "absolute", left: x, top: y, opacity: o * a }}>
          <Defs><RadialGradient id={`fg${i}`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={c} stopOpacity={1} /><Stop offset="0.54" stopColor={c} stopOpacity={0.45} /><Stop offset="0.99" stopColor={c} stopOpacity={0} />
          </RadialGradient></Defs>
          <Circle cx={s / 2} cy={s / 2} r={s / 2} fill={`url(#fg${i})`} />
        </Svg>
      ))}
    </View>
  );
}
