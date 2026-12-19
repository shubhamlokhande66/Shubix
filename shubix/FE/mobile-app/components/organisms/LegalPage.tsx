import { useRef, type ComponentRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { ScrollView } from "react-native";
import { router } from "expo-router";
import { useText } from "@mobile/hooks";
import { LegalView } from "@shubix/ui/pages";
import { mobileApi } from "../../lib/api";
import { open } from "../../lib/navigate";
import { SITE_URL } from "../../lib/engine";

/** A legal page: Shared/ui pages/legal.tsx LegalView, the website's. Here: the words filled in with the business details,
 * the pages the app has opened in it (the others on the website), and the scroll to a section. */
const PAGES = [["/about", "legal.about"], ["/terms", "legal.terms"], ["/privacy", "legal.privacy"], ["/refunds", "legal.refunds"], ["/delete-account", "legal.delete"]] as const;   // (the website's five)
const IN_APP = new Set(["/about", "/terms", "/privacy", "/refunds", "/delete-account", "/contact"]);

export function LegalPage({ page, title, body }: { page: "/about" | "/privacy" | "/terms" | "/refunds" | "/delete-account"; title: string; body: string }) {
  const text = useText(), site = useQuery({ queryKey: ["native-site"], queryFn: mobileApi.site, staleTime: 3_600_000 }).data;
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const email = site?.supportEmail || "", name = site?.businessName || "Shubix";
  const vars = { name, reach: email || "us from the Contact page", contact: `${email || text("legal.writeUs")}${site?.supportPhone ? `, ${site.supportPhone}` : ""}`, business: `${name}${site?.businessAddress ? `, ${site.businessAddress}` : ""}` };
  return (
    <ScrollView ref={scroll} className="flex-1 bg-background" contentContainerClassName="px-4 pt-4">
      <LegalView say={text} pages={PAGES} current={page} title={text(title)} body={text(body, vars)} updated={site?.legalUpdated}
        open={(href) => (IN_APP.has(href) ? router.replace(href as never) : open(`${SITE_URL}${href}`))}
        scrollTo={(y) => scroll.current?.scrollTo({ y, animated: true })} />
    </ScrollView>
  );
}
