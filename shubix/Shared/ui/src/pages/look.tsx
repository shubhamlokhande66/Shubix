import type { ReactNode } from "react";
import { ScrollView } from "react-native";
import { Box, Go, Txt, cx, pick, web } from "../tw";

/** the website's Card (FE/web-app/components/atoms/Card.tsx); the app's is the same look without the shadow */
export const CARD = pick(
  "rounded-[18px] border border-[color-mix(in_srgb,var(--foreground)_9%,transparent)] bg-surface shadow-[var(--shadow)] p-4 md:p-5",
  "rounded-[18px] border border-foreground/[0.09] bg-surface p-4",
);

/** sx.css .sx-chip (`on`: gold): a filter; `count` faint after the words, `icon` before them */
export function SxChip({ label, on = false, onPress, count, icon }: { label: string; on?: boolean; onPress: () => void; count?: number; icon?: ReactNode }) {
  return (
    <Go pressed={on} onPress={onPress} className={pick(cx("sx-chip flex-row shrink-0", on && "on"),
      cx("h-[34px] flex-row items-center gap-1.5 rounded-[10px] border px-3.5", on ? "border-[#ebc66e] bg-[#ebc66e]" : "border-foreground/15"))}>
      {icon}
      <Txt as="span" lines={1} className={pick("", cx("text-[13px] font-semibold", on ? "text-[#1a1405]" : "text-muted"))}>{label}</Txt>
      {count !== undefined && <Txt as="span" className={pick("opacity-60", cx("text-[13px] font-semibold opacity-60", on ? "text-[#1a1405]" : "text-muted"))}>{String(count)}</Txt>}
    </Go>
  );
}

/** a row that slides sideways on a phone (the page's sides kept); on a computer it wraps (`wrapFrom`: md) */
export function Slide({ label, children }: { label: string; children: ReactNode }) {
  if (web) return <Box label={label} className="-mx-4 flex-row gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">{children}</Box>;
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-4" contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} accessibilityLabel={label}>{children}</ScrollView>;
}
