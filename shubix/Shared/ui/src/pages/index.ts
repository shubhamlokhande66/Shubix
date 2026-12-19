/** Pages written once for the website and the Android app (each gives its atoms through ScreenKitProvider). */
export { CARD, SxChip, Slide } from "./look";
export { ContactPage, type ContactProps, type ContactSite, type ContactWay } from "./contact";
export { TemplatesPage, type TemplateLike, type TemplatesArt, type TemplatesProps } from "./templates";
export { VoicesPage, type VoiceData, type VoiceProfileLike, type VoicesProps } from "./voices";
export { BrandsPage, BRAND_EMPTY, type BrandColors, type BrandData, type BrandLike, type BrandsProps } from "./brands";
export { RewardsPage, type RewardsData, type RewardsProps } from "./rewards";
export { AccountPage, type AccountCredits, type AccountProps, type AccountUser } from "./account";
export { ExplorePage, type ExploreData, type ExploreProps } from "./explore";
export { ReelsPage, type ReelsProps, type ReelsTab, type DraftItem, type SavedItem, type ReelStatus } from "./reels";
export { AuthCard, type AuthFormState } from "./auth";
export { AuthShell, ForgotBody, CodeBody, VerifiedBody, AuthNote, type ForgotState } from "./authSteps";
export { LegalView } from "./legal";
export { GuidesList, GuideView, type GuideLike } from "./guides";
export { TrendsOverview, type TrendsProps } from "./trends";
