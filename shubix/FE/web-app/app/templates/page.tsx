"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Icon, Spinner } from "@/components/atoms";
import { TemplatesPage as SharedTemplates, type TemplatesArt } from "@shubix/ui/pages";
import { WebFoot } from "@/lib/homeKit";
import { EmptyState, SearchBox } from "@/components/molecules";
import { PlanGate } from "@/components/organisms/PlanGate";
import { TemplateCard } from "@/components/molecules/TemplateCard";
import { groupsOf, lookName, templateHref, type StudioTemplate } from "@shubix/core/lib/studio-templates";
import { paintCss, posterShade, templateArt, templateArtFallback } from "@shubix/ui-web";
import { useTemplates } from "@/lib/useTemplates";
import { useText } from "@/hooks/useApi";

const n = (c: number) => Array.from({ length: c }, (_, i) => i + 1);

/** Templates: the page is Shared/ui pages/templates.tsx, the same as the app's. Here: the website's templates, its card,
 * the hot one's painted poster and its links. Every text: Admin → CMS → Templates, in the switch's language. */
export default function TemplatesPage() {
  const text = useText();
  return (
    <PlanGate item="page:templates">
      <Suspense fallback={<Spinner label={text("templates.loading")} />}>
        <Templates />
      </Suspense>
    </PlanGate>
  );
}

/** the hot one's big picture: its painted look, its cover, the name in big words and the beat bars */
function Poster({ t }: { t: StudioTemplate }) {
  const words = t.name.replace("/", " ").split(/\s+/).filter(Boolean);
  return (
    <div aria-hidden className="relative aspect-[9/16] w-full overflow-hidden rounded-[22px] [container-type:inline-size]" style={{ background: paintCss(templateArt[t.id] ?? templateArtFallback) }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a small static cover */}
      {t.cover && <img src={t.cover} alt="" className="absolute inset-0 h-full w-full object-cover" />}
      <span className="absolute inset-0" style={{ background: paintCss(posterShade) }} />
      <span className="absolute inset-x-4 bottom-12 -rotate-3 font-[family-name:var(--font-display)] text-[clamp(18px,9cqw,34px)] font-extrabold uppercase leading-[0.95] text-white [text-shadow:0_4px_16px_rgba(0,0,0,.45)]">{words.map((w, i) => <span key={i} className="block">{w}</span>)}</span>
      <div className="sx-beats absolute bottom-4 left-4">{n(8).map((i) => <i key={i} />)}</div>
    </div>
  );
}

const ART: TemplatesArt<StudioTemplate> = {
  Card: ({ t }) => <TemplateCard t={t} />,
  Poster,
  Search: ({ value, onChange, label }) => <SearchBox value={value} onChange={onChange} label={label} />,
  Empty: ({ title, hint, clear, onClear }) => <EmptyState icon="search" title={title} hint={hint} action={<Button variant="secondary" onClick={onClear}>{clear}</Button>} />,
  Sparkle: () => <Icon name="sparkle" size={13} />,
};

function Templates() {
  const { templates } = useTemplates();
  const q = useSearchParams().get("q") ?? "";   // the header's search (/templates?q=…)
  return (
    <WebFoot>
      <SharedTemplates key={q} templates={templates} groups={groupsOf(templates)} lookOf={lookName} hrefOf={templateHref} q={q} art={ART} />
    </WebFoot>
  );
}
