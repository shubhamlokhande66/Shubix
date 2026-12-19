import type { ReactNode } from "react";
import { View } from "react-native";
import { useText } from "@mobile/hooks";
import { AuthShell } from "@shubix/ui/pages";
import { Logo } from "../atoms/Logo";
import { KeyboardScroll } from "../molecules/KeyboardScroll";

/** The sign-in pages' frame: Shared/ui pages/authSteps.tsx AuthShell, the website's (back to sign in, the logo on its
 * dark tile, the card with the page's title), in a scroll that keeps the fields above the keyboard. */
export function AuthFrame({ title, children }: { title: string; children: ReactNode }) {
  const text = useText();
  return (
    <KeyboardScroll className="flex-1 bg-background">
      <AuthShell say={text} title={title} logo={<View className="rounded-2xl bg-[#10100f] px-4 py-3"><Logo height={56} /></View>}>{children}</AuthShell>
    </KeyboardScroll>
  );
}
