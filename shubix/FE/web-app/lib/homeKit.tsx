"use client";

import Link from "next/link";
import { useMemo, type CSSProperties, type ReactNode } from "react";
import { setupUi, type Style } from "@shubix/ui/tw";
import { HomeKitProvider, type HomeArt, type HomeKit } from "@shubix/ui/home";
import type { ListItem } from "@shubix/core/lib/collections";
import { linkOn } from "@shubix/core/lib/features-list";
import { Icon } from "@/components/atoms/Icon";
import { Logo } from "@/components/atoms/Logo";
import { RichText } from "@/components/molecules/RichText";
import { Stars } from "@/components/organisms/ReviewPrompt";
import { useFeatures, useList, useText } from "@/hooks/useApi";
import { cn } from "@/lib/cn";

/** The website's side of the shared Home (Shared/ui/src/home): its CMS texts and lists, the pages that are on, and the
 * moving and painted parts as app/sx.css draws them (CSS only, nothing for JavaScript to run). */

// a link inside the website: next/link (no full load, prefetched), a real <a href> for search engines
setupUi({ Link: Link as never });

const css = (s?: Style) => s as CSSProperties | undefined;
const loop = (ms?: number) => (ms ? { animationDelay: `-${ms / 1000}s` } : undefined);

const art: HomeArt = {
  Scene: ({ n, dim, person = true }) => (
    <>
      <div className={`scene absolute inset-0 s${n}`} style={dim ? { filter: "brightness(.8) saturate(.3)" } : undefined} />
      {person && <div className="sx-person" style={person === "big" ? { height: "70%", width: "74%" } : undefined} />}
    </>
  ),
  Fill: ({ colors, angle = 180, className }) => <div aria-hidden className={cn("absolute inset-0 -z-10", className)} style={{ backgroundImage: `linear-gradient(${angle}deg, ${colors.join(", ")})` }} />,
  Ring: ({ className, children }) => <div className={cn("sx-ring", className)}>{children}</div>,
  Floaty: ({ delay, className, style, children }) => <div className={cn("ux-box sx-floaty", className)} style={{ ...css(style), ...loop(delay) }}>{children}</div>,
  Rise: ({ step = 0, className, children }) => <div className={cn("ux-box sx-rise", step > 0 && `sx-d${step}`, className)}>{children}</div>,
  Beats: ({ count, height, className }) => <div aria-hidden className={cn("sx-beats", className)} style={height ? { height } : undefined}>{Array.from({ length: count }, (_, i) => <i key={i} />)}</div>,
  Marquee: ({ children }) => <div className="sx-marquee"><div className="track">{children}</div></div>,
  GradText: ({ children, className }) => <span className={cn("sx-grad", className)}>{children}</span>,
  Button: ({ title, href, onPress, ghost, large }) => {
    const cls = cn("sx-btn", ghost ? "sx-btn-ghost" : "sx-btn-gold", large && "sx-btn-lg");
    if (!href) return <button type="button" className={cls} onClick={onPress}>{title}</button>;
    // a Create page (its own app) and #how: a plain link, as before
    return href.startsWith("/") && !href.startsWith("/create") ? <Link href={href} className={cls}>{title}</Link> : <a href={href} className={cls}>{title}</a>;
  },
  Aurora: () => <><div className="sx-aurora"><i /><i /><i /></div><div className="sx-grain" /></>,
  // a colour of the look by its name (accent, muted…) as its CSS variable; else the colour itself
  Icon: ({ name, size, color }) => <Icon name={name} size={size} color={color && /^[a-z-]+$/.test(color) ? `var(--${color})` : color} />,
  Logo: ({ height }) => <Logo height={height} />,
  // eslint-disable-next-line @next/next/no-img-element -- a small picture kept with the Reel
  Img: ({ src }) => <img src={src} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />,
  Stars: ({ value }) => <Stars value={value} size={16} />,
};

const Rich = ({ text }: { text: string }) => <RichText text={text} />;

const NONE: ListItem[] = [];

function Kit({ children, cards, tips }: { children: ReactNode; cards: ListItem[]; tips: ListItem[] }) {
  const text = useText(), features = useFeatures();
  const kit = useMemo<HomeKit>(() => ({
    text, art, Rich,
    list: (id) => (id === "home.cards" ? cards : id === "home.tips" ? tips : []),
    on: (href) => linkOn(href, features),
  }), [text, cards, tips, features]);
  return <HomeKitProvider kit={kit}>{children}</HomeKitProvider>;
}

/** puts the website's kit round Home (its cards read from the admin's list) */
export function WebHome({ children }: { children: ReactNode }) {
  const cards = useList("home.cards"), tips = useList("home.tips");
  return <Kit cards={cards} tips={tips}>{children}</Kit>;
}

/** the same kit round the footer on every page (AppShell): it shows no list, so asks for none */
export function WebFoot({ children }: { children: ReactNode }) {
  return <Kit cards={NONE} tips={NONE}>{children}</Kit>;
}
