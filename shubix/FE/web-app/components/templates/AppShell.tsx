"use client";

import Link from "next/link";
import { usePathname, useRouter, useSelectedLayoutSegment } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { AdminCode } from "@/components/organisms/admin/AdminGate";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { applyTheme } from "@/lib/theme";
import { useTheme } from "@/lib/useTheme";
import { ThemeToggle } from "@/components/molecules/ThemeToggle";
import { LangSwitch } from "@/components/molecules/LangSwitch";
import { applyLang, useLang } from "@/lib/useLang";
import { afterSignOut, noteLast } from "@/lib/returnTo";
import { SignInDialog } from "@/components/organisms/SignInDialog";
import { ReviewPrompt } from "@/components/organisms/ReviewPrompt";
import { Icon } from "@/components/atoms/Icon";
import { Logo } from "@/components/atoms/Logo";
import { GlobalActivity } from "@/components/molecules/GlobalActivity";
import { HomeFooter } from "@shubix/ui/home";
import { WebFoot } from "@/lib/homeKit";
import { EmptyState } from "@/components/molecules/EmptyState";
import { BottomNav } from "@/components/molecules/BottomNav";
import { ProPill } from "@/components/molecules/ProPill";
import { CreditPill } from "@/components/molecules/CreditPill";
import { Avatar } from "@/components/atoms/Avatar";
import { Badge } from "@/components/atoms/Badge";
import { Eyebrow } from "@/components/atoms/Eyebrow";
import { IconButton } from "@/components/atoms/IconButton";
import { cn } from "@/lib/cn";
import { LockBadge } from "@/components/molecules/LockBadge";
import { NoticeCard } from "@/components/molecules/NoticeCard";
import { Card } from "@/components/atoms/Card";
import { ProBanner } from "@/components/molecules/ProBanner";
import { Button } from "@/components/atoms/Button";
import { Spinner } from "@/components/atoms/Spinner";
import { DesktopHeader } from "@/components/organisms/DesktopHeader";
import { NotificationBell } from "@/components/molecules/NotificationBell";
import { InstallApp } from "@/components/molecules/InstallApp";
import { StoreBadges } from "@/components/molecules/StoreBadges";
import { HelpChat } from "@/components/organisms/HelpChat";
import { InstallBanner } from "@/components/molecules/InstallBanner";
import { captureRef, captureSource, sendSourceOnce } from "@/lib/marketing";
import { OfferStrip } from "@/components/molecules/OfferStrip";
import { TOP_SLOT, useCustomTitle } from "@/components/templates/TopBar";
import { useAccess, useAdmin, useCredits, useFeatures, useLockCheck, useMe, useText } from "@/hooks/useApi";
import { lockTag, PAGE_LOCK } from "@shubix/core/lib/plan-locks";
import { usePresence } from "@/lib/usePresence";
import { isHidden, pauseAllMedia } from "@/lib/background";
import { useErrorReport } from "@/lib/useErrorReport";
import { FEATURE_LIST, linkOn, pageFeature } from "@shubix/core/lib/features-list";
import { AUTH_PAGES, GROUPS, TABS, isActive, isStudio, pageMeta, showTabs } from "@shubix/core/lib/nav";
import { isOpen } from "@shubix/core/lib/access";

export { GROUPS, isActive };

// The app's frame, as designed: a Noir sidebar on computers; on phones a top bar (menu or back · title · credits),
// a bottom tab bar on Home, Projects and Editor, and a Noir menu drawer. An administrator sees one Admin dashboard
// button (server/core/admin.ts decides who); the admin tools below are listed in the dashboard, not in the menu.

const FOLD_KEY = "shubix-side-folded";
const foldListeners = new Set<() => void>();
const readFold = () => { try { return localStorage.getItem(FOLD_KEY) === "1"; } catch { return false; } };
/** whether the computer's sidebar is folded to its strip of icons (kept on this device) */
function useSidebarFold(): [boolean, (v: boolean) => void] {
  const v = useSyncExternalStore((fn) => { foldListeners.add(fn); return () => foldListeners.delete(fn); }, readFold, () => false);
  return [v, (next: boolean) => { try { localStorage.setItem(FOLD_KEY, next ? "1" : "0"); } catch { /* private mode */ } foldListeners.forEach((fn) => fn()); }];
}

