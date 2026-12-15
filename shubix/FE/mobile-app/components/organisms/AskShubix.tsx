import { CHAT_SUGGESTIONS } from "@mobile/core/lib/beat-sync";
import { LinearGradient } from "expo-linear-gradient";
import { useEffect, useState, type ReactNode } from "react";
import { Image, PermissionsAndroid, Platform, Pressable, ScrollView, View } from "react-native";
import { Text, TextInput } from "@mobile/ui-mobile";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { safeMessage } from "@mobile/utils";
import { ShubixVideo } from "../../modules/shubix-video";
import { useThumb } from "../../lib/thumbs";
import { router } from "expo-router";
import { useStudioText } from "@mobile/hooks";
import { Bubble, ChatChip, Gold, Icon, useColors, LoaderIcon } from "@mobile/ui-mobile";
import type { ChatLine } from "@mobile/validations";
import { choicesFor, commandsFor } from "@mobile/core/lib/chatCommands";

// when it was said or done: the time today, the date and time before today
const when = (at: number) => { const d = new Date(at); return (d.toDateString() === new Date().toDateString() ? "" : d.toLocaleDateString([], { day: "numeric", month: "short" }) + ", ") + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); };

// Ask Shubix by voice: the languages the phone hears (the chip beside the mic switches them; kept on this phone)
const VOICE_LANGS: [string, string][] = [["hi-IN", "हिं"], ["mr-IN", "मरा"], ["en-IN", "EN"]];
const VOICE_KEY = "shubix.voiceLang";

// the ideas under the box (the website's askchips): what is shown, and what it says
const IDEAS: [string, string][] = [["Fast & energetic", "Fast cuts on every beat, high energy"], ["Calm & cinematic", "Make it calm and cinematic, slower cuts"], ["Zoom on the drop", "Zoom in on the drop and add camera moves on the beats"], ["Slow-mo ending", "Slow motion on the best moment at the end"]];

/** Ask Shubix AI (the website's studio askbar): a card that opens to a box where you say how you want your Reel, the
 * ideas to tap, and the conversation with Shubix AI's history, each with its time. `onAsk` does what was asked and returns
 * the answer; `log` and `onLog` keep the conversation with the Reel (without them it lives only on this screen). */
