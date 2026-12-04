"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Button, Icon, Spinner } from "@/components/atoms";
import { EmptyState, SearchBox } from "@/components/molecules";
import { PlanGate } from "@/components/organisms/PlanGate";
import { TemplateCard } from "@/components/molecules/TemplateCard";
import { groupsOf, lookName, templateHref, type StudioTemplate } from "@shubix/core/lib/studio-templates";
import { paintCss, posterShade, templateArt, templateArtFallback } from "@shubix/ui-web";
import { useTemplates } from "@/lib/useTemplates";
import { useText } from "@/hooks/useApi";
import { cn } from "@/lib/cn";

const GRID = "grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-6";
const n = (c: number) => Array.from({ length: c }, (_, i) => i + 1);

/** Templates (the mockup "Templates · computer"): a title, search and groups, the hot one of the week, the library,
 * then how it works, tips and questions. Every text: Admin → CMS → Templates, in the switch's language. */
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

function Templates() {
  const text = useText();
  // the header's search (/templates?q=…): the name, the kind, the look and what the template does
  const { templates } = useTemplates();
  const [q, setQ] = useState(useSearchParams().get("q") ?? "");
  const [group, setGroup] = useState<string>("all");
  const s = q.trim().toLowerCase();
  const found = (x: StudioTemplate) => !s || [x.name, x.text, lookName(x), x.group, x.kind].join(" ").toLowerCase().includes(s);
  const inGroup = (x: StudioTemplate) => group === "all" || (group === "new" ? !!x.isNew : x.group === group);
  const shown = templates.filter((x) => found(x) && inGroup(x));
  const groups = groupsOf(templates);
  const hasNew = templates.some((x) => x.isNew);
  const chips = [
    { id: "all", label: text("templates.all"), n: templates.length },
    ...(hasNew ? [{ id: "new", label: text("templates.newChip"), n: templates.filter((x) => x.isNew).length }] : []),
    ...groups.map((g) => ({ id: g, label: g, n: templates.filter((x) => x.group === g).length })),
  ];
  const byGroup = group === "all" && !s; // the whole library: a section per group
  const hot = byGroup ? templates.find((x) => x.isNew) ?? templates[0] : undefined;

  return (
    <div className="relative mx-auto flex w-full max-w-7xl flex-col gap-7 pb-4 md:gap-9">
      <header className="sx-rise flex flex-col gap-4">
        <p className="sx-eyebrow">{text("templates.eyebrow")}</p>
        <h1 className="m-0 font-[family-name:var(--font-display)] text-[clamp(30px,4.4vw,52px)] font-extrabold leading-[1.02] tracking-[-0.03em]">
          {text("templates.title")} <span className="sx-grad">{text("templates.tagline")}</span>
        </h1>
        <p className="sx-muted m-0 max-w-[640px] text-[15px] leading-relaxed md:text-[16px]">{text("templates.sub")}</p>
        <SearchBox value={q} onChange={setQ} label={text("templates.search")} className="md:max-w-md" />
        <div role="radiogroup" aria-label={text("nav.templates")} className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
          {chips.map((c) => (
            <button key={c.id} type="button" role="radio" aria-checked={group === c.id} onClick={() => setGroup(c.id)} className={cn("sx-chip shrink-0", group === c.id && "on")}>
              {c.id === "new" && <Icon name="sparkle" size={13} />}{c.label}<span className="opacity-60">{c.n}</span>
            </button>
          ))}
        </div>
      </header>

      {hot && <HotTemplate t={hot} />}

      {!shown.length ? (
        <EmptyState icon="search" title={text("templates.none", { q: q.trim() || chips.find((c) => c.id === group)?.label || "" })} hint={text("templates.noneHint")}
          action={<Button variant="secondary" onClick={() => { setQ(""); setGroup("all"); }}>{text("templates.clear")}</Button>} />
      ) : byGroup ? (
        groups.map((g) => {
          const list = templates.filter((x) => x.group === g);
          return (
            <section key={g} aria-label={g} className="flex flex-col gap-4">
              <div className="flex items-end justify-between gap-3">
                <h2 className="m-0 font-[family-name:var(--font-display)] text-[22px] font-extrabold tracking-[-0.02em] md:text-[26px]">{g}</h2>
                <button type="button" onClick={() => setGroup(g)} className="sx-chip shrink-0">{text("templates.count", { n: list.length })} →</button>
              </div>
              <div className={GRID}>{list.map((x) => <TemplateCard key={x.id} t={x} />)}</div>
            </section>
          );
        })
      ) : (
        <section aria-label={text("nav.templates")} className="flex flex-col gap-4">
          <p className="sx-eyebrow m-0">{text("templates.count", { n: shown.length })}</p>
          <div className={GRID}>{shown.map((x) => <TemplateCard key={x.id} t={x} />)}</div>
        </section>
      )}

      <TemplatesStory />
    </div>
  );
}

