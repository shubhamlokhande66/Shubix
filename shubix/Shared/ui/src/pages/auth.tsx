import type { ReactNode } from "react";
import { Box, Go, Txt, cx, pick, web } from "../tw";
import { useScreenKit, type Say } from "../screenKit";

/** The sign-in / create-account form (the two tabs, then the card: title, Google if there is one, the fields, the button,
 * the links). Written ONCE for the website (components/organisms/AuthForm.tsx: the sign-in page and the popup over a
 * Reel being made) and the Android app (components/organisms/SignInForm.tsx); the website's look is the master. Each
 * platform keeps its own signing in (the form's state is `f`) and gives Google, which only the website has. Each field
 * says what is wrong once it was left; the button waits until the form is right. */
export interface AuthFormState {
  signin: boolean;
  setMode: (m: "signin" | "signup") => void;
  email: string; setEmail: (v: string) => void;
  password: string; setPassword: (v: string) => void;
  again: string; setAgain: (v: string) => void;
  touch: (k: "email" | "password" | "again") => void;
  /** the messages to show now (already "" for a field not yet left) */
  errors: { email: string; password: string; again: string };
  ok: { password: string; again: string };
  valid: boolean;
  error: string | null;
  /** anything going on: every field and button waits */
  busy: boolean;
  /** the email button's own loader, and its words while it waits */
  sending: boolean;
  wait?: string;
  submit: () => void;
}
export function AuthCard({ say, f, subtitle, google, forgot }: {
  say: Say;
  f: AuthFormState;
  /** the line under the title ("" : the form's own) */
  subtitle?: string;
  /** Google's button and the "or" line (the website) */
  google?: ReactNode;
  /** the "Forgot password?" link */
  forgot: ReactNode;
}) {
  const K = useScreenKit(), signin = f.signin;
  const tab = (mode: "signin" | "signup", label: string) => {
    const on = f.signin === (mode === "signin");
    return (
      <Go pressed={on} disabled={f.busy} onPress={() => f.setMode(mode)}
        className={cx("min-h-10 flex-1 items-center justify-center overflow-hidden rounded-[9px]", pick(
          cx("border-0 bg-transparent text-center transition-[color,background-color,box-shadow,scale] duration-200 hover:text-foreground active:scale-[.985] motion-reduce:transition-none", on && "bg-gold shadow-[0_5px_14px_-9px_var(--brand-glow),inset_0_1px_0_rgba(255,255,255,.28)]"), ""))}>
        {on && !web && K.Gold && <K.Gold />}
        <Txt as="span" className={cx("text-[12px] font-bold", on ? "text-on-accent" : "text-muted")}>{label}</Txt>
      </Go>
    );
  };
  return (
    <>
      <Box label={say("auth.signIn")} className={cx("mb-3 flex-row gap-1 rounded-xl border border-border bg-surface-2 p-1", pick("grid grid-cols-2 shadow-[0_8px_24px_-20px_rgba(0,0,0,.35)]", ""))}>
        {tab("signin", say("auth.signIn"))}{tab("signup", say("auth.createLink"))}
      </Box>
      <Box key={signin ? "in" : "up"} className={cx("relative gap-4 overflow-hidden rounded-[22px] border border-border p-5", pick(
        "bg-[color:color-mix(in_srgb,var(--surface)_96%,var(--accent))] shadow-[0_24px_60px_-38px_rgba(0,0,0,.36),inset_0_1px_0_rgba(255,255,255,.45)] sm:gap-6 sm:p-7", "bg-surface"))}>
        {web && <Box hidden className="pointer-events-none absolute -top-[90px] -right-[70px] z-0 size-[210px] rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--accent)_13%,transparent),transparent_70%)]" />}
        <Box className="relative z-10">
          <Txt as="h1" className="font-display text-[28px] font-extrabold leading-[32px] tracking-[-1px] text-foreground sm:text-[34px] sm:leading-[38px]">{say(signin ? "auth.signIn" : "auth.signUp")}</Txt>
          <Txt className="mt-1.5 text-[12.5px] leading-[19px] text-muted sm:text-[13px]">{subtitle || say(signin ? "auth.signInSub" : "auth.signUpSub")}</Txt>
        </Box>
        {google && <Box className="relative z-10 gap-3">{google}</Box>}
        <K.Form onSubmit={f.submit} label={say(signin ? "auth.signIn" : "auth.signUp")} className={cx("relative z-10 gap-3", pick("flex flex-col sm:gap-[18px]", ""))}>
          <K.Field label={say("auth.email")} error={f.errors.email}>
            <K.Input kind="email" disabled={f.busy} placeholder={say("auth.emailPlaceholder")} value={f.email} invalid={!!f.errors.email} onChange={f.setEmail} onBlur={() => f.touch("email")} />
          </K.Field>
          <K.Field label={say("auth.password")} error={f.errors.password} ok={f.ok.password} hint={signin ? undefined : say("auth.lengthHint")}>
            <K.Password fresh={!signin} disabled={f.busy} placeholder={say(signin ? "auth.passwordPlaceholder" : "auth.newPasswordPlaceholder")} value={f.password} invalid={!!f.errors.password} onChange={f.setPassword} onBlur={() => f.touch("password")} />
          </K.Field>
          {!signin && (
            <K.Field label={say("auth.confirmPassword")} error={f.errors.again} ok={f.ok.again}>
              <K.Password fresh disabled={f.busy} placeholder={say("auth.confirmPlaceholder")} value={f.again} invalid={!!f.errors.again} onChange={f.setAgain} onBlur={() => f.touch("again")} />
            </K.Field>
          )}
          {!!f.error && <K.ErrorBanner message={f.error} />}
          <Box className="mt-1">
            <K.Button submit full size="lg" icon="sparkle" loading={f.sending} disabled={!f.valid || f.busy} onPress={f.submit}
              title={f.sending ? (f.wait ?? say("auth.wait")) : say(signin ? "auth.signIn" : "auth.signUpButton")} />
          </Box>
        </K.Form>
        <Box className={cx("relative z-10 min-h-5 items-center gap-2", pick("flex flex-col pr-12 text-center text-[12px] sm:flex-row sm:justify-between sm:gap-3 sm:pr-0 sm:text-left", ""))}>
          <Box className="flex-row flex-wrap items-center justify-center gap-1">
            <Txt as="span" className="text-[12px] text-muted">{say(signin ? "auth.newHere" : "auth.haveAccount")}</Txt>
            <Go onPress={() => f.setMode(signin ? "signup" : "signin")} className={pick("hover:underline", "")}>
              <Txt as="span" className="text-[12px] font-bold text-accent">{say(signin ? "auth.createLink" : "auth.signIn")}</Txt>
            </Go>
          </Box>
          {signin && forgot}
        </Box>
      </Box>
    </>
  );
}
