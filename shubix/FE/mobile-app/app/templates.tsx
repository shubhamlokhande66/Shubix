import { FlowGrad } from "../components/organisms/HomeHero";
import { useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { Text } from "@mobile/ui-mobile";
import { useText } from "@mobile/hooks";
import { StyleSheet } from "react-native";
import { LinearGradient as Fill } from "expo-linear-gradient";
import { Badge, Button, Chip, EmptyState, Icon, LockBadge, Page, SearchBox, TemplateCard, TemplatePoster, useAfterFirstFrame, useColors } from "@mobile/ui-mobile";
import { Eyebrow, FaqList, H2, Muted, Panel, SxBadge, SxButton } from "../components/organisms/home/HomeStory";
import { groupsOf, lookName, templateMeta, templateTag, type StudioTemplate } from "@mobile/core/lib/studio-templates";
import { PlanGate } from "../components/templates/PlanGate";
import { usePlanNeed, useTemplates } from "../lib/data";
import { mobileApi } from "../lib/api";
import { openTemplate } from "../lib/navigate";

/** Templates (the website's app/templates/page.tsx): the ready-made Reels by group, searchable and filtered by group
 * (or the new ones); each opens the Create flow with it picked. Every text: Admin → CMS → Templates. */
export default function TemplatesScreen() {
  return <PlanGate href="/templates"><Templates /></PlanGate>;
}

function Templates() {
  const text = useText(), templates = useTemplates(), need = usePlanNeed(), width = useWindowDimensions().width;
  const [q, setQ] = useState(useLocalSearchParams<{ q?: string }>().q ?? ""), [group, setGroup] = useState("all");
  const s = q.trim().toLowerCase();
  const found = (x: StudioTemplate) => !s || [x.name, x.text, lookName(x), x.group, x.kind].join(" ").toLowerCase().includes(s);
  const inGroup = (x: StudioTemplate) => group === "all" || (group === "new" ? !!x.isNew : x.group === group);
  const shown = templates.filter((x) => found(x) && inGroup(x)), groups = groupsOf(templates);
  const chips = [
    { id: "all", label: text("templates.all"), n: templates.length },
    ...(templates.some((x) => x.isNew) ? [{ id: "new", label: text("templates.newChip"), n: templates.filter((x) => x.isNew).length }] : []),
    ...groups.map((g) => ({ id: g, label: g, n: templates.filter((x) => x.group === g).length })),
  ];
  const column = (width - 32 - 12) / 2;
  const grid = (list: StudioTemplate[]) => (
    <View className="flex-row flex-wrap gap-x-3 gap-y-5">
      {list.map((t) => {
        const locked = !!need?.(t.plan);
        return (
          <Pressable key={t.id} style={{ width: column }} accessibilityLabel={t.name} onPress={() => openTemplate(t, locked)}>
            <TemplateCard id={t.id} name={t.name} cover={t.cover && mobileApi.absoluteAsset(t.cover)} badge={templateTag(t, text)} meta={templateMeta(t)} text={t.text}
              tag={locked ? <LockBadge card label={text("plan.lockTagApp")} /> : t.isNew ? <Badge tone="dark">{text("templates.newTag")}</Badge> : undefined} />
          </Pressable>
        );
      })}
    </View>
  );
  const soon = useAfterFirstFrame();   // the grid and the rest right after the top is on the screen
  const hot = group === "all" && !s ? templates.find((x) => x.isNew) ?? templates[0] : undefined;
  return (
    <Page>
      <View className="gap-7 pb-4">
        {/* the website's header: eyebrow, the title with its tagline in the gradient, the line, search and the groups */}
        <View className="gap-4">
          <Eyebrow>{text("templates.eyebrow")}</Eyebrow>
          <View accessibilityRole="header">
            <Text className="font-display text-[30px] font-extrabold leading-[31px] tracking-[-0.9px] text-foreground">{text("templates.title")}</Text>
            <FlowGrad text={text("templates.tagline")} style={{ fontFamily: "Bricolage", fontWeight: "800", fontSize: 30, lineHeight: 31, letterSpacing: -0.9 }} />
          </View>
          <Muted size={15}>{text("templates.sub")}</Muted>
          <SearchBox value={q} onChange={setQ} label={text("templates.search")} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-4" contentContainerClassName="gap-2 px-4" accessibilityLabel={text("nav.templates")}>
            {chips.map((c) => <Chip key={c.id} on={group === c.id} onPress={() => setGroup(c.id)} label={c.label} count={c.n} icon={c.id === "new" ? <Icon name="sparkle" size={13} color="accent" /> : undefined} />)}
          </ScrollView>
        </View>
        {hot && <HotTemplate t={hot} locked={!!need?.(hot.plan)} />}
        {!soon ? null : !shown.length ? (
          <EmptyState icon="search" title={text("templates.none", { q: q.trim() || chips.find((c) => c.id === group)?.label || "" })} hint={text("templates.noneHint")}
            action={<Button variant="secondary" title={text("templates.clear")} onPress={() => { setQ(""); setGroup("all"); }} />} />
        ) : group === "all" && !s ? (
          groups.map((g) => {
            const list = templates.filter((x) => x.group === g);
            return (
              <View key={g} className="gap-4">
                <View className="flex-row items-end justify-between gap-3">
                  <Text accessibilityRole="header" className="font-display text-[22px] font-extrabold tracking-[-0.4px] text-foreground">{g}</Text>
                  <Chip on={false} onPress={() => setGroup(g)} label={`${text("templates.count", { n: list.length })} →`} />
                </View>
                {grid(list)}
              </View>
            );
          })
        ) : (
          <View className="gap-4">
            <Eyebrow>{text("templates.count", { n: shown.length })}</Eyebrow>
            {grid(shown)}
          </View>
        )}
        {soon && <TemplatesStory />}
      </View>
    </Page>
  );
}

/** the website's "Hot this week": the newest template big in the turning ring, what it does and Use this template */
function HotTemplate({ t, locked }: { t: StudioTemplate; locked: boolean }) {
  const text = useText(), width = useWindowDimensions().width, w = Math.min(260, (width - 32) * 0.62), look = useColors();
  return (
    <View accessibilityLabel={text("templates.hot")} style={{ borderRadius: 26, padding: 1.5, overflow: "hidden" }}>
      <Fill colors={["#8b6cff", "#ff4f9a", "#ebc66e", "#2fd6f0"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View className="items-center gap-6 p-4" style={{ borderRadius: 24.5, backgroundColor: look.bar }}>
        <View style={{ width: w }}><TemplatePoster id={t.id} name={t.name} cover={t.cover && mobileApi.absoluteAsset(t.cover)} badge={templateTag(t, text)} /></View>
        <View className="w-full items-start gap-3.5">
          <SxBadge live>{text("templates.hot")}</SxBadge>
          <H2 size={26}>{t.name}</H2>
          {!!t.text && <Muted size={15}>{t.text}</Muted>}
          <Text className="text-[13px] text-muted">{lookName(t)}</Text>
          <SxButton large title={text("templates.use")} onPress={() => openTemplate(t, locked)} />
        </View>
      </View>
    </View>
  );
}

/** how it works, tips and questions (the website's lower half) */
function TemplatesStory() {
  const text = useText(), n = [1, 2, 3];
  return (
    <>
      <View className="gap-4 pt-4">
        <View className="gap-2"><Eyebrow>{text("templates.howSub")}</Eyebrow><H2 size={24}>{text("templates.howTitle")}</H2></View>
        {n.map((i) => (
          <Panel key={i} className="flex-row gap-4 p-5">
            <Text className="font-display text-[30px] font-extrabold leading-[30px] text-accent">{i}</Text>
            <View className="flex-1 gap-1"><Text className="text-[15px] font-bold text-foreground">{text(`templates.how${i}Title`)}</Text><Text className="text-[13.5px] leading-[21px] text-muted">{text(`templates.how${i}Text`)}</Text></View>
          </Panel>
        ))}
      </View>
      <View className="gap-4">
        <H2 size={22}>{text("templates.tipsTitle")}</H2>
        {n.map((i) => (
          <Panel key={i} className="gap-1.5 p-5"><Text className="text-[15px] font-bold text-foreground"><Text className="text-accent">✦</Text> {text(`templates.tip${i}Title`)}</Text><Text className="text-[13.5px] leading-[21px] text-muted">{text(`templates.tip${i}Text`)}</Text></Panel>
        ))}
      </View>
      <View className="gap-3">
        <H2 size={22}>{text("templates.faqTitle")}</H2>
        <FaqList prefix="templates.faq" count={3} />
      </View>
    </>
  );
}