/** the mockup's "Hot this week": the newest template, big, with what it does and its button */
function HotTemplate({ t }: { t: StudioTemplate }) {
  const text = useText();
  const words = t.name.replace("/", " ").split(/\s+/).filter(Boolean);
  return (
    <section aria-label={text("templates.hot")} className="sx-ring sx-rise sx-d1">
      <div className="grid items-center gap-6 p-4 md:grid-cols-[minmax(0,260px)_1fr] md:gap-10 md:p-7">
        <div aria-hidden className="relative mx-auto aspect-[9/16] w-[62%] max-w-[260px] overflow-hidden rounded-[22px] [container-type:inline-size] md:w-full" style={{ background: paintCss(templateArt[t.id] ?? templateArtFallback) }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- a small static cover */}
          {t.cover && <img src={t.cover} alt="" className="absolute inset-0 h-full w-full object-cover" />}
          <span className="absolute inset-0" style={{ background: paintCss(posterShade) }} />
          <span className="absolute inset-x-4 bottom-12 -rotate-3 font-[family-name:var(--font-display)] text-[clamp(18px,9cqw,34px)] font-extrabold uppercase leading-[0.95] text-white [text-shadow:0_4px_16px_rgba(0,0,0,.45)]">{words.map((w, i) => <span key={i} className="block">{w}</span>)}</span>
          <div className="sx-beats absolute bottom-4 left-4">{n(8).map((i) => <i key={i} />)}</div>
        </div>
        <div className="flex flex-col items-start gap-3.5">
          <span className="sx-badge live">{text("templates.hot")}</span>
          <h2 className="m-0 font-[family-name:var(--font-display)] text-[clamp(26px,3.4vw,40px)] font-extrabold leading-[1.05] tracking-[-0.03em]">{t.name}</h2>
          {t.text && <p className="sx-muted m-0 max-w-[560px] text-[15px] leading-relaxed md:text-[16px]">{t.text}</p>}
          <p className="sx-dim m-0 text-[13px]">{lookName(t)}</p>
          <a href={templateHref(t)} className="sx-btn sx-btn-gold sx-btn-lg mt-1">{text("templates.use")}</a>
        </div>
      </div>
    </section>
  );
}

/** how it works, tips and questions (the mockup's lower half) */
function TemplatesStory() {
  const text = useText();
  return (
    <>
      <section aria-labelledby="tpl-how" className="flex flex-col gap-4 pt-4">
        <div><p className="sx-eyebrow m-0">{text("templates.howSub")}</p><h2 id="tpl-how" className="m-0 mt-2 font-[family-name:var(--font-display)] text-[clamp(24px,3vw,34px)] font-extrabold tracking-[-0.02em]">{text("templates.howTitle")}</h2></div>
        <div className="grid gap-3.5 md:grid-cols-3">
          {n(3).map((i) => (
            <div key={i} className="sx-panel flex gap-4 p-5">
              <b className="sx-gold font-[family-name:var(--font-display)] text-[30px] font-extrabold leading-none">{i}</b>
              <div className="grid gap-1"><b className="text-[15px]">{text(`templates.how${i}Title`)}</b><p className="sx-muted m-0 text-[13.5px] leading-relaxed">{text(`templates.how${i}Text`)}</p></div>
            </div>
          ))}
        </div>
      </section>
      <section aria-labelledby="tpl-tips" className="flex flex-col gap-4">
        <h2 id="tpl-tips" className="m-0 font-[family-name:var(--font-display)] text-[clamp(22px,2.6vw,30px)] font-extrabold tracking-[-0.02em]">{text("templates.tipsTitle")}</h2>
        <div className="grid gap-3.5 md:grid-cols-3">
          {n(3).map((i) => (
            <div key={i} className="sx-panel grid gap-1.5 p-5"><b className="text-[15px]"><span className="sx-gold">✦</span> {text(`templates.tip${i}Title`)}</b><p className="sx-muted m-0 text-[13.5px] leading-relaxed">{text(`templates.tip${i}Text`)}</p></div>
          ))}
        </div>
      </section>
      <section aria-labelledby="tpl-faq" className="flex flex-col gap-3">
        <h2 id="tpl-faq" className="m-0 font-[family-name:var(--font-display)] text-[clamp(22px,2.6vw,30px)] font-extrabold tracking-[-0.02em]">{text("templates.faqTitle")}</h2>
        {n(3).map((i) => (
          <details key={i} className="sx-panel sx-faq px-5 py-4" open={i === 1}>
            <summary className="flex cursor-pointer items-center justify-between gap-3 font-bold">{text(`templates.faq${i}Q`)}<span className="sx-faq-i sx-gold text-[22px] leading-none transition-transform duration-200">+</span></summary>
            <p className="sx-muted m-0 mt-2 text-[14px] leading-[1.7]">{text(`templates.faq${i}A`)}</p>
          </details>
        ))}
      </section>
    </>
  );
}
