import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useRef, useState } from "react";
import { Linking, Modal, ScrollView, View } from "react-native";
import { Button, Text, useKeyboardHeight } from "@mobile/ui-mobile";
import { useStudioText } from "@mobile/hooks";
import { useColors } from "@mobile/ui-mobile";
import { ReviewBody, reviewKey as KEY, useReview } from "@shubix/ui/popups";
import { mobileApi } from "../../lib/api";
import { errorMessage } from "@mobile/api-client";

/** How was your Reel? (board BS-Phone 9, as the website's ReviewPrompt): a moment after the export, stars, what they
 * liked (Home may show it with their first name), what to make better (the team only); Not now or Send review. After
 * 4 or 5 stars, Thank you offers Google Play. A Reel whose review was sent is not asked again. What is in it is shared
 * with the website: Shared/ui/src/popups/review.tsx. */
const reviewApi = { send: mobileApi.sendReview, sent: (id: string) => AsyncStorage.setItem(KEY(id), "1").catch(() => undefined), why: errorMessage };
const PLAY = "market://details?id=in.shubix.reelmaker", PLAY_WEB = "https://play.google.com/store/apps/details?id=in.shubix.reelmaker";

export function ReviewPrompt({ reelId }: { reelId: string | null }) {
  const words = useStudioText(), look = useColors(), kb = useKeyboardHeight();
  const [open, setOpen] = useState(false), review = useReview(reviewApi, words), fresh = useRef(review.reset);
  useEffect(() => { fresh.current = review.reset; });
  useEffect(() => {
    if (!reelId) return;
    let live = true;
    const t = setTimeout(() => { void AsyncStorage.getItem(KEY(reelId)).then((v) => { if (live && v !== "1") { fresh.current(); setOpen(true); } }).catch(() => undefined); }, 2500);
    return () => { live = false; clearTimeout(t); };
  }, [reelId]);
  if (!reelId) return null;
  const close = () => setOpen(false);
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)} statusBarTranslucent>
      <View className="flex-1 justify-end bg-black/60">
        <View className="max-h-[88%] rounded-t-[26px] border-t border-accent/30 bg-surface pt-3" style={{ marginBottom: kb }}>
          <View className="mb-1 h-1 w-10 self-center rounded-full bg-foreground/20" />
          <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
            <ReviewBody say={words} review={review} send={() => void review.send(reelId)} close={close} star={(on, size) => <Text style={{ fontSize: size, lineHeight: size * 1.25, color: on ? look.accent : look.border }}>★</Text>}
              thanks={<View className="mt-2 w-full gap-2">
                {review.rating >= 4 && <Text className="text-center text-[14px] font-bold text-foreground">{words("Loving Shubix? Rate it on Google Play")}</Text>}
                {review.rating >= 4 && <Button full title={words("Rate on Google Play")} onPress={() => { void Linking.openURL(PLAY).catch(() => Linking.openURL(PLAY_WEB)); close(); }} />}
                <Button full variant="secondary" title={words("Close")} onPress={close} />
              </View>} />
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
