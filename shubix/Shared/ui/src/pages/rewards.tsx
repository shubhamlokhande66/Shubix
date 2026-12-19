import { useState, type ReactNode } from "react";
import { Box, Txt, cx, pick } from "../tw";
import { useScreenKit, type Say } from "../screenKit";
import { CARD } from "./look";

/** Invite & earn: invite friends (both get credits), send credits to a friend by @username, and your username. Written
 * ONCE for the website (app/rewards/page.tsx) and the Android app (app/rewards.tsx); the website's look is the master.
 * The affiliate program (cash payouts) is the website's only (`extra`). Every rule is the administrator's (Admin →
 * Marketing); every word is in the CMS. */
type Step = "signup" | "verified" | "purchase" | string;
export interface RewardsData {
  username: string;
  referral: { on: boolean; inviterCredits: number; inviteeCredits: number; inviteeOn: Step; inviterOn: Step; invited: number; rewarded: number; earned: number };
  share: { on: boolean; min: number; max: number; dailyMax: number; source: "extra" | "all"; sentToday: number };
  ai: { planAi: boolean; freeWithCredits: boolean; reelCost: number };
}
export interface RewardsProps {
  say: Say;
  m: RewardsData;
  /** the invite link, whole (https://…) */
  link: string;
  copy: (link: string) => Promise<void>;
  /** sends credits: who got how many (an Error with the words when it fails) */
  send: (to: string, n: number) => Promise<{ sent: number; to: string }>;
  setUsername: (name: string) => Promise<void>;
  /** under the cards: the website's affiliate program, the ad */
  extra?: ReactNode;
}
type Msg = { ok: boolean; text: string } | null;
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function RewardsPage({ say, m, link, copy, send, setUsername, extra }: RewardsProps) {
  const K = useScreenKit();
  return (
    <Box className={pick("mx-auto w-full max-w-5xl gap-5", "gap-5")}>
      <K.Hero title={say("nav.rewards")} subtitle={say("rewards.sub")} />
      <Invite say={say} m={m} link={link} copy={copy} />
      <Box className={pick("grid gap-5 lg:grid-cols-2", "gap-5")}>
        <SendCredits say={say} m={m} send={send} />
        <Username say={say} m={m} setUsername={setUsername} />
      </Box>
      {extra}
    </Box>
  );
}

/** a card's head: its icon (gold for the invite), title and lines */
function Head({ icon, title, gold, children }: { icon: string; title: string; gold?: boolean; children: ReactNode }) {
  const K = useScreenKit();
  return (
    <Box className="flex-row items-start gap-3">
      <Box className={cx("shrink-0 items-center justify-center overflow-hidden", gold
        ? pick("h-10 w-10 rounded-2xl bg-gold shadow-[0_10px_24px_-12px_var(--accent)] sm:h-11 sm:w-11", "h-11 w-11 rounded-2xl")
        : pick("h-10 w-10 rounded-xl bg-accent/12", "h-10 w-10 rounded-xl bg-accent/[0.12]"))}>
        {gold && K.Gold ? <K.Gold /> : null}
        <K.Icon name={icon} size={gold ? 20 : 19} color={gold ? "onAccent" : "accent"} />
      </Box>
      <Box className="min-w-0 flex-1"><K.Heading size="title">{title}</K.Heading>{children}</Box>
    </Box>
  );
}
const Said = ({ msg }: { msg: Msg }) => (msg ? <Txt className={cx("text-[12.5px]", msg.ok ? "text-success" : "text-danger")}>{msg.text}</Txt> : null);
const Tiles = ({ children }: { children: ReactNode }) => <Box className={pick("grid grid-cols-3 gap-2 sm:gap-2.5", "flex-row gap-2")}>{children}</Box>;
const Tile = ({ children }: { children: ReactNode }) => <Box className={pick("", "flex-1")}>{children}</Box>;

function Invite({ say, m, link, copy }: { say: Say; m: RewardsData; link: string; copy: (l: string) => Promise<void> }) {
  const K = useScreenKit(), r = m.referral, [copied, setCopied] = useState(false);
  const step = (s: Step) => say(s === "signup" ? "rewards.whenSignup" : s === "purchase" ? "rewards.whenPurchase" : "rewards.whenVerified");
  async function doCopy() {
    try { await copy(link); setCopied(true); K.tell(say("rewards.copied"), "success"); setTimeout(() => setCopied(false), 1800); } catch { /* the field can be selected by hand */ }
  }
  return (
    <Box className={cx(CARD, "relative gap-4 overflow-hidden p-4 sm:p-5 md:p-6")}>
      <Box hidden className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--accent)_22%,transparent),transparent)]" />
      <Head icon="gift" title={say("rewards.inviteTitle")} gold>
        <Txt className="mt-1 text-[13px] text-muted">{r.on ? say("rewards.inviteLine2", { you: r.inviterCredits, friend: r.inviteeCredits, friendWhen: step(r.inviteeOn), youWhen: step(r.inviterOn) }) : say("rewards.inviteOff")}</Txt>
        {/* what the credits are for, said plainly: on Free they pay for Shubix AI (or wait for an upgrade) */}
        {r.on && !m.ai.planAi && (
          <Box className="mt-2 flex-row items-center gap-1.5 self-start rounded-[8px] bg-accent/10 px-2.5 py-1">
            <K.Icon name="sparkle" size={13} color="accent" />
            <Txt as="span" className="text-[12px] font-semibold text-accent">{m.ai.freeWithCredits ? say("rewards.creditsFreeAi", { n: m.ai.reelCost }) : say("rewards.creditsKept")}</Txt>
          </Box>
        )}
      </Head>
      {r.on && (
        <>
          <K.Field label={say("rewards.yourLink")}>
            <Box className={pick("gap-2 sm:flex-row", "gap-2")}>
              <Box className={pick("min-w-0 sm:flex-1", "")}><K.Input value={link} onChange={() => undefined} /></Box>
              <Box className="flex-row gap-2">
                <Box className={pick("flex-1 sm:flex-none", "flex-1")}><K.Button full icon={copied ? "check" : "copy"} title={copied ? say("rewards.copied") : say("rewards.copy")} onPress={() => void doCopy()} /></Box>
                <Box className={pick("flex-1 sm:flex-none", "flex-1")}><K.Button full variant="secondary" icon="share" title={say("rewards.whatsapp")} href={`https://wa.me/?text=${encodeURIComponent(say("rewards.shareText", { link }))}`} /></Box>
              </Box>
            </Box>
          </K.Field>
          <Tiles>
            <Tile><K.StatTile value={r.invited} label={say("rewards.invited")} /></Tile>
            <Tile><K.StatTile value={r.rewarded} label={say("rewards.rewarded")} /></Tile>
            <Tile><K.StatTile value={r.earned} label={say("rewards.earned")} /></Tile>
          </Tiles>
        </>
      )}
    </Box>
  );
}

