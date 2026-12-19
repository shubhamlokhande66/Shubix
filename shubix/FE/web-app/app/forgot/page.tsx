"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { emailOk, maskEmail, passwordOk } from "@/lib/validate";
import { useCountdown } from "@/lib/useCountdown";
import { useText } from "@/hooks/useApi";
import { AuthFrame } from "@/components/molecules/AuthFrame";
import { ForgotBody, type ForgotState } from "@shubix/ui/pages";

/** Forgot the password: the email, then the 6-digit code from the email and a new password. Every other session ends;
 * this device is signed in. The page is Shared/ui pages/authSteps.tsx ForgotBody, the app's too; here: its steps. */
export default function ForgotPage() {
  const text = useText(), router = useRouter(), qc = useQueryClient();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState(""), [touched, setTouched] = useState(false);
  const [code, setCode] = useState(""), [password, setPassword] = useState(""), [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null), [note, setNote] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const wait = useCountdown();

  const send = async () => {
    setError(null); setNote(null);
    if (!emailOk(email)) return setError(text("auth.badEmail"));
    setBusy(true);
    try {
      const r = await api.forgotPassword(email.trim());
      wait.start(r.wait ?? 60);
      if (step === "code") setNote(text("auth.codeResent"));
      setStep("code");
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };
  const submit = async (code: string) => {
    if (busy) return;
    setError(null); setNote(null);
    if (code.length !== 6) return setError(text("auth.enterSixDigits"));
    if (!passwordOk(password)) return setError(text("auth.shortPassword"));
    if (password !== again) return setError(text("auth.mismatch"));
    setBusy(true);
    try {
      await api.resetWithCode(email.trim(), code, password);
      await qc.invalidateQueries();
      router.replace("/");
    } catch (err) { setError(errorMessage(err)); setCode(""); } finally { setBusy(false); }
  };

  const f: ForgotState = {
    step, email, setEmail, shownEmail: maskEmail(email.trim()), code, setCode: (v) => { setCode(v); setError(null); },
    password, setPassword, again, setAgain, busy, error, note, wait: wait.left, emailOk, passwordOk,
    send: () => void send(), reset: (c) => void submit(c),
    otherEmail: () => { setStep("email"); setCode(""); setError(null); setNote(null); },
  };
  return (
    <AuthFrame title={step === "email" ? text("auth.forgotTitle") : text("auth.resetTitle")}>
      <ForgotBody say={text} f={f} touched={touched} touch={() => setTouched(true)} />
    </AuthFrame>
  );
}
