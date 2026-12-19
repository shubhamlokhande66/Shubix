"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSafeQuery as useQuery } from "@/lib/useSafeQuery";
import { api } from "@/lib/api";
import type { SiteInfo } from "@/types/api";
import { cn } from "@/lib/cn";
import { useText } from "@/hooks/useApi";
import { Logo } from "@/components/atoms/Logo";
import { LegalView } from "@shubix/ui/pages";

// the legal links: their names are texts (Admin → CMS → Legal pages)
export const LEGAL_LINKS = [
  ["/about", "legal.about"],
  ["/terms", "legal.terms"],
  ["/privacy", "legal.privacy"],
  ["/refunds", "legal.refunds"],
  ["/delete-account", "legal.delete"],
  ["/contact", "legal.contact"],
] as const;
const FOOTER_LINKS = [...LEGAL_LINKS, ["/guides", "legal.guides"], ["/pricing", "legal.pricing"]] as const;

export function useSite() {
  return useQuery({ queryKey: ["site"], queryFn: api.site, staleTime: 3_600_000 });
}

/** The business details. What the administrator has not filled in yet is left out for people (never a placeholder on
 * screen); `reach` is how to reach us in a sentence: the email, else the Contact page. The administrator page lists
 * what is missing (Admin → Settings → Business details). */
export function siteOr(site: SiteInfo | undefined) {
  const email = site?.supportEmail || "";
  return {
    name: site?.businessName || "Shubix",
    email,
    phone: site?.supportPhone || "",
    address: site?.businessAddress || "",
    reach: email || "us from the Contact page",
    updated: site?.legalUpdated || "",
  };
}

export function LegalFooter({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const text = useText();
  if (compact) {
    return (
      <nav aria-label="Legal" className={cn("flex flex-wrap justify-center gap-x-4 gap-y-1 text-xs text-muted", className)}>
        {FOOTER_LINKS.map(([href, key]) => (
          <Link key={href} href={href} className="inline-block rounded-sm py-1.5 transition-colors duration-200 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
            {text(key)}
          </Link>
        ))}
      </nav>
    );
  }
  return (
    <footer className={cn("relative overflow-hidden px-4 sm:px-6", className)}>
      <div className="pointer-events-none absolute -right-10 -top-16 h-36 w-36 rounded-full bg-accent/5 blur-3xl" />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <Link href="/" aria-label="Shubix home" className="w-fit rounded-lg transition-opacity duration-200 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
          <Logo height={72} />
        </Link>
        <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-4 gap-y-1.5 sm:justify-end">
          {FOOTER_LINKS.map(([href, key]) => (
            <Link key={href} href={href} className="rounded-sm py-1 text-[11px] font-medium text-muted transition-colors duration-200 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
              {text(key)}
            </Link>
          ))}
        </nav>
      </div>
      <div className="relative mt-4 flex flex-col gap-1 border-t border-[color-mix(in_srgb,var(--accent)_12%,var(--line))] pt-3 text-[10px] text-muted/80 sm:flex-row sm:items-center sm:justify-between">
        <span>© {new Date().getFullYear()} Shubix Studio</span>
        <span className="tracking-[.08em]">REELS VIDEO STUDIO</span>
      </div>
    </footer>
  );
}

const PAGES = { about: ["/about", "legal.aboutTitle", "legal.aboutBody"], terms: ["/terms", "legal.termsTitle", "legal.termsBody"], privacy: ["/privacy", "legal.privacyTitle", "legal.privacyBody"], refunds: ["/refunds", "legal.refundsTitle", "legal.refundsBody"], deletion: ["/delete-account", "legal.deleteTitle", "legal.deleteBody"] } as const;
export type LegalPageId = keyof typeof PAGES;

/** A readable legal page (design: "Legal"): Shared/ui pages/legal.tsx LegalView, the app's too. Here: the website's
 * words, filled in with the business details (Admin → CMS → Legal pages, Admin → Settings → Business details). */
export function LegalPage({ page }: { page: LegalPageId }) {
  const text = useText();
  const s = siteOr(useSite().data);
  const pathname = usePathname();
  const [, title, bodyKey] = PAGES[page];
  const vars = { name: s.name, reach: s.reach, contact: `${s.email || text("legal.writeUs")}${s.phone ? `, ${s.phone}` : ""}`, business: `${s.name}${s.address ? `, ${s.address}` : ""}` };
  const pages = Object.values(PAGES).map(([href]) => [href, LEGAL_LINKS.find(([h]) => h === href)![1]] as const);
  return <LegalView say={text} pages={pages} current={pathname} title={text(title)} body={text(bodyKey, vars)} updated={s.updated} />;
}
