import { useEffect, useRef, useState, type ComponentRef } from "react";
import { HelpFab } from "./home/Motion";
import { useKeyboardHeight } from "@mobile/ui-mobile";
import { KeyboardAvoidingView, Modal, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "@mobile/ui-mobile";
import { router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useText } from "@mobile/hooks";
import { Gold, Icon, ThemeLayer, useColors } from "@mobile/ui-mobile";
import { HELP_MAX, HelpHead, HelpTalk, helpHidden, useHelpChat, type HelpApi, type HelpMsg } from "@shubix/ui/popups";
import { errorMessage } from "@mobile/api-client";
import { mobileApi } from "../../lib/api";

let kept: HelpMsg[] = []; // the conversation while the app is open (the website keeps it for the tab)
const helpApi: HelpApi = { ask: (m, page) => mobileApi.help(m, page), why: errorMessage, keep: (m) => { kept = m; } };

/** The Help chat (the website's components/organisms/HelpChat.tsx; Admin → Support turns it on): a round button above
 * the bottom bar on every page (not in the studio), a chat that answers questions about Shubix, and the way to the team
 * when a person is needed. The talk itself is shared with the website: Shared/ui/src/popups/help.tsx; here its window, its
 * list and its typing box (the phone's keyboard). */
export function HelpChat({ pathname, bottom }: { pathname: string; bottom: number }) {
  const text = useText(), look = useColors(), insets = useSafeAreaInsets(), kb = useKeyboardHeight();
  const on = useQuery({ queryKey: ["help-on"], queryFn: mobileApi.helpOn, staleTime: 600_000, retry: false }).data?.on;
  const [open, setOpen] = useState(false), chat = useHelpChat(helpApi, pathname, kept), { msgs, busy, question, setQuestion } = chat;
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => { setTimeout(() => list.current?.scrollToEnd({ animated: true }), 60); }, [msgs, busy, open]);
  if (!on || helpHidden(pathname)) return null;
  const contact = (message: string) => { setOpen(false); router.push({ pathname: "/contact", params: { topic: "other", message } }); };
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" accessibilityLabel={text("help.open")} className="absolute right-4 z-30 active:scale-95" style={{ bottom: bottom + insets.bottom }}>
        <HelpFab key={pathname} />
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)} statusBarTranslucent>
        <ThemeLayer className="justify-end bg-black/40">
          <Pressable className="flex-1" onPress={() => setOpen(false)} accessibilityLabel={text("help.close")} />
          <KeyboardAvoidingView behavior={undefined}>
            <View className="mx-3 max-h-[620px] overflow-hidden rounded-3xl border border-border bg-background" style={{ marginBottom: 12 + (kb || insets.bottom) }}>
              <HelpHead say={text} chat={chat} onClose={() => setOpen(false)}
                back={<LinearGradient colors={["#33285c", "#15121f", "#4a1f3c"]} locations={[0, 0.55, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0.4 }} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }} />} />
              <ScrollView ref={list} className="min-h-[220px] bg-surface-2/40" contentContainerClassName="gap-2.5 px-3.5 py-4" keyboardShouldPersistTaps="handled">
                <HelpTalk say={text} chat={chat} contact={contact} />
              </ScrollView>
              <View className="flex-row items-end gap-2 border-t border-border bg-background p-2.5">
                <TextInput value={question} onChangeText={setQuestion} multiline maxLength={HELP_MAX} placeholder={text("help.placeholder")} placeholderTextColor={look.muted}
                  className="max-h-28 min-h-[42px] flex-1 rounded-2xl border border-border bg-surface px-3.5 py-2.5 text-[14px] text-foreground" />
                <Pressable onPress={() => void chat.ask(question)} disabled={!chat.canSend} accessibilityLabel={text("help.send")} className={`h-[42px] w-[42px] items-center justify-center overflow-hidden rounded-full ${chat.canSend ? "" : "opacity-40"}`}>
                  <Gold /><Icon name="send" size={18} color="onAccent" />
                </Pressable>
              </View>
              <Text className="bg-background px-4 pb-2.5 text-center text-[10.5px] text-muted">{text("help.footer")}</Text>
            </View>
          </KeyboardAvoidingView>
        </ThemeLayer>
      </Modal>
    </>
  );
}
