import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { Modal, Pressable, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { useStudioText } from "@mobile/hooks";
import { Gold } from "@mobile/ui-mobile";

/** The editor, the first time (board BS-Phone 5, as the website's FirstTips): three tips over the editor, once on this
 * phone; Got it closes them for good */
const KEY = "shubix.editorTips";
const TIPS: [string, string, object][] = [
  ["Pinch the timeline", "to zoom in for small cuts", { left: 12, top: "34%" }],
  ["Tap a shot to edit it", "Tap it again for Replace, Copy, Delete", { right: 12, top: "50%" }],
  ["Tap + to add more", "Clips, photos, text, music or sounds", { left: 12, bottom: 110 }],
];

export function FirstTips() {
  const words = useStudioText();
  const [show, setShow] = useState(false);
  useEffect(() => { void AsyncStorage.getItem(KEY).then((v) => { if (!v) setShow(true); }).catch(() => undefined); }, []);
  if (!show) return null;
  const done = () => { void AsyncStorage.setItem(KEY, "1").catch(() => undefined); setShow(false); };
  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={done}>
      <View className="flex-1 bg-black/55">
        {TIPS.map(([b, small, at], i) => (
          <View key={b} style={[{ position: "absolute", maxWidth: 260 }, at]} className="flex-row items-start gap-2.5 rounded-[14px] border border-accent/40 bg-surface p-3">
            <View className="h-6 w-6 items-center justify-center overflow-hidden rounded-full"><Gold /><Text className="text-[12px] font-black text-[#1a1405]">{i + 1}</Text></View>
            <View className="shrink"><Text className="text-[13.5px] font-bold text-foreground">{words(b)}</Text><Text className="text-[12px] text-muted">{words(small)}</Text></View>
          </View>
        ))}
        <Pressable onPress={done} accessibilityRole="button" className="absolute bottom-8 left-6 right-6 h-12 items-center justify-center overflow-hidden rounded-[14px]"><Gold /><Text className="text-[15px] font-extrabold text-[#1a1405]">{words("Got it")}</Text></Pressable>
      </View>
    </Modal>
  );
}
