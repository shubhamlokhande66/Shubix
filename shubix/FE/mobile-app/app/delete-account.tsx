import { LegalPage } from "../components/organisms/LegalPage";

/** Delete your account, the website's (Admin → CMS → Legal pages). */
export default function DeleteAccountScreen() {
  return <LegalPage page="/delete-account" title="legal.deleteTitle" body="legal.deleteBody" />;
}
