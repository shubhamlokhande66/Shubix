"use client";

import Link from "next/link";
import { Icon } from "@/components/atoms/Icon";
import { Logo } from "@/components/atoms/Logo";
import { CreditPill } from "@/components/molecules/CreditPill";
import { LangSwitch } from "@/components/molecules/LangSwitch";
import { NotificationBell } from "@/components/molecules/NotificationBell";
import { StoreBadges } from "@/components/molecules/StoreBadges";
import { useList, useText } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { useTheme } from "@/lib/useTheme";
import { linkOn, type Features } from "@shubix/core/lib/features-list";

/** Home, as the mockup draws it (canvas "Shubix 2026 redesign", board "Home · computer" and its phone view): the same
 * sections, classes (app/sx.css) and order. Every word is a text of Admin → CMS → Home, in the switch's language;
 * a section that opens a page is left out when that page is off. */

const n = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
const WRAP = "relative mx-auto w-full max-w-[1280px] px-4 md:px-8";

/** a Reel drawn as a picture (scene 1–6), with an optional caption: words, then the gold word */
export function SxReel({ scene, cap, gold, dur, tag, person = true, className, style }: { scene: number; cap?: string; gold?: string; dur?: string; tag?: React.ReactNode; person?: boolean; className?: string; style?: React.CSSProperties }) {
  return (
    <div aria-hidden className={cn("sx-reel", className)} style={style}>
      <div className={`scene s${scene}`} />
      {person && <div className="sx-person" />}
      {tag && <span className="tag">{tag}</span>}
      {(cap || gold) && <div className="cap">{cap} {gold && <em>{gold}</em>}</div>}
      {dur && <span className="dur">{dur}</span>}
    </div>
  );
}

const Beats = ({ count, className }: { count: number; className?: string }) => <div className={cn("sx-beats", className)} aria-hidden>{n(count).map((i) => <i key={i} />)}</div>;

/** the page's own top bar (the mockup's): logo, its sections, language, look, and sign in or the person's credits */
export function HomeHeader({ signedIn, credits, onMenu }: { signedIn: boolean; credits: number | null; onMenu: () => void }) {
  const text = useText(), { theme, setPref } = useTheme(), dark = theme === "dark";
  const links: [string, string][] = [["#features", text("home.featEyebrow")], ["#why", text("home.whyEyebrow")], ["#how", text("home.howEyebrow")], ["/templates", text("nav.templates")], ["/pricing", text("legal.pricing")], ["#faq", text("home.faqEyebrow")]];
  return (
    <header className="sx-glass sticky top-0 z-30 border-x-0 border-t-0">
      <div className="mx-auto flex max-w-[1280px] items-center gap-3 px-4 py-2.5 md:gap-6 md:px-8 md:py-3.5">
        <button type="button" onClick={onMenu} aria-label={text("common.openMenu")} className="sx-thm md:hidden"><Icon name="menu" size={19} /></button>
        <Link href="/" aria-label="Shubix home" className="shrink-0"><Logo height={40} /></Link>
        <nav aria-label="Home" className="hidden flex-wrap gap-5 text-[14px] font-bold lg:flex">
          {links.map(([href, label], i) => <a key={href} href={href} className={cn("transition-colors hover:text-accent", i ? "sx-muted" : "")}>{label}</a>)}
        </nav>
        <div className="flex-1" />
        <span className="hidden md:contents"><LangSwitch /></span>
        <button type="button" className="sx-thm" onClick={() => setPref(dark ? "light" : "dark")} aria-label={text(dark ? "look.toLight" : "look.toDark")} title={text(dark ? "look.toLight" : "look.toDark")}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><circle cx="12" cy="12" r="8" /><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" /></svg>
        </button>
        {signedIn ? (
          <>
            {credits !== null && <span className="hidden sm:contents"><CreditPill balance={credits} /></span>}
            <NotificationBell />
            <Link href="/reels" className="sx-btn sx-btn-gold sx-btn-sm hidden sm:inline-flex">{text("nav.reels")}</Link>
          </>
        ) : (
          <>
            <Link href="/login" className="sx-btn sx-btn-ghost sx-btn-sm hidden sm:inline-flex">{text("auth.signIn")}</Link>
            <a href="/create/music" className="sx-btn sx-btn-gold sx-btn-sm">{text("pricing.startFree")}</a>
          </>
        )}
      </div>
    </header>
  );
}