function SendCredits({ say, m, send }: { say: Say; m: RewardsData; send: RewardsProps["send"] }) {
  const K = useScreenKit(), s = m.share;
  const [to, setTo] = useState(""), [amount, setAmount] = useState(""), [busy, setBusy] = useState(false), [msg, setMsg] = useState<Msg>(null);
  const left = Math.max(0, s.dailyMax - s.sentToday), n = Number(amount), name = to.trim().replace(/^@/, "");
  const valid = name.length >= 3 && Number.isInteger(n) && n >= s.min && n <= Math.min(s.max, left);
  async function go() {
    if (!valid || !(await K.confirm({ title: say("rewards.confirm", { n, to: name }), ok: say("rewards.send") }))) return;
    setBusy(true); setMsg(null);
    try {
      const r = await send(name, n), t = say("rewards.sent", { n: r.sent, to: r.to });
      setMsg({ ok: true, text: t }); K.tell(t, "success"); setTo(""); setAmount("");
    } catch (e) { setMsg({ ok: false, text: words(e) }); } finally { setBusy(false); }
  }
  return (
    <Box className={cx(CARD, "gap-4 p-4 sm:p-5")}>
      <Head icon="send" title={say("rewards.sendTitle")}>
        <Txt className="mt-1 text-[12.5px] text-muted">{s.on ? say("rewards.sendLine", { min: s.min, max: s.max, left }) : say("rewards.sendOff")}</Txt>
        {s.on && s.source === "extra" && <Txt className="mt-1 text-[12px] text-muted">{say("rewards.sendExtraOnly")}</Txt>}
      </Head>
      {s.on && (
        <K.Form onSubmit={() => void go()} className={pick("grid gap-3 sm:grid-cols-[minmax(0,1fr)_120px]", "gap-3")}>
          <K.Field label={say("rewards.to")}><K.Input kind="username" value={to} onChange={setTo} placeholder={say("rewards.toPlaceholder")} /></K.Field>
          <K.Field label={say("rewards.amount")}><K.Input kind="number" value={amount} onChange={setAmount} placeholder={String(s.min)} /></K.Field>
          <Box className={pick("sm:col-span-2", "")}><K.Button full submit icon="send" loading={busy} disabled={!valid} title={busy ? say("rewards.sending") : say("rewards.send")} onPress={() => void go()} /></Box>
          <Box className={pick("sm:col-span-2", "")}><Said msg={msg} /></Box>
        </K.Form>
      )}
    </Box>
  );
}

function Username({ say, m, setUsername }: { say: Say; m: RewardsData; setUsername: (n: string) => Promise<void> }) {
  const K = useScreenKit();
  const [v, setV] = useState(m.username), [busy, setBusy] = useState(false), [msg, setMsg] = useState<Msg>(null);
  const clean = v.trim().replace(/^@/, "").toLowerCase(), valid = /^[a-z0-9](?:[a-z0-9._]{1,18}[a-z0-9])$/.test(clean);
  async function save() {
    if (!valid || clean === m.username) return;
    setBusy(true); setMsg(null);
    try { await setUsername(clean); setMsg({ ok: true, text: say("rewards.userSaved") }); K.tell(say("rewards.userSaved"), "success"); }
    catch (e) { setMsg({ ok: false, text: words(e) }); } finally { setBusy(false); }
  }
  return (
    <Box className={cx(CARD, "gap-4 p-4 sm:p-5")}>
      <Head icon="user" title={say("rewards.userTitle")}><Txt className="mt-1 text-[12.5px] text-muted">{say("rewards.userLine")}</Txt></Head>
      <K.Form onSubmit={() => void save()} className="flex flex-row items-center gap-2">
        <Box className="relative min-w-0 flex-1">
          <K.Input kind="username" value={`@${v.replace(/^@/, "")}`} onChange={(x) => { setV(x.replace(/^@/, "")); setMsg(null); }} invalid={!valid} />
        </Box>
        <K.Button submit variant="secondary" loading={busy} disabled={!valid || clean === m.username} title={say("rewards.userSave")} onPress={() => void save()} />
      </K.Form>
      <Said msg={msg} />
    </Box>
  );
}
