import { useEffect, useRef, useSyncExternalStore } from "react";
import { Animated, Easing, Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "../atoms/Font";
import type { IconName } from "@mobile/ui-core";
import { Button } from "../atoms/Button";
import { Icon } from "../atoms/Icon";
import { ThemeLayer, useTheme } from "../theme";

/** The app's messages, callable from anywhere. All in one popup at the centre of the screen; the screen behind it is
 * frozen and it closes only by its buttons (or the phone's back, which answers -1):
 * - tell("Why it failed", "danger"): a message with OK. A success says nothing: its result is on the screen.
 * - confirmAction({ title, body, ok, danger }): "Are you sure?"; true when confirmed
 * - chooseAction({ title, actions }): a list of choices (a card's ⋯); the index picked, or -1
 * - askAction({ title, body, list, ok, cancel, extra }): its answers apart: 0 ok, 1 cancel, 2 extra, -1 closed
 * The one <FeedbackHost/> in the app's frame shows them. */
export type TellTone = "info" | "success" | "danger";
/** keep: the safe choice (Cancel) is the gold button and OK the plain one ("Keep making" / "Stop"), as on the website */
export interface ConfirmAsk { title: string; body?: string; list?: string[]; ok?: string; cancel?: string; extra?: string; danger?: boolean; keep?: boolean }
export interface ChoiceAsk { title: string; body?: string; cancel?: string; actions: { label: string; icon?: IconName; danger?: boolean }[] }
type Ask = (ConfirmAsk & { actions?: ChoiceAsk["actions"]; single?: boolean }) & { resolve: (picked: number) => void };

let ask: Ask | null = null, waiting: string[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };

const showNext = () => { const title = waiting.shift(); if (title) { ask = { title, single: true, resolve: () => {} }; } emit(); };
export function tell(message: string, tone: TellTone = "info") {
  if (tone === "success" || ask?.title === message || waiting.includes(message)) return;
  waiting.push(message);
  if (!ask) showNext(); // an open question is never replaced by a message: it waits for its turn
}
function open(a: Omit<Ask, "resolve">) {
  ask?.resolve(-1); // a newer question replaces an unanswered one
  return new Promise<number>((resolve) => { ask = { ...a, resolve }; emit(); });
}
export const confirmAction = (a: ConfirmAsk) => open(a).then((picked) => picked === 0);
export const chooseAction = (a: ChoiceAsk) => open(a);
export const askAction = (a: ConfirmAsk) => open(a);
const answer = (picked: number) => { const a = ask; ask = null; showNext(); a?.resolve(picked); };
/** a popup of this file is open (the task popup steps aside for it: only one shows) */
export const useAskOpen = () => useSyncExternalStore(subscribe, () => !!ask);

/** The popup, as the website's ConfirmDialog (components/molecules/ConfirmDialog.tsx): on a phone a card at the
 * bottom (16px from the edges), rounded-2xl, border, surface, p-5, gap-3; the title 17px bold, the words 12.5px muted;
 * Cancel (secondary) and OK (gold, or red when danger) side by side; `keep`: Cancel is the gold one, on the right.
 * It pops in (tailwind "pop": scale .92 and 6px down to none, .35s cubic-bezier(.2,.9,.3,1.25)) over the overlay.
 * `ok` / `cancel`: the default button names (CMS texts). */
export function FeedbackHost({ ok, cancel }: { ok: string; cancel: string }) {
  const a = useSyncExternalStore(subscribe, () => ask);
  const dark = useTheme().theme === "dark", insets = useSafeAreaInsets();
  const pop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!a) return;
    pop.setValue(0);
    Animated.timing(pop, { toValue: 1, duration: 350, easing: Easing.bezier(0.2, 0.9, 0.3, 1.25), useNativeDriver: true }).start();
  }, [a, pop]);
  const button = (k: "cancel" | "ok") => {
    if (!a) return null;
    if (k === "cancel") return <Button key="c" className="flex-1" variant={a.keep ? "primary" : "secondary"} title={a.cancel ?? cancel} onPress={() => answer(1)} />;
    return <Button key="o" className="flex-1" variant={a.danger ? "destroy" : a.keep ? "secondary" : "primary"} title={a.ok ?? ok} onPress={() => answer(0)} />;
  };
  return (
    <Modal visible={!!a} transparent animationType="fade" statusBarTranslucent onRequestClose={() => answer(-1)}>
      <ThemeLayer>
        <Pressable onPress={() => !a?.single && answer(-1)} accessibilityLabel={cancel} className="flex-1 justify-end p-4" style={{ backgroundColor: dark ? "rgba(5,4,10,0.8)" : "rgba(23,20,31,0.4)", paddingBottom: Math.max(16, insets.bottom + 16) }}>
          {a && (
            <Animated.View accessibilityViewIsModal accessibilityRole="alert" onStartShouldSetResponder={() => true}
              className="w-full max-w-[384px] gap-3 self-center rounded-2xl border border-border bg-surface p-5"
              style={{ opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }, { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }],
                shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 25, shadowOffset: { width: 0, height: 25 }, elevation: 24 }}>
              {a.danger && <View className="h-11 w-11 items-center justify-center rounded-full bg-danger/15"><Icon name="trash" size={20} color="danger" /></View>}
              <Text className="text-[17px] font-bold leading-[23px] text-foreground">{a.title}</Text>
              {a.body ? <Text className="text-[12.5px] leading-[19px] text-muted">{a.body}</Text> : null}
              {a.list?.map((x) => <View key={x} className="flex-row items-center gap-2.5"><View className="h-5 w-5 items-center justify-center rounded-full bg-accent/15"><Icon name="check" size={12} color="accent" /></View><Text className="flex-1 text-[12.5px] text-foreground">{x}</Text></View>)}
              {a.single ? <Button full title={ok} onPress={() => answer(0)} />
                : a.actions ? (
                  <>
                    <View className="-mx-2">{a.actions.map((x, i) => (
                      <Pressable key={x.label} onPress={() => answer(i)} accessibilityRole="button" className="h-12 flex-row items-center gap-3 rounded-xl px-2 active:bg-surface-2">
                        {x.icon && <Icon name={x.icon} size={19} color={x.danger ? "danger" : "foreground"} />}
                        <Text className={`text-[14px] font-semibold ${x.danger ? "text-danger" : "text-foreground"}`}>{x.label}</Text>
                      </Pressable>
                    ))}</View>
                    <Button full variant="secondary" title={a.cancel ?? cancel} onPress={() => answer(-1)} />
                  </>
                ) : (
                  <View className={`mt-1 gap-2 ${a.keep ? "flex-row-reverse" : "flex-row"}`}>
                    {button("cancel")}
                    {a.extra ? <Button className="flex-1" variant="destroy" title={a.extra} onPress={() => answer(2)} /> : null}
                    {button("ok")}
                  </View>
                )}
            </Animated.View>
          )}
        </Pressable>
      </ThemeLayer>
    </Modal>
  );
}
