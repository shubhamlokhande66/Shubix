import type { ReactNode } from "react";
import { Box, Go, Txt, cx, pick } from "../tw";
import { useScreenKit, type Say } from "../screenKit";

/** The sign-in pages after the form (design: Forgot): their frame, Forgot password and the emailed code. Written ONCE
 * for the website (components/molecules/AuthFrame.tsx, app/forgot, components/organisms/CodeForm.tsx) and the Android
 * app (components/templates/AuthFrame.tsx, ForgotForm, VerifyForm); the website's look is the master. Each platform
 * keeps its own steps (its api calls, where it goes after) and gives its logo. */

/** back to sign in, the brand on its dark tile, then the card with the page's title */
export function AuthShell({ say, logo, title, children }: { say: Say; logo: ReactNode; title: string; children: ReactNode }) {
  const K = useScreenKit();
  return (
    <Box className="mx-auto w-full max-w-[420px] gap-4 px-6 py-7">
      <K.Link href="/login" className={cx("flex-row items-center gap-2 self-start py-1", pick("flex hover:text-foreground", ""))}>
        <K.Icon name="back" size={18} color="muted" /><Txt as="span" className="text-[12.5px] font-bold text-muted">{say("auth.back")}</Txt>
      </K.Link>
      <Box className="items-center">{logo}</Box>
      <Box className="gap-3 rounded-[18px] border border-border bg-surface p-5">
        <Txt as="h1" className="font-display text-[21px] font-semibold tracking-[-0.3px] text-foreground">{title}</Txt>
        {children}
      </Box>
    </Box>
  );
}

const LINK = cx("font-bold text-accent", pick("hover:underline", ""));
const Small = ({ children, center }: { children: ReactNode; center?: boolean }) => <Txt className={cx("text-[12.5px] leading-[19px] text-muted", center && "text-center")}>{children}</Txt>;

/** "Didn't get it? Resend in 42 s / Send again" */
function Resend({ say, wait, resend, extra }: { say: Say; wait: number; resend: () => void; extra?: ReactNode }) {
  return (
    <Box className="flex-row flex-wrap items-center justify-center gap-1">
      <Txt as="span" className="text-[12.5px] text-muted">{say("auth.noCode")}</Txt>
      {wait > 0 ? <Txt as="span" className="text-[12.5px] text-muted">{say("auth.resendIn", { s: wait })}</Txt>
        : <Go onPress={resend}><Txt as="span" className={cx("text-[12.5px]", LINK)}>{say("auth.resendCode")}</Txt></Go>}
      {extra}
    </Box>
  );
}

export interface ForgotState {
  step: "email" | "code";
  email: string; setEmail: (v: string) => void;
  /** the email as shown after it was sent (the website hides part of it) */
  shownEmail: string;
  code: string; setCode: (v: string) => void;
  password: string; setPassword: (v: string) => void;
  again: string; setAgain: (v: string) => void;
  busy: boolean; error: string | null; note?: string | null;
  wait: number;
  emailOk: (v: string) => boolean;
  passwordOk: (v: string) => boolean;
  send: () => void;
  /** the code and the new password: reset, signed in */
  reset: (code: string) => void;
  otherEmail: () => void;
}
/** Forgot the password: the email, then the 6-digit code from the email and a new password twice. The sixth digit with
 * the passwords already typed resets at once. */
