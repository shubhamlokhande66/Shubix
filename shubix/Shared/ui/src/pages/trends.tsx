import type { ReactNode } from "react";
import { TRENDS, trendsView } from "@shubix/core/lib/style-kinds";
import { Box, Go, GoldFill, Grid, Txt, cx, pick } from "../tw";
import { useScreenKit } from "../screenKit";

/** My trends (administrators): what Shubix knows of each kind of Reel, written ONCE for the website
 * (components/organisms/TrendLibrary.tsx) and the Android app (app/trends.tsx). Teaching reads the Reels with the
 * website's studio: there the cards open its panels, in the app they open the website. */
export interface TrendsProps {
  /** the shared Reels of each kind; null: not read yet */
  cats: Record<string, { shared?: number } | undefined> | null;
  error?: string;
  /** the Reels waiting from users (undefined: not known, "–", never a 0 that is not true) */
  waiting?: number;
  /** teach: any kinds, or one */
  learn: (kind?: string) => void;
  log: () => void;
  users: () => void;
  /** the admin's page has its own title */
  bare?: boolean;
  note?: string;
}
export function TrendsOverview({ cats, error, waiting, learn, log, users, bare, note }: TrendsProps) {
  const K = useScreenKit(), { kinds, reels, knows } = trendsView(cats ?? {});
  return (
    <Box className={pick("mx-auto w-full max-w-5xl gap-4", "gap-4")}>
      {!bare && <K.Hero title={TRENDS.title} subtitle={TRENDS.subtitle} />}
      <Grid cols={{ base: 1, sm: 3 }} gap={8}>
        <Tile icon="trend" label="Kinds Shubix knows" value={knows} />
        <Tile icon="video" label="Reels learned" value={reels} />
        <Tile icon="user" label="Waiting from users" value={waiting ?? "–"} />
      </Grid>
      <Grid cols={{ base: 1, sm: 3 }} gap={8}>
        <Action icon="plus" words={TRENDS.learn} gold onPress={() => learn()} />
        <Action icon="trend" words={TRENDS.log} onPress={log} />
        <Action icon="user" words={TRENDS.users} onPress={users} badge={waiting ? <K.Badge tone="brand">{`${waiting} waiting`}</K.Badge> : undefined} />
      </Grid>
      {note ? <Txt className="text-[12px] leading-[17px] text-muted">{note}</Txt> : null}
      <Box className="flex-row items-center justify-between gap-2.5">
        <K.Heading size="title">{TRENDS.knows}</K.Heading>
        <Txt as="span" className="text-[12.5px] leading-[18px] text-muted">{TRENDS.teach}</Txt>
      </Box>
      {error ? <K.ErrorBanner message={error} /> : !cats ? <K.Loader label="Reading what Shubix knows" /> : (
        <Grid cols={{ base: 2, sm: 3, lg: 4 }} gap={8}>
          {kinds.map(({ k, n, line, few, label }) => (
            <Go key={k} onPress={() => learn(k)} label={label} className={cx("w-full items-start gap-1 rounded-2xl border border-border bg-surface px-3.5 py-3", HOVER)}>
              <Txt as="span" className="text-[13.5px] font-semibold leading-[19px]">{n}</Txt>
              <Txt as="span" className="text-[12px] leading-[17px] text-muted">{line}</Txt>
              {few && <K.Badge tone="neutral">{TRENDS.needs}</K.Badge>}
            </Go>
          ))}
        </Grid>
      )}
    </Box>
  );
}
const HOVER = pick("shadow-[var(--shadow)] transition-colors hover:border-accent/60", "");

/** a figure with its name over it and its icon on the right */
function Tile({ icon, label, value }: { icon: string; label: string; value: string | number }) {
  const K = useScreenKit();
  return (
    <Box className={cx("flex-row items-center gap-2 rounded-2xl border border-border bg-surface p-3", pick("shadow-[var(--shadow)]", ""))}>
      <Box className="min-w-0 flex-1 gap-0.5">
        <Txt as="span" lines={1} className="text-[11px] font-bold leading-[16px] text-muted">{label}</Txt>
        <Txt as="b" lines={1} className="font-display text-[21px] font-extrabold leading-[26px] tracking-[-0.63px] sm:text-[26px]">{value}</Txt>
      </Box>
      <Box className="h-10 w-10 items-center justify-center rounded-[12px] bg-accent/[0.14]"><K.Icon name={icon} size={18} color="accent" /></Box>
    </Box>
  );
}
function Action({ icon, words, gold, badge, onPress }: { icon: string; words: readonly [string, string]; gold?: boolean; badge?: ReactNode; onPress: () => void }) {
  const K = useScreenKit();
  return (
    <Go onPress={onPress} label={words[0]} className={cx("w-full flex-row items-center gap-3 rounded-2xl border px-4 py-3.5", gold
      ? pick("border-accent/50 bg-[linear-gradient(120deg,color-mix(in_srgb,var(--accent)_14%,var(--surface)),var(--surface))] shadow-[var(--shadow)] transition-colors hover:border-accent", "border-accent/50 bg-accent/10")
      : cx("border-border bg-surface", HOVER))}>
      <Box className={cx("h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl", gold ? pick("[background:var(--gold-gradient)]", "") : "bg-accent/[0.12]")}>
        {gold && <GoldFill />}<K.Icon name={icon} size={19} color={gold ? "onAccent" : "accent"} />
      </Box>
      <Box className="min-w-0 flex-1"><K.Heading size="section">{words[0]}</K.Heading><Txt as="span" lines={1} className="text-[12.5px] leading-[18px] text-muted">{words[1]}</Txt></Box>
      {badge}
      <K.Icon name="chevron" size={18} color="muted" />
    </Go>
  );
}
