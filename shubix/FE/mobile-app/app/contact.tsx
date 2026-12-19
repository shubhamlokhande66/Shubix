import { useLocalSearchParams } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { ContactPage } from "@shubix/ui/pages";
import { useApi, useText } from "@mobile/hooks";
import { Page } from "@mobile/ui-mobile";
import { emailOk } from "@mobile/validations";
import { errorMessage } from "@mobile/api-client";
import { mobileApi } from "../lib/api";
import { useList } from "../lib/data";

/** the app offers no payment topic (Google Play: nothing is bought in the app) */
const TOPICS = ["account", "reels", "rewards", "other"] as const;

/** Contact us: the page is Shared/ui pages/contact.tsx, the website's. Here: the app's data. The Help chat fills in
 * ?topic= and ?message=. */
export default function ContactScreen() {
  const text = useText(), { me } = useApi(), q = useLocalSearchParams<{ topic?: string; message?: string }>();
  const site = useQuery({ queryKey: ["site"], queryFn: mobileApi.site, staleTime: 3_600_000 }).data;
  const ways = useList("contact.ways");
  return (
    <Page>
      <ContactPage
        say={text}
        site={{ email: site?.supportEmail ?? "", phone: site?.supportPhone ?? "", name: site?.businessName || "Shubix", address: site?.businessAddress ?? "" }}
        ways={ways.map((w) => ({ id: w.id, title: w.title ?? "", link: w.link ?? "", text: w.text ?? "", icon: w.icon, tone: w.tone }))}
        topics={TOPICS}
        myEmail={me?.user?.email ?? ""}
        start={{ topic: q.topic, message: q.message }}
        emailOk={emailOk}
        send={async (m) => { try { return (await mobileApi.contact(m)).ticket; } catch (e) { throw new Error(errorMessage(e)); } }}
      />
    </Page>
  );
}
