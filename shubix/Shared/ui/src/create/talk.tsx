import type { ReactNode } from "react";
import { clock } from "@shubix/core/lib/beat-sync";
import { MOMENT_COUNTS, MOMENT_LENGTHS, TALK_OPTIONS, TALK_WAYS, type Moment, type MomentLength } from "@shubix/core/lib/talk-style";
import { Box, Go, Txt, cx, pick } from "../tw";
import { Switch } from "./index";
import { CARD, DIM, GOLD, HAIR, INK, LINE, MUTED, ON_GOLD, type Say } from "./look";

/** Vlog / Talking video's parts (Your Reel: every choice before making; several Reels from one long video), one copy for
 * the website (components/organisms/ClipsFinder.tsx) and the Android app (components/organisms/TalkStyle.tsx). The video
 * players, the voice reading and the cutting stay each platform's own. */

/** a small choice: gold when on */
export function Chip({ on, off, onPress, children }: { on: boolean; off?: boolean; onPress: () => void; children: string }) {
  return (
    <Go pressed={on} disabled={off} onPress={onPress} className={cx("h-8 items-center justify-center", pick("flex! rounded-[10px]! border! px-3!", "rounded-[10px] border px-3"),
      on ? pick("border-[var(--bx-gold)]! bg-[rgba(var(--bx-gold-rgb),.16)]!", "border-accent bg-accent/[0.16]") : LINE)}>
      <Txt as="span" className={cx("text-[12.5px] font-bold", on ? GOLD : INK)}>{children}</Txt>
    </Go>
  );
}

/** One Reel of it all · Several Reels */
export function TalkWays({ way, off, onPick, say }: { way: "one" | "many"; off: boolean; onPick: (w: "one" | "many") => void; say: Say }) {
  return (
    <Box label={say("What to make")} className={cx("flex-row gap-1 rounded-[14px] p-1 lg:max-w-[380px]", pick("bg-[var(--bx-card)]", "bg-foreground/[0.05]"))}>
      {(["one", "many"] as const).map((w) => { const on = way === w; return (
        <Go key={w} role="radio" checked={on} disabled={off} onPress={() => onPick(w)} className={cx("flex-1 items-center rounded-[10px] px-1.5 py-2.5", pick(cx("flex! rounded-[10px]!", on && "bg-[var(--bx-gold)]!"), on ? "bg-accent" : ""))}>
          <Txt as="span" className={cx("text-[12.5px] font-bold", on ? ON_GOLD : MUTED)}>{say(TALK_WAYS[w])}</Txt>
        </Go>); })}
    </Box>
  );
}

/** one choice of a Reel's settings: its sign, its name (Credits, optional), what it does, its switch or button. `wrap`: the
 * line may take two rows */
export function OptionRow({ icon, name, hint, right, credits, optional, first, wrap, say }: { icon: string; name: string; hint: string; right: ReactNode; credits?: boolean; optional?: boolean; first?: boolean; wrap?: boolean; say: Say }) {
  return (
    <Box className={cx("flex-row items-center gap-2.5 py-2.5", !first && "border-t", HAIR)}>
      <Box hidden className={cx("h-8 w-8 flex-none items-center justify-center rounded-[10px]", pick("bg-[rgba(var(--bx-gold-rgb),.16)]", "bg-accent/[0.16]"))}><Txt as="span" className={cx("text-[14px] font-extrabold", GOLD)}>{icon}</Txt></Box>
      <Box className="min-w-0 flex-1">
        <Box className="flex-row flex-wrap items-center gap-1.5"><Txt as="b" className={cx("text-[13px] font-bold", INK)}>{name}</Txt>
          {optional && <Txt as="span" className={cx("text-[13px] font-medium", DIM)}>{say("optional")}</Txt>}
          {credits && <Box className="rounded-[5px] bg-[rgba(185,166,255,.2)] px-1.5 py-px"><Txt as="span" className="text-[9.5px] font-extrabold text-[#B9A6FF]">{say("Credits")}</Txt></Box>}</Box>
        <Txt as="span" lines={wrap ? undefined : 1} className={cx("text-[11px]", MUTED)}>{hint}</Txt>
      </Box>
      {right}
    </Box>
  );
}

export interface TalkChoice { captions: boolean; aiCaps: boolean; lang: string; broll: boolean; dub: string }
type Langs = readonly (readonly [string, string])[];

