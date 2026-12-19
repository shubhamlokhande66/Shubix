import { Box, Go, Txt, cx, pick } from "../tw";
import { Rich } from "../rich";
import { useScreenKit } from "../screenKit";
import { CARD } from "./look";

/** The Guides (the website's /guides and /guides/<slug>, the app's the same): the list of articles, and one article
 * with the others after it. The articles are Shared/core lib/guides.ts. */
export interface GuideLike { slug: string; title: string; description: string; minutes: number; body: string }

const EYEBROW = "text-[10px] font-extrabold uppercase tracking-[.2em] text-accent";
const TITLE = cx("m-0 font-display font-semibold tracking-[-0.03em] text-foreground", pick("leading-[1.08]", ""));
const CARD_LINK = cx(CARD, "gap-2 p-5", pick("flex h-full flex-col transition-[border-color,translate,box-shadow] duration-300 hover:-translate-y-1 hover:border-accent/60 hover:shadow-[0_18px_40px_-26px_var(--brand-glow)]", ""));

export function GuidesList({ guides }: { guides: GuideLike[] }) {
  return (
    <Box className={cx("w-full gap-6 pb-4", pick("mx-auto flex max-w-4xl flex-col", ""))}>
      <Box as="header" className={cx("gap-2", pick("flex flex-col", ""))}>
        <Txt as="span" className={EYEBROW}>Shubix · Guides</Txt>
        <Txt as="h1" className={cx(TITLE, pick("text-[clamp(28px,5vw,42px)]", "text-[30px] leading-[33px]"))}>Guides to better Reels</Txt>
        <Txt className="m-0 max-w-2xl text-[15px] leading-relaxed text-muted">Short, practical guides from the people who build Shubix: how to plan, shoot and edit vertical videos that people watch to the end.</Txt>
      </Box>
      <Box className={cx("gap-3", pick("grid sm:grid-cols-2", ""))}>
        {guides.map((g) => (
          <Go key={g.slug} href={`/guides/${g.slug}`} className={pick("rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60", "")}>
            <Box className={CARD_LINK}>
              <Txt as="h2" className="m-0 font-display text-[17px] font-semibold text-foreground">{g.title}</Txt>
              <Txt className="m-0 text-[14px] leading-relaxed text-muted">{g.description}</Txt>
              <Txt as="span" className={cx("text-[12px] text-muted", pick("mt-auto", "mt-1"))}>{`${g.minutes} min read`}</Txt>
            </Box>
          </Go>
        ))}
      </Box>
    </Box>
  );
}

export function GuideView({ guide: g, guides }: { guide: GuideLike; guides: GuideLike[] }) {
  const K = useScreenKit();
  return (
    <Box as="article" className={cx("w-full gap-5 pb-4", pick("mx-auto flex max-w-3xl flex-col", ""))}>
      <Box as="header" className={cx("gap-2", pick("flex flex-col", ""))}>
        <Go href="/guides" className={pick("w-fit hover:underline", "self-start")}><Txt as="span" className={EYEBROW}>Shubix · Guides</Txt></Go>
        <Txt as="h1" className={cx(TITLE, pick("text-[clamp(26px,5vw,38px)] leading-[1.1]", "text-[28px] leading-[31px]"))}>{g.title}</Txt>
        <Txt className="m-0 text-[15px] leading-relaxed text-muted">{`${g.description} · ${g.minutes} min read`}</Txt>
      </Box>
      <Rich text={g.body} className="text-[15px] leading-[25px] text-muted" />
      <Box className={cx(CARD, "gap-3 p-5", pick("flex flex-col", ""))}>
        <Txt as="b" className="text-[15px] font-bold text-foreground">Try it with your own clips</Txt>
        <Txt className="m-0 text-[14px] leading-relaxed text-muted">Add a song you have the right to use and a few clips: Shubix cuts them on the beat, and you can change every shot.</Txt>
        <Box className="self-start"><K.Button href="/create/music" title="Make a Beat Reel" /></Box>
      </Box>
      <Box as="nav" label="More guides" className={cx("gap-2", pick("flex flex-col", ""))}>
        <Txt as="b" className="text-[15px] font-bold text-foreground">More guides</Txt>
        {guides.filter((x) => x.slug !== g.slug).map((x) => (
          <Go key={x.slug} href={`/guides/${x.slug}`} className={pick("w-fit hover:underline", "self-start py-1")}><Txt as="span" className="text-[14px] text-accent">{x.title}</Txt></Go>
        ))}
      </Box>
    </Box>
  );
}