const PARTNER_PAGE = "/affiliate"; // the partner dashboard: its own page, with its own sign-in (by an emailed code)

/** A page on a higher plan (lib/plan-locks.ts "page:…"): its tag ("Upgrade"), or "". */
function useNavLock() {
  const check = useLockCheck();
  return (href: string) => { const need = PAGE_LOCK[href] && check ? check(PAGE_LOCK[href]) : ""; return need ? lockTag(need) : ""; };
}

type NavItemDef = (typeof GROUPS)[number]["items"][number];
/** One page of the menu (the sidebar, its folded strip and the phone drawer): an icon tile and the name; the page
 * you are on has a glowing gold mark, a filled tile and bold words. `side-lbl`: hidden while the strip is folded. */
function NavItem({ item, pathname, onNavigate, lock, big = false }: { item: NavItemDef; pathname: string; onNavigate?: () => void; lock: string; big?: boolean }) {
  const text = useText(), active = isActive(pathname, item.href), name = item.tk ? text(item.tk) : item.label;
  const Tag = item.fullLoad && !lock ? "a" : Link;
  return (
    <Tag
      href={lock ? "/pricing?need=" + encodeURIComponent(item.href) : item.href}
      onClick={onNavigate}
      title={name}
      aria-current={active ? "page" : undefined}
      className={cn(
        "group relative flex items-center gap-3 rounded-2xl px-1.5 text-[13px] transition-[background,color,box-shadow] duration-200",
        big ? "min-h-[48px]" : "min-h-[44px]",
        "before:absolute before:-left-1.5 before:top-1/2 before:h-0 before:w-[3px] before:-translate-y-1/2 before:rounded-full before:bg-accent before:shadow-[0_0_12px_var(--accent)] before:transition-[height] before:duration-300 before:content-['']",
        active
          ? "bg-[linear-gradient(100deg,color-mix(in_srgb,var(--accent)_16%,transparent),transparent_85%)] font-bold text-foreground before:h-6"
          : "text-muted hover:bg-[color-mix(in_srgb,var(--foreground)_5%,transparent)] hover:text-foreground hover:before:h-3",
      )}
    >
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl transition-[background,color,transform,box-shadow] duration-200 group-active:scale-90",
        active ? "text-on-accent shadow-[0_8px_20px_-8px_var(--brand-glow)] [background:var(--gold-gradient)]" : "bg-[color-mix(in_srgb,var(--foreground)_4%,transparent)] group-hover:scale-105 group-hover:text-accent")}>
        <Icon name={item.icon} size={18} stroke={1.9} />
      </span>
      <span className="side-lbl min-w-0 flex-1 truncate whitespace-nowrap">{name}</span>
      {lock && <span className="side-lbl"><LockBadge /></span>}
    </Tag>
  );
}

/** The sidebar's and the drawer's page list, by group. */
export function NavGroups({ groups, pathname, onNavigate, big = false }: { groups: typeof GROUPS; pathname: string; onNavigate?: () => void; big?: boolean }) {
  const lockOf = useNavLock(), text = useText();
  return (
    <>
      {groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-0.5">
          <Eyebrow className="side-lbl px-2 pb-1.5 pt-4 first:pt-1 text-[10px] font-extrabold tracking-[.2em] text-muted/70">{g.tk ? text(g.tk) : g.title}</Eyebrow>
          <span aria-hidden className="side-rule mx-auto my-2.5 hidden h-px w-8 bg-border" />
          {g.items.map((item) => <NavItem key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} lock={lockOf(item.href)} big={big} />)}
        </div>
      ))}
    </>
  );
}

