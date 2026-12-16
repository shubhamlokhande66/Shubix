import AsyncStorage from "@react-native-async-storage/async-storage";
import { useEffect, useState } from "react";
import { Linking, Modal, Pressable, View } from "react-native";
import { Text, TextInput, useKeyboardHeight } from "@mobile/ui-mobile";
import { useStudioText } from "@mobile/hooks";
import { Gold, useColors } from "@mobile/ui-mobile";
import { mobileApi } from "../../lib/api";
import { errorMessage } from "@mobile/api-client";

/** How was your Reel? (board BS-Phone 9, as the website's ReviewPrompt): a moment after the export, stars, what they
 * liked (Home may show it with their first name), what to make better (the team only); Not now or Send review. After
 * 4 or 5 stars, Thank you offers Google Play. A Reel whose review was sent is not asked again. */
const KEY = (id: string) => `review-sent:${id}`;
const LABEL = ["", "Bad", "Not great", "Okay", "Good", "Loved it"];
const PLAY = "market://details?id=in.shubix.reelmaker", PLAY_WEB = "https://play.google.com/store/apps/details?id=in.shubix.reelmaker";

export function ReviewPrompt({ reelId }: { reelId: string | null }) {
  const words = useStudioText(), look = useColors(), kb = useKeyboardHeight();
  const [open, setOpen] = useState(false), [rating, setRating] = useState(0), [liked, setLiked] = useState(""), [better, setBetter] = useState("");
  const [busy, setBusy] = useState(false), [thanks, setThanks] = useState(false), [error, setError] = useState("");
  useEffect(() => {
    if (!reelId) return;
    let live = true;
    const t = setTimeout(() => { void AsyncStorage.getItem(KEY(reelId)).then((v) => { if (live && v !== "1") { setRating(0); setLiked(""); setBetter(""); setThanks(false); setError(""); setOpen(true); } }).catch(() => undefined); }, 2500);
    return () => { live = false; clearTimeout(t); };
  }, [reelId]);
  if (!reelId) return null;
  const send = async () => {
    if (!rating) { setError(words("Tap the stars first.")); return; }
    setBusy(true); setError("");
    try { await mobileApi.sendReview({ reelId, rating, comment: liked.trim(), improvement: better.trim() }); await AsyncStorage.setItem(KEY(reelId), "1").catch(() => undefined); setThanks(true); }
    catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  };
  const field = "min-h-[64px] rounded-[14px] border border-foreground/10 bg-surface-2 px-3.5 py-2.5 text-[14px] text-foreground";
  return (
    <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)} statusBarTranslucent>
      <View className="flex-1 justify-end bg-black/60">
        <View className="gap-3 rounded-t-[26px] border-t border-accent/30 bg-surface px-5 pb-8 pt-3" style={{ marginBottom: kb }}>
          <View className="mb-1 h-1 w-10 self-center rounded-full bg-foreground/20" />
          {thanks ? (
            <>
              <Text className="text-[20px] font-extrabold text-foreground">{words("Thank you!")}</Text>
              <Text className="text-[13.5px] text-muted">{words("Your review helps us make Shubix better.")}</Text>
              {rating >= 4 && (
                <View className="gap-2 rounded-2xl border border-accent/30 bg-accent/[0.08] p-3.5">
                  <Text className="text-[14px] font-bold text-foreground">{words("Loving Shubix? Rate it on Google Play")}</Text>
                  <Pressable onPress={() => { void Linking.openURL(PLAY).catch(() => Linking.openURL(PLAY_WEB)); setOpen(false); }} accessibilityRole="button" className="h-11 items-center justify-center overflow-hidden rounded-[13px]"><Gold /><Text className="text-[14px] font-extrabold text-[#1a1405]">{words("Rate on Google Play")}</Text></Pressable>
                </View>
              )}
              <Pressable onPress={() => setOpen(false)} accessibilityRole="button" className="h-11 items-center justify-center rounded-[13px] bg-foreground/[0.08]"><Text className="text-[14px] font-bold text-foreground">{words("Close")}</Text></Pressable>
            </>
          ) : (
            <>
              <Text className="text-[20px] font-extrabold text-foreground">{words("How was your Reel?")}</Text>
              <Text className="text-[13.5px] text-muted">{words("Rate this Reel and tell us what you think.")}</Text>
              <View className="flex-row items-center gap-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Pressable key={n} onPress={() => { setRating(n); setError(""); }} accessibilityRole="button" accessibilityLabel={`${n} / 5`} hitSlop={4}>
                    <Text style={{ fontSize: 32, color: n <= rating ? look.accent : look.border }}>★</Text>
                  </Pressable>
                ))}
                {rating > 0 && <Text className="ml-1 text-[13px] font-bold text-accent">{words(LABEL[rating])}</Text>}
              </View>
              <Text className="text-[13px] font-bold text-foreground">{words("What did you like?")}</Text>
              <TextInput value={liked} onChangeText={setLiked} multiline maxLength={500} placeholder={words("What did you like about Shubix?")} placeholderTextColor={look.muted} className={field} />
              <Text className="-mt-1.5 text-[11.5px] text-muted">{words("We may show it on our Home page with your first name.")}</Text>
              <Text className="text-[13px] font-bold text-foreground">{words("What should we make better?")}</Text>
              <TextInput value={better} onChangeText={setBetter} multiline maxLength={1000} placeholder={words("Anything that was slow, missing or confusing")} placeholderTextColor={look.muted} className={field} />
              <Text className="-mt-1.5 text-[11.5px] text-muted">{words("Only our team reads this.")}</Text>
              {!!error && <Text className="text-[12.5px] font-semibold text-danger">{error}</Text>}
              <View className="flex-row gap-2.5">
                <Pressable onPress={() => setOpen(false)} accessibilityRole="button" className="h-12 flex-1 items-center justify-center rounded-[13px] bg-foreground/[0.08]"><Text className="text-[14px] font-bold text-foreground">{words("Not now")}</Text></Pressable>
                <Pressable onPress={() => void send()} disabled={busy} accessibilityRole="button" className={`h-12 flex-1 items-center justify-center overflow-hidden rounded-[13px] ${busy ? "opacity-60" : ""}`}><Gold /><Text className="text-[14px] font-extrabold text-[#1a1405]">{words("Send review")}</Text></Pressable>
              </View>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}
