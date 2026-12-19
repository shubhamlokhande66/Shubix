"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { api, errorMessage, patiently } from "@/lib/api";
import { emailOk, passwordOk } from "@/lib/validate";
import { clearRef, savedRef } from "@/lib/marketing";
import { useAccess, useText } from "@/hooks/useApi";
import { chromeLink, inAppBrowser } from "@/lib/googlePopup";
import { Button } from "@/components/atoms";
import { AuthCard, type AuthFormState } from "@shubix/ui/pages";


/** The sign-in / create-account form: on its own page (app/login) and in the popup over a Reel being made (SignInDialog).
 * Each field says what is wrong as people type (after they leave it); the button waits until the form is right. */
export function AuthForm({ subtitle, firstError, popup = false, onGoogle, onGooglePopup, onSignedIn, onEmail }: {
  /** the line under the title ("" : the form's own) */
  subtitle?: string;
  /** an error to open with (Google's sign-in did not finish) */
  firstError?: string | null;
  /** in a popup: links to other pages open beside it */
  popup?: boolean;
  /** Google chosen: goes to Google's page, or opens it beside this one */
  onGoogle: () => void;
  /** the sign-in page: opens Google's window, true when it opened (else onGoogle, in this tab) */
  onGooglePopup?: () => boolean;
  /** signed in, or (a new account) the emailed code is next */
  onSignedIn: (r: { needsCode: boolean; adminCode: boolean }) => void;
  onEmail?: (email: string) => void;
}) {
  const qc = useQueryClient();
  const text = useText();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState(""); // creating an account: the password a second time
  const [touched, setTouched] = useState<Record<string, boolean>>({}); // the fields left once: their message shows
  const [error, setError] = useState<string | null>(null);
  // which way is signing in: only that button shows its loader (one loader on screen, the other buttons just wait)
  const [busyWith, setBusyWith] = useState<"google" | "email" | null>(null), busy = busyWith !== null;
  const access = useAccess(), google = access.google && access.googleReady;
  useEffect(() => { if (firstError) setError(firstError); }, [firstError]);
  // a sleeping server wakes in about 15 s: after 8 s the button says so (it waits up to a minute, lib/api.ts patiently)
  const [slow, setSlow] = useState(false);
  useEffect(() => { setSlow(false); if (!busy) return; const t = setTimeout(() => setSlow(true), 8_000); return () => clearTimeout(t); }, [busy]);
  // an app's own browser (Instagram…): Google refuses to sign in there, so the way out is said instead of opening Google
  const [inApp, setInApp] = useState<{ app: string; chrome: string | null } | null>(null);
  const withGoogle = async () => {
    const app = inAppBrowser();
    if (app) { setInApp({ app, chrome: chromeLink() }); setError(null); return; }
    if (popup) { onGoogle(); return; }   // a window opens only inside the click
    if (onGooglePopup?.()) return;
    setBusyWith("google"); setError(null);
    try { await patiently(() => api.health()); } // awake first: Google's page then comes back to a server that answers
    catch (err) { setError(errorMessage(err)); setBusyWith(null); return; }
    onGoogle();
  };
  const signin = mode === "signin";
  const touch = (k: string) => setTouched((x) => ({ ...x, [k]: true }));

  // what is wrong with each field (shown once the field was left, or the form sent)
  const emailErr = email && !emailOk(email) ? text("auth.badEmail") : "";
  const pwErr = !signin && password && !passwordOk(password) ? text("auth.shortPassword") : "";
  const againErr = !signin && again && again !== password ? text("auth.mismatch") : "";
  const valid = emailOk(email) && (signin ? !!password : passwordOk(password) && again === password);
  function changeMode(next: "signin" | "signup") {
    setMode(next);
    setError(null);
    setAgain("");
    setTouched({});
  }

  async function submit() {
    setError(null);
    setTouched({ email: true, password: true, again: true });
    if (!valid) return;
    setBusyWith("email");
    try {
      const r = signin ? await api.login(email.trim(), password) : await api.register(email.trim(), password, savedRef());
      if (!signin) clearRef(); // the invite is used
      await qc.invalidateQueries();
      onSignedIn({ needsCode: !signin || r.user?.emailVerified === false, adminCode: "adminCode" in r && !!r.adminCode });
    } catch (err) {
      setError(errorMessage(err));
      setBusyWith(null);   // (signed in: the button stays busy until the next screen is there)
    }
  }

  const f: AuthFormState = {
    signin, setMode: changeMode,
    email, setEmail: (v) => { setEmail(v); onEmail?.(v); },
    password, setPassword, again, setAgain, touch,
    errors: { email: touched.email ? emailErr : "", password: touched.password ? pwErr : "", again: touched.again || (again.length >= password.length && password) ? againErr : "" },
    ok: { password: !signin && passwordOk(password) ? text("auth.strongEnough") : "", again: again && again === password ? text("auth.match") : "" },
    valid, error, busy, sending: busyWith === "email", wait: text(slow ? "auth.waking" : "auth.wait"),
    submit: () => void submit(),
  };
  return (
    <AuthCard say={text} f={f} subtitle={subtitle}
      forgot={<Link href="/forgot" target={popup ? "_blank" : undefined} className="shrink-0 text-[12px] font-bold text-accent hover:underline">{text("auth.forgotLink")}</Link>}
      google={google ? (
        <>
                  <Button type="button" variant="secondary" size="lg" loading={busyWith === "google"} disabled={busy} onClick={() => void withGoogle()} className="!h-12 w-full !rounded-xl !text-[13.5px]">
                    {busyWith !== "google" && <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" /><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" /><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" /><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" /></svg>}
                    {busyWith === "google" ? text(slow ? "auth.waking" : "auth.wait") : text("auth.google")}
                  </Button>
                  {inApp && (
                    <div role="alert" className="flex flex-col gap-2 rounded-xl border border-danger/40 bg-danger/10 px-3 py-2.5 text-[12.5px] font-semibold leading-snug">
                      <span>Google does not allow signing in inside {inApp.app === "this app" ? "an app's own browser" : `${inApp.app}'s browser`}. {inApp.chrome ? "Open Shubix in Chrome and sign in there, or use your email below." : "Tap ··· (or the share button) and choose Open in Safari or Chrome, or use your email below."}</span>
                      {inApp.chrome && <a href={inApp.chrome} className="self-start rounded-lg bg-foreground px-3 py-1.5 text-[12.5px] font-bold text-background no-underline">Open in Chrome</a>}
                    </div>
                  )}
                  <span className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[.1em] text-muted"><i className="h-px flex-1 bg-border" />{text("auth.or")}<i className="h-px flex-1 bg-border" /></span>
        </>
      ) : undefined} />
  );
}
