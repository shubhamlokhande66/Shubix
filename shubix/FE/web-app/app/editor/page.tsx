import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PlanGate } from "@/components/organisms/PlanGate";
import { TemplateGate } from "@/components/organisms/TemplateGate";
import { FastStudio } from "@/components/studio/FastStudio";

export const metadata: Metadata = { title: "Reel Editor" };

/** A generated Reel opens here with the same working studio editor and its saved project ID.
 * Without one there is nothing to edit: My Reels (the old demo editor is gone, it showed the old design). */
export default async function EditorPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const id = typeof q.p === "string" ? q.p : "";
  const templateId = !id && typeof q.tpl === "string" ? q.tpl : "";
  const liveSession = q.session === "1";
  // Manual edit (from=manual): its loader from the first paint too, never a blank page while the clips go in
  if (id || liveSession) return <FastStudio opening={!!id || q.from === "manual"} manual={q.from === "manual"} />;
  if (templateId) return <PlanGate item="page:templates"><TemplateGate id={templateId}><FastStudio /></TemplateGate></PlanGate>;
  redirect("/reels");
}