/** the Reel's settings: captions, their design, the script, the language spoken, pictures, AI dub */
export function TalkSettings({ value: v, onChange, hasScript, scriptWord, onScript, script, langs, dubs, voice, title, off, say }: { value: TalkChoice; onChange: (c: Partial<TalkChoice>) => void; hasScript: boolean;
  /** the script's button (Edit, + Add, Done), and its box when it opens inside the card (the app) */ scriptWord: string; onScript: () => void; script?: ReactNode; langs: Langs; dubs: Langs; /** the dub's voice (the website) */ voice?: ReactNode; title: string; off?: boolean; say: Say }) {
  const row = (icon: string, [name, hint]: readonly [string, string], right: ReactNode, credits = false, first = false) => <OptionRow icon={icon} name={say(name)} hint={say(hint)} right={right} credits={credits} first={first} wrap say={say} />;
  const sw = (on: boolean, set: () => void, label: string) => <Switch on={on} disabled={off} onPress={set} label={say(label)} />;
  const chips = (list: Langs, val: string, set: (k: string) => void, label: string) => (
    <Box label={say(label)} className="flex-row flex-wrap gap-1.5 pb-2.5 pl-[42px]">{list.map(([k, w]) => <Chip key={k} on={val === k} off={off} onPress={() => set(k)}>{say(w)}</Chip>)}</Box>
  );
  return (
    <Box label={say("Your Reel's settings")} className={cx("rounded-[14px] px-3.5 lg:max-w-[760px]", CARD)}>
      <Box className="flex-row items-baseline gap-2 pb-0.5 pt-2.5"><Txt as="b" className={cx("flex-1 text-[15px] font-extrabold", INK)}>{say(title)}</Txt><Txt as="span" className={cx("text-[11px]", MUTED)}>{say("Change any of it later")}</Txt></Box>
      {row("Aa", TALK_OPTIONS.captions, sw(v.captions, () => onChange({ captions: !v.captions }), "Captions"), false, true)}
      {v.captions && row("✦", TALK_OPTIONS.aiCaps, sw(v.aiCaps, () => onChange({ aiCaps: !v.aiCaps }), "Shubix AI designs the captions"), true)}
      {v.captions && row("✎", TALK_OPTIONS.script, <Chip on={hasScript} off={off} onPress={onScript}>{say(scriptWord)}</Chip>)}
      {v.captions && script}
      {row("🎙", TALK_OPTIONS.lang, null)}
      {chips(langs, v.lang, (lang) => onChange({ lang }), "Language you speak")}
      {row("▦", TALK_OPTIONS.broll, sw(v.broll, () => onChange({ broll: !v.broll }), "Pictures for what you say"), true)}
      {row("〜", TALK_OPTIONS.dub, null, !!v.dub)}
      {chips(dubs, v.dub, (dub) => onChange({ dub }), "AI dub")}
      {!!v.dub && voice}
    </Box>
  );
}

/** Several Reels: how long and how many */
export function MomentChoices({ length, count, off, onLength, onCount, say }: { length: MomentLength; count: number; off: boolean; onLength: (l: MomentLength) => void; onCount: (n: number) => void; say: Say }) {
  const name = cx("mr-1 text-[12.5px] font-bold", INK);
  return (
    <Box className="gap-2.5">
      <Box className="flex-row flex-wrap items-center gap-1.5"><Txt as="b" className={name}>{say("Length")}</Txt>{MOMENT_LENGTHS.map(([k, w]) => <Chip key={k} on={length === k} off={off} onPress={() => onLength(k)}>{w}</Chip>)}</Box>
      <Box className="flex-row flex-wrap items-center gap-1.5"><Txt as="b" className={name}>{say("How many")}</Txt>{MOMENT_COUNTS.map((n) => <Chip key={n} on={count === n} off={off} onPress={() => onCount(n)}>{String(n)}</Chip>)}</Box>
    </Box>
  );
}

/** "6 moments found" and who picked them */
export function MomentsHead({ n, by, say }: { n: number; by: "ai" | "simple" | null; say: Say }) {
  return <Box className="flex-row items-baseline"><Txt as="b" className={cx("flex-1 text-[15px] font-extrabold", INK)}>{say("{n} moments found", { n })}</Txt><Txt as="span" className={cx("text-[11.5px]", MUTED)}>{say(by === "ai" ? "Picked by Shubix AI · best first" : "Quick picks · best first")}</Txt></Box>;
}

/** one moment: its words, where it is, its hook's score, Make. `film`: it playing (the website); `more`: other buttons */
export function MomentCard({ m, film, more, busy, off, onMake, say }: { m: Moment; film?: ReactNode; more?: ReactNode; /** being cut now: what to say */ busy?: string; off: boolean; onMake: () => void; say: Say }) {
  const tone = m.score >= 80 ? pick("text-[var(--bx-teal)]", "text-[#2ee6b0]") : m.score >= 60 ? GOLD : MUTED;
  return (
    <Box className={cx("flex-row gap-2.5 rounded-[14px] p-2", CARD)}>
      {film}
      <Box className={cx("min-w-0 flex-1 gap-1", !film && "p-0.5")}>
        <Txt as="b" className={cx("text-[13px] font-bold leading-[18px]", INK)}>{`“${m.title}”`}</Txt>
        <Txt as="span" className={cx("text-[11px]", MUTED)}>{`${clock(m.start)}–${clock(m.end)} · ${Math.round(m.end - m.start)} s${m.hook && m.hook !== m.title ? ` · ${say("Hook")}: “${m.hook}”` : ""}`}</Txt>
        <Box className="flex-row flex-wrap items-center gap-1.5">
          <Box className="rounded-[6px] bg-[rgba(46,230,176,.14)] px-1.5 py-0.5"><Txt as="span" className={cx("text-[10px] font-extrabold", tone)}>{`${say("Hook")} ${m.score}`}</Txt></Box>
          <Box className="flex-1" />
          {busy ? <Txt as="span" className={cx("text-[11.5px] font-bold", GOLD)}>{busy}</Txt> : <>{more}<Chip on off={off} onPress={onMake}>{say("✦ Make")}</Chip></>}
        </Box>
      </Box>
    </Box>
  );
}
