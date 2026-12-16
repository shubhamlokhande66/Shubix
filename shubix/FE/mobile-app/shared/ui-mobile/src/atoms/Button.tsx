import { useEffect, useRef, useState, type ReactNode } from "react";
import { Pressable } from "react-native";
import { Text } from "./Font";
import type { IconName } from "@mobile/ui-core";
import { useColors, useTheme, type ColorName } from "../theme";
import { mix } from "../colors";
import { Gold } from "./Gold";
import { Icon } from "./Icon";
import { LoaderIcon } from "./Loader";

/** The website's one button (Shared/ui-web/src/button.ts), the same sizes and looks. primary: the gold gradient for
 * the main action; secondary: a quiet surface; ghost: no fill; danger: red words; destroy: red, for what cannot be undone. */
export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "destroy";
export type ButtonSize = "sm" | "md" | "lg" | "xl";
const VARIANT: Record<ButtonVariant, { box: string; text: string; color: ColorName }> = {
  primary: { box: "border border-transparent", text: "text-on-accent", color: "onAccent" as ColorName },
  secondary: { box: "border border-border bg-surface", text: "text-foreground", color: "foreground" as ColorName },
  ghost: { box: "border border-transparent", text: "text-foreground", color: "foreground" as ColorName },
  danger: { box: "border border-danger/35 bg-surface", text: "text-danger", color: "danger" as ColorName },
  destroy: { box: "border border-transparent bg-danger", text: "text-white", color: "#fff" as ColorName },
};
// the website's bx.ts BTN / .bx-btn: 14px corners (never a pill), 800 weight; sm 40, md 46, lg and the phones' bottom button 52
const SIZE: Record<ButtonSize, { box: string; text: string; icon: number }> = {
  // the website's (Shared/ui-web button.ts): sm 36/12.5, md 44/13.5, lg 52/15, bold; xl: the create flow's bx button 52/16 extrabold
  sm: { box: "h-9 rounded-[12px] px-4", text: "text-[12.5px] font-bold", icon: 15 },
  md: { box: "h-11 rounded-[14px] px-5", text: "text-[13.5px] font-bold", icon: 16 },
  lg: { box: "h-[52px] rounded-[14px] px-7", text: "text-[15px] font-bold", icon: 18 },
  xl: { box: "h-[52px] rounded-[14px] px-5", text: "text-[16px] font-extrabold", icon: 18 },
};

/* The button pressed a moment ago is busy (spinner, no second press) while the calls it started run, with no code on each
 * screen: the API client asks claimPressed() when a call starts (lib/session.ts) and calls what it gets back when it ends.
 * As the website's lib/activity.ts. */
const PRESS_MS = 1500;
let pressed: { at: number; add: (n: number) => void } | null = null;
export function claimPressed(): (() => void) | null {
  const p = pressed; if (!p || Date.now() - p.at > PRESS_MS) return null;
  p.add(1); let done = false;
  return () => { if (!done) { done = true; p.add(-1); } };
}
export function Button({ title, onPress, variant = "primary", size = "md", full = false, icon, iconAfter, loading = false, disabled = false, className = "" }: { title: string; onPress: () => void; variant?: ButtonVariant; size?: ButtonSize; full?: boolean; icon?: IconName | ReactNode; iconAfter?: IconName; loading?: boolean; disabled?: boolean; className?: string }) {
  const v = VARIANT[variant], s = SIZE[size], look = useColors() as Record<string, string>;
  const [calls, setCalls] = useState(0), alive = useRef(true), busy = loading || calls > 0;
  useEffect(() => () => { alive.current = false; }, []);
  const press = () => { pressed = { at: Date.now(), add: (n) => { if (alive.current) setCalls((c) => Math.max(0, c + n)); } }; onPress(); };
  // off: a solid, quieter look of its own, never see-through (a bottom button over the page must not show the page through it)
  const off = disabled && !busy;
  // the website's "bx-btn off": white 8% (black 6% in light) with a 16% line and the words at 45%, here solid
  const light = useTheme().theme === "light";
  const offBg = variant === "destroy" ? mix(look.danger, look.raised, 0.35) : light ? "#e8e5de" : "#1e1d23";
  const offInk = variant === "destroy" ? look.muted : light ? "#8f8b90" : "#747273";
  const offLine = light ? "rgba(0,0,0,0.18)" : "rgba(255,255,255,0.16)";
  return (
    <Pressable onPress={press} disabled={disabled || busy} accessibilityRole="button" accessibilityState={{ busy, disabled }}
      style={off ? { backgroundColor: offBg, borderWidth: 1, borderColor: offLine } : undefined}
      className={`flex-row items-center justify-center gap-2 overflow-hidden active:opacity-80 ${v.box} ${s.box} ${full ? "w-full" : /(^|\s)self-/.test(className) ? "" : "self-start"} ${className}`}>
      {variant === "primary" && !off && <Gold />}
      {busy ? <LoaderIcon size={18} dark={variant === "primary"} /> : typeof icon === "string" ? <Icon name={icon as IconName} size={s.icon} color={(off ? offInk : v.color) as ColorName} /> : icon}
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.72} style={off ? { color: offInk } : undefined} className={`${v.text} ${s.text}`}>{title}</Text>
      {iconAfter && <Icon name={iconAfter} size={s.icon} color={(off ? offInk : v.color) as ColorName} />}
    </Pressable>
  );
}

/** A round button with only an icon (back, undo, send…): `label` is what screen readers say. box: bordered surface;
 * plain: no border or fill; muted: grey; danger: red; main: the gold gradient. */
const ICON_LOOK = {
  box: { box: "border border-border bg-surface", color: "foreground" as ColorName },
  plain: { box: "", color: "foreground" as ColorName },
  muted: { box: "", color: "muted" as ColorName },
  danger: { box: "", color: "danger" as ColorName },
  main: { box: "", color: "onAccent" as ColorName },
};
export function IconButton({ icon, label, onPress, size = 44, iconSize, look = "box", disabled = false, className = "" }: { icon: IconName; label: string; onPress: () => void; size?: number; iconSize?: number; look?: keyof typeof ICON_LOOK; disabled?: boolean; className?: string }) {
  const l = ICON_LOOK[look];
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} style={{ width: size, height: size }}
      className={`items-center justify-center overflow-hidden rounded-full active:opacity-70 ${l.box} ${className}`}>
      {look === "main" && !disabled && <Gold />}
      <Icon name={icon} size={iconSize ?? Math.round(size * 0.45)} color={disabled ? "muted" : l.color} />
    </Pressable>
  );
}
