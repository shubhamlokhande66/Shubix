"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { api, errorMessage } from "@/lib/api";
import { useText } from "@/hooks/useApi";
import { takeNext } from "@/lib/returnTo";
import { Button, Spinner } from "@/components/atoms";
import { VerifiedBody } from "@shubix/ui/pages";
import { AuthFrame } from "@/components/molecules/AuthFrame";
import { ErrorBanner } from "@/components/molecules";
import { CodeForm } from "@/components/organisms/CodeForm";

const Done = ({ email }: { email: string }) => <VerifiedBody say={useText()} email={email} onContinue={() => window.location.replace(takeNext())} />;

/** A "Verify my email" link emailed before the codes. */
function ByLink({ token }: { token: string }) {
  const qc = useQueryClient(), text = useText();
  const [state, setState] = useState<{ email?: string; error?: string }>({});
  const once = useRef(false); // the link works once: do not send it twice (React's dev double effect)
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    api.verifyEmail(token)
      .then((r) => { setState({ email: r.email }); void qc.invalidateQueries({ queryKey: ["me"] }); })
      .catch((e) => setState({ error: errorMessage(e) }));
  }, [token, qc]);
  if (state.error) return <><ErrorBanner message={state.error} /><Button href="/verify">{text("auth.enterCode")}</Button></>;
  if (!state.email) return <Spinner label={text("auth.verifying")} />;
  return <Done email={state.email} />;
}

function Verify() {
  const q = useSearchParams(), token = q.get("token") ?? "";
  return token ? <ByLink token={token} /> : <CodeForm justSent={q.get("sent") === "1"} done={Done} />;
}

/** Verify the email: the 6-digit code from the sign-up email (or a link emailed before the codes). */
export default function VerifyPage() {
  const text = useText();
  return (
    <AuthFrame title={text("auth.verifyTitle")}>
      <Suspense fallback={<Spinner size="sm" />}><Verify /></Suspense>
    </AuthFrame>
  );
}
