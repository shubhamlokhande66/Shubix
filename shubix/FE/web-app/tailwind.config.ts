import type { Config } from "tailwindcss";
import plugin from "tailwindcss/plugin";
import { tailwindPreset } from "@shubix/ui-web";

/** The website's Tailwind, like the phone's (FE/mobile-app/tailwind.config.js): the design is Shared/ui-web's preset;
 * here only the rules of this app's own shell (.rm, components/templates/AppShell.tsx). (A busy button's spinner: app/globals.css, the only place.) */
const GOLD = '.rm :is(button, a)[class~="bg-gold"]';
/** the pages' sections arrive one after another ("backwards", not "both": a transform kept after it ends would hold
 * every fixed bar or sheet inside the section) */
const ARRIVING = ".rm main > div > div > :is(section, article), .rm main > div > div > div > :is(section, article)";

export default {
  presets: [tailwindPreset],
  theme: {
    extend: {
      // the 2026 home: Reels that float, beat bars that bounce (both stop for people who ask for less motion)
      keyframes: {
        "sx-float": { "0%, 100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-10px)" } },
        "sx-beat": { "0%, 100%": { transform: "scaleY(.45)" }, "50%": { transform: "scaleY(1)" } },
        "sx-shimmer": { to: { transform: "translateX(100%)" } },
      },
      animation: { "sx-float": "sx-float 6s ease-in-out infinite", "sx-beat": "sx-beat .9s ease-in-out infinite", "sx-shimmer": "sx-shimmer 1.5s ease-in-out infinite" },
    },
  },
  plugins: [
    plugin(({ addBase }) => addBase({
      ".rm": { fontFamily: "var(--font-body), system-ui, sans-serif" },
      ".rm a:not(.brs *)": { color: "inherit", textDecoration: "none" },
      'form[role="search"] input:focus-visible': { outline: "none" }, // a search box shows focus on its own border
      // the app's panels: the design's shadow; fields ease their focus; a gold button's passing light
      '.rm :is([class*="rounded-2xl"], [class*="rounded-3xl"])[class*="border"][class*="bg-surface"]:not(button, input, select)': { boxShadow: "var(--shadow)", transition: "border-color 220ms ease, box-shadow 260ms ease, translate 260ms cubic-bezier(.2,.75,.25,1)" },
      '.rm aside[class~="md:fixed"]': { boxShadow: "12px 0 40px -34px rgba(0, 0, 0, .75)" },
      '.rm :is(input:not([type="checkbox"], [type="radio"]), select, textarea)': { transition: "border-color 180ms ease, box-shadow 220ms ease, background-color 220ms ease" },
      [GOLD]: { position: "relative", overflow: "hidden", isolation: "isolate" },
      [`${GOLD} > *`]: { position: "relative", zIndex: "2" },
      [`${GOLD}::after`]: { content: '""', position: "absolute", zIndex: "1", inset: "0", pointerEvents: "none", opacity: "0", background: "linear-gradient(110deg, transparent 25%, rgba(255,255,255,.2) 48%, transparent 70%)", transform: "translateX(-130%)", transition: "transform 700ms ease, opacity 180ms ease" },
      [`${GOLD}:hover::after`]: { opacity: "1", transform: "translateX(130%)" },
      [ARRIVING]: { animation: "enter 480ms cubic-bezier(.2,.7,.25,1) backwards" },
      // the computer's sidebar (AppShell): 256 px open; folded, a 76 px strip of icons that opens over the page on hover
      // (and for the keyboard: :focus-visible inside; not :focus-within, which kept it open over the page after a click)
      ".side": { width: "256px", scrollbarWidth: "none", background: "var(--sidebar)", borderRight: "1px solid color-mix(in srgb, var(--accent) 12%, var(--line))", transition: "width 280ms cubic-bezier(.2,.75,.25,1), box-shadow 280ms ease" },
      ".side::-webkit-scrollbar": { display: "none" },
      ".side[data-folded=true]": { width: "76px" },
      ".side[data-folded=true]:hover, .side[data-folded=true]:has(:focus-visible)": { width: "256px", boxShadow: "30px 0 70px -30px rgba(0,0,0,.65)" },
      ".side[data-folded=true]:not(:hover):not(:has(:focus-visible)) :is(.side-lbl, .side-hide, [class*=\"side-lbl\"])": { display: "none !important" }  /* over the utilities (flex, grid) on the same elements */,
      ".side[data-folded=true]:not(:hover):not(:has(:focus-visible)) .side-rule": { display: "block" },
      ".side[data-folded=true]:is(:hover, :has(:focus-visible)) .side-lbl": { animation: "sx-fade 240ms ease both" },
      // the bottom block (Upgrade to Pro, look, language…) keeps the open width and fades in once the strip has opened, so
      // it is never squeezed into the narrow strip; folded, only the crown tile shows (.side-strip)
      ".side .side-hide": { minWidth: "232px" },
      ".side[data-folded=true]:is(:hover, :has(:focus-visible)) .side-hide": { animation: "sx-fade 220ms ease 200ms both" },
      ".side-strip": { display: "none" },
      ".side[data-folded=true]:not(:hover):not(:has(:focus-visible)) .side-strip": { display: "grid !important" },
      "@keyframes sx-fade": { from: { opacity: "0", transform: "translateX(-4px)" }, to: { opacity: "1", transform: "none" } },
      ...Object.fromEntries([2, 3, 4].map((n) => [`.rm main > div > div > section:nth-of-type(${n}), .rm main > div > div > div > section:nth-of-type(${n})`, { animationDelay: `${(n - 1) * 45}ms` }])),
      // focus: a soft gold ring only for the keyboard (no square box after a tap or a click)
      ".rm :focus:not(:focus-visible)": { outline: "none" },
      ".rm :is(a, button, [role=button], [role=radio], [role=switch], summary, select):focus-visible": { outline: "2px solid var(--accent)", outlineOffset: "2px" },
      // sections rise in as they scroll into view, where the browser can tie an animation to scrolling
      "@supports (animation-timeline: view())": {
        [ARRIVING]: { animation: "sx-rise linear both", animationTimeline: "view()", animationRange: "entry 0% entry 60%", animationDelay: "0ms !important" },
      },
      "@keyframes sx-rise": { from: { opacity: "0", transform: "translateY(28px) scale(.985)" }, to: { opacity: "1", transform: "none" } },
      "@media (prefers-reduced-motion: reduce)": { [ARRIVING]: { animation: "none !important" }, ".rm *, .rm *::before, .rm *::after": { scrollBehavior: "auto !important", transitionDuration: "0.01ms !important" } },
    })),
  ],
} satisfies Config;
