import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { Animated, Easing, Modal, Platform, Pressable, Text, View, useWindowDimensions } from "react-native";
import { answer, current, subscribe } from "./feedback";
import { useKit } from "./kit";

/** The one popup of the website and the Android app (the website's ConfirmDialog, boards Desk-8 / Phone-4): on a phone a
 * card at the bottom, 16px from the edges; from 640px wide in the middle with 26px corners. rounded 16, a gold-tinted
 * line, the surface with a soft gold light at its top, p-5, gap-3; the title in the display face 17px extrabold, the
 * words 12.5px muted; Cancel (secondary) and OK (gold, red when danger) side by side; `keep`: Cancel is the gold one, on
 * the right. It pops in (scale .92 and 6px down to none, .35s cubic-bezier(.2,.9,.3,1.25)) over the overlay (2px blur).
 * `ok` / `cancel`: the default button names (CMS texts). */
export function PopupHost({ ok, cancel }: { ok: string; cancel: string }) {
  const a = useSyncExternalStore(subscribe, current, () => null);
  const kit = useKit(), { width } = useWindowDimensions(), wide = width >= 640, bottom = kit.useBottomInset();
  const { Button, Icon, color: c, fonts } = kit;
  const pop = useRef(new Animated.Value(0)).current, shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = Date.now();
    if (!a || Platform.OS === "web") return;
    pop.setValue(0);
    Animated.timing(pop, { toValue: 1, duration: 350, easing: Easing.bezier(0.2, 0.9, 0.3, 1.25), useNativeDriver: true }).start();
  }, [a, pop]);
  const Layer = kit.Layer ?? Fragment;
  const words = { fontFamily: fonts.body, fontSize: 12.5, lineHeight: 18.75 };
  const button = (k: "cancel" | "ok") => a && (k === "cancel"
    ? <Button key="c" grow autoFocus variant={a.keep ? "primary" : "secondary"} title={a.cancel ?? cancel} onPress={() => answer(1)} />
    : <Button key="o" grow variant={a.danger ? "destroy" : a.keep ? "secondary" : "primary"} title={a.ok ?? ok} onPress={() => answer(0)} />);
  return (
    <Modal visible={!!a} transparent animationType="fade" statusBarTranslucent onRequestClose={() => answer(-1)}>
      <Layer>
        <Pressable {...web({ dataSet: { popup: "" }, tabIndex: -1 })} onPress={() => !a?.single && Date.now() - shownAt.current > 400 && answer(-1)} accessibilityLabel={cancel}
          style={[{ flex: 1, padding: 16, justifyContent: wide ? "center" : "flex-end", backgroundColor: c("overlay"), paddingBottom: Math.max(16, bottom + 16) },
            web({ backdropFilter: "blur(2px)", cursor: "default", paddingBottom: "max(16px, env(safe-area-inset-bottom))" })]}>
          {a && (
            <Animated.View role="alertdialog" aria-modal accessibilityViewIsModal onStartShouldSetResponder={() => true} {...web({ onClick: (e: { stopPropagation: () => void }) => e.stopPropagation() })}
              style={[{ width: "100%", maxWidth: 384, alignSelf: "center", gap: 12, borderRadius: wide ? 26 : 16, borderWidth: 1, borderColor: c("popupLine"), backgroundColor: c("surface"), padding: 20,
                ...(Platform.OS === "web" ? WEB_POP : { opacity: pop, transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.92, 1] }) }, { translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }),
                shadowColor: "#000", shadowOpacity: 0.5, shadowRadius: 45, shadowOffset: { width: 0, height: 40 }, elevation: 24 },
                web({ backgroundImage: `radial-gradient(120% 60% at 50% 0%, ${c("accent", 0.1)}, transparent 60%)`, boxShadow: "0 40px 90px -40px rgba(0,0,0,.8), inset 0 1px 0 rgba(255,255,255,.05)" })]}>
              {a.danger && <View style={{ height: 44, width: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: c("danger", 0.14) }}><Icon name="trash" size={20} color="danger" /></View>}
              <Text id="confirm-title" style={{ fontFamily: fonts.display, fontWeight: "800", fontSize: 17, lineHeight: 23.375, letterSpacing: -0.34, color: c("foreground") }}>{a.title}</Text>
              {a.body ? <Text style={[words, { color: c("muted") }]}>{a.body}</Text> : null}
              {a.list?.map((x) => (
                <View key={x} style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View style={{ height: 20, width: 20, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: c("accent", 0.15) }}><Icon name="check" size={12} color="accent" /></View>
                  <Text style={[words, { flex: 1, color: c("foreground") }]}>{x}</Text>
                </View>
              ))}
              {a.single ? <Button full variant="primary" title={ok} onPress={() => answer(0)} />
                : a.actions ? (
                  <>
                    <View style={{ marginHorizontal: -8 }}>{a.actions.map((x, i) => (
                      <Pressable key={x.label} onPress={() => answer(i)} accessibilityRole="button" style={({ pressed }) => ({ borderRadius: 12, backgroundColor: pressed ? c("border", 0.5) : "transparent" })}>
                        {/* the row's own layout on a plain View: the app's NativeWind drops a style function's layout (2026-12-19: the
                            icon above its words, the row with no height, on Match a Reel's "Pick the Reel to match") */}
                        <View style={{ height: 48, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 8 }}>
                          {x.icon && <Icon name={x.icon} size={19} color={x.danger ? "danger" : "foreground"} />}
                          <Text style={{ fontFamily: fonts.body, fontSize: 14, fontWeight: "600", color: c(x.danger ? "danger" : "foreground") }}>{x.label}</Text>
                        </View>
                      </Pressable>
                    ))}</View>
                    <Button full variant="secondary" title={a.cancel ?? cancel} onPress={() => answer(-1)} />
                  </>
                ) : (
                  <View style={{ marginTop: 4, gap: 8, flexDirection: a.keep ? "row-reverse" : "row" }}>
                    {button("cancel")}
                    {a.extra ? <Button grow variant="destroy" title={a.extra} onPress={() => answer(2)} /> : null}
                    {button("ok")}
                  </View>
                )}
            </Animated.View>
          )}
        </Pressable>
      </Layer>
    </Modal>
  );
}

/** on the website the pop is a CSS animation (react-native-web's Animated did not run inside its Modal: the card stayed
 * at opacity 0); the same curve as the app's */
const WEB_POP = { animationKeyframes: [{ "0%": { opacity: 0, transform: "translateY(6px) scale(.92)" }, "100%": { opacity: 1, transform: "none" } }],
  animationDuration: "350ms", animationTimingFunction: "cubic-bezier(.2,.9,.3,1.25)", animationFillMode: "both" } as object;
function Fragment({ children }: { children: ReactNode }) { return <>{children}</>; }
/** props and styles only the website takes (react-native-web): nothing on the phone */
// (the backdrop takes no tap in its first 400 ms: the click that opened the popup lands on it with a mouse, closing it at once)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function web<T extends object>(v: T): any { return Platform.OS === "web" ? v : {}; }
