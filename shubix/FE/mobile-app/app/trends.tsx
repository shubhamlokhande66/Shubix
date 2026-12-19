import { useQuery } from "@tanstack/react-query";
import { Linking } from "react-native";
import { Page } from "@mobile/ui-mobile";
import { TrendsOverview } from "@shubix/ui/pages";
import { mobileApi } from "../lib/api";
import { SITE_URL } from "../lib/engine";

/** My trends (administrators only, lib/nav.ts): the overview is the website's (Shared/ui/src/pages/trends.tsx). Teaching
 * reads the Reels with the website's studio (window.shubixTeach), so its cards open there. */
const onSite = () => void Linking.openURL(`${SITE_URL}/trends`);

export default function TrendsScreen() {
  const q = useQuery({ queryKey: ["native-style-kinds"], queryFn: mobileApi.styleKinds, retry: false });
  // (the admin's list needs the admin's own sign-in step: not read, "–", never a 0 that is not true)
  const waiting = useQuery({ queryKey: ["native-style-suggestions"], queryFn: mobileApi.styleSuggestions, retry: false });
  return (
    <Page>
      <TrendsOverview cats={q.data ? q.data.categories ?? {} : null} error={q.isError ? "Could not read what Shubix knows. Please try again." : undefined} waiting={waiting.data?.total}
        learn={onSite} log={onSite} users={onSite} note="Learning reads the Reels on the website (it opens there)." />
    </Page>
  );
}
