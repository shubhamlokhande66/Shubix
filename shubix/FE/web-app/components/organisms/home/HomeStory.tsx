"use client";

import Link from "next/link";
import { Icon } from "@/components/atoms/Icon";
import { Logo } from "@/components/atoms/Logo";
import { CreditPill } from "@/components/molecules/CreditPill";
import { LangSwitch } from "@/components/molecules/LangSwitch";
import { NotificationBell } from "@/components/molecules/NotificationBell";
import { StoreBadges } from "@/components/molecules/StoreBadges";
import { useText } from "@/hooks/useApi";
import { cn } from "@/lib/cn";
import { useTheme } from "@/lib/useTheme";
import { Reel, WRAP } from "@shubix/ui/home";

/** Home's parts that only the website has: its own top bar (the app has its own bar) and the band that sends people to
 * the Android app. Every other section of Home is shared with the app: Shared/ui/src/home (app/page.tsx). */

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
        <div aria-hidden className="mx-auto flex gap-3"><Reel scene={4} className="sx-floaty w-[120px] md:w-[130px]" /><Reel scene={6} className="sx-floaty mt-[30px] w-[120px] [animation-delay:-3s] md:w-[130px]" /></div>
      </div>
    </section>
  );
}
