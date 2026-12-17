"use client";

import type { UiButtonProps, UiColor, UiIconProps, UiKit } from "@shubix/ui";
import { Button } from "@/components/atoms/Button";
import { Icon } from "@/components/atoms/Icon";
import { cn } from "@/lib/cn";

/** The website's side of a shared screen (Shared/ui, drawn with react-native-web): its live CSS variables (so light,
 * dark and every page's look follow by themselves), its faces and its own Button and Icon (a <button> inside a
 * react-native-web View is plain HTML). */
const VAR: Record<UiColor, string> = {
  surface: "var(--surface)", border: "var(--border)", foreground: "var(--foreground)", muted: "var(--muted)", accent: "var(--accent)",
  danger: "var(--danger)", overlay: "var(--overlay)",
  // react-native-web takes a colour it cannot read only as var(…): the fallback of a variable that is never set
  popupLine: "var(--ui-popup-line, color-mix(in srgb, var(--accent) 24%, var(--line1)))",
};
const color = (n: UiColor, a?: number) => (a === undefined ? VAR[n] : `var(--ui-${n}-${Math.round(a * 100)}, color-mix(in srgb, ${VAR[n]} ${Math.round(a * 100)}%, transparent))`);

function KitButton({ title, onPress, variant, grow, full, autoFocus }: UiButtonProps) {
  const destroy = variant === "destroy";
  return (
    <Button autoFocus={autoFocus} full={full} variant={destroy ? "danger" : variant} onClick={onPress}
      className={cn(grow && "flex-1", destroy && "bg-danger text-white hover:bg-danger")}>{title}</Button>
  );
}
function KitIcon({ name, size, color: c }: UiIconProps) {
  return <Icon name={name} size={size} color={VAR[c]} />;
}

export const webKit: UiKit = {
  color,
  fonts: { body: "var(--font-body), system-ui, sans-serif", display: "var(--font-display), system-ui, sans-serif" },
  Button: KitButton, Icon: KitIcon, useBottomInset: () => 0, web: true,
};
