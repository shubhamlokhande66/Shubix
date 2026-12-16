import { createContext, useContext, useRef, useState, type ComponentRef, type ReactNode, type Ref } from "react";
import { Image, ScrollView, View, useWindowDimensions } from "react-native";
// eslint-disable-next-line @typescript-eslint/no-require-imports
const SOFT = require("../../../../assets/glow/soft.png");
import { useTheme } from "../theme";
import { KeyboardScroll } from "./Keyboard";

/** The website's body::before (Shared/ui-web tailwind.ts, tokens glow1/glow2): two glows fixed to the screen, violet from
 * the top right (1200×600 at 85% −10%) and pink from the bottom left (900×500 at −10% 110%), fading out at 60%; drawn
 * where this page sits on the screen, so it lines up with the website's. */
export function PageGlow() {
  const { width: W, height: H } = useWindowDimensions(), light = useTheme().theme === "light", box = useRef<ComponentRef<typeof View>>(null), [top, setTop] = useState(0);
  const g1 = light ? 0.08 : 0.16, g2 = light ? 0.05 : 0.1;
  // each glow: its colour from the middle, gone at 60% of the CSS size (720×360 and 540×300), as one soft picture
  // stretched and tinted (an SVG gradient here was redrawn whenever anything on the page moved)
  const glow = (cx: number, cy: number, rx: number, ry: number, color: string, opacity: number) => (
    <Image source={SOFT} tintColor={color} fadeDuration={0} style={{ position: "absolute", left: cx - rx, top: cy - ry - top, width: rx * 2, height: ry * 2, opacity }} />
  );
  return (
    <View ref={box} pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0, overflow: "hidden" }}
      onLayout={() => box.current?.measureInWindow((_x, y) => setTop((t) => (Math.abs(t - y) > 1 ? y : t)))}>
      {glow(W * 0.85, -H * 0.1, 720, 360, "#8b6cff", g1)}
      {glow(-W * 0.1, H * 1.1, 540, 300, "#ff4f9a", g2)}
    </View>
  );
}

/** A page's content inside the app's frame (the bars handle the phone's edges): the website's phone padding,
 * 16px at the sides and the top, 40px below; the field being typed in stays above the keyboard. `scrollRef`: to scroll to a part of the page. */
/** the app's footer under every page (the website's AppShell .shell-foot: Home's footer); the app sets it once */
export const PageFoot = createContext<ReactNode>(null);

export function Page({ children, scroll = true, scrollRef, foot = true }: { children: ReactNode; scroll?: boolean; scrollRef?: Ref<ComponentRef<typeof ScrollView>>; foot?: boolean }) {
  const footer = useContext(PageFoot);
  return (
    <View className="flex-1 bg-background">
      <PageGlow />
      {scroll
        ? <KeyboardScroll ref={scrollRef} className="flex-1" contentContainerClassName="px-4 pb-10 pt-4" showsVerticalScrollIndicator={false}>
            {children}
            {foot && !!footer && <View className="mt-12">{footer}</View>}
          </KeyboardScroll>
        : <View className="flex-1 px-4 pt-4">{children}</View>}
    </View>
  );
}
