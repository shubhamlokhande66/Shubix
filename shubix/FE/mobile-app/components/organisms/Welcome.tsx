import { useEffect, useState } from "react";
import { Modal, Platform, Pressable, View } from "react-native";
import * as MediaLibrary from "expo-media-library/legacy";
import * as SecureStore from "expo-secure-store";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useStudioText } from "@mobile/hooks";
import { Button, Icon, Text } from "@mobile/ui-mobile";
import { askNotifyNow } from "../../lib/notify";

const DONE = "shubix.welcome.done";

/** The first time the app opens (once per install): what Shubix needs and why, before Android's own questions: the
 * gallery (photos and videos, to pick the clips) and notifications (a Reel ready). "Allow" asks both now; "Not now"
 * goes on without them, and the gallery asks again when clips are chosen (Gallery.tsx: its reason, then Android's
 * question, or the phone's Settings once Android stops asking). Never more than these two: the app uses no location,
 * microphone or camera (app.json blockedPermissions), and the app is never locked behind a permission (Google Play). */
export function Welcome() {
  const words = useStudioText(), inset = useSafeAreaInsets();
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => {
    if (Platform.OS === "web") return;
    void SecureStore.getItemAsync(DONE).then((v) => { if (!v) setOpen(true); }).catch(() => {});
  }, []);
  const finish = () => { setOpen(false); void SecureStore.setItemAsync(DONE, "1").catch(() => {}); };
  const allow = async () => {
    setBusy(true);
    try {
      await MediaLibrary.requestPermissionsAsync(false, ["photo", "video"]).catch(() => null);
      await askNotifyNow();
    } finally { setBusy(false); finish(); }
  };
  if (!open) return null;
  const rows: [Parameters<typeof Icon>[0]["name"], string, string][] = [
    ["image", "Photos and videos", "To pick the clips for your Reel. They stay on your phone."],
    ["bell", "Notifications", "To tell you when your Reel is ready."],
  ];
  return (
    <Modal visible animationType="fade" statusBarTranslucent onRequestClose={finish}>
      <View className="flex-1 justify-between bg-background px-6" style={{ paddingTop: inset.top + 48, paddingBottom: inset.bottom + 24 }}>
        <View className="gap-6">
          <View className="gap-2">
            <Text className="font-display text-[28px] font-bold leading-[34px] text-foreground">{words("Welcome to Shubix")}</Text>
            <Text className="text-[15px] leading-[22px] text-muted">{words("To make your Reel, Shubix asks for two things:")}</Text>
          </View>
          {rows.map(([icon, title, why]) => (
            <View key={title} className="flex-row items-start gap-3.5 rounded-2xl border border-border bg-surface p-4">
              <View className="h-10 w-10 items-center justify-center rounded-xl bg-accent/15"><Icon name={icon} size={20} color="accent" /></View>
              <View className="flex-1 gap-0.5">
                <Text className="text-[15px] font-semibold text-foreground">{words(title)}</Text>
                <Text className="text-[13.5px] leading-5 text-muted">{words(why)}</Text>
              </View>
            </View>
          ))}
          <Text className="text-[12.5px] leading-[18px] text-muted">{words("You can change this any time in your phone's Settings.")}</Text>
        </View>
        <View className="gap-3">
          <Button title={words("Allow")} onPress={() => void allow()} loading={busy} full />
          <Pressable onPress={finish} disabled={busy} hitSlop={8} accessibilityRole="button" className="items-center py-2">
            <Text className="text-[14px] font-semibold text-muted">{words("Not now")}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}
