import { Modal, Pressable } from "react-native";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useText } from "@mobile/hooks";
import { ThemeLayer } from "@mobile/ui-mobile";
import { CreateChoices } from "@shubix/ui/popups";

/** The + sheet (the website's components/molecules/CreateSheet.tsx, board Phone-1, 2026-12-13): "How do you want to
 * make it?" Shubix auto edit (the Beat Reel flow, gold, recommended) or Manual edit (the clips whole on the timeline,
 * /create/manual). What is in it is shared with the website: Shared/ui/src/popups/create.tsx. */
export function CreateSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const text = useText(), insets = useSafeAreaInsets();
  const go = (href: string) => { onClose(); router.push(href as never); };
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <ThemeLayer>
        <Pressable onPress={onClose} className="flex-1 justify-end bg-black/55" accessibilityLabel={text("common.close")}>
          <Pressable onPress={() => {}} className="gap-3 rounded-t-[26px] border border-border bg-surface px-5 pt-3" style={{ paddingBottom: Math.max(20, insets.bottom + 12) }}>
            <CreateChoices say={text} close={onClose} go={go} />
          </Pressable>
        </Pressable>
      </ThemeLayer>
    </Modal>
  );
}
