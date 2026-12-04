import "../global.css";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { ApiProvider } from "@mobile/hooks";
import { ThemeProvider, themes } from "@mobile/ui-mobile";
import { api } from "../lib/session";
import { useThemePref } from "../lib/theme";
import { AppFrame } from "../components/templates/AppFrame";
import { GalleryHost } from "../components/organisms/Gallery";
import { reportErrors } from "../lib/errors";
import { loadLang } from "../lib/lang";
import * as Font from "expo-font";

reportErrors();
void loadLang(); // the language chosen on this phone (EN / हिन्दी / मराठी)
// the headings' face (the 2026 design), loaded without holding the first screen: headings show in the phone's font until it is in
void Font.loadAsync({ Bricolage: require("../assets/fonts/BricolageGrotesque-ExtraBold.ttf") }).catch(() => undefined);

export default function RootLayout() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 45_000, retry: 1 } } }));
  const look = useThemePref();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><ApiProvider api={api}><QueryClientProvider client={client}><ThemeProvider {...look}>
      <StatusBar style={look.theme === "dark" ? "light" : "dark"} />
      <AppFrame><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: themes[look.theme].background }, animation: "fade" }} /></AppFrame>
      <GalleryHost />
    </ThemeProvider></QueryClientProvider></ApiProvider></SafeAreaProvider></GestureHandlerRootView>
  );
}
