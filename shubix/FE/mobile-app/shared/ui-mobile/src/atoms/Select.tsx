import { useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "./Font";
import { Icon } from "./Icon";

/** The website's Select (components/atoms/Select.tsx): a box like the text boxes, the choice in it and an arrow down;
 * a tap lists the choices over the page (as the phone's browser lists a <select>'s), a tap on one picks it. */
export function Select({ value, options, onChange, label }: { value: string; options: { value: string; label: string }[]; onChange: (value: string) => void; label?: string }) {
  const [open, setOpen] = useState(false), insets = useSafeAreaInsets();
  const shown = options.find((o) => o.value === value)?.label ?? "";
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="combobox" accessibilityLabel={label} accessibilityValue={{ text: shown }}
        className="h-[52px] flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-4 active:opacity-80">
        <Text numberOfLines={1} className="flex-1 text-sm text-foreground">{shown}</Text>
        <View style={{ transform: [{ rotate: "90deg" }] }}><Icon name="chevron" size={16} color="muted" /></View>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setOpen(false)}>
        <Pressable onPress={() => setOpen(false)} accessibilityLabel="Close" className="flex-1 justify-end bg-black/45 px-3" style={{ paddingBottom: insets.bottom + 12 }}>
          <Pressable onPress={() => undefined} className="max-h-[70%] overflow-hidden rounded-[22px] border border-border bg-surface">
            {!!label && <Text className="px-5 pb-1 pt-4 text-[12px] font-bold uppercase tracking-[1.2px] text-muted">{label}</Text>}
            <ScrollView>
              {options.map((o) => (
                <Pressable key={o.value} onPress={() => { onChange(o.value); setOpen(false); }} accessibilityRole="radio" accessibilityState={{ selected: o.value === value }}
                  className="min-h-[52px] flex-row items-center gap-3 border-b border-border/60 px-5 active:bg-foreground/5">
                  <Text className={`flex-1 text-[15px] ${o.value === value ? "font-bold text-accent" : "text-foreground"}`}>{o.label}</Text>
                  {o.value === value && <Icon name="check" size={18} color="accent" />}
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
