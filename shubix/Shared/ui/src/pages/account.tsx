import { useState, type ReactNode } from "react";
import { Box, Go, Txt, cx, pick, web } from "../tw";
import { useScreenKit, type Say } from "../screenKit";
import { CARD } from "./look";

/** My account: who you are and your plan at the top, your credits, then the account's settings as rows (a tap opens
 * its form in the side panel: password, devices, payments, delete), the look, and Sign out. Written ONCE for the
 * website (app/account/page.tsx) and the Android app (app/account.tsx); the website's look is the master. The website
 * adds its left card (computers) and payments; the app its colour tiles and no way to buy (Google Play). Every text is
 * in Admin → CMS → My account. */
export interface AccountUser { email: string; emailVerified?: boolean }
export interface AccountCredits { plan: string; planName: string; balance: number; monthly?: number; extra: number; planEnds: string | null }
export interface AccountProps {
  say: Say;
  user: AccountUser;
  credits: AccountCredits | null;
  /** the button on the plan card: the website's Upgrade / Manage plan (/pricing); the app's Your credits */
  planButton: { href: string; title: string; note?: string };
  /** the website's payments & receipts (the app sells nothing) */
  payments?: ReactNode;
  /** the app's colour tiles to Brands, Voices and Rewards (the website has its left card) */
  tiles?: boolean;
  /** the look (Light / Dark), the ad, and the app's ad choices */
  look: ReactNode;
  ad?: ReactNode;
  more?: ReactNode;
  signOut: () => void;
  /** each throws an Error with the words to show */
  changePassword: (current: string, next: string) => Promise<void>;
  signOutEverywhere: () => Promise<void>;
  deleteAccount: (password: string, email: string) => Promise<void>;
  passwordOk: (p: string) => boolean;
}
type Panel = "password" | "sessions" | "payments" | "delete";
const day = (d: string | null) => (d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "");
const words = (e: unknown) => (e instanceof Error ? e.message : String(e));
const NOTE = (ok: boolean) => cx("rounded-xl border px-3 py-2 text-[13px] font-semibold", ok ? "border-success/40 bg-success/10 text-success" : "border-danger/40 bg-danger/10 text-danger");
const CAPS = "px-1 text-[11px] font-bold uppercase tracking-[2.2px] text-muted";

