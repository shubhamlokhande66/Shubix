import { GUIDES } from "@mobile/core/lib/guides";
import { GuidesList } from "@shubix/ui/pages";
import { Page } from "@mobile/ui-mobile";

/** The Guides, the website's (Shared/ui pages/guides.tsx). */
export default function GuidesScreen() {
  return <Page><GuidesList guides={GUIDES} /></Page>;
}
