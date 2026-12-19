import { createContext, useContext, type ComponentType, type ReactNode } from "react";

/** What a shared screen takes from the platform it is drawn on: the website (react-native-web, FE/web-app/lib/uiKit.tsx)
 * or the Android app (FE/mobile-app/shared/ui-mobile/src/kit.tsx). The layout, words and rules are written once here;
 * the atoms (Button, Icon) stay each platform's own, already the same look, so a shared screen sits among the rest.
 * Colours are always the website's (Shared/ui-core tokens): the website gives its live CSS variables, the app the same
 * values for its look (light / dark). */
export type UiColor = "surface" | "border" | "foreground" | "muted" | "accent" | "danger" | "overlay" | "popupLine";
export type UiButtonVariant = "primary" | "secondary" | "destroy";
export interface UiButtonProps { title: string; onPress: () => void; variant: UiButtonVariant; grow?: boolean; full?: boolean; autoFocus?: boolean }
export interface UiIconProps { name: string; size: number; color: UiColor }
export interface UiKit {
  /** a colour of the look; `alpha` (0-1): see-through, as the website's bg-danger/15 */
  color: (name: UiColor, alpha?: number) => string;
  /** the website's faces: Manrope for words, Bricolage Grotesque for headings */
  fonts: { body: string; display: string };
  Button: ComponentType<UiButtonProps>;
  Icon: ComponentType<UiIconProps>;
  /** the space the phone's own bar takes at the bottom (0 on the website: CSS env() there) */
  useBottomInset: () => number;
  /** puts the look on a window drawn over the page (the app's Modal is outside its root view) */
  Layer?: ComponentType<{ children: ReactNode }>;
  web: boolean;
}

const Kit = createContext<UiKit | null>(null);
export function UiKitProvider({ kit, children }: { kit: UiKit; children: ReactNode }) {
  return <Kit.Provider value={kit}>{children}</Kit.Provider>;
}
export function useKit(): UiKit {
  const k = useContext(Kit);
  if (!k) throw new Error("A shared screen is drawn outside <UiKitProvider>.");
  return k;
}