/** Phones: the Noir drawer with every page (design: Menu). */
/** Only an administrator sees it: opens the admin dashboard (its daily code first, when due). */
export function AdminButton({ onClick }: { onClick?: () => void }) {
  const text = useText();
  return (
    <Button href="/admin" onClick={onClick} variant="secondary" icon="admin" full className="!border-accent/70 text-accent">
      {text("common.adminDashboard")}
    </Button>
  );
}

function Drawer({ open, onClose, groups, pathname, admin, email, credits, onSignOut }: {
  open: boolean;
  onClose: () => void;
  groups: typeof GROUPS;
  pathname: string;
  admin: boolean;
  email?: string;
  credits: { balance: number; planName: string } | null;
  onSignOut?: () => void;
}) {
  // the computer's sidebar list, by group (Studio, Library, Account with Pricing & plans), then the Admin dashboard button
  const main = groups.filter((g) => !g.admin);
  const text = useText();
  return (
    <div className={`fixed inset-0 z-50 md:hidden ${open ? "" : "pointer-events-none"}`} aria-hidden={!open}>
      <div className={`absolute inset-0 bg-black/55 backdrop-blur-sm transition-opacity duration-300 ${open ? "opacity-100" : "opacity-0"}`} onClick={onClose} />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className={`absolute inset-y-0 left-0 flex w-[88%] max-w-[360px] flex-col overflow-hidden border-r border-[color-mix(in_srgb,var(--accent)_18%,var(--line))] text-foreground [background:var(--sidebar)] transition-transform duration-300 ease-out ${
          open ? "translate-x-0 shadow-[24px_0_70px_-28px_rgba(0,0,0,.72)]" : "-translate-x-full shadow-none"
        }`}
      >
        <div className="relative grid grid-cols-[1fr_44px] items-center gap-2 border-b border-[color-mix(in_srgb,var(--accent)_16%,var(--line))] bg-[color-mix(in_srgb,var(--bar)_88%,transparent)] px-4 pb-3 pt-[max(12px,env(safe-area-inset-top))] shadow-[0_12px_30px_-28px_rgba(0,0,0,.8)] backdrop-blur-2xl before:absolute before:inset-x-8 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-accent/50 before:to-transparent before:content-['']">
          <span className="flex min-w-0 items-center">
            <Logo height={72} />
          </span>
          <IconButton icon="close" plain label={text("common.closeMenu")} onClick={onClose} />
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-4 pt-3.5 [&>*]:shrink-0">
          {email && (
            <div className="flex items-center gap-3 rounded-[15px] border border-[color-mix(in_srgb,var(--accent)_14%,var(--line))] bg-[color-mix(in_srgb,var(--surface)_58%,transparent)] px-3 py-2.5 shadow-[0_8px_24px_-22px_rgba(0,0,0,.7)]">
              <Avatar email={email} />
              <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-foreground">{email}</span>
              <span className="shrink-0 rounded-[8px] border border-accent/20 bg-accent/8 px-2 py-1 text-[10px] font-extrabold tracking-[.14em] text-accent">{text("nav.studioTag")}</span>
            </div>
          )}
          <nav aria-label="Pages" className="flex flex-col border-t border-[color-mix(in_srgb,var(--accent)_10%,var(--line))] pt-1">
            <NavGroups groups={main} pathname={pathname} onNavigate={onClose} big />
          </nav>
          <div className="flex-1" />
          {admin && <AdminButton onClick={onClose} />}
          <div className="flex flex-col gap-2 border-t border-[color-mix(in_srgb,var(--accent)_12%,var(--line))] pt-3">
            <ThemeToggle />
            <LangSwitch full />
            <InstallApp />
            <StoreBadges compact />
          </div>
          {credits && (
            <div className="flex items-center justify-between gap-2 rounded-[13px] border border-[color-mix(in_srgb,var(--accent)_14%,var(--line))] bg-[color-mix(in_srgb,var(--surface)_58%,transparent)] p-2">
              <span onClick={onClose}>
                <CreditPill balance={credits.balance} full />
              </span>
              <span className="truncate text-[10px] text-muted">{text("nav.planSuffix", { plan: credits.planName })}</span>
            </div>
          )}
          {onSignOut && (
            <button type="button" onClick={onSignOut} className="flex min-h-[44px] items-center gap-3 rounded-[12px] border border-transparent px-2.5 text-left text-[12px] text-muted transition-[background,border-color,color] duration-200 hover:border-danger/20 hover:bg-danger/5 hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
              <Icon name="signout" size={18} />
              {text("nav.signOut")}
            </button>
          )}
          <div className="pb-[env(safe-area-inset-bottom)]" />
        </div>
      </aside>
    </div>
  );
}

