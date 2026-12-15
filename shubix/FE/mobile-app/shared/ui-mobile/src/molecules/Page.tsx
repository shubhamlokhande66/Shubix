import { useRef, useState, type ComponentRef, type ReactNode, type Ref } from "react";
import { ScrollView, View, useWindowDimensions } from "react-native";
import Svg, { Defs, Ellipse, RadialGradient, Stop } from "react-native-svg";
import { useTheme } from "../theme";
import { KeyboardScroll } from "./Keyboard";

/** The website's body::before (Shared/ui-web tailwind.ts, tokens glow1/glow2): two glows fixed to the screen, violet from
 * the top right (1200×600 at 85% −10%) and pink from the bottom left (900×500 at −10% 110%), fading out at 60%; drawn
 * where this page sits on the screen, so it lines up with the website's. */
export function PageGlow() {
  const { width: W, height: H } = useWindowDimensions(), light = useTheme().theme === "light", box = useRef<ComponentRef<typeof View>>(null), [top, setTop] = useState(0);
  const g1 = light ? 0.08 : 0.16, g2 = light ? 0.05 : 0.1;
  return (
    <View ref={box} pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, overflow: "hidden" }}
      onLayout={() => box.current?.measureInWindow((_x, y) => setTop((t) => (Math.abs(t - y) > 1 ? y : t)))}>
      <Svg width={W} height={H} style={{ position: "absolute", left: 0, top: -top }}>
        <Defs>
          <RadialGradient id="pg1" cx={W * 0.85} cy={-H * 0.1} rx={1200} ry={600} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#8b6cff" stopOpacity={g1} /><Stop offset="0.6" stopColor="#8b6cff" stopOpacity={0} />
          </RadialGradient>
          <RadialGradient id="pg2" cx={-W * 0.1} cy={H * 1.1} rx={900} ry={500} gradientUnits="userSpaceOnUse">
            <Stop offset="0" stopColor="#ff4f9a" stopOpacity={g2} /><Stop offset="0.6" stopColor="#ff4f9a" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Ellipse cx={W / 2} cy={H / 2} rx={W} ry={H} fill="url(#pg1)" />
        <Ellipse cx={W / 2} cy={H / 2} rx={W} ry={H} fill="url(#pg2)" />
      </Svg>
    </View>
  );
}

/** A page's content inside the app's frame (the bars handle the phone's edges): the website's phone padding,
 * 16px at the sides and the top, 40px below; the field being typed in stays above the keyboard. `scrollRef`: to scroll to a part of the page. */
export function Page({ children, scroll = true, scrollRef }: { children: ReactNode; scroll?: boolean; scrollRef?: Ref<ComponentRef<typeof ScrollView>> }) {
  return (
    <View className="flex-1 bg-background">
      <PageGlow />
      {scroll
        ? <KeyboardScroll ref={scrollRef} className="flex-1" contentContainerClassName="px-4 pb-10 pt-4" showsVerticalScrollIndicator={false}>{children}</KeyboardScroll>
        : <View className="flex-1 px-4 pt-4">{children}</View>}
    </View>
  );
}
