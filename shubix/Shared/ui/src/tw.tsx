/// <reference path="./rn-classname.d.ts" />
import { Children, createElement, useState, type ComponentType, type ReactNode } from "react";
import { Dimensions, Platform, Pressable, ScrollView, Text as RNText, View as RNView, useWindowDimensions } from "react-native";

/** The building blocks of a shared screen (Shared/ui), written ONCE with Tailwind classes for the website and the app.
 *
 * - Website: plain HTML (div, section, h2, p, a) with the classes as they are. The website's Tailwind (app/globals.css
 *   `@source "../../../Shared/ui/src"`) makes their CSS, so the page is whole in the server's HTML (SEO), breakpoints
 *   (sm: md: lg:) are media queries and no JavaScript draws the look. react-native-web is NOT used here: its own reset
 *   CSS is outside Tailwind's layers and beat every utility (flex-row did nothing).
 * - Android app: React Native's View / Text / Pressable; NativeWind (the app's babel jsxImportSource) turns the same
 *   classes into native styles (FE/mobile-app/tailwind.config.js reads this folder too). md: and lg: follow the screen.
 *
 * Both sides behave like React Native: a box is a flex column that does not shrink (web.css .ux-box), so a class list means
 * the same on both. Classes only one side has (the website's sx-* looks, its hover:) are ignored by the other; for an
 * atom whose look differs by platform use `pick(web, native)`. No CSS grid (use <Grid>), no `order` (use
 * flex-row-reverse), sizes in px (leading-[24px], not leading-[1.5]). */
export const web = Platform.OS === "web";

/** a class list for one platform only: `pick("sx-panel", "rounded-[18px] border bg-surface")` */
export const pick = (onWeb: string, onApp: string) => (web ? onWeb : onApp);
export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(" ");

/** inline style: numbers are px on both; keep to what both read (sizes, flex, colours, opacity) */
export type Style = Record<string, string | number | undefined>;

/** How a link opens: the website gives next/link (client navigation, a real <a href> for search engines), the app its
 * own `go` (its pages, the website for the rest, locks). Set once at start (FE/web-app/lib/uiKit.tsx, FE/mobile-app/lib/homeKit.tsx). */
type LinkComp = ComponentType<{ href: string; className?: string; style?: Style; children?: ReactNode; "aria-label"?: string; prefetch?: boolean }>;
/** the app's gold: fills its parent (React Native has no CSS gradient). soft: a faint gold-violet; pulse: a glow round a dashed box */
type GoldComp = ComponentType<{ soft?: boolean; pulse?: boolean }>;
const config: { Link?: LinkComp; go?: (href: string) => void; Gold?: GoldComp } = {};
export function setupUi(c: { Link?: LinkComp; go?: (href: string) => void; Gold?: GoldComp }) { Object.assign(config, c); }
/** gold behind a button or a tag: nothing on the website (its classes say it), the app's own gradient there */
export function GoldFill(p: { soft?: boolean; pulse?: boolean }) { return !web && config.Gold ? <config.Gold {...p} /> : null; }

interface Common { className?: string; style?: Style; children?: ReactNode; id?: string; label?: string; hidden?: boolean; testID?: string }
type BoxTag = "div" | "section" | "header" | "footer" | "nav" | "ul" | "li" | "article" | "aside" | "i";
export interface Layout { x: number; y: number; width: number; height: number }

/** a box: a flex column (React Native's View). `as`: the HTML element on the website (section, nav, ul…). */
export function Box({ as = "div", className, style, children, id, label, hidden, testID, onLayout }: Common & { as?: BoxTag; onLayout?: (l: Layout) => void }) {
  if (web) return createElement(as, { id, className: cx("ux-box", className), style, "aria-label": label, "aria-hidden": hidden || undefined, "data-testid": testID }, children);
  return (
    <RNView nativeID={id} className={className} style={style} accessibilityLabel={label} testID={testID}
      accessibilityElementsHidden={hidden} importantForAccessibility={hidden ? "no-hide-descendants" : undefined}
      accessibilityRole={as === "header" ? "header" : as === "nav" ? "menu" : undefined} onLayout={onLayout ? (e) => onLayout(e.nativeEvent.layout) : undefined}>
      {children}
    </RNView>
  );
}

