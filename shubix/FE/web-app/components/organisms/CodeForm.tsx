"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useMe, useText } from "@/hooks/useApi";
import { useCountdown } from "@/lib/useCountdown";
import { maskEmail } from "@/lib/validate";
import { Spinner } from "@/components/atoms";
import { CodeBody } from "@shubix/ui/pages";

/** The 6-digit code from the sign-up email (the person is signed in). */
export function CodeForm({ justSent, done: Done, onVerified, onOther }: {
  justSent: boolean;
  done: React.ComponentType<{ email: string }>;
  /** the code was right (the popup goes on at once) */
  onVerified?: () => void;
  /** another email: the sign-in form again (its own page: /login) */
  onOther?: () => void;
}) {
  const qc = useQueryClient(), text = useText(), me = useMe(), router = useRouter();
  const [code, setCode] = useState(""), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null), [note, setNote] = useState<string | null>(null);
  const wait = useCountdown(justSent ? 60 : 0);
  // a new sign-up (no account until its code) or an account whose email is not proved yet
  const user = me.data?.user, pending = me.data?.pending, codeWait = user?.codeWait ?? pending?.codeWait, startWait = wait.start;
  useEffect(() => { if (codeWait) startWait(codeWait); }, [codeWait]); // eslint-disable-line react-hooks/exhaustive-deps -- how long the server still wants, on any way here
  if (me.isLoading) return <Spinner />;
  if (!user && !pending) return <p className="m-0 text-[13px]">{text("auth.signInToVerify")} <Link href="/login?next=%2Fverify" className="font-bold text-accent">{text("auth.signIn")}</Link></p>;
  if (done || (user && user.emailVerified !== false)) return <Done email={done ?? user!.email} />;
  const email = user?.email ?? pending!.email;

  const verify = async (c = code) => {
    if (c.length !== 6 || busy) return;
    setBusy(true); setError(null);
    try { const r = await api.verifyCode(c); setDone(r.email); void qc.invalidateQueries({ queryKey: ["me"] }); onVerified?.(); }
    catch (e) { setError(errorMessage(e)); setCode(""); }
    finally { setBusy(false); }
  };
  const resend = async () => {
    setError(null); setNote(null);
    try { const r = await api.resendVerify(); wait.start(r.wait ?? 60); if (r.sent === false) setError(text("auth.codeNotSent")); else setNote(text("auth.codeResent")); }
    catch (e) { const w = (e as { details?: { wait?: unknown } }).details?.wait; if (typeof w === "number") wait.start(w); else setError(errorMessage(e)); }
  };
  return (
    <CodeBody say={text} email={maskEmail(email)} code={code} setCode={(v) => { setCode(v); setError(null); }} verify={(c) => void verify(c)} resend={() => void resend()}
      wait={wait.left} busy={busy} error={error} note={note}
      other={() => void api.logout().then(() => qc.invalidateQueries()).then(() => (onOther ? onOther() : router.replace("/login")))} />
  );
}
