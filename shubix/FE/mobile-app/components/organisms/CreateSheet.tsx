import { Modal, Pressable, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useText } from "@mobile/hooks";
import { Icon, ThemeLayer } from "@mobile/ui-mobile";

/** The + sheet (the website's components/molecules/CreateSheet.tsx, board Phone-1, 2026-12-13): "How do you want to
 * make it?" Shubix auto edit (the Beat Reel flow, gold, recommended) or Manual edit (the clips whole on the timeline,
 * /create/manual). */
export function CreateSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const text = useText(), insets = useSafeAreaInsets();
  const go = (href: string) => { onClose(); router.push(href as never); };
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <ThemeLayer>
        <Pressable onPress={onClose} className="flex-1 justify-end bg-black/55" accessibilityLabel={text("common.close")}>
          <Pressable onPress={() => {}} className="gap-3 rounded-t-[26px] border border-border bg-surface px-5 pt-3" style={{ paddingBottom: Math.max(20, insets.bottom + 12) }}>
            <View className="h-1 w-10 self-center rounded-full bg-border" />
            <View className="flex-row items-center gap-3">
              <Text accessibilityRole="header" className="flex-1 font-display text-[20px] font-extrabold text-foreground">{text("create.title")}</Text>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={text("common.close")} className="h-10 w-10 items-center justify-center rounded-full">
                <Icon name="close" size={18} color="muted" />
              </Pressable>
            </View>
            <Pressable onPress={() => go("/create/music")} accessibilityRole="button" accessibilityLabel={text("create.auto")}
              className="gap-2 rounded-[18px] border border-accent/70 bg-accent/15 p-4">
              <View className="self-start rounded-[7px] bg-accent px-2 py-0.5"><Text className="text-[10.5px] font-extrabold text-on-accent">{text("create.rec")}</Text></View>
              <View className="flex-row items-center gap-2.5">
                <View className="h-10 w-10 items-center justify-center rounded-xl bg-accent"><Icon name="sparkle" size={18} color="onAccent" /></View>
                <Text className="flex-1 font-display text-[18px] font-extrabold text-foreground">{text("create.auto")}</Text>
              </View>
              <Text className="text-[12.5px] leading-[17px] text-muted">{text("create.autoText")}</Text>
            </Pressable>
            <Pressable onPress={() => go("/create/manual")} accessibilityRole="button" accessibilityLabel={text("create.manual")}
              className="flex-row items-center gap-3 rounded-[18px] border border-border bg-raised p-3.5">
              <View className="h-10 w-10 items-center justify-center rounded-xl bg-foreground/10"><Icon name="pen" size={18} color="foreground" /></View>
              <View className="flex-1 gap-0.5">
                <Text className="font-display text-[15px] font-extrabold text-foreground">{text("create.manual")}</Text>
                <Text className="text-[12.5px] leading-[17px] text-muted">{text("create.manualText")}</Text>
              </View>
              <Text className="text-[18px] text-muted">›</Text>
            </Pressable>
            <Text className="text-center text-[11.5px] text-muted">{text("create.note")}</Text>
          </Pressable>
        </Pressable>
      </ThemeLayer>
    </Modal>
  );
}
