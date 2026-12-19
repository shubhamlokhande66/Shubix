import { useState } from "react";
import { router } from "expo-router";
import { useForgotFlow } from "@mobile/hooks";
import { emailOk, passwordOk } from "@mobile/validations";
import { ForgotBody } from "@shubix/ui/pages";
import { AuthFrame } from "../templates/AuthFrame";

/** Forgot password: the page is Shared/ui pages/authSteps.tsx ForgotBody, the website's. Here: its steps
 * (@mobile/hooks useForgotFlow); signed in at the end. */
export function ForgotForm() {
  const f = useForgotFlow(() => router.replace("/"));
  const { t: text } = f, [touched, setTouched] = useState(false), [again, setAgain] = useState("");
  return (
    <AuthFrame title={text(f.step === "email" ? "auth.forgotTitle" : "auth.resetTitle")}>
      <ForgotBody say={text} touched={touched} touch={() => setTouched(true)} f={{
        step: f.step, email: f.email, setEmail: f.setEmail, shownEmail: f.email.trim(), code: f.code, setCode: f.setCode,
        password: f.password, setPassword: f.setPassword, again, setAgain, busy: f.busy, error: f.error, wait: f.wait, emailOk, passwordOk,
        send: () => void f.send(), reset: (c) => void f.reset(c), otherEmail: () => { f.setStep("email"); f.setCode(""); },
      }} />
    </AuthFrame>
  );
}
