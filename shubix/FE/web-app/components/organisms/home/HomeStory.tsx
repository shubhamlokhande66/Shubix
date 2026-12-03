"use client";

import Link from "next/link";
import { Button } from "@/components/atoms/Button";
import { Icon } from "@/components/atoms/Icon";
import { LangSwitch } from "@/components/molecules/LangSwitch";
import { useText, type TextFunction } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { linkOn, type Features } from "@shubix/core/lib/features-list";
import { toneBackground, type Tone } from "@shubix/ui-web";

/** Home's long story (the 2026 design, canvas "Shubix 2026 redesign"): what Shubix is, every way to make a Reel, why
 * Shubix, how it works, who it is for, the rest of the app, questions and a last call. Every word is a text of
 * Admin → CMS → Home, in the language of the switch. Sections that open a page are left out when that page is off. */

const n = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
const EYEBROW = "m-0 text-[11px] font-extrabold uppercase tracking-[.18em] text-accent";
const H2 = "m-0 font-[family-name:var(--font-display)] text-[clamp(28px,4.4vw,46px)] font-semibold leading-[1.05] tracking-[-.035em] text-balance";
const PANEL = "rounded-3xl border border-border bg-surface";

/** a Reel drawn as a stand-in: the tone's colours, a person, a caption */
function Reel({ tone, cap, className, still = false, children }: { tone: Exclude<Tone, "brand" | "neutral">; cap?: string; className?: string; still?: boolean; children?: React.ReactNode }) {
  return (
    <div aria-hidden className={cn("relative aspect-[9/16] shrink-0 overflow-hidden rounded-[22px] border border-white/10 shadow-[0_24px_60px_-30px_rgba(0,0,0,.85)]", !still && "animate-sx-float motion-reduce:animate-none", className)} style={{ background: toneBackground(tone) }}>
      <span className="absolute inset-x-[18%] bottom-0 top-[34%] rounded-t-[999px] bg-[radial-gradient(circle_at_50%_22%,rgba(255,255,255,.34)_0_17%,rgba(0,0,0,.28)_18%_100%)]" />
      <span className="absolute inset-0 bg-[linear-gradient(180deg,transparent_55%,rgba(0,0,0,.55))]" />
      {cap && <span className="absolute inset-x-3 bottom-4 text-center font-[family-name:var(--font-display)] text-[13px] font-bold leading-tight text-white drop-shadow">{cap}</span>}
      {children}
    </div>
  );
}

function Head({ eyebrow, title, sub, center = false, id }: { eyebrow: string; title: string; sub?: string; center?: boolean; id: string }) {
  return (
    <div className={cn("flex flex-col gap-3", center && "items-center text-center")}>
      <p className={EYEBROW}>{eyebrow}</p>
      <h2 id={id} className={cn(H2, "max-w-[22ch]")}>{title}</h2>
      {sub && <p className="m-0 max-w-[62ch] text-[15px] leading-relaxed text-muted md:text-[16px]">{sub}</p>}
    </div>
  );
}

/** the language switch where phones see it (computers have it in the header) */
export function HomeLangBar() {
  const text = useText();
  return (
    <div className="flex items-center justify-between gap-3 md:hidden">
      <span className="flex items-center gap-2 text-[12.5px] font-bold text-muted"><Icon name="chat" size={16} />{text("lang.title")}</span>
      <LangSwitch />
    </div>
  );
}

