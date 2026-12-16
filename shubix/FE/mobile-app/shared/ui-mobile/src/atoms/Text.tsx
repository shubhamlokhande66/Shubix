import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "./Font";
import type { IconName } from "@mobile/ui-core";
import { Icon } from "./Icon";

/** The website's headings (components/atoms/Heading.tsx), its phone sizes: page 28 (PageHeader), title 17, section 15. */
export type HeadingSize = "page" | "title" | "section";
const SIZE: Record<HeadingSize, string> = {
  page: "font-display text-[28px] font-extrabold leading-[30px] tracking-[-0.84px]",   // PageHeader: clamp(28px, 7vw, 34px) on phones
  title: "text-[17px] leading-[21px] tracking-[-0.17px]",
  section: "text-[15px] tracking-[-0.08px]",
};
export const Heading = ({ size = "title", className = "", children }: { size?: HeadingSize; className?: string; children: ReactNode }) =>
  <Text accessibilityRole="header" className={`${size === "page" ? "" : "font-semibold "}text-foreground ${SIZE[size]} ${className}`}>{children}</Text>;

/** A small spaced-out label above a heading or a group ("STUDIO"). */
export const Eyebrow = ({ className = "", children }: { className?: string; children: ReactNode }) =>
  <Text className={`text-[11px] font-bold uppercase tracking-[2.2px] text-muted ${className}`}>{children}</Text>;

/** A small pill: a status, a plan, a duration ("15s"). `className`: the pill (place, height, padding); `textClassName`:
 * its words (size, case). It keeps its own size and sits at the start of its line unless placed otherwise. */
export type BadgeTone = "neutral" | "brand" | "success" | "warning" | "danger" | "dark";
const TONE: Record<BadgeTone, [string, string]> = {
  neutral: ["bg-surface-2", "text-muted"],
  brand: ["bg-accent/15", "text-accent"],
  success: ["bg-success/15", "text-success"],
  warning: ["bg-warning/15", "text-warning"],
  danger: ["bg-danger/15", "text-danger"],
  dark: ["border border-white/25 bg-black/65", "text-white"],
};
/** a default class, unless the caller already set that property */
const unless = (classes: string, prefix: string, fallback: string) => (new RegExp(`(^|\\s)${prefix}`).test(classes) ? "" : fallback);
const ICON_COLOR = { neutral: "muted", brand: "accent", success: "success", warning: "warning", danger: "danger", dark: "#fff" } as const;
export function Badge({ tone = "neutral", className = "", textClassName = "", icon, children }: { tone?: BadgeTone; className?: string; textClassName?: string; icon?: IconName; children: ReactNode }) {
  const [box, words] = TONE[tone];
  return (
    <View className={`flex-row items-center justify-center gap-1 overflow-hidden rounded-full ${unless(className, "h-", "h-[22px]")} ${unless(className, "px-", "px-2.5")} ${unless(className, "(self-|absolute)", "self-start")} ${box} ${className}`}>
      {icon && <Icon name={icon} size={11} stroke={2.4} color={ICON_COLOR[tone]} />}
      <Text numberOfLines={1} className={`font-bold ${unless(textClassName, "text-\\[", "text-[11px]")} ${words} ${textClassName}`}>{children}</Text>
    </View>
  );
}
