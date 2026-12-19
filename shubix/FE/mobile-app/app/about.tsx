import { LegalPage } from "../components/organisms/LegalPage";

/** About, the website's (Admin → CMS → Legal pages). */
export default function AboutScreen() {
  return <LegalPage page="/about" title="legal.aboutTitle" body="legal.aboutBody" />;
}