/** a line height in px is a number on both (as React Native's); the browser reads a bare number as a share of the size */
const px = (style?: Style) => (style && typeof style.lineHeight === "number" && style.lineHeight > 4 ? { ...style, lineHeight: `${style.lineHeight}px` } : style);
type TxtTag = "p" | "span" | "b" | "em" | "h1" | "h2" | "h3" | "li" | "th" | "td";
const HAS_COLOR = /(^|\s)text-(foreground|muted|accent|white|danger|success|warning|on-accent|current|inherit|\[#|\[rgba|\[color|\[var\()/;
const CLAMP: Record<number, string> = { 1: "line-clamp-1", 2: "line-clamp-2", 3: "line-clamp-3" };
const OWN_FONT = /(^|\s)font-(display|mono)\b/;
/** words (React Native's Text). `as`: p, span, h1-h3 (a heading for search engines and screen readers on both).
 * The colour is the page's words unless a text-* colour is given; the face Manrope unless font-display. */
export function Txt({ as = "p", className, style, children, id, label, hidden, lines }: Common & { as?: TxtTag; lines?: number }) {
  const cls = HAS_COLOR.test(className ?? "") ? className : cx("text-foreground", className);
  if (web) return createElement(as, { id, className: cx("ux-txt", cls, lines ? CLAMP[lines] : undefined), style: px(style), "aria-label": label, "aria-hidden": hidden || undefined }, children);
  const heading = as[0] === "h" && as !== "th";
  return (
    <RNText nativeID={id} className={cls} style={OWN_FONT.test(cls ?? "") ? style : [{ fontFamily: "Manrope" }, style as object]} numberOfLines={lines}
      accessibilityRole={heading ? "header" : undefined} accessibilityLabel={label} accessibilityElementsHidden={hidden}>
      {children}
    </RNText>
  );
}

/** something to press: with `href` a link (on the website an <a href> through next/link), else a button. Presses in a
 * little on both (sx-btn:active / scale .97). */
export function Go({ href, onPress, onHold, disabled, className, style, children, label, id, pressed, role, checked }: Common & { href?: string; onPress?: () => void; pressed?: boolean; role?: "radio" | "switch" | "checkbox"; checked?: boolean; onHold?: () => void; disabled?: boolean }) {
  if (web) {
    if (href) {
      const external = !href.startsWith("/") || href.startsWith("/create");   // a Create page is its own app (Fast Studio): a full load, as before
      if (!external && config.Link) return createElement(config.Link, { href, className: cx("ux-box", className), style, "aria-label": label }, children);
      return createElement("a", { href, id, className: cx("ux-box", className), style, "aria-label": label }, children);
    }
    return createElement("button", { type: "button", id, onClick: onPress, disabled, className: cx("ux-box", "cursor-pointer text-left", className), style, "aria-label": label, "aria-pressed": pressed, role, "aria-checked": role ? !!checked : undefined }, children);
  }
  return <Press href={href} onPress={onPress} onHold={onHold} disabled={disabled} className={className} style={style} label={label} pressed={pressed} role={role} checked={checked}>{children}</Press>;
}
/** (`onHold`: a long press, the app's way to start choosing many; the website has none) */
function Press({ href, onPress, onHold, disabled, className, style, label, children, pressed, role, checked }: Common & { role?: "radio" | "switch" | "checkbox"; checked?: boolean; href?: string; onPress?: () => void; pressed?: boolean; onHold?: () => void; disabled?: boolean }) {
  const [down, setDown] = useState(false);
  return (
    <Pressable className={className} accessibilityRole={role ?? (href ? "link" : "button")} accessibilityLabel={label} accessibilityState={role ? { checked: !!checked } : pressed === undefined ? undefined : { selected: pressed }}
      onPress={() => (onPress ? onPress() : href && config.go?.(href))} onLongPress={onHold} delayLongPress={450} disabled={disabled} onPressIn={() => setDown(true)} onPressOut={() => setDown(false)}
      style={[style as object, down ? { transform: [{ scale: 0.97 }] } : null]}>
      {children}
    </Pressable>
  );
}

/* the screen's widths, as Tailwind's: sm 640, md 768, lg 1024 */
type Bp = "sm" | "md" | "lg";
const BP: Record<Bp, number> = { sm: 640, md: 768, lg: 1024 };
export interface Cols { base?: number; sm?: number; md?: number; lg?: number }
// written out whole so the website's Tailwind finds them
const GRID: Record<string, string> = {
  "base1": "grid-cols-1", "base2": "grid-cols-2", "base3": "grid-cols-3", "base4": "grid-cols-4",
  "sm2": "sm:grid-cols-2", "sm3": "sm:grid-cols-3", "sm4": "sm:grid-cols-4", "md2": "md:grid-cols-2", "md3": "md:grid-cols-3", "md4": "md:grid-cols-4",
  "lg3": "lg:grid-cols-3", "lg4": "lg:grid-cols-4", "lg6": "lg:grid-cols-6", "lg7": "lg:grid-cols-7",
};
/** a grid of equal columns: on the website a CSS grid (grid-cols-* by breakpoint); in the app rows of equal boxes, the
 * columns chosen by the screen's width as the same breakpoints. `gap` in px. */
export function Grid({ cols, gap, className, children, as = "div", label }: { cols: Cols; gap: number; className?: string; children: ReactNode; as?: BoxTag; label?: string }) {
  const screen = useWindowDimensions().width, [width, setWidth] = useState(0);
  if (web) {
    const c = cx("grid", GRID[`base${cols.base ?? 1}`], cols.sm ? GRID[`sm${cols.sm}`] : null, cols.md ? GRID[`md${cols.md}`] : null, cols.lg ? GRID[`lg${cols.lg}`] : null, className);
    return createElement(as, { className: c, style: { gap }, "aria-label": label }, children);
  }
  let n = cols.base ?? 1;
  for (const bp of ["sm", "md", "lg"] as Bp[]) if (cols[bp] && screen >= BP[bp]) n = cols[bp]!;
  // before the row is measured: the screen less the page's sides (px-4), so the first frame is already laid out
  // floored, a pixel short: the phone rounds each width to its own pixels, and a half pixel over sends the last card of
  // a row down to the next row (one card a row)
  const full = width || Math.min(screen, 1280) - (screen >= BP.md ? 64 : 32), w = Math.floor((full - gap * (n - 1)) / n) - 1;
  return (
    <RNView className={className} style={{ flexDirection: "row", flexWrap: "wrap", gap }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)} accessibilityLabel={label}>
      {Children.toArray(children).map((child, i) => <RNView key={i} style={{ width: w }}>{child}</RNView>)}
    </RNView>
  );
}

/** a row of cards that slides sideways on a phone, each card snapping into place (the website's Scroller).
 * - `size`: a card's width as [share of the screen in vw, least px, most px] (the app works it out; the website's own
 *   classes in `item` say the same, written out whole for its Tailwind);
 * - `item`: the website's classes round each card (its width, md:w-auto…), or a function of the card's place;
 * - `grid`: the website's classes that make the row a grid from a tablet up (md:grid md:grid-cols-6 …);
 * - `bleed`: the row runs to the screen's edges on a phone (its cards still start at the page's side). */
export function Row({ label, size, item, grid, bleed, children }: { label: string; size: [number, number, number]; item: string | ((i: number) => string); grid?: string; bleed?: boolean; children: ReactNode }) {
  const screen = useWindowDimensions().width, cards = Children.toArray(children);
  if (web) {
    return createElement("section", { "aria-label": label, className: cx("ux-box flex-row snap-x snap-mandatory gap-3 overflow-x-auto pb-1", bleed && "-mx-4 px-4 md:mx-0 md:px-0", grid), style: { scrollbarWidth: "none" } },
      cards.map((c, i) => createElement("div", { key: i, className: cx("ux-box shrink-0 snap-start", typeof item === "string" ? item : item(i)) }, c)));
  }
  const [vw, least, most] = size, w = Math.min(most, Math.max(least, (screen * vw) / 100));
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} snapToInterval={w + 12} decelerationRate="fast" accessibilityLabel={label}
      className={bleed ? "-mx-4" : undefined} contentContainerStyle={{ gap: 12, paddingHorizontal: bleed ? 16 : 0 }}>
      {cards.map((c, i) => <RNView key={i} style={{ width: w }}>{c}</RNView>)}
    </ScrollView>
  );
}

/** a font size that grows with the screen, as CSS clamp(min, vw, max); `lh`: the line height as a share of the size.
 * The website gets the clamp itself (no JavaScript, right on the server's page); the app works it out from its width. */
export function fluid(min: number, vw: number, max: number, lh?: number): Style {
  if (web) return { fontSize: `clamp(${min}px, ${vw}vw, ${max}px)`, lineHeight: lh, letterSpacing: "-0.02em" };
  const size = Math.max(min, Math.min(max, (Dimensions.get("window").width * vw) / 100));
  return { fontSize: size, lineHeight: Math.round(size * (lh ?? 1.12)), letterSpacing: -0.02 * size };
}