export function ProblemSection() {
  const text = useText();
  return (
    <section aria-labelledby="prob-h" className="flex flex-col items-center gap-6 py-4 md:py-8">
      <Head id="prob-h" center eyebrow={text("home.probEyebrow")} title={text("home.probTitle")} sub={text("home.probText")} />
      <div className="grid w-full gap-3 sm:grid-cols-3">
        {n(3).map((i) => (
          <div key={i} className={cn(PANEL, "flex flex-col gap-2 p-5")}>
            <b className="bg-clip-text font-[family-name:var(--font-display)] text-[30px] font-bold leading-none tracking-[-.03em] text-transparent" style={{ backgroundImage: "var(--gold-gradient)" }}>{text(`home.prob${i}Big`)}</b>
            <p className="m-0 text-[14px] leading-relaxed text-muted">{text(`home.prob${i}Text`)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

const ROWS: { href: string; tone: Exclude<Tone, "brand" | "neutral">; tone2: Exclude<Tone, "brand" | "neutral"> }[] = [
  { href: "/create/music", tone: "music", tone2: "photo" },
  { href: "/create/copy", tone: "copy", tone2: "recreate" },
  { href: "/create/vlog", tone: "talk", tone2: "story" },
];

function FeatureArt({ i, text }: { i: number; text: TextFunction }) {
  const r = ROWS[i - 1];
  if (i === 1) return (
    <div className="flex w-full flex-col items-center gap-5">
      <div className="flex w-full items-start justify-center gap-4"><Reel tone={r.tone} cap={text("home.mockBeat")} className="w-[42%] max-w-[170px]" /><Reel tone={r.tone2} cap={text("home.mockMove")} className="mt-8 w-[42%] max-w-[170px] [animation-delay:-3s]" /></div>
      <div className="flex h-10 items-end gap-1" aria-hidden>{n(18).map((b) => <i key={b} className="w-1.5 origin-bottom animate-sx-beat rounded-full bg-accent motion-reduce:animate-none" style={{ height: `${30 + ((b * 37) % 70)}%`, animationDelay: `${-(b % 6) * 0.12}s` }} />)}</div>
    </div>
  );
  if (i === 2) return (
    <div className="flex w-full items-center justify-center gap-3 sm:gap-5">
      <Reel tone={r.tone} still className="w-[38%] max-w-[160px] saturate-50" />
      <Icon name="arrow" size={28} color="var(--accent)" />
      <Reel tone={r.tone2} className="w-[38%] max-w-[160px]" />
    </div>
  );
  return (
    <div className="flex justify-center">
      <Reel tone={r.tone} className="w-[60%] max-w-[240px]">
        <span className="absolute inset-x-0 top-[20%] text-center font-[family-name:var(--font-display)] text-[22px] font-extrabold uppercase text-white">3 <span className="rounded-lg bg-accent px-2 text-on-accent">tips</span></span>
      </Reel>
    </div>
  );
}

export function FeaturesSection({ features }: { features: Features }) {
  const text = useText();
  const small = [{ i: 4, href: "/create/photo", icon: "image" }, { i: 5, href: "/create/story", icon: "book" }, { i: 6, href: "/templates", icon: "grid" }].filter((c) => linkOn(c.href, features));
  return (
    <section aria-labelledby="feat-h" className="flex flex-col gap-8 md:gap-12" id="features">
      <Head id="feat-h" eyebrow={text("home.featEyebrow")} title={text("home.featTitle")} sub={text("home.featSub")} />
      {n(3).filter((i) => linkOn(ROWS[i - 1].href, features)).map((i, k) => (
        <article key={i} className="grid items-center gap-6 md:grid-cols-2 md:gap-12">
          <div className={cn("flex flex-col items-start gap-4", k % 2 === 1 && "md:order-2")}>
            <span className="rounded-full border border-accent/25 bg-accent/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-[.14em] text-accent">0{i} · {text(`home.f${i}Tag`)}</span>
            <h3 className="m-0 font-[family-name:var(--font-display)] text-[clamp(24px,3.2vw,36px)] font-semibold leading-[1.08] tracking-[-.03em]">{text(`home.f${i}Title`)}</h3>
            <p className="m-0 text-[15px] leading-[1.7] text-muted">{text(`home.f${i}Text`)}</p>
            <ul className="m-0 grid list-none gap-2 p-0 text-[14.5px]">
              {n(4).map((p) => <li key={p} className="flex gap-2.5"><Icon name="check" size={18} color="var(--accent)" /><span>{text(`home.f${i}P${p}`)}</span></li>)}
            </ul>
            <Button href={ROWS[i - 1].href} reload icon="plus">{text(`home.f${i}Button`)}</Button>
          </div>
          <div className={cn(PANEL, "overflow-hidden p-5 md:p-7", k % 2 === 1 && "md:order-1")}><FeatureArt i={i} text={text} /></div>
        </article>
      ))}
      {small.length > 0 && (
        <div className="grid gap-3 md:grid-cols-3">
          {small.map(({ i, href, icon }) => (
            <Link key={i} href={href} className={cn(PANEL, "group flex flex-col gap-2.5 p-5 transition-[border-color,translate] duration-200 hover:-translate-y-0.5 hover:border-accent/50")}>
              <span className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[.14em] text-accent"><Icon name={icon} size={16} />0{i} · {text(`home.f${i}Tag`)}</span>
              <b className="font-[family-name:var(--font-display)] text-[20px] font-semibold tracking-[-.02em]">{text(`home.f${i}Title`)}</b>
              <p className="m-0 text-[14px] leading-relaxed text-muted">{text(`home.f${i}Text`)}</p>
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}

export function StudioSection() {
  const text = useText();
  return (
    <section aria-labelledby="studio-h" className="grid items-center gap-6 md:grid-cols-[1fr_1.1fr] md:gap-10">
      <div className="flex flex-col gap-4">
        <Head id="studio-h" eyebrow={text("home.studioEyebrow")} title={text("home.studioTitle")} sub={text("home.studioText")} />
        <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 text-[14px] sm:grid-cols-2">
          {n(8).map((t) => <li key={t} className="flex gap-2"><Icon name="check" size={17} color="var(--accent)" />{text(`home.studioT${t}`)}</li>)}
        </ul>
      </div>
      <div className={cn(PANEL, "flex flex-col gap-3 p-4")} aria-hidden>
        <div className="flex gap-3">
          <Reel tone="photo" still className="w-[38%] max-w-[150px]" />
          <div className="flex flex-1 flex-col gap-2 text-[13px]">
            <span className="self-end rounded-[14px_14px_4px_14px] bg-accent/15 px-3 py-2 font-semibold text-accent">{text("home.studioAsk")}</span>
            <span className="self-start rounded-[14px_14px_14px_4px] bg-surface-2 px-3 py-2">{text("home.studioReply")}</span>
          </div>
        </div>
        <div className="relative flex flex-col gap-1.5 rounded-2xl bg-surface-2 p-2.5">
          <span className="absolute inset-y-1 left-[58%] w-0.5 animate-pulse rounded bg-accent motion-reduce:animate-none" />
          <div className="flex h-8 gap-1">{(["music", "photo", "talk", "copy", "story"] as const).map((t, i) => <i key={t} className="rounded-md" style={{ flex: [3, 2, 4, 2, 3][i], background: toneBackground(t) }} />)}</div>
          <div className="flex h-6 items-center gap-[2px]">{n(48).map((b) => <i key={b} className="flex-1 rounded-full bg-accent/50" style={{ height: `${25 + ((b * 53) % 75)}%` }} />)}</div>
        </div>
      </div>
    </section>
  );
}

export function WhySection() {
  const text = useText();
  const icons = ["music", "chat", "shield", "eye", "check", "coins"];
  return (
    <section aria-labelledby="why-h" className="flex flex-col gap-6" id="why">
      <Head id="why-h" center eyebrow={text("home.whyEyebrow")} title={text("home.whyTitle")} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {n(6).map((i) => (
          <div key={i} className={cn(PANEL, "flex flex-col gap-2.5 p-5")}>
            <span className="grid size-10 place-items-center rounded-2xl bg-accent/12 text-accent"><Icon name={icons[i - 1]} size={20} /></span>
            <b className="text-[16.5px]">{text(`home.why${i}Title`)}</b>
            <p className="m-0 text-[14px] leading-relaxed text-muted">{text(`home.why${i}Text`)}</p>
          </div>
        ))}
      </div>
      <div className={cn(PANEL, "overflow-x-auto")}>
        <table className="w-full min-w-[520px] border-collapse text-left text-[14px]">
          <thead><tr className="border-b border-border">{n(3).map((c) => <th key={c} scope="col" className={cn("px-5 py-3.5 font-extrabold", c === 2 && "text-muted", c === 3 && "text-accent")}>{text(`home.cmpHead${c}`)}</th>)}</tr></thead>
          <tbody>
            {n(5).map((r) => (
              <tr key={r} className="border-b border-border last:border-0">
                <th scope="row" className="px-5 py-3 font-semibold">{text(`home.cmp${r}a`)}</th>
                <td className="px-5 py-3 text-muted">{text(`home.cmp${r}b`)}</td>
                <td className={cn("px-5 py-3", r === 5 && "font-extrabold text-accent")}>{text(`home.cmp${r}c`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function HowSection() {
  const text = useText();
  return (
    <section aria-labelledby="how-h" className="grid items-center gap-6 md:grid-cols-2 md:gap-12" id="how">
      <div className={cn(PANEL, "order-2 grid grid-cols-2 gap-3 p-4 md:order-1 md:p-6")} aria-hidden>
        <div className="flex flex-col gap-2"><Reel tone="photo" still className="w-full brightness-75 saturate-[.3]" /><span className="text-center text-[12px] font-bold text-muted">{text("home.howBefore")}</span></div>
        <div className="flex flex-col gap-2"><Reel tone="photo" className="w-full saturate-150" cap={text("home.mockMove")} /><span className="text-center text-[12px] font-bold text-accent">{text("home.howAfter")}</span></div>
      </div>
      <div className="order-1 flex flex-col gap-4 md:order-2">
        <Head id="how-h" eyebrow={text("home.howEyebrow")} title={text("home.howTitle")} />
        <ol className="m-0 grid list-none gap-2.5 p-0">
          {n(3).map((i) => (
            <li key={i} className={cn(PANEL, "flex items-center gap-4 rounded-2xl px-4 py-3.5")}>
              <b className="font-[family-name:var(--font-display)] text-[28px] font-bold text-accent">{i}</b>
              <span><b className="text-[15px]">{text(`home.how${i}Title`)}</b><p className="m-0 text-[13.5px] text-muted">{text(`home.how${i}Text`)}</p></span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function WhoSection() {
  const text = useText();
  const icons = ["star", "bag", "heart", "book"];
  return (
    <section aria-labelledby="who-h" className="flex flex-col gap-6">
      <Head id="who-h" eyebrow={text("home.whoEyebrow")} title={text("home.whoTitle")} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {n(4).map((i) => (
          <div key={i} className={cn(PANEL, "flex flex-col gap-2 p-5")}>
            <Icon name={icons[i - 1]} size={22} color="var(--accent)" />
            <b className="text-[16px]">{text(`home.who${i}Title`)}</b>
            <p className="m-0 text-[13.5px] leading-relaxed text-muted">{text(`home.who${i}Text`)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** the rest of the app, so nobody misses it: Invite & earn, My Reels, Brands, Voices, Trends, Guides */
export function MoreSection({ features }: { features: Features }) {
  const text = useText();
  const cards = [
    { href: "/rewards", icon: "gift", title: text("nav.rewardsLink"), line: text("home.more1Text") },
    { href: "/reels", icon: "reels", title: text("nav.reels"), line: text("home.more2Text") },
    { href: "/brands", icon: "star", title: text("nav.brands"), line: text("home.more3Text") },
    { href: "/voices", icon: "mic", title: text("nav.voices"), line: text("home.more4Text") },
    { href: "/trends", icon: "trend", title: text("home.more5Title"), line: text("home.more5Text") },
    { href: "/guides", icon: "book", title: text("legal.guides"), line: text("home.more6Text") },
  ].filter((c) => linkOn(c.href, features));
  if (!cards.length) return null;
  return (
    <section aria-labelledby="more-h" className="flex flex-col gap-5">
      <Head id="more-h" eyebrow={text("home.moreEyebrow")} title={text("home.moreTitle")} />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <Link key={c.href} href={c.href} className={cn(PANEL, "group flex items-start gap-3.5 p-4 transition-[border-color,translate] duration-200 hover:-translate-y-0.5 hover:border-accent/50")}>
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-accent/12 text-accent"><Icon name={c.icon} size={21} /></span>
            <span className="flex min-w-0 flex-col gap-1"><b className="flex items-center gap-1.5 text-[15px] group-hover:text-accent">{c.title}<Icon name="chevron" size={15} /></b><span className="text-[13px] leading-relaxed text-muted">{c.line}</span></span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function FaqSection() {
  const text = useText();
  return (
    <section aria-labelledby="faq-h" className="mx-auto flex w-full max-w-3xl flex-col gap-4" id="faq">
      <Head id="faq-h" eyebrow={text("home.faqEyebrow")} title={text("home.faqTitle")} />
      {n(6).map((i) => (
        <details key={i} className={cn(PANEL, "group rounded-2xl px-5 py-4")} open={i === 1}>
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-[15px] font-bold [&::-webkit-details-marker]:hidden">
            {text(`home.faq${i}Q`)}<span className="transition-transform group-open:rotate-180"><Icon name="down" size={18} /></span>
          </summary>
          <p className="m-0 mt-2.5 text-[14px] leading-[1.7] text-muted">{text(`home.faq${i}A`)}</p>
        </details>
      ))}
    </section>
  );
}

export function FinalCta({ href }: { href: string }) {
  const text = useText();
  return (
    <section aria-labelledby="cta-h" className="relative isolate overflow-hidden rounded-[28px] border border-accent/30 px-5 py-12 text-center md:py-16">
      <div aria-hidden className="absolute inset-0 -z-10 bg-[radial-gradient(60%_80%_at_20%_0%,color-mix(in_srgb,var(--accent)_22%,transparent),transparent),radial-gradient(50%_70%_at_90%_100%,rgba(139,108,255,.18),transparent)]" />
      <div className="mx-auto flex max-w-2xl flex-col items-center gap-4">
        <div className="flex h-9 items-end gap-1" aria-hidden>{n(14).map((b) => <i key={b} className="w-1.5 origin-bottom animate-sx-beat rounded-full bg-accent motion-reduce:animate-none" style={{ height: `${35 + ((b * 41) % 65)}%`, animationDelay: `${-(b % 5) * 0.14}s` }} />)}</div>
        <h2 id="cta-h" className={H2}>{text("home.ctaTitle")}</h2>
        <p className="m-0 text-[15px] text-muted">{text("home.ctaText")}</p>
        <Button href={href} reload size="lg" icon="plus">{text("home.ctaButton")}</Button>
      </div>
    </section>
  );
}