export function HomeHero() {
  const text = useText();
  return (
    <section className={cn(WRAP, "flex flex-wrap items-center gap-10 py-10 md:gap-14 md:py-[72px]")}>
      <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-5 md:gap-6">
        <span className="sx-badge live sx-rise self-start">{text("home.heroTag")}</span>
        <h1 className="sx-rise sx-d1 text-[clamp(38px,6.2vw,72px)] leading-[.98]">{text("home.hero1")}<br /><span className="sx-grad">{text("home.hero2")} {text("home.hero3")}</span></h1>
        <p className="sx-rise sx-d2 sx-muted max-w-[560px] text-[16px] leading-[1.6] md:text-[19px]">{text("home.heroText")}</p>
        <div className="sx-rise sx-d3 flex flex-wrap gap-3">
          <a href="/create/music" className="sx-btn sx-btn-gold sx-btn-lg">{text("home.heroButton")}</a>
          <a href="#how" className="sx-btn sx-btn-ghost sx-btn-lg">{text("home.howEyebrow")}</a>
        </div>
        <div className="sx-rise sx-d4 sx-muted flex flex-wrap gap-x-5 gap-y-2 text-[13px]">{n(3).map((i) => <span key={i}>✓ {text(`home.step${i}`)}</span>)}</div>
      </div>
      <div aria-hidden className="relative mx-auto h-[440px] w-full max-w-[560px] flex-[1_1_440px] md:h-[560px]">
        <div className="sx-ring sx-floaty absolute left-[25%] top-0 w-[48%] max-w-[270px]"><div className="p-2.5"><SxReel scene={3} cap={text("home.cmp1a")} dur="0:24" tag={<span className="sx-badge">{text("home.f1Tag")}</span>} /></div></div>
        <SxReel scene={2} cap="Goa" gold="vlog" dur="0:18" className="sx-floaty absolute left-0 top-[22%] w-[31%] max-w-[170px] [animation-delay:-2s]" style={{ rotate: "-6deg" }} />
        <SxReel scene={5} cap="3" gold="tips" dur="0:31" className="sx-floaty absolute right-0 top-[13%] w-[33%] max-w-[180px] [animation-delay:-4s]" style={{ rotate: "5deg" }} />
        <div className="sx-glass absolute bottom-6 left-[4%] flex items-center gap-3.5 rounded-[18px] px-4 py-3.5">
          <Beats count={10} />
          <div><b className="text-[14px]">{text("home.heroBpm")}</b><p className="sx-dim text-[12px]">{text("home.heroCuts")}</p></div>
        </div>
        <div className="sx-glass absolute bottom-[90px] right-1 w-[220px] rounded-[18px] px-3.5 py-3 max-sm:hidden">
          <p className="sx-eyebrow text-[10px]">{text("home.f2Tag")}</p>
          <p className="mt-1 text-[13px]">{text("home.heroMatched")}</p>
          <div className="sx-bar mt-2.5"><i style={{ width: "92%" }} /></div>
        </div>
      </div>
    </section>
  );
}

const MARQUEE: [number, string, string, string, boolean][] = [[1, "Shaadi", "highlights", "0:29", true], [4, "Gym", "PR", "0:15", false], [6, "Café", "opening", "0:22", true], [2, "Trek to", "Kedarkantha", "0:40", false], [5, "Recipe in", "60 s", "0:58", true], [3, "Garba", "night", "0:19", false]];
export function ReelMarquee() {
  return (
    <section aria-hidden className="relative pb-10 pt-2">
      <div className="sx-marquee"><div className="track">
        {[...MARQUEE, ...MARQUEE].map(([s, c, g, d, p], i) => <SxReel key={i} scene={s} cap={c} gold={g} dur={d} person={p} className="w-[150px] md:w-[170px] [&_.cap]:text-[13px]" />)}
      </div></div>
    </section>
  );
}

