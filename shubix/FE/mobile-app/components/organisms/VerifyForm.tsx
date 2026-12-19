import { router, useLocalSearchParams } from "expo-router";
import { useSignOut, useVerifyFlow } from "@mobile/hooks";
import { CodeBody } from "@shubix/ui/pages";
import { AuthFrame } from "../templates/AuthFrame";

/** Verify the email with the 6-digit code from the sign-up email: the page is Shared/ui pages/authSteps.tsx CodeBody, the
 * website's; the sixth digit sends it. Here: its steps (@mobile/hooks useVerifyFlow). */
export function VerifyForm() {
  const { back } = useLocalSearchParams<{ back?: string }>(); // sent by Make Reel: the code entered, back to the studio
  const f = useVerifyFlow(() => back === "1" && router.canGoBack() ? router.back() : router.replace("/"));
  const { t: text } = f, signOut = useSignOut(() => router.replace("/login"));
  return (
    <AuthFrame title={text("auth.verifyTitle")}>
      <CodeBody say={text} email={f.email} code={f.code} setCode={f.setCode} verify={(c) => void f.verify(c)} resend={() => void f.resend()}
        wait={f.wait} busy={f.busy} error={f.error} note={f.note} other={() => void signOut()} />
    </AuthFrame>
  );
}
