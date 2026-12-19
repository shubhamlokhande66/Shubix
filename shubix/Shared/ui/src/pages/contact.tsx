import { useState, type ReactNode } from "react";
import { Box, Txt, cx, pick } from "../tw";
import { useScreenKit, type KitTone, type Say } from "../screenKit";
import { CARD } from "./look";

/** Contact us: email, WhatsApp and the administrator's ways (Admin → CMS → Contact us → Ways to reach us), then a message
 * sent straight to the team (a ticket number back, and a copy by email). Written ONCE for the website
 * (app/contact/page.tsx) and the Android app (app/contact.tsx); the website's look is the master. The Help chat fills in
 * the topic and the question (`start`). */
export interface ContactWay { id: string; title: string; link: string; text?: string; icon?: string; tone?: string }
export interface ContactSite { email: string; phone: string; name: string; address: string }
export interface ContactProps {
  say: Say;
  site: ContactSite;
  ways: ContactWay[];
  /** the topics offered: the app has no payment one (Google Play: nothing is bought in the app) */
  topics: readonly string[];
  /** the signed-in person's email, filled in */
  myEmail?: string;
  start?: { topic?: string; message?: string };
  emailOk: (email: string) => boolean;
  /** sends it; the ticket number back (an Error with the words to show when it fails) */
  send: (m: { email: string; name: string; topic: string; message: string }) => Promise<string>;
  /** the website's field that people never see (form-filling bots fill it in) */
  extra?: ReactNode;
  /** drawn first, behind the page (the website's soft gold light) */
  backdrop?: ReactNode;
}

function Way({ href, icon, tone, title, line }: { href: string; icon: string; tone: KitTone; title: string; line: string }) {
  const K = useScreenKit();
  return (
    <K.Link href={href}>
      <Box className={cx(CARD, "flex-row items-center gap-3", pick("transition-[border-color,translate] duration-300 hover:-translate-y-1 hover:border-accent/60", ""))}>
        <K.IconTile icon={icon} tone={tone} size={38} />
        <Box className="min-w-0 flex-1">
          <Txt as="b" className="text-[14px] font-bold text-foreground">{title}</Txt>
          <Txt as="span" lines={1} className="text-[12.5px] text-muted">{line}</Txt>
        </Box>
      </Box>
    </K.Link>
  );
}

export function ContactPage({ say, site, ways, topics, myEmail = "", start, emailOk, send, extra, backdrop }: ContactProps) {
  const K = useScreenKit();
  const [from, setFrom] = useState<string | null>(null), [name, setName] = useState("");
  const [topic, setTopic] = useState(start?.topic && topics.includes(start.topic) ? start.topic : "other");
  const [message, setMessage] = useState((start?.message ?? "").slice(0, 4000));
  const [touched, setTouched] = useState(false), [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null), [ticket, setTicket] = useState<string | null>(null);
  const email = from ?? myEmail, wa = site.phone.replace(/[^\d]/g, "");
  const emailErr = touched && email && !emailOk(email) ? say("auth.badEmail") : "";
  const valid = emailOk(email) && message.trim().length >= 10;
  async function go() {
    setError(null);
    if (!emailOk(email)) { setError(say("auth.badEmail")); return; }
    setBusy(true);
    try { setTicket(await send({ email: email.trim(), name: name.trim(), topic, message: message.trim() })); K.tell(say("contact.sentTitle"), "success"); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  return (
    <Box className={pick("relative mx-auto w-full max-w-5xl pb-5", "gap-4")}>
      {backdrop}
      <Box className="mb-1 sm:mb-3"><K.Hero title={say("contact.title")} subtitle={say("contact.sub")} /></Box>
      <Box className={pick("grid items-start gap-4 lg:grid-cols-[minmax(250px,.78fr)_minmax(0,1.22fr)] lg:gap-6", "gap-4")}>
        <Box as="aside" className="gap-3">
          <Box className="mb-1 flex-row items-center gap-2 px-1">
            <Box className="h-px w-5 bg-accent/70" />
            <Txt as="span" className="text-[10px] font-extrabold uppercase tracking-[1.8px] text-muted">{say("contact.title")}</Txt>
          </Box>
          {!!site.email && <Way href={`mailto:${site.email}`} icon="mail" tone="talk" title={say("contact.email")} line={site.email} />}
          {!!wa && <Way href={`https://wa.me/${wa}`} icon="chat" tone="story" title={say("contact.whatsapp")} line={site.phone} />}
          {ways.filter((w) => w.title && w.link).map((w) => <Way key={w.id} href={w.link} icon={w.icon || "send"} tone={w.tone || "brand"} title={w.title} line={w.text ?? ""} />)}
          {!!(site.name || site.address) && (
            <Txt className="mt-1 rounded-xl border border-border/70 bg-surface/50 px-3.5 py-3 text-[11px] leading-4 text-muted">{site.name}{site.address ? ` · ${site.address}` : ""}</Txt>
          )}
        </Box>
        <Box as="section" label={say("contact.formTitle")} className={cx(CARD, "relative rounded-[22px] border-accent/15 p-4 sm:p-6")}>
          {ticket ? (
            <Box className="items-center gap-2 py-3">
              <Box className="h-12 w-12 items-center justify-center rounded-full bg-success/15"><K.Icon name="check" size={24} color="success" /></Box>
              <K.Heading size="section">{say("contact.sentTitle")}</K.Heading>
              <Txt className="text-center text-[13px] text-muted">{say("contact.sentText", { ticket, email: email.trim() })}</Txt>
              <K.Button size="sm" variant="secondary" title={say("contact.another")} onPress={() => { setTicket(null); setMessage(""); }} />
            </Box>
          ) : (
            <K.Form onSubmit={() => void go()} label={say("contact.formTitle")} className="relative flex flex-col gap-3">
              <K.Heading size="section">{say("contact.formTitle")}</K.Heading>
              <Box className={pick("grid gap-3 sm:grid-cols-2", "gap-3")}>
                <K.Field label={say("contact.yourEmail")} error={emailErr || undefined}>
                  <K.Input kind="email" value={email} onChange={setFrom} onBlur={() => setTouched(true)} invalid={!!emailErr} placeholder={say("auth.emailPlaceholder")} />
                </K.Field>
                <K.Field label={say("contact.yourName")}>
                  <K.Input kind="name" value={name} onChange={setName} maxLength={80} placeholder={say("contact.namePlaceholder")} />
                </K.Field>
              </Box>
              <K.Field label={say("contact.topic")}>
                <K.Select label={say("contact.topic")} value={topic} onChange={setTopic} options={topics.map((k) => ({ value: k, label: say(`contact.topic.${k}`) }))} />
              </K.Field>
              {topic === "payment" && <Txt className="rounded-xl bg-surface-2 px-3 py-2 text-[12px] text-muted">{say("contact.paymentHint")}</Txt>}
              <K.Field label={say("contact.message")}>
                <K.TextArea rows={5} value={message} onChange={setMessage} maxLength={4000} placeholder={say("contact.messagePlaceholder")} />
              </K.Field>
              {extra}
              {!!error && <K.ErrorBanner message={error} />}
              <K.Button submit full icon="send" loading={busy} disabled={!valid} title={say("contact.send")} onPress={() => void go()} />
              <Txt as="span" className="text-[11px] text-muted">{say("contact.replyNote")}</Txt>
            </K.Form>
          )}
        </Box>
      </Box>
    </Box>
  );
}
