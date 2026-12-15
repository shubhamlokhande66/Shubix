import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Keyboard, Platform, ScrollView, TextInput, View, type ScrollViewProps } from "react-native";

/* The keyboard on every screen (owner 2026-12-15: "when the box is tapped the screen moves up: the person sees what they
 * type, with the keyboard open, everywhere"). Android draws edge to edge, so the window never shrinks for the keyboard:
 * pages get its height as room at their end and scroll the field into view; sheets and popups rise by its height. */
const ios = Platform.OS === "ios";

/** the keyboard's height now (0 when it is closed) */
export function useKeyboardHeight() {
  const [h, setH] = useState(0);
  useEffect(() => {
    const a = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (e) => setH(e.endCoordinates.height));
    const b = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setH(0));
    return () => { a.remove(); b.remove(); };
  }, []);
  return h;
}

/** A scrolling page whose field being typed in stays above the keyboard: room at its end, then just enough scroll. */
export const KeyboardScroll = forwardRef<ComponentRef<typeof ScrollView>, ScrollViewProps & { children?: ReactNode }>(function KeyboardScroll({ children, onScroll, ...rest }, ref) {
  const page = useRef<ComponentRef<typeof ScrollView>>(null), scrolled = useRef(0), [room, setRoom] = useState(0);
  useImperativeHandle(ref, () => page.current as ComponentRef<typeof ScrollView>);
  useEffect(() => {
    const shown = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", ({ endCoordinates: k }) => {
      setRoom(k.height);
      setTimeout(() => {
        TextInput.State.currentlyFocusedInput()?.measureInWindow((_x, y, _w, h) => {
          const hidden = y + h + 24 - k.screenY;
          if (hidden > 0) page.current?.scrollTo({ y: scrolled.current + hidden, animated: true });
        });
      }, 80); // the room is drawn first
    });
    const hidden = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setRoom(0));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  return (
    <ScrollView ref={page} keyboardShouldPersistTaps="handled" scrollEventThrottle={32} onScroll={(e) => { scrolled.current = e.nativeEvent.contentOffset.y; onScroll?.(e); }} {...rest}>
      {children}
      <View style={{ height: room }} />
    </ScrollView>
  );
});
