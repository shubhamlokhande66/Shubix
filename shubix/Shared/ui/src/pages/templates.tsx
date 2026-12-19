import { useState, type ComponentType } from "react";
import { Box, Grid, Txt, cx, fluid, pick, web } from "../tw";
import { Badge, Eyebrow, Faq, H, PANEL, n } from "../home/parts";
import { useHome } from "../home/kit";
import { SxChip, Slide } from "./look";

/** Templates (the mockup "Templates · computer"): a title, search and groups, the hot one of the week, the library,
 * then how it works, tips and questions. Written ONCE for the website (app/templates/page.tsx) and the Android app
 * (app/templates.tsx), inside each one's Home kit (its ring, gradient words, gold button); the website's look is the
 * master. Each platform gives its template card and poster (`art`) and what Use this template does. Every text:
 * Admin → CMS → Templates. */
export interface TemplateLike { id: string; name: string; text?: string; group: string; kind?: string; isNew?: boolean }
export interface TemplatesArt<T> {
  Card: ComponentType<{ t: T }>;
  /** the hot one's big picture (9:16) */
  Poster: ComponentType<{ t: T }>;
  Search: ComponentType<{ value: string; onChange: (v: string) => void; label: string }>;
  Empty: ComponentType<{ title: string; hint: string; clear: string; onClear: () => void }>;
  Sparkle: ComponentType;
}
export interface TemplatesProps<T extends TemplateLike> {
  templates: T[];
  /** the groups in their order (Shared/core studio-templates groupsOf) */
  groups: string[];
  /** the look's name (studio-templates lookName) */
  lookOf: (t: T) => string;
  /** Use this template: a link (website) or a press (app) */
  hrefOf?: (t: T) => string;
  onUse?: (t: T) => void;
  /** the header's search (/templates?q=…) */
  q?: string;
  /** the app: the library and the rest drawn right after the top is on the screen */
  soon?: boolean;
  art: TemplatesArt<T>;
}

const COLS = { base: 2, sm: 3, md: 4 };

export function TemplatesPage<T extends TemplateLike>({ templates, groups, lookOf, hrefOf, onUse, q: q0 = "", soon = true, art }: TemplatesProps<T>) {
  const { text, art: home } = useHome();
  const [q, setQ] = useState(q0), [group, setGroup] = useState("all");
  const s = q.trim().toLowerCase();
  const found = (x: T) => !s || [x.name, x.text, lookOf(x), x.group, x.kind].join(" ").toLowerCase().includes(s);
  const inGroup = (x: T) => group === "all" || (group === "new" ? !!x.isNew : x.group === group);
  const shown = templates.filter((x) => found(x) && inGroup(x));
  const chips = [
    { id: "all", label: text("templates.all"), n: templates.length },
    ...(templates.some((x) => x.isNew) ? [{ id: "new", label: text("templates.newChip"), n: templates.filter((x) => x.isNew).length }] : []),
    ...groups.map((g) => ({ id: g, label: g, n: templates.filter((x) => x.group === g).length })),
  ];
  const byGroup = group === "all" && !s;   // the whole library: a section per group
  const hot = byGroup ? templates.find((x) => x.isNew) ?? templates[0] : undefined;
  const grid = (list: T[]) => <Grid cols={COLS} gap={12} className={pick("gap-y-5 xl:grid-cols-6", "")}>{list.map((x) => <art.Card key={x.id} t={x} />)}</Grid>;
  return (
    <Box className={pick("relative mx-auto w-full max-w-7xl gap-7 pb-4 md:gap-9", "gap-7 pb-4")}>
      <Box as="header" className={cx(pick("sx-rise", ""), "gap-4")}>
        <Eyebrow>{text("templates.eyebrow")}</Eyebrow>
        {/* the tagline in the gradient: inside the heading on the website; under it in the app (a gradient is a picture there) */}
        <H as="h1" size={[30, 4.4, 52]} lh={1.02} className="tracking-[-0.9px]">{text("templates.title")}{web && <> <home.GradText style={{}}>{text("templates.tagline")}</home.GradText></>}</H>
        {!web && <Box className="-mt-4"><home.GradText style={fluid(30, 4.4, 52, 1.02)}>{text("templates.tagline")}</home.GradText></Box>}
        <Txt className="max-w-[640px] text-[15px] leading-[24px] text-muted md:text-[16px]">{text("templates.sub")}</Txt>
        <Box className="md:max-w-md"><art.Search value={q} onChange={setQ} label={text("templates.search")} /></Box>
        <Slide label={text("nav.templates")}>
          {chips.map((c) => <SxChip key={c.id} on={group === c.id} onPress={() => setGroup(c.id)} label={c.label} count={c.n} icon={c.id === "new" ? <art.Sparkle /> : undefined} />)}
        </Slide>
      </Box>

      {hot && <Hot t={hot} lookOf={lookOf} hrefOf={hrefOf} onUse={onUse} Poster={art.Poster} />}

      {!soon ? null : !shown.length ? (
        <art.Empty title={text("templates.none", { q: q.trim() || chips.find((c) => c.id === group)?.label || "" })} hint={text("templates.noneHint")}
          clear={text("templates.clear")} onClear={() => { setQ(""); setGroup("all"); }} />
      ) : byGroup ? (
        groups.map((g) => {
          const list = templates.filter((x) => x.group === g);
          return (
            <Box key={g} as="section" label={g} className="gap-4">
              <Box className="flex-row items-end justify-between gap-3">
                <Txt as="h2" className="font-display text-[22px] font-extrabold tracking-[-0.4px] text-foreground md:text-[26px]">{g}</Txt>
                <SxChip onPress={() => setGroup(g)} label={`${text("templates.count", { n: list.length })} →`} />
              </Box>
              {grid(list)}
            </Box>
          );
        })
      ) : (
        <Box as="section" label={text("nav.templates")} className="gap-4">
          <Eyebrow>{text("templates.count", { n: shown.length })}</Eyebrow>
          {grid(shown)}
        </Box>
      )}

      {soon && <TemplatesStory />}
    </Box>
  );
}

