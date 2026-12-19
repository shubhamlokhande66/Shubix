import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Clipboard from "expo-clipboard";
import { useText } from "@mobile/hooks";
import { EmptyState, ErrorBanner, Page, ShubixLoader } from "@mobile/ui-mobile";
import { errorMessage } from "@mobile/api-client";
import { RewardsPage } from "@shubix/ui/pages";
import { AdBanner } from "../components/molecules/AdBanner";
import { mobileApi } from "../lib/api";
import { useCredits } from "../lib/data";

/** Invite & earn: the page is Shared/ui pages/rewards.tsx, the website's. The affiliate program (cash payouts) is on the
 * website only. Every rule is the administrator's (Admin → Marketing); every word is in the CMS. */
export default function RewardsScreen() {
  const text = useText(), qc = useQueryClient(), credits = useCredits().data;
  const q = useQuery({ queryKey: ["my-marketing"], queryFn: mobileApi.marketing, retry: false });
  if (q.isLoading) return <Page><ShubixLoader size={64} /></Page>;
  if (credits && !credits.enabled) return <Page><EmptyState icon="gift" title={text("nav.rewards")} hint={text("rewards.off")} /></Page>;
  if (q.error || !q.data) return <Page><ErrorBanner message={errorMessage(q.error ?? new Error("Not available."))} /></Page>;
  const said = async <T,>(p: Promise<T>) => { try { return await p; } catch (e) { throw new Error(errorMessage(e)); } };
  return (
    <Page>
      <RewardsPage
        say={text}
        m={q.data}
        link={mobileApi.absoluteAsset(q.data.link)}
        copy={async (link) => { await Clipboard.setStringAsync(link); }}
        send={async (to, n) => {
          const r = await said(mobileApi.sendCredits(to, n));
          void qc.invalidateQueries({ queryKey: ["native-credits"] }); void qc.invalidateQueries({ queryKey: ["my-marketing"] });
          return r;
        }}
        setUsername={async (name) => { await said(mobileApi.setUsername(name)); void qc.invalidateQueries({ queryKey: ["my-marketing"] }); }}
        extra={<AdBanner place="rewards" />}
      />
    </Page>
  );
}
