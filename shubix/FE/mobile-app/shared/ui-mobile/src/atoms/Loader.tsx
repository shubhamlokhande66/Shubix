import { useEffect, useRef } from "react";
import { Animated, Easing, Image, View } from "react-native";
import { Text } from "./Font";
import { useColors } from "../theme";

/** The app's one loader, as on the website (components/atoms/Spinner.tsx, the "Shubix loader" design 2026-12-09): the
 * Shubix S logo beating with a gold glow behind it, never Android's plain spinner (owner 2026-12-15: "a circle that does
 * not even turn all the way round"). <ShubixLoader /> for a page or a section, with what is opening; <LoaderIcon /> in a
 * button or a row (the small logo, beat only). Native-driver animations: smooth while the JS thread is busy. */
const LOGO = require("../../../../assets/brand/loader-s.webp");
const LOGO_SM = require("../../../../assets/brand/loader-s-64.webp");

function useLoop(ms: number, delay = 0) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: ms, delay, easing: Easing.linear, useNativeDriver: true }));
    a.start();
    return () => a.stop();
  }, [v, ms, delay]);
  return v;
}
/** the website's sxlbeat: 1 -> 1.045 at 12% -> 0.995 at 30% -> 1 */
const beatOf = (t: Animated.Value) => t.interpolate({ inputRange: [0, 0.12, 0.3, 1], outputRange: [1, 1.045, 0.995, 1] });

export function LoaderIcon({ size = 18, dark = false }: { size?: number; dark?: boolean }) {
  const t = useLoop(1000), s = Math.max(16, size + 2);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={{ width: s, height: s, borderRadius: s / 2, alignItems: "center", justifyContent: "center", backgroundColor: dark ? "rgba(10,9,16,0.6)" : "transparent" }}>
      <Animated.Image source={LOGO_SM} resizeMode="contain" style={{ width: dark ? s * 0.8 : s, height: dark ? s * 0.8 : s, transform: [{ scale: beatOf(t) }] }} />
    </View>
  );
}

export function ShubixLoader({ size = 88, label }: { size?: number; label?: string }) {
  const color = useColors().foreground;
  const beat = useLoop(1000), glow = useLoop(2000), dots = useLoop(1200);
  const text = label?.replace(/[.…]+$/, "");
  const g = glow.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.94, 1.05, 0.94] }), go = glow.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.6, 1, 0.6] });
  const dot = (k: number) => dots.interpolate({ inputRange: [0, k * 0.2, k * 0.2 + 0.2, k * 0.2 + 0.4, 1], outputRange: [0.25, 0.25, 1, 0.25, 0.25] });
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label ?? "Loading"} style={{ alignItems: "center", justifyContent: "center", gap: 16 }}>
      <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
        {/* the gold glow behind (the website's radial gradient, as rings of light) */}
        <Animated.View style={{ position: "absolute", width: size * 1.28, height: size * 1.28, borderRadius: size, opacity: go, transform: [{ scale: g }] }}>
          <View style={{ flex: 1, borderRadius: size, backgroundColor: "rgba(139,108,255,0.10)" }} />
          <View style={{ position: "absolute", top: "18%", left: "18%", right: "18%", bottom: "18%", borderRadius: size, backgroundColor: "rgba(235,198,110,0.22)" }} />
        </Animated.View>
        <Animated.View style={{ width: size, height: size, transform: [{ scale: beatOf(beat) }] }}>
          <Image source={LOGO} resizeMode="contain" style={{ width: size, height: size }} />
        </Animated.View>
      </View>
      {text ? (
        <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
          <Text style={{ color, fontSize: 17, fontWeight: "800", textAlign: "center" }}>{text}</Text>
          {[0, 1, 2].map((k) => <Animated.Text key={k} style={{ color, fontSize: 17, fontWeight: "800", opacity: dot(k) }}>.</Animated.Text>)}
        </View>
      ) : null}
    </View>
  );
}
