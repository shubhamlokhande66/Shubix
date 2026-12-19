"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { VoicesPage, type VoiceData } from "@shubix/ui/pages";
import { useText } from "@/hooks/useApi";
import { api, errorMessage } from "@/lib/api";
import { LANGUAGES, type VoiceProfileInput } from "@/types/api";

/** fails with the words to show */
const said = async <T,>(p: Promise<T>) => { try { return await p; } catch (e) { throw new Error(errorMessage(e)); } };

/** Voice profiles (/voices, a Pro page: lib/plan-locks.ts page:voices): the page is Shared/ui pages/voices.tsx, the same
 * as the app's. Here: the website's lists, keeping a profile, and its sample played in the browser. */
export function VoiceProfiles() {
  const qc = useQueryClient(), text = useText();
  const system = useQuery({ queryKey: ["system-voices"], queryFn: api.systemVoices });
  const profiles = useQuery({ queryKey: ["voices"], queryFn: api.voices });
  const fresh = () => qc.invalidateQueries({ queryKey: ["voices"] });
  return (
    <VoicesPage
      say={text}
      profiles={profiles.data}
      loading={profiles.isLoading || system.isLoading}
      error={profiles.error ? errorMessage(profiles.error) : null}
      retry={() => void profiles.refetch()}
      system={system.data?.voices ?? []}
      coverage={system.data?.languages}
      languages={LANGUAGES}
      save={async (id, data: VoiceData) => {
        const d = data as VoiceProfileInput;
        await said(id ? api.updateVoice(id, d) : api.createVoice(d)); void fresh();
      }}
      remove={async (id) => { await said(api.deleteVoice(id)); void fresh(); }}
      play={async (id) => {
        const url = URL.createObjectURL(await said(api.previewVoice(id)));
        const audio = new Audio(url);
        audio.onended = () => URL.revokeObjectURL(url);
        await audio.play();
      }}
    />
  );
}