export type ShotPic = { uri: string; kind: "video" | "image"; at: number };
function ShotThumb({ pic }: { pic: ShotPic }) {
  const t = useThumb(pic.uri, pic.kind, pic.at);
  return <View className="h-11 w-8 overflow-hidden rounded-md bg-black/70">{t ? <Image source={{ uri: t }} style={{ width: "100%", height: "100%" }} resizeMode="cover" /> : null}</View>;
}
export function AskShubix({ onAsk, plan, planned, log: kept, onLog, status, review, onKeep, onUndo, versions, onVersion, shotPics, sheet, hi, place, credits, onClose }: { place?: "song" | "clips" | "editor"; credits?: number | null; onClose?: () => void; onAsk: (text: string) => string | Promise<string>; plan?: { story: string; lines: string[] } | null; planned?: boolean; log?: ChatLine[]; onLog?: (add: (l: ChatLine[]) => ChatLine[]) => void;
  /** what Shubix is doing now (a change in the editor: no full-screen popup), `review`: the change just made, with Keep and Undo */
  status?: string; review?: boolean; onKeep?: () => void; onUndo?: () => void;
  /** the Reel before each change (this visit): one tap goes back to it */
  versions?: { at: number; label: string }[]; onVersion?: (i: number) => void;
  /** each shot's picture (its clip at the moment the shot starts), beside its line in the shot list, when they match */
  shotPics?: ShotPic[];
  /** in the editor's sheet (board 36): open at once, "Chat with Shubix AI", the ideas over the box */
  sheet?: boolean;
  /** before the Reel is made: Shubix AI's hello at the top, and "Tell Shubix AI…" in the box */
  hi?: string }) {
  const words = useStudioText(), look = useColors();
  const [older, setOlder] = useState(false), [open, setOpen] = useState(!!sheet), [said, setSaid] = useState(""), [own, setOwn] = useState<ChatLine[]>([]), [busy, setBusy] = useState(false), [shots, setShots] = useState(false);
  const log = kept ?? own, setLog = onLog ?? setOwn;
  // Ask Shubix by voice (the 🎤): what is said becomes the message, as if typed; the phone hears it, no credits for that
  const [hearing, setHearing] = useState(false), [vlang, setVlang] = useState("hi-IN"), canHear = !!ShubixVideo?.listen;
  useEffect(() => { AsyncStorage.getItem(VOICE_KEY).then((v) => { if (v && VOICE_LANGS.some(([k]) => k === v)) setVlang(v); }).catch(() => {}); }, []);
  const nextLang = () => { const i = VOICE_LANGS.findIndex(([k]) => k === vlang), k = VOICE_LANGS[(i + 1) % VOICE_LANGS.length][0]; setVlang(k); AsyncStorage.setItem(VOICE_KEY, k).catch(() => {}); };
  const tell = (text: string) => setLog((l) => [...l, { at: Date.now(), me: false, text }]);
  async function hear() {
    if (busy) return;
    if (hearing) { void ShubixVideo?.stopListening?.(); return; }   // tapped again: done speaking
    if (!ShubixVideo?.listen) return;
    if (Platform.OS === "android") {
      const ok = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.RECORD_AUDIO).catch(() => null);
      if (ok !== PermissionsAndroid.RESULTS.GRANTED) { tell(words("Shubix needs the microphone to hear you. Allow it in the phone's settings.")); return; }
    }
    let text = "";
    setHearing(true);
    try { text = (await ShubixVideo.listen(vlang)).trim(); }
    catch (e) { tell(safeMessage(e instanceof Error ? e.message : "", words("Voice typing did not work. Please try again."))); return; }
    finally { setHearing(false); }
    if (text) await ask(text); else tell(words("I didn't hear anything. Tap the mic and speak."));
  }
  async function ask(text: string) {
    text = text.trim().slice(0, 300);
    if (!text || busy || /^\/\S*$/.test(text)) return;   // a command not chosen yet: its list is open
    setSaid(""); setLog((l) => [...l, { at: Date.now(), me: true, text }]); setBusy(true);
    try { const answer = await onAsk(text); setLog((l) => [...l, { at: Date.now(), me: false, text: answer }]); } finally { setBusy(false); }
  }
  return (
    <View className={sheet ? "flex-1" : "overflow-hidden rounded-[18px] border border-accent/25 bg-surface"}>
      {sheet ? <View className="flex-row items-center gap-2.5 pb-1">
        {/* the website's CHAT_HD: ✕ · "✦ Chat with Shubix AI" in the middle · the credits */}
        {onClose ? <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={words("Close")} className="h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-foreground/[0.08]"><Text className="text-[14px] text-foreground">✕</Text></Pressable> : <View className="w-[34px]" />}
        <Text className="flex-1 text-center font-display text-[17px] font-extrabold text-foreground">✦ {words("Chat with Shubix AI")}</Text>
        {credits != null ? <View className="rounded-[7px] bg-accent/[0.18] px-[7px] py-[3px]"><Text className="text-[10.5px] font-extrabold text-accent">{credits} {words(credits === 1 ? "credit" : "credits")}</Text></View> : <View className="w-[34px]" />}
      </View> : <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} className="flex-row items-center gap-3 p-3.5">
        <View className="h-10 w-10 items-center justify-center overflow-hidden rounded-full"><Gold /><Icon name="sparkle" size={18} color="#fff" /></View>
        <View className="min-w-0 flex-1">
          <Text className="text-[14.5px] font-bold text-foreground">{words("Ask Shubix")} <Text className="text-accent">AI</Text></Text>
          <Text numberOfLines={open ? undefined : 2} className="text-[12px] leading-[17px] text-muted">{words("Say how you want your Reel: the pace, the moments, zooms, transitions, slow-mo, text… Shubix edits it for you.")}</Text>
        </View>
        <View style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}><Icon name="down" size={20} color="muted" /></View>
      </Pressable>}
      {/* before the Reel is made (boards BS-Phone 1-2): Shubix AI says hello first */}
      {/* CHAT_HI: the gold ✦ and Shubix AI's first words in its bubble */}
      {sheet && hi && <View className="mt-1 max-w-[88%] flex-row items-end gap-2"><View className="h-[26px] w-[26px] items-center justify-center overflow-hidden rounded-[9px]"><Gold /><Text className="text-[13px] font-extrabold text-[#1a1405]">✦</Text></View><AiBubble>{words(hi)}</AiBubble></View>}
      {open && (
        <View className={sheet ? "flex-1 gap-2.5" : "gap-3 border-t border-border px-3.5 pb-3.5 pt-3"}>
          {plan ? (
            <View className="gap-1.5 rounded-2xl border border-accent/25 bg-surface-2 p-3">
              <Text className="text-[13px] font-bold text-foreground">{words("Shubix's plan for this Reel")}</Text>
              {!!plan.story && <Text className="text-[12.5px] leading-[18px] text-foreground">{plan.story}</Text>}
              <Pressable onPress={() => setShots(!shots)} accessibilityRole="button" accessibilityState={{ expanded: shots }}><Text className="text-[12px] font-semibold text-accent">{words(shots ? "Hide the shots" : "See every shot")} ({plan.lines.length})</Text></Pressable>
              {shots && plan.lines.map((line, i) => (
                <View key={i} className="flex-row items-start gap-2">
                  {shotPics?.[i] && <ShotThumb pic={shotPics[i]} />}
                  <Text className="flex-1 text-[11.5px] leading-[16px] text-muted">{i + 1}. {line}</Text>
                </View>
              ))}
            </View>
          ) : planned === false ? <Text className="text-[12px] leading-[17px] text-muted">{words("Shubix AI has not edited this Reel. This is the phone's own edit.")}</Text> : null}
          {log.map((m, i) => <View key={i} className={m.me ? "items-end" : "items-start"}>{sheet ? (m.me ? <MeBubble>{m.text}</MeBubble> : <AiBubble>{m.text}</AiBubble>) : <Bubble mine={m.me}>{m.text}</Bubble>}<Text className="mt-0.5 px-1 text-[10.5px] text-muted">{when(m.at)}</Text></View>)}
          {busy && <View className="flex-row items-center gap-2 px-1"><LoaderIcon size={20} /><Text className="flex-1 text-[12px] text-muted">{status || words("Shubix is changing your Reel…")}</Text></View>}
          {review && !busy && (
            <View className="flex-row gap-2 self-start">
              <Pressable onPress={onKeep} accessibilityRole="button" className="overflow-hidden rounded-full px-4 py-2"><Gold /><Text className="text-[12.5px] font-semibold text-on-accent">{words("Keep")}</Text></Pressable>
              <Pressable onPress={onUndo} accessibilityRole="button" className="rounded-full border border-border px-4 py-2"><Text className="text-[12.5px] font-semibold text-foreground">{words("Undo")}</Text></Pressable>
            </View>
          )}
          {!!versions?.length && (
            <View className="gap-1.5 rounded-2xl border border-border bg-surface-2 p-3">
              <Pressable onPress={() => setOlder(!older)} accessibilityRole="button" accessibilityState={{ expanded: older }}><Text className="text-[12px] font-semibold text-accent">{words(older ? "Hide earlier versions" : "Earlier versions")} ({versions.length})</Text></Pressable>
              {older && [...versions].reverse().map((v, k) => { const i = versions.length - 1 - k; return (
                <View key={v.at} className="flex-row items-center gap-2">
                  <Text numberOfLines={1} className="flex-1 text-[12px] text-foreground">{v.label} · <Text className="text-muted">{when(v.at)}</Text></Text>
                  <Pressable onPress={() => onVersion?.(i)} disabled={busy} accessibilityRole="button" className="rounded-full border border-accent/40 px-3 py-1"><Text className="text-[11.5px] font-semibold text-accent">{words("Use this")}</Text></Pressable>
                </View>); })}
            </View>
          )}
          {log.some((m) => !m.me) && <Pressable onPress={() => router.push({ pathname: "/contact", params: { topic: "reels", message: `${words("Report an AI answer")}: ` } })} accessibilityRole="link" className="self-end py-1"><Text className="text-[12px] font-semibold text-muted underline">{words("Report an AI answer")}</Text></Pressable>}
          {said.startsWith("/") && (() => {
            // Ask Shubix's commands (the website's "/" menu, Shared/core chatCommands.ts): a command, then its choices; a choice writes its sentence
            const r = commandsFor(said), list = r.cmd ? choicesFor(r.cmd, said).map((c) => ({ key: c.label, label: c.label, hint: c.hint, go: () => setSaid(c.say) }))
              : r.list.map((c) => ({ key: c.cmd, label: c.cmd, hint: `${c.title} · ${c.hint}`, go: () => setSaid(c.cmd + " ") }));
            return list.length ? (
              <View className="max-h-[280px] overflow-hidden rounded-2xl border border-border bg-surface-2">
                {r.cmd && <Text className="px-3.5 pb-0.5 pt-2.5 text-[10.5px] font-bold uppercase tracking-[1px] text-muted">{words(r.cmd.title)}: {words("pick one")}</Text>}
                <ScrollView keyboardShouldPersistTaps="handled" nestedScrollEnabled>
                  {list.map((it) => (
                    <Pressable key={it.key} onPress={it.go} accessibilityRole="button" className="px-3.5 py-2.5 active:bg-accent/10">
                      <Text className="text-[13.5px] font-bold text-foreground">{r.cmd ? words(it.label) : it.label}</Text>
                      {!!it.hint && <Text className="text-[12px] leading-[16px] text-muted">{words(it.hint)}</Text>}
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            ) : null;
          })()}
          {/* as the website's: the hi at the top, the talk under it, the chips and the box at the bottom */}
          {sheet && <View className="flex-1" />}
          {sheet && <View className="h-8"><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }} keyboardShouldPersistTaps="handled">
            {place ? CHAT_SUGGESTIONS[place].map((c) => (
              <Pressable key={c} onPress={() => void ask(words(c))} accessibilityRole="button" className="h-8 items-center justify-center rounded-[10px] border border-foreground/[0.16] px-3"><Text className="text-[12.5px] font-bold text-foreground">{words(c)}</Text></Pressable>
            )) : IDEAS.map(([label, say]) => <ChatChip key={label} label={words(label)} onPress={() => void ask(words(say))} />)}
          </ScrollView></View>}
          {/* the website's askfield: in the sheet the box and its buttons apart (44px, 14px corners); else one bar */}
          <View className={sheet ? "flex-row items-center gap-2" : "flex-row items-center gap-2 rounded-2xl border border-border bg-surface-2 pl-3.5 pr-1.5"}>
            <TextInput value={said} onChangeText={setSaid} onSubmitEditing={() => void ask(said)} returnKeyType="send" maxLength={300} placeholder={hearing ? words("Listening… speak now") : words(hi ? "Tell Shubix AI…" : sheet ? "Say what to change…" : "e.g. Fast cuts, or type / for commands")} placeholderTextColor={look.muted} className={sheet ? "h-11 flex-1 rounded-[14px] border border-foreground/10 bg-foreground/[0.08] px-3.5 text-[13.5px] font-medium text-foreground" : "h-11 flex-1 text-[14px] text-foreground"} />
            {canHear ? <>
              <Pressable onPress={nextLang} disabled={hearing} accessibilityRole="button" accessibilityLabel={words("Voice language")} className="h-7 items-center justify-center rounded-full border border-border px-2"><Text className="text-[11px] font-semibold text-muted">{VOICE_LANGS.find(([k]) => k === vlang)?.[1]}</Text></Pressable>
              <Pressable onPress={() => void hear()} disabled={busy} accessibilityRole="button" accessibilityLabel={words(hearing ? "Stop listening" : "Speak to Shubix")} accessibilityState={{ busy: hearing }} className={`h-9 w-9 items-center justify-center rounded-full ${hearing ? "bg-red-500" : "border border-border"} ${busy ? "opacity-40" : ""}`}><Icon name="mic" size={17} color={hearing ? "#ffffff" : "foreground"} /></Pressable>
            </> : null}
            <Pressable onPress={() => void ask(said)} disabled={!said.trim() || busy} accessibilityLabel={words("Ask Shubix")} className={`${sheet ? "h-11 w-11 rounded-[14px]" : "h-9 w-9 rounded-full"} items-center justify-center overflow-hidden ${!said.trim() || busy ? "opacity-40" : ""}`}><Gold /><Icon name="arrow" size={17} color="onAccent" /></Pressable>
          </View>
          {!sheet && <>
          <View className="flex-row flex-wrap items-center gap-1.5">
            <Text className="text-[12px] text-muted">{words("Try:")}</Text>
            <ChatChip label={words("/ Commands")} onPress={() => setSaid("/")} />
            {IDEAS.map(([label, say]) => <ChatChip key={label} label={words(label)} onPress={() => void ask(words(say))} />)}
          </View>
          </>}
        </View>
      )}
    </View>
  );
}

