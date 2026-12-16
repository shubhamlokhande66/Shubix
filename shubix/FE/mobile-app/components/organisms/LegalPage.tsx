import { useRef, type ComponentRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pressable, ScrollView, View } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { router } from "expo-router";
import { useText } from "@mobile/hooks";
import { Card, Chip, useColors } from "@mobile/ui-mobile";
import { mobileApi } from "../../lib/api";
import { open } from "../../lib/navigate";
import { SITE_URL } from "../../lib/engine";

/** A legal page, the website's (FE/web-app/components/molecules/Legal.tsx LegalPage): the legal pages as chips, the
 * "Shubix · Legal" header with the title, the sections (tap to jump), then the text the administrator writes (Admin →
 * CMS → Legal pages), with its ## headings and - lists (RichText). */
const PAGES = [["/about", "legal.about"], ["/terms", "legal.terms"], ["/privacy", "legal.privacy"], ["/refunds", "legal.refunds"], ["/delete-account", "legal.delete"]] as const;   // (the website's five)
const IN_APP = new Set(["/terms", "/privacy", "/contact"]);
const plain = (s: string) => s.replace(/\*\*(.+?)\*\*/g, "$1").replace(/__(.+?)__/g, "$1").replace(/\[(.+?)\]\((.+?)\)/g, "$1");

export function LegalPage({ page, title, body }: { page: "/privacy" | "/terms"; title: string; body: string }) {
  const look = useColors();
  const text = useText(), site = useQuery({ queryKey: ["native-site"], queryFn: mobileApi.site, staleTime: 3_600_000 }).data;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null), at = useRef<Record<number, number>>({});
  const email = site?.supportEmail || "", name = site?.businessName || "Shubix";
  const vars = { name, reach: email || "us from the Contact page", contact: `${email || text("legal.writeUs")}${site?.supportPhone ? `, ${site.supportPhone}` : ""}`, business: `${name}${site?.businessAddress ? `, ${site.businessAddress}` : ""}` };
  const words = text(body, vars), lines = words.split("\n").map((l) => l.trim());
  const heads = lines.filter((l) => l.startsWith("## ")).map((l) => l.slice(3));
  // the text in blocks: headings, lists, paragraphs
  const blocks: { kind: "h" | "p" | "ul"; text: string[]; n?: number }[] = [];
  let para: string[] = [], list: string[] = [], h = 0;
  const flush = () => { if (para.length) blocks.push({ kind: "p", text: [para.join(" ")] }); if (list.length) blocks.push({ kind: "ul", text: list }); para = []; list = []; };
  for (const l of lines) {
    if (!l) flush();
    else if (l.startsWith("## ")) { flush(); blocks.push({ kind: "h", text: [l.slice(3)], n: h++ }); }
    else if (l.startsWith("- ")) { if (para.length) { blocks.push({ kind: "p", text: [para.join(" ")] }); para = []; } list.push(l.slice(2)); }
    else { if (list.length) { blocks.push({ kind: "ul", text: list }); list = []; } para.push(l); }
  }
  flush();
  return (
    <ScrollView ref={scroll} className="flex-1 bg-background" contentContainerClassName="gap-5 px-4 pb-10 pt-4">
      {/* the website's ChipRow (wrap): every legal page in sight, on as many lines as they need */}
      <View className="flex-row flex-wrap gap-2 rounded-2xl border border-accent/15 bg-surface/50 p-2">
        {PAGES.map(([href, key]) => <Chip key={href} tall on={href === page} onPress={() => (href === page ? undefined : IN_APP.has(href) ? router.replace(href as never) : open(`${SITE_URL}${href}`))} label={text(key)} />)}
      </View>
      <View className="gap-3 overflow-hidden rounded-[24px] border border-accent/20 bg-surface px-5 py-6">
        <View className="absolute -right-10 -top-12 h-40 w-40 rounded-full bg-accent/5" />
        <View className="flex-row items-center gap-2"><View className="h-px w-5 bg-accent/70" /><Text className="text-[10px] font-extrabold uppercase tracking-[2px] text-accent">Shubix · Legal</Text></View>
        <Text accessibilityRole="header" className="font-display text-[28px] font-semibold leading-[30px] tracking-[-0.8px] text-foreground">{text(title)}</Text>
        {!!site?.legalUpdated && <Text className="text-[11.5px] text-muted">{text("legal.updated", { date: site.legalUpdated })}</Text>}
      </View>
      {heads.length > 1 && (
        <Card className="gap-0 rounded-[20px] border-accent/15 p-4">
          <View className="mb-1 flex-row items-center gap-2"><View className="h-1.5 w-1.5 rounded-full bg-accent" /><Text className="text-[10px] font-extrabold uppercase tracking-[1.8px] text-muted">{text("legal.sections")}</Text></View>
          {heads.map((x, i) => (
            <Pressable key={i} onPress={() => scroll.current?.scrollTo({ y: (at.current[i] ?? 0) - 12, animated: true })} accessibilityRole="link" className="flex-row items-center gap-2 border-t border-border/70 py-2.5 active:opacity-60">
              <Text className="text-[10px]" style={{ fontFamily: "monospace", color: look.accent, opacity: 0.8 }}>{String(i + 1).padStart(2, "0")}</Text><Text numberOfLines={1} className="flex-1 text-[12px] font-semibold text-muted">{x}</Text>
            </Pressable>
          ))}
        </Card>
      )}
      <Card className="gap-3 p-5">
        {blocks.map((b, i) => b.kind === "h"
          ? <Text key={i} onLayout={(e) => { at.current[b.n ?? 0] = e.nativeEvent.layout.y + 0; }} accessibilityRole="header" className="mt-2 font-display text-[17px] font-semibold text-foreground">{b.text[0]}</Text>
          : b.kind === "ul"
            ? <View key={i} className="gap-1.5 pl-2">{b.text.map((li, k) => <Text key={k} className="text-[14px] leading-[22px] text-muted">•  {plain(li)}</Text>)}</View>
            : <Text key={i} className="text-[14px] leading-[22px] text-muted">{plain(b.text[0])}</Text>)}
      </Card>
    </ScrollView>
  );
}