/** "Hot this week": the newest template big in the turning ring, what it does and Use this template */
function Hot<T extends TemplateLike>({ t, lookOf, hrefOf, onUse, Poster }: { t: T; lookOf: (t: T) => string; hrefOf?: (t: T) => string; onUse?: (t: T) => void; Poster: ComponentType<{ t: T }> }) {
  const { text, art } = useHome();
  return (
    <art.Ring className={pick("sx-rise sx-d1", "")}>
      <Box as="section" label={text("templates.hot")} className={pick("grid items-center gap-6 p-4 md:grid-cols-[minmax(0,260px)_1fr] md:gap-10 md:p-7", "items-center gap-6 p-4")}>
        <Box className={pick("mx-auto w-[62%] max-w-[260px] md:w-full", "w-[62%] max-w-[260px]")}><Poster t={t} /></Box>
        <Box className="w-full items-start gap-3.5">
          <Badge live>{text("templates.hot")}</Badge>
          <H size={[26, 3.4, 40]} lh={1.05} className="tracking-[-0.8px]">{t.name}</H>
          {!!t.text && <Txt className="max-w-[560px] text-[15px] leading-[24px] text-muted md:text-[16px]">{t.text}</Txt>}
          <Txt className="text-[13px] text-muted">{lookOf(t)}</Txt>
          <Box className="mt-1"><art.Button large title={text("templates.use")} href={hrefOf?.(t)} onPress={onUse ? () => onUse(t) : undefined} /></Box>
        </Box>
      </Box>
    </art.Ring>
  );
}

/** how it works, tips and questions (the mockup's lower half) */
function TemplatesStory() {
  const { text } = useHome();
  return (
    <>
      <Box as="section" label={text("templates.howTitle")} className="gap-4 pt-4">
        <Box className="gap-2"><Eyebrow>{text("templates.howSub")}</Eyebrow><H size={[24, 3, 34]} lh={1.2}>{text("templates.howTitle")}</H></Box>
        <Grid cols={{ base: 1, md: 3 }} gap={14}>
          {n(3).map((i) => (
            <Box key={i} className={cx(PANEL, "flex-row gap-4 p-5")}>
              <Txt as="b" className="font-display text-[30px] font-extrabold leading-[30px] text-accent">{String(i)}</Txt>
              <Box className="min-w-0 flex-1 gap-1">
                <Txt as="b" className="text-[15px] font-bold text-foreground">{text(`templates.how${i}Title`)}</Txt>
                <Txt className="text-[13.5px] leading-[21px] text-muted">{text(`templates.how${i}Text`)}</Txt>
              </Box>
            </Box>
          ))}
        </Grid>
      </Box>
      <Box as="section" label={text("templates.tipsTitle")} className="gap-4">
        <H size={[22, 2.6, 30]} lh={1.2}>{text("templates.tipsTitle")}</H>
        <Grid cols={{ base: 1, md: 3 }} gap={14}>
          {n(3).map((i) => (
            <Box key={i} className={cx(PANEL, "gap-1.5 p-5")}>
              <Txt as="b" className="text-[15px] font-bold text-foreground"><Txt as="span" className="text-accent">✦</Txt> {text(`templates.tip${i}Title`)}</Txt>
              <Txt className="text-[13.5px] leading-[21px] text-muted">{text(`templates.tip${i}Text`)}</Txt>
            </Box>
          ))}
        </Grid>
      </Box>
      <Box as="section" label={text("templates.faqTitle")} className="gap-3">
        <H size={[22, 2.6, 30]} lh={1.2}>{text("templates.faqTitle")}</H>
        {n(3).map((i) => <Faq key={i} q={text(`templates.faq${i}Q`)} a={text(`templates.faq${i}A`)} open={i === 1} />)}
      </Box>
    </>
  );
}
