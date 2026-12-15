import type { ComponentRef, ReactNode, Ref } from "react";
import { ScrollView, View } from "react-native";
import { KeyboardScroll } from "./Keyboard";

/** A page's content inside the app's frame (the bars handle the phone's edges): the website's phone padding,
 * 16px at the sides and the top, 40px below; the field being typed in stays above the keyboard. `scrollRef`: to scroll to a part of the page. */
export function Page({ children, scroll = true, scrollRef }: { children: ReactNode; scroll?: boolean; scrollRef?: Ref<ComponentRef<typeof ScrollView>> }) {
  return scroll
    ? <KeyboardScroll ref={scrollRef} className="flex-1 bg-background" contentContainerClassName="px-4 pb-10 pt-4" showsVerticalScrollIndicator={false}>{children}</KeyboardScroll>
    : <View className="flex-1 bg-background px-4 pt-4">{children}</View>;
}
