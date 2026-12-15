import { LegalPage } from "../components/organisms/LegalPage";

/** Privacy, the website's (Admin → CMS → Legal pages). */
export default function PrivacyScreen() {
  return <LegalPage page="/privacy" title="legal.privacyTitle" body="legal.privacyBody" />;
}
