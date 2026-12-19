import "../global.css";
import "../lib/webFonts";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState } from "react";
import { ApiProvider } from "@mobile/hooks";
import { PageFoot, ThemeProvider, themes } from "@mobile/ui-mobile";
import { View } from "react-native";
import { HomeFooter } from "@shubix/ui/home";
import { AppHome } from "../lib/homeKit";
import { ScreenKitProvider } from "@shubix/ui/screenKit";
import { appScreenKit } from "../lib/screenKit";
import { api } from "../lib/session";
import { useThemePref } from "../lib/theme";
import { AppFrame } from "../components/templates/AppFrame";
import { GalleryHost } from "../components/organisms/Gallery";
import { Welcome } from "../components/organisms/Welcome";
import { reportErrors } from "../lib/errors";
import { loadLang } from "../lib/lang";
import "../lib/introSeen";   // (read at start: a Create page opens on its right step at once)

reportErrors();
void loadLang(); // the language chosen on this phone (EN / हिन्दी / मराठी)

/** the footer under every page, as the website's (AppShell .shell-foot); Home has its own */
function SiteFooter() { return <View className="-mx-4"><AppHome><HomeFooter /></AppHome></View>; }
const FOOT = <SiteFooter />;

export default function RootLayout() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 45_000, retry: 1 } } }));
  const look = useThemePref();
  return (
    <GestureHandlerRootView style={{ flex: 1 }}><SafeAreaProvider><ApiProvider api={api}><QueryClientProvider client={client}><ThemeProvider {...look}><ScreenKitProvider kit={appScreenKit}>
      <StatusBar style={look.theme === "dark" ? "light" : "dark"} />
      <PageFoot.Provider value={FOOT}><AppFrame><Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: themes[look.theme].background }, animation: "none", freezeOnBlur: true }} /></AppFrame></PageFoot.Provider>
      <GalleryHost />
      <Welcome />
    </ScreenKitProvider></ThemeProvider></QueryClientProvider></ApiProvider></SafeAreaProvider></GestureHandlerRootView>
  );
}
