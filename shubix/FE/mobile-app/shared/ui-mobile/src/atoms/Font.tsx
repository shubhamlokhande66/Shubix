import { forwardRef, type ComponentRef } from "react";
import { Text as RNText, TextInput as RNTextInput, type TextInputProps, type TextProps } from "react-native";

/* The website's faces (FE/web-app/app/layout.tsx): Manrope for every word, Bricolage Grotesque for headings (font-display).
 * Both are registered as families with their weights in app.json (expo-font: assets/fonts, made from the website's own
 * woff2 files), so `font-bold` / fontWeight picks the right file as on the website. Every screen uses this Text and
 * TextInput in place of react-native's, which would show the phone's own font. */
const OWN = /(^|\s)font-(display|mono)\b/;
const BODY = { fontFamily: "Manrope" } as const;

export const Text = forwardRef<ComponentRef<typeof RNText>, TextProps & { className?: string }>(function Text({ style, ...p }, ref) {
  return <RNText ref={ref} {...p} style={OWN.test(p.className ?? "") ? style : [BODY, style]} />;
});
export const TextInput = forwardRef<ComponentRef<typeof RNTextInput>, TextInputProps & { className?: string }>(function TextInput({ style, ...p }, ref) {
  return <RNTextInput ref={ref} {...p} style={[BODY, style]} />;
});
