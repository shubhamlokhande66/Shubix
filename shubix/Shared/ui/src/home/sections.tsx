import { Rich as RichDoc } from "../rich";
import type { ReactNode } from "react";
import { Box, Go, Grid, Txt, cx, fluid, pick, web } from "../tw";
import { useHome } from "./kit";
import { Badge, DIM, Eyebrow, Faq, GLASS, GOLD, H, PANEL, PINK, Reel, VIOLET, WRAP, n } from "./parts";

/** Home's sections, written once for the website and the Android app: the website's design (the 2026 mockup "Home ·
 * computer" and its phone view) is the master. Every word is a CMS text (Admin → CMS → Home); a section that opens a
 * page is left out when that page is off. The website draws them as HTML with its Tailwind and sx.css, the app with
 * NativeWind (Shared/ui/src/tw.tsx). */

/** a section of the app's own inside the page's width (drafts, saved Reels, templates, tips, reviews, ads) */
export const Band = ({ children, className }: { children: ReactNode; className?: string }) => <Box className={cx(WRAP, "py-4", className)}>{children}</Box>;

export function HomeHero() {
  const { text, art } = useHome();
  return (
    <Box as="section" className={cx(WRAP, "flex-row flex-wrap items-center gap-10 py-10 md:gap-14 md:py-[72px]")}>
      <Box className="grow shrink basis-[440px] gap-5 md:gap-6">
        <art.Rise className="self-start"><Badge live>{text("home.heroTag")}</Badge></art.Rise>
        <art.Rise step={1}>
          {/* the second line in the gradient: inside the heading on the website; under it in the app, where a
              gradient is drawn as a picture and cannot sit inside words */}
          <H as="h1" size={[38, 6.2, 72]} lh={0.98}>{text("home.hero1")}{web && <><br /><art.GradText style={{}}>{`${text("home.hero2")} ${text("home.hero3")}`}</art.GradText></>}</H>
          {!web && <art.GradText style={fluid(38, 6.2, 72, 0.98)}>{`${text("home.hero2")} ${text("home.hero3")}`}</art.GradText>}
        </art.Rise>
        <art.Rise step={2}><Txt className="max-w-[560px] text-[16px] leading-[25.6px] text-muted md:text-[19px] md:leading-[30.4px]">{text("home.heroText")}</Txt></art.Rise>
        <art.Rise step={3}>
          <Box className="flex-row flex-wrap gap-3">
            <art.Button large title={text("home.heroButton")} href="/create/music" />
            <art.Button large ghost title={text("home.howEyebrow")} href="#how" />
          </Box>
        </art.Rise>
        <art.Rise step={4}><Box className="flex-row flex-wrap gap-x-5 gap-y-2">{n(3).map((i) => <Txt key={i} as="span" className="text-[13px] text-muted">✓ {text(`home.step${i}`)}</Txt>)}</Box></art.Rise>
      </Box>
      <Box hidden className="mx-auto h-[440px] w-full max-w-[560px] grow shrink basis-[440px] md:h-[560px]">
        <art.Floaty className="absolute left-[25%] top-0 w-[48%] max-w-[270px]">
          <art.Ring><Box className="p-2.5"><Reel scene={3} cap={text("home.cmp1a")} dur="0:24" tag={<Badge>{text("home.f1Tag")}</Badge>} /></Box></art.Ring>
        </art.Floaty>
        <art.Floaty delay={2000} className="absolute left-0 top-[22%] w-[31%] max-w-[170px]"><Reel scene={2} cap="Goa" gold="vlog" dur="0:18" className="rotate-[-6deg]" /></art.Floaty>
        <art.Floaty delay={4000} className="absolute right-0 top-[13%] w-[33%] max-w-[180px]"><Reel scene={5} cap="3" gold="tips" dur="0:31" className="rotate-[5deg]" /></art.Floaty>
        <Box className={cx(GLASS, "absolute bottom-6 left-[4%] flex-row items-center gap-3.5 rounded-[18px] px-4 py-3.5")}>
          <art.Beats count={10} />
          <Box><Txt as="b" className="py-[1.5px] text-[14px] font-bold leading-[21px]">{text("home.heroBpm")}</Txt><Txt className={cx("text-[12px]", DIM)}>{text("home.heroCuts")}</Txt></Box>
        </Box>
        <Box className={cx(GLASS, "absolute bottom-[90px] right-1 hidden w-[220px] rounded-[18px] px-3.5 py-3 sm:flex")}>
          <Eyebrow small>{text("home.f2Tag")}</Eyebrow>
          <Txt className="mt-1 text-[13px]">{text("home.heroMatched")}</Txt>
          <Box className={cx(pick("sx-bar", "h-2 overflow-hidden rounded-full bg-surface-2"), "mt-2.5")}>
            {web ? <Box as="i" style={{ width: "92%" }} /> : <Box className="h-full overflow-hidden rounded-full" style={{ width: "92%" }}><art.Fill colors={[VIOLET, PINK, GOLD]} angle={90} /></Box>}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

const MARQUEE: [number, string, string, string, boolean][] = [[1, "Shaadi", "highlights", "0:29", true], [4, "Gym", "PR", "0:15", false], [6, "Café", "opening", "0:22", true], [2, "Trek to", "Kedarkantha", "0:40", false], [5, "Recipe in", "60 s", "0:58", true], [3, "Garba", "night", "0:19", false]];
export function ReelMarquee() {
  const { art } = useHome();
  return (
    <Box as="section" hidden className="pb-10 pt-2">
      <art.Marquee width={150 + 14}>
        {[...MARQUEE, ...MARQUEE].map(([s, c, g, d, p], i) => <Reel key={i} scene={s} cap={c} gold={g} dur={d} person={p} capSize={13} className="w-[150px] md:w-[170px]" />)}
      </art.Marquee>
    </Box>
  );
}

// sx.css .g-*: each way's colours
const WAY: Record<string, [string, string, string]> = {
  music: ["g-music", "#7a4dff", "#c13bff"], copy: ["g-copy", "#ff4f9a", "#ff7a59"], talk: ["g-talk", "#1e8bff", "#2fd6f0"], photo: ["g-photo", "#ff8a1f", "#ffc23d"],
  story: ["g-story", "#13b98a", "#7be36a"], template: ["g-tpl", "#b23cff", "#ff4f9a"], recreate: ["g-reels", "#3a3550", "#6b5f8f"], brand: ["g-music", "#7a4dff", "#c13bff"], neutral: ["g-reels", "#3a3550", "#6b5f8f"],
};
/** the ways to make a Reel (the administrator's cards, Admin → CMS → Home → Create Your Reel), one colour each */
export function WaysSection() {
  const { text, list, on, lock, art } = useHome();
  const cards = list("home.cards").filter((c) => c.title && c.link && (!c.link.startsWith("/") || on(c.link)));
  if (!cards.length) return null;
  return (
    <Box as="section" className={cx(WRAP, "gap-4 py-6")}>
      <H size={[24, 3, 32]}>{text("home.createTitle")}</H>
      <Grid cols={{ base: 2, sm: 3, lg: 6 }} gap={12}>
        {cards.map((c) => {
          const [cls, a, b] = WAY[c.tone || "brand"] ?? WAY.music, tag = lock?.(c.link!);
          return (
            <Go key={c.id} href={c.link} label={c.title} className={cx(pick(`sx-way ${cls}`, ""), "min-h-[150px] flex-1 justify-end gap-1 overflow-hidden rounded-[18px] px-[18px] pb-[18px] pt-[76px]")}>
              {!web && <art.Fill colors={[a, b]} angle={140} />}
              {!web && <Box className="absolute -right-[50px] -top-[50px] h-[160px] w-[160px] rounded-full bg-white/[0.18]" />}
              <Box className={cx(pick("ico", ""), "absolute left-[18px] top-[18px] h-11 w-11 items-center justify-center rounded-[14px] bg-white/20")}><art.Icon name={c.icon || "sparkle"} size={22} color="#fff" /></Box>
              <Txt as="b" className="font-display text-[19px] font-bold tracking-[-0.2px] text-white">{c.title}</Txt>
              {c.text ? <Txt as="span" className="text-[13px] text-white/90">{c.text}</Txt> : null}
              {tag ? <Box className="absolute right-3 top-3 rounded-[8px] bg-black/40 px-2 py-0.5"><Txt as="span" className="text-[11px] font-bold text-white">{tag}</Txt></Box> : null}
            </Go>
          );
        })}
      </Grid>
    </Box>
  );
}

export function ProblemSection() {
  const { text } = useHome();
  return (
    <Box as="section" className="mx-auto w-full max-w-[1080px] items-center gap-4 px-4 py-12 md:px-8 md:py-[50px]">
      <Eyebrow className="text-center">{text("home.probEyebrow")}</Eyebrow>
      <H size={[26, 3.6, 44]} className="max-w-[900px] text-center">{text("home.probTitle")}</H>
      <Txt className="max-w-[820px] text-center text-[16px] leading-[27.2px] text-muted md:text-[17px] md:leading-[28.9px]">{text("home.probText")}</Txt>
      <Grid cols={{ base: 1, sm: 3 }} gap={16} className="mt-2.5 w-full">
        {n(3).map((i) => (
          <Box key={i} className={cx(PANEL, "p-[22px]")}>
            <Txt as="b" className="font-display text-[30px] font-extrabold text-accent md:text-[34px]">{text(`home.prob${i}Big`)}</Txt>
            <Txt className="mt-1.5 text-[14px] leading-[23.1px] text-muted">{text(`home.prob${i}Text`)}</Txt>
          </Box>
        ))}
      </Grid>
    </Box>
  );
}

const ROW = [{ href: "/create/music", color: "#a48fff", bg: "rgba(139,108,255,0.18)" }, { href: "/create/copy", color: "#ff6fa8", bg: "rgba(255,79,154,0.16)" }, { href: "/create/vlog", color: "#22b3cc", bg: "rgba(47,214,240,0.14)" }];
const SMALL = [{ i: 4, href: "/create/photo", color: "#e58a2e", bg: "rgba(255,154,61,0.16)" }, { i: 5, href: "/create/story", color: "#1fb489", bg: "rgba(46,230,176,0.14)" }, { i: 6, href: "/templates", color: "#b06ae8", bg: "rgba(178,60,255,0.16)" }];

function RowArt({ i }: { i: number }) {
  const { text, art } = useHome();
  if (i === 1) return (
    <Box className={cx(PANEL, "items-center gap-4 rounded-[28px] p-[22px]")}>
      <Box className="w-full flex-row justify-center gap-3.5">
        <Reel scene={1} cap="On" gold="beat" className="w-[42%] max-w-[160px]" />
        <Reel scene={3} cap="The" gold="drop" className="mt-[30px] w-[42%] max-w-[160px]" />
      </Box>
      <art.Beats count={16} height={40} />
    </Box>
  );
  if (i === 2) return (
    <Box className={cx(PANEL, "flex-row items-center justify-center gap-3.5 rounded-[28px] p-[22px]")}>
      <Reel scene={3} className="w-[40%] max-w-[150px]" tag={<Badge color="#f6f3ec" bg="rgba(0,0,0,0.6)">{text("home.cmpHead2")}</Badge>} />
      <Txt as="b" className="font-display text-[30px] font-extrabold text-accent">→</Txt>
      <Reel scene={5} className="w-[40%] max-w-[150px]" tag={<Badge>Shubix</Badge>} />
    </Box>
  );
  return (
    <Box className={cx(PANEL, "items-center rounded-[28px] p-[22px]")}>
      <Box className="w-[60%] max-w-[230px]">
        <Reel scene={6} person="big" />
        <Box className="absolute inset-x-0 top-[22%] flex-row items-center justify-center gap-1">
          <Txt as="span" className="font-display text-[22px] font-black uppercase leading-[22px] text-white">3</Txt>
          <Txt as="span" className="overflow-hidden rounded-[8px] bg-[#ebc66e] px-2 font-display text-[22px] font-black uppercase leading-[22px] text-[#1a1405]">tips</Txt>
        </Box>
        <Box className="absolute inset-x-[10%] bottom-[16%] items-center">
          <Txt as="span" className="overflow-hidden rounded-[8px] bg-[rgba(17,17,17,0.85)] px-2.5 py-1 text-center text-[14px] font-extrabold text-white">subah <Txt as="span" className={cx("text-[14px] font-extrabold text-white underline", pick("decoration-[#ebc66e] decoration-[3px]", ""))}>jaldi</Txt> utho</Txt>
        </Box>
      </Box>
    </Box>
  );
}

export function FeaturesSection() {
  const { text, on, art } = useHome();
  const rows = n(3).filter((i) => on(ROW[i - 1].href)), small = SMALL.filter((c) => on(c.href));
  return (
    <>
      <Box as="section" id="features" className={cx(WRAP, "gap-3.5 pb-5 pt-14 md:pt-[60px]")}>
        <Eyebrow>{text("home.featEyebrow")}</Eyebrow>
        <H size={[28, 4, 48]}>{text("home.featTitle")}</H>
        <Txt className="max-w-[760px] text-[16px] leading-[24px] text-muted md:text-[17px] md:leading-[25.5px]">{text("home.featSub")}</Txt>
      </Box>
      {rows.map((i, k) => (
        <Box key={i} as="section" label={text(`home.f${i}Tag`)} className={cx(WRAP, "gap-8 py-[30px] md:items-center md:gap-12", k % 2 ? "md:flex-row-reverse" : "md:flex-row")}>
          <Box className="items-start gap-3.5 md:flex-1">
            <Badge color={ROW[i - 1].color} bg={ROW[i - 1].bg}>{`0${i} · ${text(`home.f${i}Tag`)}`}</Badge>
            <H as="h3" size={[24, 2.8, 36]}>{text(`home.f${i}Title`)}</H>
            <Txt className="text-[16px] leading-[27.2px] text-muted">{text(`home.f${i}Text`)}</Txt>
            <Box as="ul" className="gap-2">{n(4).map((p) => <Txt key={p} as="li" className="text-[15px]">✓ {text(`home.f${i}P${p}`)}</Txt>)}</Box>
            <art.Button title={text(`home.f${i}Button`)} href={ROW[i - 1].href} />
          </Box>
          <Box className="md:flex-1"><RowArt i={i} /></Box>
        </Box>
      ))}
      {small.length > 0 && (
        <Box as="section" label={text("home.featEyebrow")} className={cx(WRAP, "pb-[50px] pt-[30px]")}>
          <Grid cols={{ base: 1, md: 3 }} gap={16}>
            {small.map(({ i, href, color, bg }) => (
              <Go key={i} href={href} className={cx(PANEL, "gap-2.5 p-[22px]", pick("transition-transform duration-200 hover:-translate-y-1", ""))}>
                <Badge color={color} bg={bg}>{`0${i} · ${text(`home.f${i}Tag`)}`}</Badge>
                <Txt as="b" className="font-display text-[22px] font-extrabold">{text(`home.f${i}Title`)}</Txt>
                <Txt className="text-[14px] leading-[23.1px] text-muted">{text(`home.f${i}Text`)}</Txt>
              </Go>
            ))}
          </Grid>
        </Box>
      )}
    </>
  );
}

export function StudioSection() {
  const { text, art } = useHome();
  return (
    <Box as="section" className={cx(WRAP, "flex-row flex-wrap items-center gap-10 py-10")}>
      <Box className="grow shrink basis-[440px] gap-3.5">
        <Eyebrow>{text("home.studioEyebrow")}</Eyebrow>
        <H size={[26, 3.4, 42]}>{text("home.studioTitle")}</H>
        <Txt className="text-[16px] leading-[27.2px] text-muted">{text("home.studioText")}</Txt>
        <Grid cols={{ base: 1, sm: 2 }} gap={10}>{n(8).map((t) => <Txt key={t} as="span" className="text-[14px]">✓ {text(`home.studioT${t}`)}</Txt>)}</Grid>
      </Box>
      <Box hidden className={cx(PANEL, "grow shrink basis-[480px] gap-3 rounded-[26px] p-4")}>
        <Box className="flex-row gap-3">
          <Reel scene={2} cap="Best" gold="sunset" capSize={14} className="w-[130px] md:w-[150px]" />
          <Box className="flex-1 gap-2">
            <Box className="self-end rounded-[14px] rounded-br-[4px] bg-[rgba(235,198,110,0.16)] px-3 py-2"><Txt className="text-[13px] text-accent">{text("home.studioAsk")}</Txt></Box>
            <Box className="rounded-[14px] rounded-bl-[4px] bg-surface-2 px-3 py-2"><Txt as="span" className={cx(pick("sx-typing", ""), "text-[13px]")}>{text("home.studioReply")}</Txt></Box>
          </Box>
        </Box>
        <Box className="gap-1.5">
          {web && <Box className="sx-playhead" />}
          <Box className="h-10 flex-row gap-[3px]">
            {([[1, 3], [2, 2], [3, 4], [4, 2], [5, 3]] as const).map(([s, w]) => <Box key={s} className="overflow-hidden rounded-[8px]" style={{ flex: w }}><art.Scene n={s} person={false} /></Box>)}
          </Box>
          {web ? <Box className="sx-wave" /> : (
            <Box className="h-[30px] flex-row items-center gap-[2px] overflow-hidden rounded-[8px]">
              {n(48).map((k) => <Box key={k} className="flex-1 rounded-[1px]" style={{ height: 4 + ((k * 37) % 17), backgroundColor: k % 7 === 0 ? PINK : GOLD, opacity: 0.8 }} />)}
            </Box>
          )}
        </Box>
      </Box>
    </Box>
  );
}

export function WhySection() {
  const { text } = useHome();
  const cell = "flex-1 px-3 py-3 text-[14px]";   // (the app's rows; the website has a table)
  return (
    <Box as="section" id="why" className={cx(WRAP, "gap-6 py-14 md:py-[60px]")}>
      <Box className="items-center gap-3"><Eyebrow className="text-center">{text("home.whyEyebrow")}</Eyebrow><H size={[28, 4, 48]} className="text-center">{text("home.whyTitle")}</H></Box>
      <Grid cols={{ base: 1, sm: 2, lg: 3 }} gap={16}>
        {n(6).map((i) => (
          <Box key={i} className={cx(PANEL, "gap-2 p-[22px]", pick("transition-transform duration-200 hover:-translate-y-1", ""))}>
            {/* (grow: a card shorter than its row's tallest shares the room between its title and words, as the website's grid) */}
            <Txt as="b" className="grow text-[17px] font-bold">{text(`home.why${i}Title`)}</Txt>
            <Txt className="grow text-[14px] leading-[23.1px] text-muted">{text(`home.why${i}Text`)}</Txt>
          </Box>
        ))}
      </Grid>
      {web ? (
        // the website: a real table (its columns as wide as their words; read as a table by search engines), sliding sideways on a phone
        <div className="sx-panel overflow-x-auto rounded-[22px] p-0">
          <table className="w-full min-w-[540px] border-collapse text-left text-[14px]">
            <thead><tr className="border-b border-[var(--line1)] font-extrabold"><th className="px-5 py-3.5">{text("home.cmpHead1")}</th><th className="sx-dim px-5 py-3.5">{text("home.cmpHead2")}</th><th className="sx-gold px-5 py-3.5">{text("home.cmpHead3")}</th></tr></thead>
            <tbody>{n(5).map((r) => (
              <tr key={r} className="border-b border-[var(--line1)] last:border-0"><th scope="row" className="px-5 py-3 font-semibold">{text(`home.cmp${r}a`)}</th><td className="sx-muted px-5 py-3">{text(`home.cmp${r}b`)}</td><td className={cx("px-5 py-3", r === 5 && "sx-gold font-extrabold")}>{text(`home.cmp${r}c`)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <Box className={cx(PANEL, "overflow-hidden rounded-[22px]")}>
          <Box className="flex-row border-b border-foreground/[0.09]">
            <Txt as="b" className={cx(cell, "py-3.5 font-bold")}>{text("home.cmpHead1")}</Txt>
            <Txt as="b" className={cx(cell, "py-3.5 font-bold", DIM)}>{text("home.cmpHead2")}</Txt>
            <Txt as="b" className={cx(cell, "py-3.5 font-bold text-accent")}>{text("home.cmpHead3")}</Txt>
          </Box>
          {n(5).map((r) => (
            <Box key={r} className={cx("flex-row", r < 5 && "border-b border-foreground/[0.09]")}>
              <Txt className={cx(cell, "font-semibold")}>{text(`home.cmp${r}a`)}</Txt>
              <Txt className={cx(cell, "text-muted")}>{text(`home.cmp${r}b`)}</Txt>
              <Txt className={cx(cell, r === 5 && "font-extrabold text-accent")}>{text(`home.cmp${r}c`)}</Txt>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}

export function HowSection() {
  const { text, anchor } = useHome();
  return (
    // the words first on a phone, the Reels on the left from md (the website's order-1 / order-2)
    <Box as="section" id="how" onLayout={anchor ? (l) => anchor("how", l.y) : undefined} className={cx(WRAP, "gap-10 py-10 md:flex-row-reverse md:items-center md:gap-12")}>
      <Box className="gap-4 md:flex-1">
        <Eyebrow>{text("home.howEyebrow")}</Eyebrow>
        <H size={[26, 3.4, 42]}>{text("home.howTitle")}</H>
        <Box className="gap-3">{n(3).map((i) => (
          <Box key={i} className={cx(PANEL, "flex-row items-center gap-4 px-[18px] py-4")}>
            <Txt as="b" className="font-display text-[28px] font-extrabold text-accent">{String(i)}</Txt>
            <Box className="flex-1"><Txt as="b" className="font-bold">{text(`home.how${i}Title`)}</Txt><Txt className="text-[14px] text-muted">{text(`home.how${i}Text`)}</Txt></Box>
          </Box>
        ))}</Box>
      </Box>
      {/* (the panel inside a box of its own: a flex-1 box with padding takes its padding more than its half) */}
      <Box className="md:flex-1">
        <Box className={cx(PANEL, "gap-3.5 overflow-hidden rounded-[26px] p-[22px]")}>
          <Eyebrow>{`${text("home.howBefore")} → ${text("home.howAfter")}`}</Eyebrow>
          <Box className="flex-row gap-3.5">
            <Reel scene={2} dim className="flex-1" tag={<Badge color="#aba6bc" bg="rgba(0,0,0,0.6)">{text("home.howBefore")}</Badge>} />
            <Reel scene={2} cap="Best" gold="sunset" dur="0:21" className="flex-1" tag={<Badge>{text("home.howAfter")}</Badge>} />
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

export function WhoSection() {
  const { text } = useHome();
  return (
    <Box as="section" className={cx(WRAP, "gap-5 py-12")}>
      <Box className="gap-2"><Eyebrow>{text("home.whoEyebrow")}</Eyebrow><H size={[26, 3.4, 42]}>{text("home.whoTitle")}</H></Box>
      <Grid cols={{ base: 1, sm: 2, lg: 4 }} gap={14}>
        {n(4).map((i) => <Box key={i} className={cx(PANEL, "gap-2 p-5")}><Txt as="b" className="text-[16px] font-bold">{text(`home.who${i}Title`)}</Txt><Txt className="text-[13px] leading-[20.8px] text-muted">{text(`home.who${i}Text`)}</Txt></Box>)}
      </Grid>
    </Box>
  );
}

/** the rest of the app, so nobody misses it: Invite & earn, My Reels, Brands, Voices, Trends, Guides */
export function MoreSection() {
  const { text, on, art } = useHome();
  const cards = ([
    ["/rewards", "gift", text("nav.rewardsLink"), text("home.more1Text")], ["/reels", "reels", text("nav.reels"), text("home.more2Text")],
    ["/brands", "star", text("nav.brands"), text("home.more3Text")], ["/voices", "mic", text("nav.voices"), text("home.more4Text")],
    ["/trends", "trend", text("home.more5Title"), text("home.more5Text")], ["/guides", "book", text("legal.guides"), text("home.more6Text")],
  ] as [string, string, string, string][]).filter(([href]) => on(href));
  if (!cards.length) return null;
  return (
    <Box as="section" className={cx(WRAP, "gap-5 py-10")}>
      <Box className="gap-2"><Eyebrow>{text("home.moreEyebrow")}</Eyebrow><H size={[26, 3.4, 42]}>{text("home.moreTitle")}</H></Box>
      <Grid cols={{ base: 1, sm: 2, lg: 3 }} gap={14}>
        {cards.map(([href, icon, title, line]) => (
          <Go key={href} href={href} label={title} className={cx(PANEL, "flex-row items-start gap-3.5 p-[18px]", pick("group transition-transform duration-200 hover:-translate-y-1", ""))}>
            <Box className="h-11 w-11 items-center justify-center rounded-[14px] bg-accent/[0.14]"><art.Icon name={icon} size={21} color="accent" /></Box>
            <Box className="flex-1 gap-1"><Txt as="b" className="text-[15px] font-bold group-hover:text-accent">{`${title} →`}</Txt><Txt as="span" className="text-[13px] leading-[20.8px] text-muted">{line}</Txt></Box>
          </Go>
        ))}
      </Grid>
    </Box>
  );
}

export function FaqSection() {
  const { text } = useHome();
  return (
    <Box as="section" id="faq" className="mx-auto w-full max-w-[1080px] gap-3.5 px-4 py-12 md:px-8 md:py-[50px]">
      <Eyebrow>{text("home.faqEyebrow")}</Eyebrow>
      <H size={[26, 3.4, 40]}>{text("home.faqTitle")}</H>
      {n(6).map((i) => <Faq key={i} q={text(`home.faq${i}Q`)} a={text(`home.faq${i}A`)} open={i === 1} />)}
    </Box>
  );
}

export function FinalCta() {
  const { text, art } = useHome();
  return (
    <Box as="section" className={cx(WRAP, "pb-[72px] pt-[30px]")}>
      <art.Ring>
        <Box className="items-center gap-[18px] overflow-hidden px-6 py-12 md:px-10 md:py-14">
          <art.Beats count={14} height={40} />
          <H size={[28, 4.2, 52]} className="max-w-[760px] text-center">{text("home.ctaTitle")}</H>
          <Txt className="text-center text-[16px] leading-[24px] text-muted md:text-[17px] md:leading-[25.5px]">{text("home.ctaText")}</Txt>
          <art.Button large title={text("home.ctaButton")} href="/create/music" />
        </Box>
      </art.Ring>
    </Box>
  );
}

/** About Shubix (Admin → CMS → Home), its **bold** words bold where the platform reads them (the website's RichText:
 * its paragraphs and headings in normal flow) */
export function AboutSection() {
  const { text, Rich } = useHome(), about = text("home.aboutBody");
  if (web) return (
    <Band className="pb-8">
      <section aria-label="About Shubix" className="max-w-3xl text-[14px] leading-relaxed text-muted">{about && Rich ? <Rich text={about} /> : null}<p className="mb-0 mt-3">{text("home.softwareNote")}</p></section>
    </Band>
  );
  return (
    <Band className="pb-8">
      <Box as="section" label="About Shubix" className="max-w-[768px] gap-3">
        {/* its headings, lists and bold as the website's RichText (Shared/ui rich.tsx) */}
        {about ? <RichDoc text={about} /> : null}
        <Txt className="text-[14px] leading-[23px] text-muted">{text("home.softwareNote")}</Txt>
      </Box>
    </Band>
  );
}

export function HomeFooter() {
  const { text, on, art } = useHome();
  const keep = ([href]: [string, string]) => on(href);
  const cols: [string, [string, string][]][] = [
    [text("home.footMake"), ([["/create/music", text("nav.music")], ["/create/copy", text("nav.copy")], ["/create/vlog", text("nav.vlog")], ["/create/photo", text("nav.photo")], ["/create/story", text("nav.story")]] as [string, string][]).filter(keep)],
    [text("home.footLearn"), ([["/guides", text("legal.guides")], ["/blog", "Blog"], ["/trends", text("home.more5Title")], ["/templates", text("nav.templates")]] as [string, string][]).filter(keep)],
    [text("home.footCompany"), [["/about", text("legal.about")], ["/pricing", text("legal.pricing")], ["/contact", text("legal.contact")], ["/privacy", text("legal.privacy")], ["/terms", text("legal.terms")], ["/refunds", text("legal.refunds")]]],
  ];
  return (
    <Box as="footer" className="border-t border-foreground/[0.09]">
      <Box className="mx-auto w-full max-w-[1280px] flex-row flex-wrap gap-y-6 px-4 py-10 md:flex-nowrap md:gap-6 md:px-8">
        <Box className="w-full items-start gap-2.5 md:w-auto md:flex-1"><art.Logo height={34} /><Txt className={cx("text-[13px] leading-[20.8px]", DIM)}>{text("home.footLine")}</Txt></Box>
        {cols.map(([title, links]) => (
          <Box key={title} as="nav" label={title} className="w-1/2 gap-2 pr-3 md:w-auto md:flex-1">
            <Txt as="b" className="text-[14px] font-bold">{title}</Txt>
            {links.map(([href, label]) => <Go key={href} href={href}><Txt as="span" className={cx("text-[14px] text-muted", pick("transition-colors hover:text-accent", ""))}>{label}</Txt></Go>)}
          </Box>
        ))}
      </Box>
    </Box>
  );
}