export function AccountPage(p: AccountProps) {
  const { say, user, credits: c } = p, K = useScreenKit();
  const [panel, setPanel] = useState<Panel | null>(null);
  const name = user.email.split("@")[0], paid = !!c && c.plan !== "free";
  const planName = c ? say("nav.planSuffix", { plan: c.planName }) : say("plan.free");
  const row = (id: Panel, icon: string, title: string, line: string, danger = false) => (
    <Go key={id} onPress={() => setPanel(id)} className={cx("w-full flex-row items-center gap-3 border-t border-border px-4 py-3.5 first:border-t-0 md:px-5", pick("text-left transition-colors hover:bg-accent/6", ""))}>
      <Box className={cx("h-10 w-10 shrink-0 items-center justify-center rounded-xl", danger ? pick("bg-danger/12", "bg-danger/[0.12]") : pick("bg-accent/12", "bg-accent/[0.12]"))}>
        <K.Icon name={icon} size={18} color={danger ? "danger" : "accent"} />
      </Box>
      <Box className="min-w-0 flex-1">
        <Txt as="b" className={cx("text-[14px] font-bold", danger ? "text-danger" : "text-foreground")}>{title}</Txt>
        <Txt as="span" lines={1} className="text-[12.5px] text-muted">{line}</Txt>
      </Box>
      <K.Icon name="chevron" size={18} color="muted" />
    </Go>
  );
  const side = (id: Panel, title: string, body: ReactNode) => (
    <K.SidePanel open={panel === id} onClose={() => setPanel(null)} title={title} where={say("nav.myAccount")}>{panel === id ? body : null}</K.SidePanel>
  );
  return (
    <Box className={pick("mx-auto grid w-full max-w-6xl gap-5 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start", "gap-4")}>
      {/* the website's left card on a computer: who you are, your plan, and every part of your account */}
      {web && (
        <Box as="aside" className="sx-panel sx-rise gap-1 p-4 max-lg:hidden lg:sticky lg:top-24">
          <Box className="mb-3 flex-row items-center gap-3 border-b border-[var(--line1)] pb-4">
            <K.Avatar email={name} size={52} />
            <Box className="min-w-0"><Txt as="b" lines={1} className="font-display text-[17px] font-extrabold capitalize">{name}</Txt><Txt as="span" className="sx-badge mt-1">{planName}</Txt></Box>
          </Box>
          {([["#profile", "user", say("account.navProfile")], ["#plan", "coins", say("account.navPlan")], ["/brands", "star", say("nav.brands")], ["/voices", "mic", say("nav.voices")], ["/rewards", "gift", say("nav.rewardsLink")], ["#settings", "gear", say("account.navSettings")]] as const).map(([href, icon, label]) => (
            <K.Link key={href} href={href} className="group flex items-center gap-3 rounded-[14px] px-3 py-2.5 text-[14px] font-semibold text-muted transition-colors hover:bg-[color-mix(in_srgb,var(--accent)_10%,transparent)] hover:text-foreground">
              <K.Icon name={icon} size={18} color="accent" />{label}
            </K.Link>
          ))}
          <Go onPress={p.signOut} className="mt-2 flex-row items-center gap-3 rounded-[14px] px-3 py-2.5 text-left text-[14px] font-semibold text-[var(--danger)] transition-colors hover:bg-[color-mix(in_srgb,var(--danger)_10%,transparent)]">
            <K.Icon name="signout" size={18} color="danger" /><Txt as="span">{say("nav.signOut")}</Txt>
          </Go>
        </Box>
      )}
      <Box className="min-w-0 gap-4">
        <K.Hero title={say("nav.myAccount")} />

        {/* who you are, and your plan */}
        <Box id="profile" className={cx(CARD, "relative gap-4 overflow-hidden", pick("scroll-mt-24 sm:flex-row sm:items-center", ""))}>
          <Box hidden className="pointer-events-none absolute -right-10 -top-16 h-44 w-44 rounded-full bg-[radial-gradient(closest-side,rgba(216,189,123,.2),transparent)]" />
          <Box className="relative min-w-0 flex-1 flex-row items-center gap-4">
            <K.Avatar email={name} size={64} />
            <Box className="min-w-0 flex-1">
              <Txt as="h2" lines={1} className="font-display text-[19px] font-bold capitalize text-foreground">{name}</Txt>
              <Box className="min-w-0 flex-row items-center gap-1.5">
                <Txt as="span" lines={1} className="min-w-0 shrink text-[13px] text-muted">{user.email}</Txt>
                <K.Badge tone={user.emailVerified === false ? "warning" : "success"} icon={user.emailVerified === false ? undefined : "check"}>{say(user.emailVerified === false ? "auth.unverifiedBadge" : "auth.verifiedBadge")}</K.Badge>
              </Box>
              <Box className="mt-1.5 self-start"><K.Badge tone={paid ? "brand" : "neutral"} icon={paid ? "crown" : undefined}>{planName}</K.Badge></Box>
            </Box>
          </Box>
          <Box className={pick("relative gap-1.5 sm:items-end", "gap-1.5")}>
            <K.Button href={p.planButton.href} icon={paid ? "coins" : "crown"} variant={paid ? "secondary" : "primary"} full={!web} title={p.planButton.title} />
            {!paid && !!p.planButton.note && <Txt as="span" className="max-w-[260px] text-[12px] text-muted sm:text-right">{p.planButton.note}</Txt>}
          </Box>
        </Box>

        {p.tiles && (
          <Box className="flex-row gap-2.5">
            {([["/brands", "star", say("nav.brands"), "bg-[#ff9a2e]"], ["/voices", "mic", say("nav.voices"), "bg-[#1e9bff]"], ["/rewards", "gift", say("nav.rewardsLink"), "bg-[#ff5f7a]"]] as const).map(([href, icon, title, bg]) => (
              <Box key={href} className="flex-1">
                <K.Link href={href} label={title} className={cx("gap-2 overflow-hidden rounded-[18px] p-3", bg)}>
                  <Box className="h-8 w-8 items-center justify-center rounded-[10px] bg-white/20"><K.Icon name={icon} size={16} color="onAccent" /></Box>
                  <Txt as="span" lines={2} className="text-[12.5px] font-extrabold leading-[15px] text-white">{title}</Txt>
                </K.Link>
              </Box>
            ))}
          </Box>
        )}

        {/* your credits */}
        {c && (
          <Box id="plan" className={cx(CARD, "p-0 md:p-0", pick("scroll-mt-24 grid divide-y divide-border md:grid-cols-3 md:divide-x md:divide-y-0", ""))}>
            {([
              ["bolt", say("account.statCredits"), c.balance.toLocaleString("en-IN"), c.monthly ? say("account.monthly", { n: c.monthly.toLocaleString("en-IN") }) : ""],
              ["crown", say("account.statPlan"), c.planName, paid && c.planEnds ? say("account.until", { date: day(c.planEnds) }) : say("account.forever")],
              ["coins", say("account.statExtra"), c.extra.toLocaleString("en-IN"), say("account.neverExpire")],
            ] as const).map(([icon, label, value, note], i) => (
              <Box key={icon} className={cx("min-w-0 gap-1 px-3 py-3.5 sm:px-4", !web && i > 0 && "border-t border-border")}>
                <Box className="flex-row items-center gap-1.5">
                  {web && <Box className="max-sm:hidden"><K.Icon name={icon} size={13} color="accent" /></Box>}
                  <Txt as="span" lines={1} className="text-[11.5px] font-semibold text-muted">{label}</Txt>
                </Box>
                <Txt as="b" lines={1} className="font-display text-[22px] font-extrabold leading-[27px] tracking-[-0.66px] text-foreground sm:text-[26px]">{value}</Txt>
                {!!note && <Txt as="span" lines={1} className="text-[11px] text-muted">{note}</Txt>}
              </Box>
            ))}
          </Box>
        )}

        {p.ad}

        {/* the account's settings */}
        <Box as="section" id="settings" label={say("account.security")} className={cx("gap-2", pick("scroll-mt-24", ""))}>
          <Txt as="span" className={CAPS}>{say("account.security")}</Txt>
          <Box className={cx(CARD, "overflow-hidden p-0 md:p-0")}>
            {row("password", "key", say("account.changeTitle"), say("account.rowPassword"))}
            {row("sessions", "shield", say("account.devices"), say("account.rowSessions"))}
            {p.payments ? row("payments", "coins", say("account.paymentsTitle"), say("account.rowPayments")) : null}
          </Box>
        </Box>

        {p.look}
        {p.more}

        <Box as="section" label={say("account.danger")} className="gap-2">
          <Txt as="span" className={CAPS}>{say("account.danger")}</Txt>
          <Box className={cx(CARD, "overflow-hidden border-danger/30 p-0 md:p-0")}>{row("delete", "trash", say("account.deleteTitle"), say("account.rowDelete"), true)}</Box>
        </Box>

        <Box className={pick("self-center lg:hidden", "items-center")}><K.Button variant="secondary" icon="signout" title={say("nav.signOut")} onPress={p.signOut} /></Box>
      </Box>

      {side("password", say("account.changeTitle"), <ChangePassword {...p} onDone={() => setPanel(null)} />)}
      {side("sessions", say("account.devices"), <Sessions {...p} />)}
      {p.payments ? side("payments", say("account.paymentsTitle"), p.payments) : null}
      {side("delete", say("account.deleteTitle"), <DeleteAccount {...p} />)}
    </Box>
  );
}