const WAY_CLASS: Record<string, string> = { music: "g-music", talk: "g-talk", photo: "g-photo", copy: "g-copy", template: "g-tpl", recreate: "g-reels", story: "g-story", brand: "g-music", neutral: "g-reels" };
/** the ways to make a Reel (the administrator's cards, Admin → CMS → Home → Create Your Reel), one colour each */
export function WaysSection({ features }: { features: Features }) {
  const text = useText(), cards = useList("home.cards").filter((c) => c.title && c.link && (!c.link.startsWith("/") || linkOn(c.link, features)));
  if (!cards.length) return null;
  return (
    <section aria-labelledby="ways-h" className={cn(WRAP, "flex flex-col gap-4 py-6")}>
      <h2 id="ways-h" className="text-[clamp(24px,3vw,32px)]">{text("home.createTitle")}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {cards.map((c) => {
          const full = !c.link.startsWith("/") || c.link.startsWith("/create");
          const body = <><span className="ico"><Icon name={c.icon || "sparkle"} size={22} color="#fff" /></span><b>{c.title}</b><span>{c.text}</span></>;
          const cls = cn("sx-way", WAY_CLASS[c.tone || "brand"] ?? "g-music");
          return full ? <a key={c.id} href={c.link} className={cls}>{body}</a> : <Link key={c.id} href={c.link} className={cls}>{body}</Link>;
        })}
      </div>
    </section>
  );
}

/** a section of the app's own (drafts, saved Reels, templates, tips, reviews) inside the page's width */
export function Band({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn(WRAP, "py-4", className)}>{children}</div>;
}

