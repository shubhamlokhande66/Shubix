import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GUIDES, guide } from "@shubix/core/lib/guides";
import { GuideView } from "@/components/organisms/Guides";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => GUIDES.map((g) => ({ slug: g.slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const g = guide((await params).slug);
  return g ? { title: g.title, description: g.description, alternates: { canonical: `/guides/${g.slug}` }, openGraph: { type: "article", title: g.title, description: g.description } } : {};
}

/** One guide (Shared/ui pages/guides.tsx, the app's too), written on the server; the other guides follow it. */
export default async function GuidePage({ params }: Props) {
  const g = guide((await params).slug);
  if (!g) notFound();
  return <GuideView guide={g} guides={GUIDES} />;
}
