import { LegalPage } from "../components/organisms/LegalPage";

/** Terms, the website's (Admin → CMS → Legal pages). */
export default function TermsScreen() {
  return <LegalPage page="/terms" title="legal.termsTitle" body="legal.termsBody" />;
}
