import type { ReactNode } from "react";
import { Box, Go, Grid, Row, Txt, cx, pick } from "../tw";
import { useHome } from "./kit";

/** Home's rows of the person's own things and the admin's lists, written once for the website and the app: the drafts
 * (Continue editing), the Reels saved in My Reels, the templates, the tips and what creators say. The data is each
 * platform's (its own reads); a draft's card and a template's poster are each platform's too (the website plays the
 * draft's video and has its ⋯ menu; the poster is painted), given here as finished cards. The rest is one look. */

/** a Reel saved in My Reels (cloud) */
export interface HomeSaved { id: string; name: string; thumb?: string | null; duration: string }
/** a review an administrator approved (Admin → Reviews) */
export interface HomeReview { id: string; rating: number; comment: string; name: string }
/** a finished card of the platform's own (a draft, a template) */
export interface HomeCard { id: string; card: ReactNode }

/** a section's title with its "See all ›" (the website's SectionHeader) */
export function SectionHead({ id, title, href }: { id?: string; title: string; href?: string }) {
  const { text, art } = useHome();
  return (
    <Box className="flex-row items-center justify-between gap-3">
      <Txt as="h2" id={id} className="font-display text-[17px] font-semibold leading-[25.5px] tracking-[-0.17px] md:text-[19px] md:leading-[28.5px] md:tracking-[-0.19px]">{title}</Txt>
      {href ? (
        <Go href={href} className="group flex-row items-center gap-0.5">
          <Txt as="span" className="text-[13px] font-semibold leading-[19.5px] text-muted group-hover:text-foreground">{text("home.seeAll")}</Txt>
          <art.Icon name="chevron" size={16} color="muted" />
        </Go>
      ) : null}
    </Box>
  );
}

const Section = ({ label, children }: { label: string; children: ReactNode }) => <Box as="section" label={label} className="gap-3">{children}</Box>;

/** the drafts on this device, newest first (shown only when there is one) */
export function ContinueSection({ drafts }: { drafts: HomeCard[] }) {
  const { text } = useHome();
  return (
    <Section label={text("home.continueTitle")}>
      <SectionHead id="cont-h" title={text("home.continueTitle")} href="/reels" />
      {/* a computer: 4 in a row (5 from a wide screen), a phone slides through 10 */}
      <Row label="Your drafts" size={[44, 0, 200]} grid="md:grid md:grid-cols-4 md:overflow-visible lg:grid-cols-5"
        item={(i) => cx("w-[44vw] max-w-[200px] md:w-auto md:max-w-none", i >= 5 ? "md:hidden" : i === 4 ? "md:hidden lg:flex" : "")}>
        {drafts.slice(0, 10).map((d) => <Box key={d.id}>{d.card}</Box>)}
      </Row>
    </Section>
  );
}

/** the Reels saved in My Reels (cloud), shown only when there is one */
export function SavedSection({ reels }: { reels: HomeSaved[] }) {
  const { text, art } = useHome();
  return (
    <Section label={text("home.savedTitle")}>
      <SectionHead id="saved-h" title={text("home.savedTitle")} href="/reels?tab=saved" />
      <Row label="Saved Reels" size={[31, 108, 150]} grid="md:grid md:grid-cols-6 md:overflow-visible" item="w-[31vw] min-w-[108px] max-w-[150px] md:w-auto md:max-w-none">
        {reels.slice(0, 6).map((r) => (
          <Go key={r.id} href="/reels?tab=saved" label={r.name} className="group gap-1.5">
            <Box className="aspect-[9/16] w-full overflow-hidden rounded-2xl bg-surface-2">
              {r.thumb ? <art.Img src={r.thumb} /> : null}
              <Box className="absolute bottom-1.5 left-1.5 rounded-md bg-[rgba(10,9,8,0.72)] px-1.5 py-0.5"><Txt as="span" className="text-[10px] font-bold leading-[15px] text-white">{r.duration}</Txt></Box>
            </Box>
            <Txt as="b" lines={1} className="text-[13px] font-bold leading-[19.5px] group-hover:text-accent">{r.name}</Txt>
          </Go>
        ))}
      </Row>
    </Section>
  );
}

/** the templates (Fast Studio), six */
export function TemplatesSection({ templates }: { templates: HomeCard[] }) {
  const { text } = useHome();
  return (
    <Section label={text("home.templatesTitle")}>
      <SectionHead id="tpl-h" title={text("home.templatesTitle")} href="/templates" />
      <Row label="Popular templates" size={[31, 108, 150]} grid="md:grid md:grid-cols-6 md:overflow-visible" item="w-[31vw] min-w-[108px] max-w-[150px] md:w-auto md:max-w-none">
        {templates.slice(0, 6).map((t) => <Box key={t.id}>{t.card}</Box>)}
      </Row>
    </Section>
  );
}

/** the administrator's tips (Admin → CMS → Home → Tips for Better Reels): two a row on a phone, four from a tablet */
// a tip fills its row (the taller tip sets it): h-full on the website's grid; in the app, whose Grid wraps each card in a
// box, h-full read 100% of the page and each tip ran a whole screen tall (2026-12-18), flex-1 fills the box instead
const TIP_FILL = pick("h-full", "flex-1");
export function TipsSection() {
  const { text, list, art } = useHome(), tips = list("home.tips").filter((t) => t.title);
  return (
    <Section label={text("home.tipsTitle")}>
      <SectionHead id="tips-h" title={text("home.tipsTitle")} />
      <Grid cols={{ base: 2, sm: 4 }} gap={10} className="sm:gap-3!">
        {tips.map((tip, i) => (
          <Box key={tip.id} className={cx(TIP_FILL, "gap-1.5 rounded-2xl border border-border bg-surface p-3 sm:gap-2 sm:p-3.5")}>
            <art.Icon name={tip.icon || "bulb"} size={26} color={tip.color || "#d8bd7b"} />
            <Txt as="b" className="text-[13px] font-extrabold leading-[17.875px] sm:text-[14px] sm:leading-[19.25px]">{i + 1}. {tip.title}</Txt>
            <Txt as="span" className="text-[12px] leading-[16.5px] text-muted">{tip.text}</Txt>
          </Box>
        ))}
      </Grid>
    </Section>
  );
}

/** what creators say: the reviews an administrator approved; nothing until there is one */
export function ReviewsSection({ reviews }: { reviews: HomeReview[] }) {
  const { art } = useHome();
  if (!reviews.length) return null;
  return (
    <Section label="What creators say">
      <SectionHead id="reviews-h" title="What creators say" />
      <Row label="What creators say" bleed size={[78, 0, 320]} grid="md:grid md:grid-cols-3 md:overflow-visible" item="w-[78vw] max-w-[320px] md:w-auto md:max-w-none">
        {reviews.map((r) => (
          <Box key={r.id} as="article" className={cx(TIP_FILL, "gap-2 rounded-2xl border border-border bg-surface p-4")}>
            <art.Stars value={r.rating} />
            <Txt className="text-[14px] leading-[22.75px]">“{r.comment}”</Txt>
            <Txt as="span" className="mt-auto text-[12.5px] font-bold leading-[18px] text-muted">{r.name}</Txt>
          </Box>
        ))}
      </Row>
    </Section>
  );
}
