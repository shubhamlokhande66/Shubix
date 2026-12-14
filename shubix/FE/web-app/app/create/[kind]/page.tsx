import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { FastStudio } from "@/components/studio/FastStudio";
import { PlanGate } from "@/components/organisms/PlanGate";
import { TemplateGate } from "@/components/organisms/TemplateGate";
import { ClipsFinder } from "@/components/organisms/ClipsFinder";
import { ManualPick } from "@/components/organisms/ManualPick";

/** Fast Studio, one address per way in:
 * - /create/music, /create/talking, /create/photo, /create/copy: the Create flow of that kind, its defaults set
 *   (components/studio/flow.ts); Copy a Reel starts by picking the Reel to copy
 * - /create/clips: Clips from a Video: a long video's best moments, each made a Talking Reel (components/organisms/ClipsFinder)
 * - /create/story: Story Maker (components/story/StoryMaker.tsx): a story narrated by the server's AI voices, a picture or an
 *   animated card for each scene; on its plan (lib/plan-locks.ts "page:story")
 * - /create/manual: Manual edit (the + sheet): clips picked in order go on the timeline whole (components/organisms/ManualPick)
 * - /create/edit: legacy saved Reel / template links redirect to /editor with their original query parameters */
const KINDS = { music: "Beat Reel", talking: "Talking Reel", photo: "Photo Reel", copy: "Match a Reel's Style", clips: "Clips from a Video", vlog: "Vlog / Talking video", story: "Story Maker", manual: "Manual edit", edit: "Your Reel" } as const;
type Kind = keyof typeof KINDS;
const FLOW = new Set<Kind>(["music", "talking", "photo", "copy"]); // drawn in the Create flow from the first paint

export const dynamicParams = false; // any other /create/... is a 404
export function generateStaticParams() {
  return Object.keys(KINDS).map((kind) => ({ kind }));
}

export async function generateMetadata({ params }: { params: Promise<{ kind: string }> }): Promise<Metadata> {
  const { kind } = await params;
  return { title: KINDS[kind as Kind] ?? "Create" };
}

export default async function CreatePage({ params, searchParams }: { params: Promise<{ kind: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { kind } = await params;
  if (!(kind in KINDS)) notFound();
  const q = await searchParams;
  if (kind === "edit" && !q.p && !q.tpl) notFound();
  if (kind === "clips" || kind === "vlog") return <ClipsFinder />;
  if (kind === "manual") return <ManualPick />;   // Vlog / Talking video (one entry; /create/clips its old link)
  if (kind === "edit") {
    const target = new URLSearchParams();
    for (const [key, value] of Object.entries(q)) {
      if (typeof value === "string") target.set(key, value);
      else if (Array.isArray(value)) value.forEach((item) => target.append(key, item));
    }
    redirect(`/editor?${target.toString()}`);
  }
  const studio = <FastStudio kind={FLOW.has(kind as Kind) ? (kind as "music" | "talking" | "photo" | "copy") : undefined} opening={typeof q.p === "string" && !!q.p} story={kind === "story"} />;
  // Copy a Reel and a template open on their plan (lib/plan-locks.ts "page:…"); a saved Reel always opens
  const lock = kind === "copy" ? "page:copy" : kind === "story" ? "page:story" : kind === "edit" && q.tpl && !q.p ? "page:templates" : "";
  // a template has its own plan too (Admin → Templates)
  const tpl = kind === "edit" && typeof q.tpl === "string" && !q.p ? q.tpl : "";
  const gated = tpl ? <TemplateGate id={tpl}>{studio}</TemplateGate> : studio;
  return lock ? <PlanGate item={lock}>{gated}</PlanGate> : gated;
}