/** the website's chat bubbles (bx.ts): Shubix AI's gold-violet with a small corner bottom left; yours gold, right */
const AiBubble = ({ children }: { children: ReactNode }) => (
  <View className="max-w-[88%] overflow-hidden border border-accent/30 px-3 py-[9px]" style={{ borderRadius: 15, borderBottomLeftRadius: 5 }}>
    <LinearGradient colors={["rgba(235,198,110,0.16)", "rgba(185,166,255,0.12)"]} start={{ x: 0, y: 0.3 }} end={{ x: 1, y: 0.7 }} style={{ position: "absolute", left: 0, top: 0, right: 0, bottom: 0 }} />
    <Text className="text-[13px] leading-[19px] text-foreground">{children}</Text>
  </View>
);
const MeBubble = ({ children }: { children: ReactNode }) => (
  <View className="max-w-[88%] overflow-hidden px-3 py-[9px]" style={{ borderRadius: 15, borderBottomRightRadius: 5 }}>
    <Gold /><Text className="text-[13px] font-semibold leading-[19px] text-on-accent">{children}</Text>
  </View>
);

/** What the phone can do from your words itself (the website's chatLocal, when Shubix AI is not on): the Fast or the
 * Smooth style. Returns which it used ("" when none). */
export function styleFromWords(text: string): "fast" | "smooth" | "" {
  const x = text.toLowerCase(), has = (...w: string[]) => w.some((k) => x.includes(k));
  if (has("faster", "fast", "energetic", "energy", "jalad", "जलद", "speed up", "quick")) return "fast";
  if (has("calm", "slow", "smooth", "cinematic", "halu", "हळू", "shant", "शांत")) return "smooth";
  return "";
}
