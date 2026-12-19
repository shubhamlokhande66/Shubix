import type { ReactNode } from "react";
import { clock } from "@shubix/core/lib/beat-sync";
import { MATCH_POPUPS, refBarLine, refSong, refTexts, type RefFacts } from "@shubix/core/lib/match-style";
import { Box, Go, Txt, cx, pick } from "../tw";
import { Switch } from "./index";
import { CARD, DIM, GOLD, HAIR, INK, MUTED, type Say } from "./look";

/** Match a Reel's Style: its parts (the style found, its texts, the Reel's bar over Your clips), one copy for the website
 * (components/beat/BeatSync.tsx) and the Android app (components/organisms/MatchStyle.tsx). The Reel playing is each
 * platform's own player. Reading the Reel uses Making's head and steps (Shared/ui making). */
const Link = ({ onPress, children, small }: { onPress: () => void; children: string; small?: boolean }) => <Go onPress={onPress} className="flex-none"><Txt as="span" className={cx(small ? "text-[12px]" : "text-[12.5px]", "font-extrabold", GOLD)}>{children}</Txt></Go>;

/** the Reel beside what was read of its style */
export function StyleCard({ film, name, dur, shots, rows, onChange, say }: { film: ReactNode; name: string; dur: number; shots: number; rows: readonly (readonly [string, string])[]; onChange: () => void; say: Say }) {
  return (
    <Box className={cx("flex-row gap-3.5 rounded-[22px] border p-3.5", pick("border-[rgba(var(--bx-gold-rgb),.45)] bg-[rgba(255,255,255,.04)] in-data-[theme=light]:bg-white animate-[bxrise_.6s_both] lg:gap-6 lg:p-5 lg:max-w-[760px]", "border-accent/45 bg-foreground/[0.04]"))}>
      <Box className="flex-none items-center gap-1.5">{film}<Link small onPress={onChange}>{say("Change the Reel")}</Link></Box>
      <Box className="min-w-0 flex-1 gap-1">
        <Txt as="b" lines={1} className={cx("text-[15px] font-extrabold", INK)}>{name}</Txt>
        <Txt as="span" className={cx("text-[11.5px]", MUTED)}>{refBarLine(dur, shots)} · <Txt as="span" className={cx("text-[11.5px]", GOLD)}>{say("Style read ✓")}</Txt></Txt>
        <Box className="mt-1 gap-[5px] lg:gap-2">
          {rows.map(([k, v], i) => (
            <Box key={k} className={cx("flex-row items-baseline justify-between gap-3 pb-[5px]", i < rows.length - 1 && "border-b", HAIR)}>
              <Txt as="span" className={cx("text-[12.5px] lg:text-[14px]", DIM)}>{say(k)}</Txt><Txt as="span" className={cx("flex-1 text-right text-[12.5px] font-bold lg:text-[14px]", INK)}>{v}</Txt>
            </Box>
          ))}
        </Box>
      </Box>
    </Box>
  );
}

/** its texts (see them, copy them) and its song (its own, or yours); and a warning when there is no song at all */
export function StyleChoices({ c, onTexts, onWords, onSong, onItsSong, say }: { c: RefFacts; onTexts: () => void; onWords: (on: boolean) => void; onSong: () => void; /** its own song back */ onItsSong?: () => void; say: Say }) {
  const name = cx("text-[12.5px] font-bold", INK), line = cx("flex-1 text-[11.5px]", MUTED), song = refSong(c, say), texts = refTexts(c, say), back = !!(onItsSong && c.own && c.sound);
  return (
    <>
      <Box className={cx("gap-2.5 rounded-[14px] p-3 lg:max-w-[760px]", CARD)}>
        {texts !== null && (
          <Box className="flex-row items-center gap-1.5"><Txt as="b" className={name}>{say("Its texts")}</Txt><Txt as="span" className={line}>{texts}</Txt>
            {!!c.texts?.length && <Link onPress={onTexts}>{say("See them")}</Link>}<Switch on={c.words} onPress={() => onWords(!c.words)} label={say("Copy its texts")} /></Box>
        )}
        <Box className="flex-row items-center gap-1.5"><Txt as="b" className={name}>{say("Its song")}</Txt><Txt as="span" lines={1} className={line}>{song.line}</Txt>
          <Link onPress={back ? onItsSong! : onSong}>{back ? say("Use its song") : song.button}</Link></Box>
      </Box>
      {!c.sound && !c.ownSong && <Box className="rounded-[14px] border border-[rgba(255,150,60,.4)] bg-[rgba(255,150,60,.12)] px-3 py-2.5 lg:max-w-[760px]"><Txt className="text-[12.5px] font-bold text-[#ffb05c]">{say(MATCH_POPUPS.noSong)}</Txt></Box>}
    </>
  );
}

/** its texts, each with its time on the Reel */
export function TextRows({ texts, say }: { texts: NonNullable<RefFacts["texts"]>; say: Say }) {
  return <>{texts.map((t, i) => (
    <Box key={i} className={cx("flex-row items-baseline gap-2 rounded-[10px] px-2.5 py-2", pick("bg-[var(--bx-card)]", "bg-foreground/5"))}>
      <Txt as="span" className={cx("w-[78px] flex-none text-[11.5px] font-bold", GOLD)}>{`${clock(t.t0)}–${clock(t.t1)}`}</Txt><Txt as="span" className={cx("min-w-0 flex-1 text-[13px]", INK)}>{t.text || say("A text (its words are yours)")}</Txt>
    </Box>))}</>;
}

/** Copy its texts: the switch under them */
export function CopyTexts({ on, onPress, say }: { on: boolean; onPress: () => void; say: Say }) {
  return (
    <Box className={cx("flex-row items-center gap-2.5 rounded-[14px] px-2.5 py-2", pick("bg-[rgba(var(--bx-gold-rgb),.1)]", "bg-accent/10"))}>
      <Box className="min-w-0 flex-1"><Txt as="b" className={cx("text-[14px] font-bold", INK)}>{say("Copy its texts")}</Txt><Txt as="span" className={cx("text-[11.5px] font-medium", DIM)}>{say("Same places, styles and timing. Write your own words in the editor.")}</Txt></Box>
      <Switch on={on} onPress={onPress} label={say("Copy its texts")} />
    </Box>
  );
}
