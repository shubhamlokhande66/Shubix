import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createAudioPlayer } from "expo-audio";
import { safeMessage } from "@mobile/utils";
import { useText } from "@mobile/hooks";
import { Page } from "@mobile/ui-mobile";
import { VoicesPage, type VoiceProfileLike } from "@shubix/ui/pages";
import { mobileApi } from "../lib/api";
import { PlanGate } from "../components/templates/PlanGate";

/** Voice profiles: the page is Shared/ui pages/voices.tsx, the website's. Here: the app's lists, keeping a profile and
 * its sample played on the phone. Every text: Admin → CMS. */
const LANGUAGES = [{ id: "en", label: "English" }, { id: "hi", label: "Hindi" }, { id: "mr", label: "Marathi" }, { id: "hinglish", label: "Hinglish" }] as const;

export default function VoicesScreen() {
  return <PlanGate href="/voices"><Voices /></PlanGate>;
}

function Voices() {
  const text = useText(), qc = useQueryClient();
  const system = useQuery({ queryKey: ["native-system-voices"], queryFn: mobileApi.systemVoices, retry: false });
  const q = useQuery({ queryKey: ["native-voices"], queryFn: mobileApi.voices, retry: false });
  const [player] = useState(() => createAudioPlayer(null));
  useEffect(() => () => player.remove(), [player]);
  /** fails with the words to show */
  const said = async <T,>(p: Promise<T>) => { try { return await p; } catch (e) { throw new Error(safeMessage(e instanceof Error ? e.message : "", text("reels.failed"))); } };
  const fresh = () => qc.invalidateQueries({ queryKey: ["native-voices"] });
  return (
    <Page>
      <VoicesPage
        say={text}
        profiles={q.data as VoiceProfileLike[] | undefined}
        loading={q.isLoading || system.isLoading}
        error={q.isError ? text("reels.failed") : null}
        retry={() => void q.refetch()}
        system={system.data?.voices ?? []}
        coverage={system.data?.languages}
        languages={LANGUAGES}
        save={async (id, v) => { const data = { ...v }; await said(id ? mobileApi.updateVoice(id, data) : mobileApi.createVoice(data)); await fresh(); }}
        remove={async (id) => { await said(mobileApi.deleteVoice(id)); await fresh(); }}
        play={async (id) => { const uri = await said(mobileApi.previewVoice(id)); player.replace({ uri }); player.play(); }}
      />
    </Page>
  );
}
