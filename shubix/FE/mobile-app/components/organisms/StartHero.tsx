import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

/** The start pages' picture, as the website's (components/beat/bx.ts HERO, RING, RING_REEL, SIDE_REEL): a Reel in its
 * purple → pink → gold ring in the middle, a Reel tilted on each side behind it (Story Maker, Match a Reel's Style),
 * and what lies over it (`children`: the tags of the Vlog's start). 300 high, up to 330 wide. */
export function StartHero({ center, sides, children }: { center: ReactNode; sides?: [ReactNode, ReactNode]; children?: ReactNode }) {
  return (
    <View style={{ width: 330, maxWidth: "100%", height: 300 }}>
      {sides?.map((side, i) => (
        <View key={i} style={{ position: "absolute", top: 46, width: 112, height: 199, borderRadius: 18, overflow: "hidden", transform: [{ rotate: i ? "9deg" : "-9deg" }], ...(i ? { right: 0 } : { left: 0 }) }}>{side}</View>
      ))}
      <View style={{ position: "absolute", left: "50%", marginLeft: -81, top: 0, width: 162, borderRadius: 26, padding: 2, overflow: "hidden" }}>
        <LinearGradient colors={["#8b6cff", "#ff4f9a", "#ebc66e"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        <View style={{ width: 158, height: 281, borderRadius: 24, overflow: "hidden", borderWidth: 4, borderColor: "#12101b" }}>{center}</View>
      </View>
      {children}
    </View>
  );
}

/** a Reel's scene in a start picture: a coloured glow on the dark (the website's SCENE), and a person if `person` */
export function HeroScene({ glow, person = false }: { glow: string; person?: boolean }) {
  return (
    <View style={{ flex: 1, backgroundColor: "#140e1c" }}>
      <LinearGradient colors={[glow, glow + "55", "#140e1c"]} locations={[0, 0.45, 1]} start={{ x: 0.5, y: 0.15 }} end={{ x: 0.5, y: 1 }} style={StyleSheet.absoluteFill} />
      {person && <View style={{ position: "absolute", left: "50%", marginLeft: -21, top: "30%", width: 42, height: 42, borderRadius: 21, backgroundColor: "rgba(0,0,0,.35)" }} />}
      {person && <View style={{ position: "absolute", left: "19%", bottom: 0, width: "62%", height: "50%", borderTopLeftRadius: 60, borderTopRightRadius: 60, backgroundColor: "rgba(0,0,0,.35)" }} />}
    </View>
  );
}