function ChangePassword({ say, user, changePassword, passwordOk, onDone }: AccountProps & { onDone: () => void }) {
  const K = useScreenKit();
  const [current, setCurrent] = useState(""), [next, setNext] = useState(""), [again, setAgain] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false);
  async function submit() {
    setMsg(null);
    if (!current) return setMsg({ ok: false, text: say("account.errCurrent") });
    if (!passwordOk(next)) return setMsg({ ok: false, text: say("account.errShort") });
    if (next !== again) return setMsg({ ok: false, text: say("account.errMismatch") });
    if (next === current) return setMsg({ ok: false, text: say("account.errSame") });
    setBusy(true);
    try { await changePassword(current, next); setCurrent(""); setNext(""); setAgain(""); setMsg({ ok: true, text: say("account.updated") }); K.tell(say("account.updated"), "success"); setTimeout(onDone, 1500); }
    catch (e) { setMsg({ ok: false, text: words(e) }); } finally { setBusy(false); }
  }
  return (
    <K.Form onSubmit={() => void submit()} label={say("account.changeTitle")} className="flex flex-col gap-3">
      <Box className={cx(CARD, "gap-3")}>
        <K.Field label={say("auth.email")}><K.Input value={user.email} onChange={() => undefined} /></K.Field>
        <K.Field label={say("account.current")}><K.Password placeholder="••••••••" value={current} onChange={setCurrent} /></K.Field>
        <Box className={pick("grid gap-3 sm:grid-cols-2", "gap-3")}>
          <K.Field label={say("account.newPassword")} hint={say("auth.lengthHint")} error={next && !passwordOk(next) ? say("account.errShort") : next && next === current ? say("account.errSame") : undefined}
            ok={passwordOk(next) && next !== current ? say("auth.strongEnough") : undefined}>
            <K.Password fresh placeholder={say("auth.newPasswordPlaceholder")} value={next} invalid={!!next && (!passwordOk(next) || next === current)} onChange={setNext} />
          </K.Field>
          <K.Field label={say("account.confirmNew")} error={again && again !== next ? say("account.errMismatch") : undefined} ok={again && again === next ? say("auth.match") : undefined}>
            <K.Password fresh placeholder={say("auth.confirmPlaceholder")} value={again} invalid={!!again && again !== next} onChange={setAgain} />
          </K.Field>
        </Box>
      </Box>
      {msg && <Txt className={NOTE(msg.ok)}>{msg.text}</Txt>}
      <Box className="self-end"><K.Button submit icon="check" loading={busy} disabled={!current || !passwordOk(next) || next === current || again !== next} title={say(busy ? "account.saving" : "account.update")} onPress={() => void submit()} /></Box>
    </K.Form>
  );
}