const tabsFor = (f: Parameters<typeof linkOn>[1]) => TABS.filter((t) => linkOn(t.href, f));

export function AppShell({ children }: { children: React.ReactNode }) {
  // a server may render Home as "/index" (Vercel did): the same page as "/" (else it is not public, only a spinner)
  const at = usePathname() ?? "/", pathname = at === "/index" ? "/" : at;
  const { admin, otp, loading } = useAdmin();
  const adminLink = admin || otp; // an admin account whose daily code is due: its button leads to the code
  const router = useRouter();
  const qc = useQueryClient();
  const me = useMe();
  const access = useAccess();
  const text = useText();
  const [drawer, setDrawer] = useState(false);
  // Leaving the studio (/create/…, cross-origin isolated: next.config.ts) by an in-app link keeps the page isolated, and an
  // isolated page cannot load other sites' scripts: Cashfree's checkout (the payment window broke on phones, 2026-11-12),
  // Google's ads. Any other page loads afresh once, without the isolation.
  useEffect(() => {
    if (typeof window !== "undefined" && window.crossOriginIsolated && !/^\/create\/[^/]+\/?$/.test(pathname)) window.location.reload();
  }, [pathname]);
  // an administrator who chose "Continue without admin powers" is not asked again in this tab
  const [adminLater, setAdminLater] = useState(() => { try { return sessionStorage.getItem("admin-later") === "1"; } catch { return false; } });
  const creditsQ = useCredits();
  const credits = creditsQ.data?.enabled ? creditsQ.data : null;
  const paid = !!credits && credits.plan !== "free";
  const [needCredits, setNeedCredits] = useState<string | null>(null);
  const customTitle = useCustomTitle();
  usePresence(pathname === "/engine" ? "" : pathname); // "online now" on the admin dashboard (not the phone's hidden studio)
  useEffect(() => { captureRef(); captureSource(); }, []); // a friend's invite link (?ref=username), a marketing video's (?src=): kept for the sign-up
  const signedIn = !!me.data?.user;
  useEffect(() => { if (signedIn) sendSourceOnce(); }, [signedIn]);
  // a video playing stops when the person goes to another page, tab or app (the studio stops its own preview too)
  useEffect(() => pauseAllMedia, [pathname]);
  useEffect(() => { const hide = () => isHidden() && pauseAllMedia(); document.addEventListener("visibilitychange", hide); return () => document.removeEventListener("visibilitychange", hide); }, []);
  const offer = useQuery({ queryKey: ["offer"], queryFn: api.offer, staleTime: 60_000 }).data?.offer ?? null; // a sale running: a slim bar
  useErrorReport(); // errors on people's phones reach Admin → Errors

  // one look for every page: the person's choice (Light / Dark / same as the phone), kept on this device
  const { pref } = useTheme();
  useEffect(() => {
    applyTheme(pref);
  }, [pref, pathname]);
  const lang = useLang();
  useEffect(() => applyLang(lang), [lang]);
  const [navPath, setNavPath] = useState(pathname);
  if (navPath !== pathname) {
    // a new page: the menu closes
    setNavPath(pathname);
    setDrawer(false);
  }
  useEffect(() => {
    const on = (e: Event) => {
      setNeedCredits((e as CustomEvent<string>).detail || "You've used all your credits.");
      void qc.invalidateQueries({ queryKey: ["credits"] });
    };
    window.addEventListener("credits:needed", on);
    return () => window.removeEventListener("credits:needed", on);
  }, [qc]);
  useEffect(() => {
    if (!drawer && !needCredits) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawer(false);
        setNeedCredits(null);
      }
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // the page behind the open drawer does not scroll
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [drawer, needCredits]);
  const authPage = AUTH_PAGES.includes(pathname); // sign in, forgot / reset password: shown on their own
  const partnerPage = pathname === PARTNER_PAGE;
  const enginePage = pathname === "/engine"; // the phone app's hidden engine (app/engine): the studio alone, the phone signs its requests
  const missing = (useSelectedLayoutSegment() ?? "").includes("_not-found");   // an address with no page: said, not a sign-in page
  const publicPage = partnerPage || enginePage || missing || isOpen(pathname, access); // open to everyone, also before signing in
  const signedOut = !!me.data?.authEnabled && !me.data.user;
  useEffect(() => {
    if (signedOut && !authPage && !publicPage) router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`); // accounts on and nobody signed in: the sign-in page, then back here
  }, [signedOut, authPage, publicPage, router]);
  // the page last seen: signing in goes back to it (lib/returnTo.ts)
  useEffect(() => {
    if (authPage || partnerPage || enginePage || missing) return;
    const note = () => noteLast(window.location.pathname + window.location.search);
    note();
    window.addEventListener("pagehide", note);   // (the studio changes its own address as it goes)
    return () => window.removeEventListener("pagehide", note);
  }, [pathname, authPage, partnerPage, enginePage, missing]);
  // the email's code not entered yet: nothing opens but the code screen (the server refuses the rest too)
  const needsCode = me.data?.user?.emailVerified === false && !authPage && !publicPage;
  useEffect(() => { if (needsCode) router.replace("/verify"); }, [needsCode, router]);
  // an admin page opened by address in user mode: say so instead of showing it (the server guards its data too)
  const adminPage = GROUPS.some((g) => g.admin && g.items.some((i) => isActive(pathname, i.href)));
  const blocked = adminPage && !admin && !loading;
  // a part of the app the administrator turned off: hidden from the menus; its page says so (the admin still sees it)
  const features = useFeatures();
  const offKey = pageFeature(pathname, features);
  const off = offKey && !features[offKey] ? FEATURE_LIST.find((f) => f.key === offKey)! : null;
  // the computer's sidebar: folded to icons or pinned open (the person's choice); Home's own menu button opens the drawer
  const [fold, setFold] = useSidebarFold();
  useEffect(() => { const open = () => setDrawer(true); window.addEventListener("shubix-menu", open); return () => window.removeEventListener("shubix-menu", open); }, []);
  if (enginePage) return <main className="rm min-h-screen">{children}</main>;
  // who is signed in is not known yet (or the server cannot be reached): no page of the app until it is
  if (!me.data && !authPage && !publicPage) return (
    <main className="rm grid min-h-screen place-items-center px-4">
      {me.isError
        ? <div className="flex max-w-sm flex-col items-center gap-3 text-center"><p className="m-0 text-sm text-muted">{text("common.offline")}</p><Button onClick={() => void me.refetch()}>{text("common.retry")}</Button></div>
        : <Spinner label={text("common.connecting")} />}
    </main>
  );
  if (needsCode) return <main className="rm grid min-h-screen place-items-center"><Spinner /></main>;
  // an administrator whose daily code is due (still signed in): the code first, emailed at once (the admin pages ask it themselves)
  const adminArea = pathname.startsWith("/admin") || pathname.startsWith("/cms");
  if (otp && !adminLater && !authPage && !publicPage && !adminArea) return (
    <main className="rm min-h-screen">
      <Suspense fallback={null}><AdminCode onLater={() => { try { sessionStorage.setItem("admin-later", "1"); } catch { /* private mode */ } setAdminLater(true); }} /></Suspense>
    </main>
  );
  if (adminArea && !signedOut) {
    // the admin dashboard is its own full-screen panel (its sidebar: Overview, Users, Settings, Tools)
    return (
      <main className="rm min-h-screen">
        <GlobalActivity />
                {children}
      </main>
    );
  }
  if (partnerPage) {
    // the affiliate partner dashboard stands alone: partners who never use the studio see only it
    return (
      <main className="rm min-h-screen">
        <GlobalActivity />
                {children}
      </main>
    );
  }
  if (authPage || (signedOut && !publicPage)) {
    // the sign-in pages stand alone, without the studio around them
    return (
      <main className="rm relative min-h-screen">
        <GlobalActivity />
        {authPage ? children : null}
        {authPage && <HelpChat raised={false} authPlacement />}
      </main>
    );
  }

  const groups = GROUPS.filter((g) => !g.admin)
    .map((g) => ({ ...g, items: g.items.filter((i) => linkOn(i.href, features)) }))
    .filter((g) => g.items.length); // a heading whose parts are all off is not shown
  const signOut = me.data?.user
    ? async () => {
        await api.logout();
        afterSignOut();
      }
    : undefined;
  const meta = pageMeta(pathname);
  const title = customTitle ?? (meta.tk ? text(meta.tk) : meta.title);
  // phones: the bottom tab bar, the plan pill and the bell on every page; the studio (/create/…) keeps the whole screen
  // for its own tool bars, and the admin pages keep their Admin badge
  const studio = isStudio(pathname), tabs = showTabs(pathname);
  // every page but Home has Back (to the screen before; none: Home); the studio has its own
  const back = meta.back ?? (pathname === "/" || studio ? undefined : "/");
  const folded = studio || fold; // the computer's sidebar: the person's choice, always folded in the studio
  // Home is the mockup's page: full width with its own top bar (computers: no sidebar; phones: its menu button opens
  // the drawer, the tab bar stays)
  const home = pathname === "/";

  return (
    <div className="rm relative isolate min-h-screen md:flex">
      {!home && !studio && <div aria-hidden className="sx-aurora page"><i /><i /><i /></div>}
      <GlobalActivity />
            <SignInDialog />
      <ReviewPrompt />
      <HelpChat raised={tabs} />

      {/* phones: the top bar */}
      <header className={`${home ? "hidden" : ""} relative isolate sticky top-0 z-30 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-[color-mix(in_srgb,var(--accent)_16%,var(--line))] bg-[color-mix(in_srgb,var(--bar)_90%,transparent)] px-3.5 pb-2.5 pt-[max(10px,env(safe-area-inset-top))] shadow-[0_12px_30px_-28px_rgba(0,0,0,.85)] backdrop-blur-2xl md:hidden before:absolute before:inset-x-8 before:top-0 before:h-px before:bg-gradient-to-r before:from-transparent before:via-accent/45 before:to-transparent before:content-['']`}>
        <span className="flex items-center">
          {back && <IconButton icon="back" plain label={text("common.back")} onClick={() => (window.history.length > 1 ? router.back() : router.push(back))} />}
          <IconButton icon="menu" plain iconSize={22} label={text("common.openMenu")} aria-expanded={drawer} onClick={() => setDrawer(true)} />
        </span>
        <span className={cn("min-w-0", meta.left || pathname === "/" ? "text-left" : "text-center")}>
          {pathname === "/" ? <Logo height={42} /> : (
            <span className={cn("mx-auto grid min-w-0 max-w-full leading-tight", meta.left || pathname === "/" ? "justify-items-start" : "justify-items-center")}>
              <span className="mb-0.5 max-w-full truncate whitespace-nowrap text-[9px] font-extrabold uppercase tracking-[.16em] text-accent max-[359px]:hidden">{text("nav.eyebrow")}</span>
              <span className="max-w-full truncate whitespace-nowrap font-[family-name:var(--font-display)] text-[15px] font-semibold tracking-[-.015em] text-foreground">{title}</span>
            </span>
          )}
        </span>
        <span className="flex min-w-0 items-center justify-end gap-1.5 [&:has(#rm-top-action:not(:empty))>.dflt]:hidden">
          <span id={TOP_SLOT} className="contents" />
          <span className="dflt contents">
            {meta.admin ? (
              <Badge tone="brand">Admin</Badge>
            ) : !studio ? (
              <span className="flex items-center gap-1">
                <InstallBanner compact />
                <ProPill plan={credits?.planName} planId={credits?.plan} compact={pathname !== "/"} />
                <NotificationBell />
              </span>
            ) : meta.credits && credits ? (
              <CreditPill balance={credits.balance} />
            ) : null}
          </span>
        </span>
      </header>

      <Drawer
        open={drawer}
        onClose={() => setDrawer(false)}
        groups={groups}
        pathname={pathname}
        admin={adminLink}
        email={me.data?.user?.email}
        credits={credits}
        onSignOut={signOut}
      />

      {/* computers: the sidebar. Folded, it is a strip of icons that opens over the page while the pointer is on it;
          the pin keeps it open (remembered on this device). The studio always folds it, to give the Reel the room. */}
      <aside data-folded={folded} className={`side group/side hidden ${home ? "md:hidden!" : ""} text-foreground md:fixed md:inset-y-0 md:left-0 md:z-40 md:flex md:flex-col md:gap-2.5 md:overflow-x-hidden md:overflow-y-auto md:px-3 md:py-4 [&>*]:shrink-0`}>
        <span aria-hidden className="pointer-events-none absolute -left-16 -top-20 size-56 rounded-full bg-accent/14 blur-3xl" />
        <div className="relative flex h-12 items-center gap-2">
          <Link href="/" aria-label="Shubix home" className="flex min-w-0 flex-1 items-center gap-2.5 rounded-2xl">
            {/* eslint-disable-next-line @next/next/no-img-element -- the small S emblem */}
            <img src="/icon.png" alt="" width={44} height={44} className="size-11 shrink-0 rounded-[14px] shadow-[0_10px_26px_-12px_var(--brand-glow)]" />
            <span className="side-lbl min-w-0"><Logo height={38} /></span>
          </Link>
          {!studio && (
            <button type="button" onClick={() => setFold(!fold)} aria-pressed={!fold} title={text(fold ? "nav.pin" : "nav.fold")} aria-label={text(fold ? "nav.pin" : "nav.fold")}
              className="side-lbl grid size-8 shrink-0 place-items-center rounded-xl text-muted transition-colors hover:bg-surface-2 hover:text-accent">
              <Icon name={fold ? "next" : "prev"} size={16} />
            </button>
          )}
        </div>
        {/* New Reel: the + sheet (Shubix auto edit / Manual edit), components/molecules/CreateSheet */}
        <div data-create className="contents">
        <Button href="/create/music" reload icon="plus" full size="md" className="!h-11 !rounded-2xl !px-0 !text-[13px] !shadow-[0_14px_30px_-16px_var(--brand-glow)]">
          <span className="side-lbl">{text("nav.newReel")}</span>
        </Button>
        </div>
        <nav aria-label="Main" className="relative flex flex-col">
          <NavGroups groups={groups} pathname={pathname} />
        </nav>
        <div className="flex-1" />
        {!paid && (
          <Link href="/pricing" title={text("plan.bannerButton")} aria-label={text("plan.bannerButton")}
            className="side-strip relative mx-auto size-[52px] place-items-center overflow-hidden rounded-2xl bg-[linear-gradient(140deg,#f5d88e,#ebc66e_45%,#ff4f9a)] text-[#1a1206] shadow-[0_14px_30px_-14px_rgba(235,198,110,.8)] transition-transform hover:-translate-y-0.5">
            <Icon name="crown" size={24} />
          </Link>
        )}
        <div className="side-hide flex flex-col gap-2.5">
          {!paid && <ProBanner compact />}
          {adminLink && <AdminButton />}
          <div className="flex flex-col gap-2 border-t border-border pt-3">
            <ThemeToggle />
            <LangSwitch full />
            <InstallApp />
            <StoreBadges compact />
          </div>
          {credits && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-[color-mix(in_srgb,var(--surface)_58%,transparent)] p-2">
              <CreditPill balance={credits.balance} full />
              <span className="truncate text-[10px] text-muted">{text("nav.planSuffix", { plan: credits.planName })}</span>
            </div>
          )}
          {me.data?.user && (
            <div className="flex items-center justify-between gap-2 border-t border-border pt-2 text-[10px] text-muted">
              <span className="truncate" title={me.data.user.email}>{me.data.user.email}</span>
              <button type="button" className="shrink-0 font-bold hover:text-accent" onClick={signOut}>{text("nav.signOut")}</button>
            </div>
          )}
        </div>
      </aside>

      {/* phones: the bottom tab bar */}
      {tabs && <BottomNav tabs={tabsFor(features).map((x) => ({ ...x, label: text(x.tk), active: isActive(pathname, x.href) }))} />}

      {needCredits && (
        <div className="fixed inset-0 z-[90] grid place-items-center bg-[rgba(5,4,4,.82)] p-5 backdrop-blur-sm" onClick={() => setNeedCredits(null)}>
          <NoticeCard dialog icon="coins" eyebrow={text("nav.credits")} title={text("plan.noCreditsTitle")} text={`${needCredits} ${text("plan.noCreditsText")}`} onClick={(e) => e.stopPropagation()}
            actions={<><Button href="/pricing" size="lg" onClick={() => setNeedCredits(null)}>{text("plan.noCreditsButton")}</Button><Button variant="secondary" full onClick={() => setNeedCredits(null)}>{text("plan.noCreditsLater")}</Button></>} />
        </div>
      )}

      <main className={`min-w-0 flex-1 ${home ? "px-0 pt-0" : `px-4 pt-4 ${folded ? "md:ml-[76px]" : "md:ml-64"} md:px-8 md:pt-5`} md:transition-[margin] md:duration-300 md:pb-10 max-lg:has-[.fpost]:px-0! max-lg:has-[.fpost]:pt-0! ${tabs ? "pb-28" : "pb-10"}`}>
        {!home && <DesktopHeader email={me.data?.user?.email} credits={credits} admin={adminLink} onSignOut={signOut} signedOut={!!me.data?.authEnabled && !me.data?.user} />}
        {/* "Get the Shubix app" until it is installed (not over the studio while a Reel is made) */}
        <div className={home ? "w-full" : "mx-auto w-full max-w-6xl"}>
          {back && (
            <button
              type="button"
              onClick={() => (window.history.length > 1 ? router.back() : router.push(back))}
              className="mb-2 hidden items-center gap-2 text-[12.5px] font-bold text-muted hover:text-accent md:inline-flex"
            >
              <Icon name="back" size={16} />
              {text("common.back")}
            </button>
          )}
          {blocked ? (
            <div className="mx-auto mt-10 flex max-w-sm justify-center">
              <NoticeCard dialog icon="shield" eyebrow={text("common.adminOnly")} title={text("common.adminTitle")} text={text("common.adminText")}
                actions={<div className="grid grid-cols-2 gap-2"><Button href="/" variant="secondary">{text("common.back")}</Button><Button href="/admin">{text("common.adminSignIn")}</Button></div>} />
            </div>
          ) : adminPage && loading ? (
            // an admin page waits for the admin check (its parts ask admin-only data: not before we know)
            <div className="mt-16 flex justify-center"><Spinner /></div>
          ) : off && !admin ? (
            <div className="mx-auto mt-6 max-w-md">
              <EmptyState icon="lock" title={text("common.offTitle", { page: off.label })} hint={text("common.offText")} action={<Button href="/">{text("common.backHome")}</Button>} />
            </div>
          ) : (
            <>
              {off && (
                <Card role="status" className="mb-3 text-[12.5px] text-warning">{text("common.offAdmin", { page: off.label })}</Card>
              )}
              {offer && pathname !== "/pricing" && !pathname.startsWith("/create") && <OfferStrip offer={offer} bar />}
              {children}
            </>
          )}
          {/* the same footer as Home on every page (its link columns; the editor itself hides it, studio.css) */}
          {!home && <div className="shell-foot -mx-4 mt-12 md:-mx-8"><WebFoot><HomeFooter /></WebFoot></div>}
        </div>
      </main>
    </div>
  );
}