export function ForgotBody({ say, f, touched, touch }: { say: Say; f: ForgotState; touched: boolean; touch: () => void }) {
  const K = useScreenKit();
  if (f.step === "email") {
    const bad = touched && !!f.email && !f.emailOk(f.email) ? say("auth.badEmail") : "";
    return (
      <K.Form onSubmit={f.send} label={say("auth.forgotTitle")} className={cx("gap-3", pick("flex flex-col", ""))}>
        <Small>{say("auth.forgotCodeText")}</Small>
        <K.Field label={say("auth.email")} error={bad}>
          <K.Input kind="email" disabled={f.busy} placeholder={say("auth.emailPlaceholder")} value={f.email} invalid={!!bad} onChange={f.setEmail} onBlur={touch} />
        </K.Field>
        {!!f.error && <K.ErrorBanner message={f.error} />}
        <K.Button submit full loading={f.busy} disabled={!f.emailOk(f.email)} onPress={f.send} title={f.busy ? say("auth.sending") : say("auth.sendCode")} />
      </K.Form>
    );
  }
  const good = f.passwordOk(f.password), same = !!f.again && f.again === f.password;
  return (
    <K.Form onSubmit={() => f.reset(f.code)} label={say("auth.resetTitle")} className={cx("gap-3", pick("flex flex-col", ""))}>
      <Small>{say("auth.resetCodeSent", { email: f.shownEmail })}</Small>
      <K.Otp label={say("auth.codeLabel")} value={f.code} onChange={f.setCode} onComplete={(c) => { if (good && f.password === f.again) f.reset(c); }} invalid={!!f.error && !f.code} disabled={f.busy} />
      <K.Field label={say("auth.newPassword")} hint={say("auth.lengthHint")} error={f.password && !good ? say("auth.shortPassword") : ""} ok={good ? say("auth.strongEnough") : ""}>
        <K.Password fresh disabled={f.busy} placeholder={say("auth.newPasswordPlaceholder")} value={f.password} invalid={!!f.password && !good} onChange={f.setPassword} />
      </K.Field>
      <K.Field label={say("auth.confirmPassword")} error={f.again && f.again !== f.password ? say("auth.mismatch") : ""} ok={same ? say("auth.match") : ""}>
        <K.Password fresh disabled={f.busy} placeholder={say("auth.confirmPlaceholder")} value={f.again} invalid={!!f.again && f.again !== f.password}
          onChange={(v) => { f.setAgain(v); if (f.code.length === 6 && good && v === f.password) f.reset(f.code); }} />
      </K.Field>
      {!!f.error && <K.ErrorBanner message={f.error} />}
      {!!f.note && !f.error && <Txt className="text-[12.5px] font-semibold text-success">{f.note}</Txt>}
      <K.Button submit full loading={f.busy} disabled={f.code.length !== 6 || !good || f.again !== f.password} onPress={() => f.reset(f.code)} title={f.busy ? say("auth.saving") : say("auth.resetButton")} />
      <Resend say={say} wait={f.wait} resend={f.send} extra={<>
        <Txt as="span" className="text-[12.5px] text-muted">·</Txt>
        <Go onPress={f.otherEmail}><Txt as="span" className={cx("text-[12.5px]", LINK)}>{say("auth.otherEmail")}</Txt></Go>
      </>} />
      <Txt className="text-center text-[11.5px] text-muted">{say("auth.checkSpam")}</Txt>
    </K.Form>
  );
}

/** the 6-digit code from the sign-up email (the person is signed in); the sixth digit sends it */
export function CodeBody({ say, email, code, setCode, verify, resend, wait, busy, error, note, other }: {
  say: Say; email: string; code: string; setCode: (v: string) => void; verify: (code: string) => void; resend: () => void;
  wait: number; busy: boolean; error: string | null; note?: string | null; other: () => void;
}) {
  const K = useScreenKit();
  return (
    <K.Form onSubmit={() => verify(code)} label={say("auth.verifyTitle")} className={cx("gap-4", pick("flex flex-col", ""))}>
      <Txt className="text-[13px] leading-5 text-muted">{say("auth.codeSentTo", { email })}</Txt>
      <K.Otp label={say("auth.codeLabel")} value={code} onChange={setCode} onComplete={verify} invalid={!!error} disabled={busy} />
      {!!error && <K.ErrorBanner message={error} />}
      {!!note && !error && <Txt className="text-[12.5px] font-semibold text-success">{note}</Txt>}
      <K.Button submit full loading={busy} disabled={code.length !== 6} onPress={() => verify(code)} title={say("auth.verifyButton")} />
      <Resend say={say} wait={wait} resend={resend} />
      <Txt className="text-center text-[11.5px] text-muted">{say("auth.checkSpam")}</Txt>
      <Go onPress={other} className="items-center self-center"><Txt as="span" className={cx("text-center text-[12.5px]", LINK)}>{say("auth.useOtherEmail")}</Txt></Go>
    </K.Form>
  );
}

/** the email is proved */
export function VerifiedBody({ say, email, onContinue }: { say: Say; email: string; onContinue: () => void }) {
  const K = useScreenKit();
  return (
    <Box className="items-center gap-3">
      <Box className="h-14 w-14 items-center justify-center rounded-full bg-success/15"><K.Icon name="check" size={28} color="success" /></Box>
      <Txt as="h2" className="text-[17px] font-semibold text-foreground">{say("auth.verifiedTitle")}</Txt>
      <Txt className="text-center text-[13px] text-muted">{say("auth.verifiedText", { email })}</Txt>
      <K.Button full title={say("auth.continue")} onPress={onContinue} />
    </Box>
  );
}
export { Small as AuthNote };
