import { useState } from "react";
import { Linking, ScrollView } from "react-native";
import { safeMessage } from "@mobile/utils";
import { SidePanel } from "@mobile/ui-mobile";
import { PublishBody, TimeChips, usePublish, type PublishApi } from "@shubix/ui/popups";
import { mobileApi } from "../../lib/api";

/** Publish a saved Reel to the person's own Instagram and YouTube: the panel is shared with the website
 * (Shared/ui/src/popups/publish.tsx). Here its window, the times offered (no date picker on the phone), and connecting an
 * account: in the phone's browser (the link carries who is connecting), which comes back to the app (shubix://reels). */
const appPublish: PublishApi = {
  read: mobileApi.social, publish: mobileApi.publish, cancel: mobileApi.cancelPost, disconnect: mobileApi.socialDisconnect, caption: mobileApi.writeCaption,
  connect: async (p) => { await Linking.openURL((await mobileApi.socialConnectLink(p)).url); },
  why: (e) => safeMessage(e instanceof Error ? e.message : "", "That did not work. Please try again."),
};
/** the times offered: now, in an hour, this evening, tomorrow morning and evening */
function times(): { id: string; label: string; at: Date | null }[] {
  const at = (days: number, h: number) => { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(h, 0, 0, 0); return d; };
  const out: { id: string; label: string; at: Date | null }[] = [{ id: "now", label: "Now", at: null }, { id: "1h", label: "In 1 hour", at: new Date(Date.now() + 3600_000) }];
  if (new Date().getHours() < 19) out.push({ id: "eve", label: "Today 8 pm", at: at(0, 20) });
  out.push({ id: "tm", label: "Tomorrow 9 am", at: at(1, 9) }, { id: "te", label: "Tomorrow 8 pm", at: at(1, 20) });
  return out;
}

export function PublishPanel({ reel, onClose }: { reel: { id: string; name: string } | null; onClose: () => void }) {
  const p = usePublish(appPublish, reel), [when, setWhen] = useState("now");
  return (
    <SidePanel open={!!reel} onClose={onClose} title="Publish" where={reel?.name} closeLabel="Close">
      <ScrollView contentContainerStyle={{ padding: 16 }} keyboardShouldPersistTaps="handled">
        <PublishBody p={p} later={when !== "now"} when={<TimeChips list={times()} on={when} onPick={setWhen} />}
          onPost={() => void p.post(times().find((t) => t.id === when)?.at ?? null)} />
      </ScrollView>
    </SidePanel>
  );
}