function Sessions({ say, signOutEverywhere }: AccountProps) {
  const K = useScreenKit(), [done, setDone] = useState<{ ok: boolean; text: string } | null>(null), [busy, setBusy] = useState(false);
  async function go() {
    setBusy(true);
    try { await signOutEverywhere(); setDone({ ok: true, text: say("account.everywhereDone") }); K.tell(say("account.everywhereDone"), "success"); }
    catch (e) { setDone({ ok: false, text: words(e) }); } finally { setBusy(false); }
  }
  return (
    <Box className="gap-3">
      <Box className={cx(CARD, "flex-row items-center gap-3")}>
        <Box className="h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-success/15"><K.Icon name="check" size={18} color="success" /></Box>
        <Box className="min-w-0 flex-1"><Txt as="b" className="text-[14px] font-bold text-foreground">{say("account.thisDevice")}</Txt><Txt as="span" className="text-[12.5px] text-muted">{say("account.sessionsTitle")}</Txt></Box>
        <K.Badge tone="success">{say("account.signedIn")}</K.Badge>
      </Box>
      <Txt className="text-[13px] text-muted">{say("account.sessionsText")}</Txt>
      {done && <Txt className={NOTE(done.ok)}>{done.text}</Txt>}
      <Box className="self-end"><K.Button variant="secondary" icon="signout" loading={busy} title={say("account.everywhere")} onPress={() => void go()} /></Box>
    </Box>
  );
}

function DeleteAccount({ say, user, deleteAccount }: AccountProps) {
  const K = useScreenKit(), email = user.email;
  const [password, setPassword] = useState(""), [confirm, setConfirm] = useState(""), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const match = confirm.trim().toLowerCase() === email;
  async function submit() {
    setError(null);
    if (!match) return setError(say("account.errEmail"));
    if (!password) return setError(say("auth.noPassword"));
    setBusy(true);
    try { await deleteAccount(password, confirm.trim()); } catch (e) { setError(words(e)); setBusy(false); }
  }
  return (
    <K.Form onSubmit={() => void submit()} label={say("account.deleteTitle")} className="flex flex-col gap-3">
      <Box className="flex-row gap-2 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5">
        <K.Icon name="warn" size={17} color="danger" /><Txt className="min-w-0 flex-1 text-[13px] text-danger">{say("account.deleteText")}</Txt>
      </Box>
      <Box className={cx(CARD, "gap-3")}>
        <K.Field label={say("account.typeEmail", { email })} error={confirm && !match ? say("account.errEmail") : undefined} ok={match ? "✓" : undefined}>
          <K.Input kind="username" value={confirm} onChange={setConfirm} />
        </K.Field>
        <K.Field label={say("account.yourPassword")}><K.Password value={password} onChange={setPassword} /></K.Field>
      </Box>
      {!!error && <K.ErrorBanner message={error} />}
      <Box className="self-end"><K.Button submit variant="danger" icon="trash" loading={busy} disabled={!match || !password} title={say(busy ? "account.deleting" : "account.deleteAll")} onPress={() => void submit()} /></Box>
    </K.Form>
  );
}
