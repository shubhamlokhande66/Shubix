import { Redirect, useLocalSearchParams } from "expo-router";
import { GUIDES, guide } from "@mobile/core/lib/guides";
import { GuideView } from "@shubix/ui/pages";
import { Page } from "@mobile/ui-mobile";

/** One guide, the website's (Shared/ui pages/guides.tsx); an unknown one goes to the list. */
export default function GuideScreen() {
  const g = guide(String(useLocalSearchParams<{ slug: string }>().slug ?? ""));
  if (!g) return <Redirect href={"/guides" as never} />;
  return <Page key={g.slug}><GuideView guide={g} guides={GUIDES} /></Page>;
}
