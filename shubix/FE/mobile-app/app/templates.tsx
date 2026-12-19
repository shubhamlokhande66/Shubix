import { useMemo } from "react";
import { Pressable } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useText } from "@mobile/hooks";
import { Badge, Button, EmptyState, Icon, LockBadge, Page, SearchBox, TemplateCard, TemplatePoster, useAfterFirstFrame } from "@mobile/ui-mobile";
import { groupsOf, lookName, templateMeta, templateTag, type StudioTemplate } from "@mobile/core/lib/studio-templates";
import { TemplatesPage, type TemplatesArt } from "@shubix/ui/pages";
import { PlanGate } from "../components/templates/PlanGate";
import { AppHome } from "../lib/homeKit";
import { usePlanNeed, useTemplates } from "../lib/data";
import { mobileApi } from "../lib/api";
import { openTemplate } from "../lib/navigate";

/** Templates: the page is Shared/ui pages/templates.tsx, the website's. Here: the app's templates, its card (with the
 * plan's lock) and poster; each opens the Create flow with it picked. Every text: Admin → CMS → Templates. */
export default function TemplatesScreen() {
  return <PlanGate href="/templates"><Templates /></PlanGate>;
}

function Templates() {
  const text = useText(), templates = useTemplates(), need = usePlanNeed(), soon = useAfterFirstFrame();
  const q = useLocalSearchParams<{ q?: string }>().q ?? "";
  const locked = (t: StudioTemplate) => !!need?.(t.plan);
  // made once (a new one each time would draw every card again)
  const art = useMemo<TemplatesArt<StudioTemplate>>(() => ({
    Card: ({ t }) => (
      <Pressable accessibilityLabel={t.name} onPress={() => openTemplate(t, locked(t))}>
        <TemplateCard id={t.id} name={t.name} cover={t.cover && mobileApi.absoluteAsset(t.cover)} badge={templateTag(t, text)} meta={templateMeta(t)} text={t.text}
          tag={locked(t) ? <LockBadge card label={text("plan.lockTagApp")} /> : t.isNew ? <Badge tone="dark">{text("templates.newTag")}</Badge> : undefined} />
      </Pressable>
    ),
    Poster: ({ t }) => <TemplatePoster id={t.id} name={t.name} cover={t.cover && mobileApi.absoluteAsset(t.cover)} badge={templateTag(t, text)} />,
    Search: ({ value, onChange, label }) => <SearchBox value={value} onChange={onChange} label={label} />,
    Empty: ({ title, hint, clear, onClear }) => <EmptyState icon="search" title={title} hint={hint} action={<Button variant="secondary" title={clear} onPress={onClear} />} />,
    Sparkle: () => <Icon name="sparkle" size={13} color="accent" />,
  }), [text, need]);   // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Page>
      <AppHome>
        <TemplatesPage templates={templates} groups={groupsOf(templates)} lookOf={lookName} onUse={(t) => openTemplate(t, locked(t))} q={q} soon={soon} art={art} />
      </AppHome>
    </Page>
  );
}
