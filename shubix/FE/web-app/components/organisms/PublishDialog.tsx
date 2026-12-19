"use client";

import { useState } from "react";
import { PublishBody, TimeChips, usePublish, type PublishApi } from "@shubix/ui/popups";
import { SidePanel } from "@/components/molecules";
import { toast } from "@/lib/toast";
import { cancelPost, connectUrl, disconnect, getSocial, publish, writeCaption } from "@/lib/social";

/** Publish a saved Reel to the person's own Instagram and YouTube: the panel is shared with the Android app
 * (Shared/ui/src/popups/publish.tsx). Here its window, the browser's date and time picker, and connecting an account (a
 * full page: the platform's sign-in, which comes back to My Reels). */
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
const webPublish: PublishApi = {
  read: getSocial, publish, cancel: cancelPost, disconnect, caption: writeCaption, why: (e) => (e as Error).message,
  connect: async (p) => { window.location.assign(connectUrl(p)); },
};

export function PublishDialog({ reel, onClose }: { reel: { id: string; name: string; dur?: number } | null; onClose: () => void }) {
  // (one panel per Reel: the parent gives it the Reel's id as its key, so the form starts fresh for each)
  const p = usePublish(webPublish, reel);
  const [when, setWhen] = useState<"now" | "later">("now"), [at, setAt] = useState(() => local(new Date(Date.now() + 2 * 3600_000)));
  const later = when === "later";
  const post = async () => { if (await p.post(later ? new Date(at) : null)) toast.success(later ? "Scheduled" : "Publishing started"); };
  return (
    <SidePanel open={!!reel} onClose={onClose} title="Publish" where={reel?.name}>
      <PublishBody p={p} later={later} onPost={() => void post()} when={
        <div className="flex flex-wrap items-center gap-3 text-[13px]">
          <TimeChips list={[{ id: "now", label: "Now" }, { id: "later", label: "Schedule" }]} on={when} onPick={setWhen} />
          {later && <input type="datetime-local" aria-label="Date and time" className="rounded-lg border border-border bg-surface px-2 py-1.5" value={at} min={local(new Date())} onChange={(e) => setAt(e.target.value)} />}
        </div>} />
    </SidePanel>
  );
}
