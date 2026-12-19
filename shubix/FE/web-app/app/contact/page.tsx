"use client";

import { useEffect, useState } from "react";
import { ContactPage as SharedContact } from "@shubix/ui/pages";
import { api, errorMessage } from "@/lib/api";
import { emailOk } from "@/lib/validate";
import { siteOr, useSite } from "@/components/molecules/Legal";
import { useList, useMe, useText } from "@/hooks/useApi";

const TOPICS = ["account", "payment", "reels", "rewards", "other"] as const;

/** Contact us (design: "Contact"): the page is Shared/ui pages/contact.tsx, the same as the app's. Here: the website's
 * data, the page it came from, and the field people never see (form-filling bots fill it in). The Help chat sends
 * people here with their question filled in (?topic=…&message=…). */
export default function ContactPage() {
  const s = siteOr(useSite().data), me = useMe(), text = useText();
  const ways = useList("contact.ways");
  const [trap, setTrap] = useState("");
  const [start, setStart] = useState<{ topic?: string; message?: string } | null>(null);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const topic = q.get("topic") ?? undefined, message = q.get("message") ?? undefined;
    if (topic || message) void Promise.resolve().then(() => setStart({ topic, message }));
  }, []);
  return (
      <SharedContact
        key={start ? "start" : "plain"}
        say={text}
        site={{ email: s.email, phone: s.phone, name: s.name, address: s.address }}
        ways={ways.map((w) => ({ id: w.id, title: w.title, link: w.link, text: w.text, icon: w.icon, tone: w.tone }))}
        topics={TOPICS}
        myEmail={me.data?.user?.email ?? ""}
        start={start ?? undefined}
        emailOk={emailOk}
        send={async (m) => {
          let page = "";
          try { page = document.referrer ? new URL(document.referrer).pathname : ""; } catch { /* no referrer */ }
          try { return (await api.contact({ ...m, page, website: trap })).ticket; } catch (e) { throw new Error(errorMessage(e)); }
        }}
        extra={<input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden value={trap} onChange={(e) => setTrap(e.target.value)} className="pointer-events-none absolute left-0 top-0 h-0 w-0 opacity-0" />}
        backdrop={<div aria-hidden className="pointer-events-none absolute -top-10 left-1/2 -z-10 h-56 w-[min(90vw,48rem)] -translate-x-1/2 rounded-full bg-[radial-gradient(ellipse_at_center,color-mix(in_srgb,var(--accent)_12%,transparent),transparent_68%)] blur-2xl" />}
      />
  );
}
