import { useMemo, type ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { UiButtonProps, UiColor, UiIconProps, UiKit } from "@shubix/ui";
import type { IconName } from "@mobile/ui-core";
import { Button } from "./atoms/Button";
import { Icon } from "./atoms/Icon";
import { mix } from "./colors";
import { ThemeLayer, useColors } from "./theme";

/** The Android app's side of a shared screen (Shared/ui): the website's colours for the look in use (Shared/ui-core
 * tokens, the same values as the website's CSS variables), its faces, and the app's own Button and Icon. */
const rgba = (hex: string, a: number) => /^#[0-9a-f]{6}$/i.test(hex) ? `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(", ")}, ${a})` : hex;

function KitButton({ title, onPress, variant, grow, full }: UiButtonProps) {
  return <Button title={title} onPress={onPress} variant={variant} full={full} className={grow ? "flex-1" : ""} />;
}
function KitIcon({ name, size, color }: UiIconProps) {
  return <Icon name={name as IconName} size={size} color={color === "popupLine" || color === "overlay" ? "border" : color} />;
}
function Layer({ children }: { children: ReactNode }) { return <ThemeLayer>{children}</ThemeLayer>; }
const bottomInset = () => useSafeAreaInsets().bottom;

export function useAppKit(): UiKit {
  const look = useColors() as unknown as Record<string, string>;
  return useMemo(() => {
    // the website's popup line: color-mix(accent 24%, --line1), where --line1 is the words' colour at 9% over the card
    const line1 = mix(look.foreground, look.surface, 0.09);
    const named: Record<UiColor, string> = { surface: look.surface, border: look.border, foreground: look.foreground, muted: look.muted, accent: look.accent,
      danger: look.danger, overlay: look.overlay, popupLine: mix(look.accent, line1, 0.24) };
    return { color: (n, a) => (a === undefined ? named[n] : rgba(named[n], a)), fonts: { body: "Manrope", display: "Bricolage" },
      Button: KitButton, Icon: KitIcon, useBottomInset: bottomInset, Layer, web: false };
  }, [look]);
}
