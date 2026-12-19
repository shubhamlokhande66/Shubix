import { createContext, useContext, type ComponentType, type ReactNode } from "react";
import type { Style } from "../tw";

/** What the shared Home takes from the platform it is drawn on. The sections (words, order, layout, sizes, colours)
 * are written once in Shared/ui/src/home; here only what each platform must do its own way:
 * - its data: the CMS texts and lists (Admin → CMS → Home), which pages are on, the app's plan locks;
 * - the moving and painted parts: on the website CSS (app/sx.css, no JavaScript), in the app native animations and
 *   gradients (FE/mobile-app/components/organisms/home/Motion.tsx). Each is a small atom of the same look.
 * Website: FE/web-app/lib/homeKit.tsx. App: FE/mobile-app/lib/homeKit.tsx. */
export interface HomeItem { id: string; title?: string; text?: string; link?: string; icon?: string; tone?: string; color?: string }

export interface HomeArt {
  /** sx.css .sx-reel .scene .s1-.s6: the Reel picture's sky, filling its box; `dim`: the "before" one; `person`: the
   * person in it (.sx-person 62% x 58%; "big": 74% x 70%, the talking Reel) */
  Scene: ComponentType<{ n: number; dim?: boolean; person?: boolean | "big" }>;
  /** a linear gradient filling its box (CSS linear-gradient(angle, colours)) */
  Fill: ComponentType<{ colors: string[]; angle?: number; className?: string }>;
  /** sx.css .sx-ring: the colour ring turning round its child (radius 26, 1.5px) */
  Ring: ComponentType<{ className?: string; children: ReactNode }>;
  /** sx.css .sx-floaty: drifts and back, `delay` ms into its loop */
  Floaty: ComponentType<{ delay?: number; className?: string; style?: Style; children: ReactNode }>;
  /** sx.css .sx-rise .sx-d1-4: rises in once, `step` 80ms apart */
  Rise: ComponentType<{ step?: number; className?: string; children: ReactNode }>;
  /** sx.css .sx-beats: the bars that move to the beat */
  Beats: ComponentType<{ count: number; height?: number; className?: string }>;
  /** sx.css .sx-marquee: its children going by without end; `width`: one child with its gap */
  Marquee: ComponentType<{ width: number; children: ReactNode }>;
  /** sx.css .sx-grad: words in the gold-pink-violet gradient */
  GradText: ComponentType<{ children: string; style: Style; className?: string }>;
  /** sx.css .sx-btn: the gold button (ghost: a line round it), a link or a press */
  Button: ComponentType<{ title: string; href?: string; onPress?: () => void; ghost?: boolean; large?: boolean }>;
  /** sx.css .sx-aurora + .sx-grain: the lights behind the top of the page */
  Aurora: ComponentType;
  /** an icon; `color` a theme name (accent, muted) or a colour (#d8bd7b) */
  Icon: ComponentType<{ name: string; size: number; color?: string }>;
  /** a picture filling its box (cover), read when near the screen; `src` as the API gives it */
  Img: ComponentType<{ src: string }>;
  /** the gold stars of a review (16px) */
  Stars: ComponentType<{ value: number }>;
  Logo: ComponentType<{ height: number }>;
}

export interface HomeKit {
  text: (key: string, vars?: Record<string, string | number>) => string;
  /** the admin's lists: home.cards (the ways to make a Reel), home.tips */
  list: (id: string) => HomeItem[];
  /** is the page this link opens on (Admin → Features)? */
  on: (href: string) => boolean;
  /** the app's plan tag on a way to make a Reel it cannot open on this plan (the website shows it on the page) */
  lock?: (href: string) => string | null;
  /** the app: where a section that a "#id" link goes to sits on the page (the website scrolls there by itself) */
  anchor?: (id: string, y: number) => void;
  /** the app: is the light look on? (the website takes its light look's colours from sx.css) */
  light?: boolean;
  /** words with **bold** (the website's RichText); without it, the words plain */
  Rich?: ComponentType<{ text: string }>;
  art: HomeArt;
}

const Kit = createContext<HomeKit | null>(null);
export function HomeKitProvider({ kit, children }: { kit: HomeKit; children: ReactNode }) {
  return <Kit.Provider value={kit}>{children}</Kit.Provider>;
}
export function useHome(): HomeKit {
  const k = useContext(Kit);
  if (!k) throw new Error("Home is drawn outside <HomeKitProvider>.");
  return k;
}