export function ProblemSection() {
  const text = useText();
  return (
    <section aria-labelledby="prob-h" className="relative mx-auto flex max-w-[1080px] flex-col items-center gap-4 px-4 py-12 text-center md:px-8 md:py-[50px]">
      <p className="sx-eyebrow">{text("home.probEyebrow")}</p>
      <h2 id="prob-h" className="max-w-[900px] text-[clamp(26px,3.6vw,44px)]">{text("home.probTitle")}</h2>
      <p className="sx-muted max-w-[820px] text-[16px] leading-[1.7] md:text-[17px]">{text("home.probText")}</p>
      <div className="mt-2.5 grid w-full gap-4 sm:grid-cols-3">
        {n(3).map((i) => (
          <div key={i} className="sx-panel p-[22px] text-left">
            <b className="sx-gold font-[family-name:var(--font-display)] text-[30px] font-extrabold md:text-[34px]">{text(`home.prob${i}Big`)}</b>
            <p className="sx-muted mt-1.5 text-[14px] leading-relaxed">{text(`home.prob${i}Text`)}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

const ROW_LOOK = [
  { href: "/create/music", badge: "bg-[rgba(139,108,255,.18)] text-[#a48fff]" },
  { href: "/create/copy", badge: "bg-[rgba(255,79,154,.16)] text-[#ff6fa8]" },
  { href: "/create/vlog", badge: "bg-[rgba(47,214,240,.14)] text-[#22b3cc]" },
];
function RowArt({ i }: { i: number }) {
  const text = useText();
  if (i === 1) return (
    <div className="sx-panel grid gap-4 rounded-[28px] p-[22px]">
      <div className="flex justify-center gap-3.5"><SxReel scene={1} cap="On" gold="beat" className="w-[42%] max-w-[160px]" /><SxReel scene={3} cap="The" gold="drop" className="mt-[30px] w-[42%] max-w-[160px]" /></div>
      <Beats count={16} className="h-10 justify-center" />
    </div>
  );
  if (i === 2) return (
    <div className="sx-panel flex items-center justify-center gap-3.5 rounded-[28px] p-[22px]">
      <SxReel scene={3} className="w-[40%] max-w-[150px]" tag={<span className="sx-badge bg-black/60 text-[#f6f3ec]">{text("home.cmpHead2")}</span>} />
      <b className="sx-gold font-[family-name:var(--font-display)] text-[30px] font-extrabold">→</b>
      <SxReel scene={5} className="w-[40%] max-w-[150px]" tag={<span className="sx-badge">Shubix</span>} />
    </div>
  );
  return (
    <div className="sx-panel flex justify-center rounded-[28px] p-[22px]">
      <div aria-hidden className="sx-reel w-[60%] max-w-[230px]">
        <div className="scene s6" /><div className="sx-person" style={{ height: "70%", width: "74%" }} />
        <div className="absolute inset-x-0 top-[22%] text-center font-[family-name:var(--font-display)] text-[22px] font-black uppercase leading-none">3 <span className="rounded-lg bg-[#ebc66e] px-2 text-[#1a1405]">tips</span></div>
        <div className="absolute inset-x-[10%] bottom-[16%] text-center text-[14px] font-extrabold"><span className="rounded-[8px] bg-[rgba(17,17,17,.85)] px-2.5 py-1">subah <u className="decoration-[#ebc66e] decoration-[3px]">jaldi</u> utho</span></div>
      </div>
    </div>
  );
}

export function FeaturesSection({ features }: { features: Features }) {
  const text = useText();
  const rows = n(3).filter((i) => linkOn(ROW_LOOK[i - 1].href, features));
  const small = [{ i: 4, href: "/create/photo", badge: "bg-[rgba(255,154,61,.16)] text-[#e58a2e]" }, { i: 5, href: "/create/story", badge: "bg-[rgba(46,230,176,.14)] text-[#1fb489]" }, { i: 6, href: "/templates", badge: "bg-[rgba(178,60,255,.16)] text-[#b06ae8]" }].filter((c) => linkOn(c.href, features));
  return (
    <>
      <section id="features" aria-labelledby="feat-h" className={cn(WRAP, "flex flex-col gap-3.5 pb-5 pt-14 md:pt-[60px]")}>
        <p className="sx-eyebrow">{text("home.featEyebrow")}</p>
        <h2 id="feat-h" className="text-[clamp(28px,4vw,48px)]">{text("home.featTitle")}</h2>
        <p className="sx-muted max-w-[760px] text-[16px] md:text-[17px]">{text("home.featSub")}</p>
      </section>
      {rows.map((i, k) => (
        <section key={i} aria-label={text(`home.f${i}Tag`)} className={cn(WRAP, "grid items-center gap-8 py-[30px] md:grid-cols-2 md:gap-12")}>
          <div className={cn("flex flex-col items-start gap-3.5", k % 2 === 1 && "md:order-2")}>
            <span className={cn("sx-badge", ROW_LOOK[i - 1].badge)}>0{i} · {text(`home.f${i}Tag`)}</span>
            <h3 className="text-[clamp(24px,2.8vw,36px)]">{text(`home.f${i}Title`)}</h3>
            <p className="sx-muted text-[16px] leading-[1.7]">{text(`home.f${i}Text`)}</p>
            <ul className="m-0 grid list-none gap-2 p-0 text-[15px]">{n(4).map((p) => <li key={p}>✓ {text(`home.f${i}P${p}`)}</li>)}</ul>
            <a href={ROW_LOOK[i - 1].href} className="sx-btn sx-btn-gold">{text(`home.f${i}Button`)}</a>
          </div>
          <div className={cn(k % 2 === 1 && "md:order-1")}><RowArt i={i} /></div>
        </section>
      ))}
      {small.length > 0 && (
        <section aria-label={text("home.featEyebrow")} className={cn(WRAP, "grid gap-4 pb-[50px] pt-[30px] md:grid-cols-3")}>
          {small.map(({ i, href, badge }) => (
            <Link key={i} href={href} className="sx-panel grid content-start gap-2.5 p-[22px] transition-transform duration-200 hover:-translate-y-1">
              <span className={cn("sx-badge justify-self-start", badge)}>0{i} · {text(`home.f${i}Tag`)}</span>
              <b className="font-[family-name:var(--font-display)] text-[22px] font-extrabold">{text(`home.f${i}Title`)}</b>
              <p className="sx-muted text-[14px] leading-[1.65]">{text(`home.f${i}Text`)}</p>
            </Link>
          ))}
        </section>
      )}
    </>
  );
}

export function StudioSection() {
  const text = useText();
  return (
    <section aria-labelledby="studio-h" className={cn(WRAP, "flex flex-wrap items-center gap-10 py-10")}>
      <div className="flex min-w-0 flex-[1_1_440px] flex-col gap-3.5">
        <p className="sx-eyebrow">{text("home.studioEyebrow")}</p>
        <h2 id="studio-h" className="text-[clamp(26px,3.4vw,42px)]">{text("home.studioTitle")}</h2>
        <p className="sx-muted text-[16px] leading-[1.7]">{text("home.studioText")}</p>
        <div className="grid grid-cols-1 gap-2.5 text-[14px] sm:grid-cols-2">{n(8).map((t) => <span key={t}>✓ {text(`home.studioT${t}`)}</span>)}</div>
      </div>
      <div aria-hidden className="sx-panel grid min-w-0 flex-[1_1_480px] gap-3 rounded-[26px] p-4">
        <div className="flex gap-3">
          <SxReel scene={2} cap="Best" gold="sunset" className="w-[130px] flex-none md:w-[150px] [&_.cap]:text-[14px]" />
          <div className="grid flex-1 content-start gap-2 text-[13px]">
            <div className="justify-self-end rounded-[14px_14px_4px_14px] bg-[rgba(235,198,110,.16)] px-3 py-2 text-accent">{text("home.studioAsk")}</div>
            <div className="rounded-[14px_14px_14px_4px] bg-surface-2 px-3 py-2"><span className="sx-typing">{text("home.studioReply")}</span></div>
          </div>
        </div>
        <div className="relative grid gap-1.5">
          <div className="sx-playhead" />
          <div className="sx-trk">{([[1, 3], [2, 2], [3, 4], [4, 2], [5, 3]] as const).map(([s, w]) => <i key={s} className={`s${s}`} style={{ "--w": w } as React.CSSProperties} />)}</div>
          <div className="sx-wave" />
        </div>
      </div>
    </section>
  );
}

export function WhySection() {
  const text = useText();
  return (
    <section id="why" aria-labelledby="why-h" className={cn(WRAP, "flex flex-col gap-6 py-14 md:py-[60px]")}>
      <div className="flex flex-col items-center gap-3 text-center"><p className="sx-eyebrow">{text("home.whyEyebrow")}</p><h2 id="why-h" className="text-[clamp(28px,4vw,48px)]">{text("home.whyTitle")}</h2></div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {n(6).map((i) => <div key={i} className="sx-panel grid gap-2 p-[22px] transition-transform duration-200 hover:-translate-y-1"><b className="text-[17px]">{text(`home.why${i}Title`)}</b><p className="sx-muted text-[14px] leading-[1.65]">{text(`home.why${i}Text`)}</p></div>)}
      </div>
      <div className="sx-panel overflow-x-auto rounded-[22px] p-0">
        <table className="w-full min-w-[540px] border-collapse text-left text-[14px]">
          <thead><tr className="border-b border-[var(--line1)] font-extrabold"><th className="px-5 py-3.5">{text("home.cmpHead1")}</th><th className="sx-dim px-5 py-3.5">{text("home.cmpHead2")}</th><th className="sx-gold px-5 py-3.5">{text("home.cmpHead3")}</th></tr></thead>
          <tbody>{n(5).map((r) => (
            <tr key={r} className="border-b border-[var(--line1)] last:border-0"><th scope="row" className="px-5 py-3 font-semibold">{text(`home.cmp${r}a`)}</th><td className="sx-muted px-5 py-3">{text(`home.cmp${r}b`)}</td><td className={cn("px-5 py-3", r === 5 && "sx-gold font-extrabold")}>{text(`home.cmp${r}c`)}</td></tr>
          ))}</tbody>
        </table>
      </div>
    </section>
  );
}

export function HowSection() {
  const text = useText();
  return (
    <section id="how" aria-labelledby="how-h" className={cn(WRAP, "grid items-center gap-10 py-10 md:grid-cols-2 md:gap-12")}>
      <div className="sx-panel relative order-2 overflow-hidden rounded-[26px] p-[22px] md:order-1">
        <p className="sx-eyebrow mb-3.5">{text("home.howBefore")} → {text("home.howAfter")}</p>
        <div className="grid grid-cols-2 gap-3.5">
          <SxReel scene={2} className="brightness-[.8] saturate-[.3]" tag={<span className="sx-badge bg-black/60 text-[#aba6bc]">{text("home.howBefore")}</span>} />
          <SxReel scene={2} cap="Best" gold="sunset" dur="0:21" tag={<span className="sx-badge">{text("home.howAfter")}</span>} />
        </div>
      </div>
      <div className="order-1 flex flex-col gap-4 md:order-2">
        <p className="sx-eyebrow">{text("home.howEyebrow")}</p>
        <h2 id="how-h" className="text-[clamp(26px,3.4vw,42px)]">{text("home.howTitle")}</h2>
        <div className="grid gap-3">{n(3).map((i) => (
          <div key={i} className="sx-panel flex items-center gap-4 px-[18px] py-4"><b className="sx-gold font-[family-name:var(--font-display)] text-[28px] font-extrabold">{i}</b><div><b>{text(`home.how${i}Title`)}</b><p className="sx-muted text-[14px]">{text(`home.how${i}Text`)}</p></div></div>
        ))}</div>
      </div>
    </section>
  );
}

export function WhoSection() {
  const text = useText();
  return (
    <section aria-labelledby="who-h" className={cn(WRAP, "flex flex-col gap-5 py-12")}>
      <div><p className="sx-eyebrow">{text("home.whoEyebrow")}</p><h2 id="who-h" className="mt-2 text-[clamp(26px,3.4vw,42px)]">{text("home.whoTitle")}</h2></div>
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">{n(4).map((i) => <div key={i} className="sx-panel grid content-start gap-2 p-5"><b className="text-[16px]">{text(`home.who${i}Title`)}</b><p className="sx-muted text-[13px] leading-[1.6]">{text(`home.who${i}Text`)}</p></div>)}</div>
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
    <section aria-labelledby="more-h" className={cn(WRAP, "flex flex-col gap-5 py-10")}>
      <div><p className="sx-eyebrow">{text("home.moreEyebrow")}</p><h2 id="more-h" className="mt-2 text-[clamp(26px,3.4vw,42px)]">{text("home.moreTitle")}</h2></div>
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map((c) => (
          <Link key={c.href} href={c.href} className="sx-panel group flex items-start gap-3.5 p-[18px] transition-transform duration-200 hover:-translate-y-1">
            <span className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-accent transition-transform duration-200 group-hover:scale-110"><Icon name={c.icon} size={21} /></span>
            <span className="grid gap-1"><b className="text-[15px] group-hover:text-accent">{c.title} →</b><span className="sx-muted text-[13px] leading-[1.6]">{c.line}</span></span>
          </Link>
        ))}
      </div>
    </section>
  );
}

export function AppBand() {
  const text = useText();
  return (
    <section aria-labelledby="app-h" className={cn(WRAP, "py-10")}>
      <div className="sx-panel flex flex-wrap items-center gap-8 rounded-[28px] p-6 md:p-[30px]" style={{ background: "linear-gradient(140deg, rgba(139,108,255,.2), rgba(255,79,154,.12) 60%, var(--surface))" }}>
        <div className="grid flex-[1_1_320px] gap-2.5">
          <p className="sx-eyebrow">Android</p>
          <h2 id="app-h" className="text-[clamp(26px,3vw,36px)]">{text("store.title")}</h2>
          <p className="sx-muted text-[15px] leading-[1.7]">{text("store.sub")}</p>
          <StoreBadges />
        </div>
        <div aria-hidden className="mx-auto flex gap-3"><SxReel scene={4} className="sx-floaty w-[120px] md:w-[130px]" /><SxReel scene={6} className="sx-floaty mt-[30px] w-[120px] [animation-delay:-3s] md:w-[130px]" /></div>
      </div>
    </section>
  );
}

export function FaqSection() {
  const text = useText();
  return (
    <section id="faq" aria-labelledby="faq-h" className="relative mx-auto flex max-w-[1080px] flex-col gap-3.5 px-4 py-12 md:px-8 md:py-[50px]">
      <p className="sx-eyebrow">{text("home.faqEyebrow")}</p>
      <h2 id="faq-h" className="text-[clamp(26px,3.4vw,40px)]">{text("home.faqTitle")}</h2>
      {n(6).map((i) => (
        <details key={i} className="sx-panel sx-faq px-5 py-4" open={i === 1}>
          <summary className="flex cursor-pointer items-center justify-between gap-3 font-bold">{text(`home.faq${i}Q`)}<span className="sx-faq-i sx-gold text-[22px] leading-none transition-transform duration-200">+</span></summary>
          <p className="sx-muted mt-2 text-[14px] leading-[1.7]">{text(`home.faq${i}A`)}</p>
        </details>
      ))}
    </section>
  );
}

export function FinalCta() {
  const text = useText();
  return (
    <section aria-labelledby="cta-h" className={cn(WRAP, "pb-[72px] pt-[30px]")}>
      <div className="sx-ring"><div className="relative flex flex-col items-center gap-[18px] overflow-hidden px-6 py-12 text-center md:px-10 md:py-14">
        <Beats count={14} className="h-10" />
        <h2 id="cta-h" className="max-w-[760px] text-[clamp(28px,4.2vw,52px)]">{text("home.ctaTitle")}</h2>
        <p className="sx-muted text-[16px] md:text-[17px]">{text("home.ctaText")}</p>
        <a href="/create/music" className="sx-btn sx-btn-gold sx-btn-lg">{text("home.ctaButton")}</a>
      </div></div>
    </section>
  );
}

export function HomeFooter({ features }: { features: Features }) {
  const text = useText();
  const on = ([href]: [string, string]) => linkOn(href, features);
  const cols: [string, [string, string][]][] = [
    [text("home.footMake"), ([["/create/music", text("nav.music")], ["/create/copy", text("nav.copy")], ["/create/vlog", text("nav.vlog")], ["/create/photo", text("nav.photo")], ["/create/story", text("nav.story")]] as [string, string][]).filter(on)],
    [text("home.footLearn"), ([["/guides", text("legal.guides")], ["/blog", "Blog"], ["/trends", text("home.more5Title")], ["/templates", text("nav.templates")]] as [string, string][]).filter(on)],
    [text("home.footCompany"), [["/about", text("legal.about")], ["/pricing", text("legal.pricing")], ["/contact", text("legal.contact")], ["/privacy", text("legal.privacy")], ["/terms", text("legal.terms")], ["/refunds", text("legal.refunds")]]],
  ];
  return (
    <footer className="relative border-t border-[var(--line1)]">
      <div className="mx-auto grid max-w-[1280px] grid-cols-2 gap-6 px-4 py-10 text-[14px] md:grid-cols-4 md:px-8">
        <div className="col-span-2 grid content-start gap-2.5 md:col-span-1"><Logo height={34} /><p className="sx-dim text-[13px] leading-[1.6]">{text("home.footLine")}</p></div>
        {cols.map(([title, links]) => (
          <div key={title} className="grid content-start gap-2"><b>{title}</b>{links.map(([href, label]) => <Link key={href} href={href} className="sx-muted transition-colors hover:text-accent">{label}</Link>)}</div>
        ))}
      </div>
    </footer>
  );
}
