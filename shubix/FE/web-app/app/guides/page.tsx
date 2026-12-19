import type { Metadata } from "next";
import { GUIDES } from "@shubix/core/lib/guides";
import { GuidesList } from "@/components/organisms/Guides";

export const metadata: Metadata = {
  title: "Guides to better Reels",
  alternates: { canonical: "/guides" },
  description: "Practical guides to editing short vertical videos: beat-synced cuts, hooks, transitions, music rights, sizes and more.",
};

/** The guides: Shared/ui pages/guides.tsx (the app's too), written on the server, so they read the same before any
 * script runs (and for search engines). */
export default function GuidesPage() {
  return <GuidesList guides={GUIDES} />;
}
