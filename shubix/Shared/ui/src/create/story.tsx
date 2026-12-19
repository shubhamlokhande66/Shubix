import type { ReactNode } from "react";
import { STORY_EXAMPLES, STORY_LOOKS, STORY_MAX_LETTERS, STORY_MAX_SCENES, STORY_OPTIONS, STORY_POPUPS, STORY_STYLES, voiceGroup, type StoryLook, type StoryVoice } from "@shubix/core/lib/story-style";
import { Box, Go, Grid, Txt, cx, pick } from "../tw";
import { Switch } from "./index";
import { CARD, DIM, GOLD, INK, LINE, MUTED, type Say } from "./look";
import { Chip, OptionRow } from "./talk";

/** Story Maker's parts (Your story, Look and voice, the narrators), one copy for the website (components/story/StoryMaker.tsx)
 * and the Android app (app/create/story.tsx). The pictures drawn in the cards, the writing box, the file pickers and the
 * making stay each platform's own. */

/** Your story: how many scenes, the box to write in (`box`), an example in a tap, how long it can be */
export function StoryWrite({ scenes, sentences, box, onExample, say }: { scenes: number; sentences: number; box: ReactNode; onExample: (text: string) => void; say: Say }) {
  return (
    <Box className="gap-2">
      <Box className="flex-row items-center gap-2"><Txt as="b" className={cx("flex-1 text-[15px] font-extrabold", INK)}>{say("Your story")}</Txt>
        <Box className={cx("h-6 flex-none justify-center rounded-lg px-2.5", pick("bg-[rgba(var(--bx-gold-rgb),.14)]", "bg-accent/[0.14]"))}><Txt as="span" className={cx("text-[11.5px] font-extrabold", GOLD)}>{scenes === 1 ? say("1 scene") : say("{n} scenes", { n: scenes })}</Txt></Box></Box>
      {box}
      <Box className="flex-row flex-wrap items-center gap-1.5"><Txt as="span" className={cx("text-[12px]", DIM)}>{say("Try one:")}</Txt>{STORY_EXAMPLES.map(([n, t]) => <Chip key={n} on={false} onPress={() => onExample(t)}>{say(n)}</Chip>)}</Box>
      {sentences > STORY_MAX_SCENES ? <StoryWarn>{say(STORY_POPUPS.tooLong(sentences, scenes))}</StoryWarn>
        : <Txt className={cx("text-[11.5px]", MUTED)}>{say("Up to {n} scenes ({m} letters). Short sentences make lively Reels.", { n: STORY_MAX_SCENES, m: STORY_MAX_LETTERS })}</Txt>}
    </Box>
  );
}
export const StoryWarn = ({ children }: { children: string }) => <Box className="rounded-[14px] border border-[rgba(255,150,60,.4)] bg-[rgba(255,150,60,.12)] px-3 py-2.5 lg:max-w-[760px]"><Txt className="text-[12.5px] font-bold text-[#ffb05c]">{children}</Txt></Box>;

export interface StoryArt { /** Pictures: a scene; Text & shapes: a card */ look: (k: StoryLook) => ReactNode; /** a picture style's small picture */ style: (i: number) => ReactNode }

/** Look and voice: Pictures or Text & shapes, the picture style, the narrator, captions, your own clips, a song */
export function StoryOptions({ look, onLook, textSoon, art, style, onStyle, can, aiStyle, own, ownLine, onOwn, voice, voiceLine, onVoice, captions, onCaptions, song, onSong, say }: {
  look: StoryLook; onLook: (k: StoryLook) => void; /** Text & shapes is not here yet (the app): what to say */ textSoon?: string; art: StoryArt;
  style: string; onStyle: (s: (typeof STORY_STYLES)[number], can: boolean) => void; can: (id: string) => boolean; aiStyle: boolean;
  own: number; ownLine: string; onOwn: () => void; voice?: StoryVoice; /** no voice yet: why */ voiceLine: string; onVoice?: () => void; captions: boolean; onCaptions: () => void; song: string; onSong: () => void; say: Say }) {
  const row = (icon: string, [name, hint]: readonly [string, string], right: ReactNode, o: { credits?: boolean; optional?: boolean } = {}) => <OptionRow icon={icon} name={say(name)} hint={hint} right={right} credits={o.credits} optional={o.optional} say={say} />;
  const add = (has: boolean, press: () => void) => <Chip on={false} onPress={press}>{say(has ? "Remove" : "+ Add")}</Chip>;
  return (
    <Box className={cx("rounded-2xl px-3.5 lg:px-[18px]", CARD)}>
      <Box className="flex-row items-baseline gap-2 pb-2 pt-2.5"><Txt as="b" className={cx("flex-1 text-[15px] font-extrabold", INK)}>{say("How it looks")}</Txt><Txt as="span" className={cx("text-[11px]", DIM)}>{say("Change any of it later")}</Txt></Box>
      <Box label={say("How the story looks")} className="flex-row gap-2 pb-2.5">
        {(["pictures", "text"] as const).map((k) => { const on = look === k, soon = k === "text" && !!textSoon; return (
          <Go key={k} role="radio" checked={on} onPress={() => onLook(k)} className={cx("flex-1 gap-1.5 border-[1.5px] p-2", pick("flex! rounded-[14px]! border-[1.5px]! p-2!", "rounded-[14px]"), soon && "opacity-60",
            on ? pick("border-[var(--bx-gold)]! bg-[rgba(var(--bx-gold-rgb),.08)]!", "border-accent bg-accent/[0.08]") : LINE)}>
            <Box className={cx("h-16 overflow-hidden rounded-[10px]", pick("relative isolate", ""))}>{art.look(k)}</Box>
            <Txt as="b" className={cx("text-[12.5px] font-bold", INK)}>{say(STORY_LOOKS[k][0])}</Txt><Txt as="span" className={cx("text-[10.5px] leading-[14px]", MUTED)}>{say(soon ? textSoon! : STORY_LOOKS[k][1])}</Txt>
          </Go>); })}
      </Box>
      {look === "pictures" && <>
        {row("▦", [STORY_OPTIONS.style[0], say(STORY_OPTIONS.style[1])], null, { credits: aiStyle && !own })}
        <Box label={say("Picture style")} className="pb-2.5">
          <Grid cols={{ base: 4, lg: 7 }} gap={6}>
            {STORY_STYLES.map((s, i) => { const ok = can(s.id), on = style === s.id; return (
              <Go key={s.id} role="radio" checked={on} disabled={own > 0} onPress={() => onStyle(s, ok)} className={cx("items-center gap-1", pick("flex!", ""), own > 0 ? "opacity-40" : !ok && "opacity-55")}>
                <Box className={cx("aspect-square w-full overflow-hidden rounded-[10px] border-[1.5px]", pick("relative isolate", ""), on ? pick("border-[var(--bx-gold)] shadow-[0_0_0_2px_rgba(var(--bx-gold-rgb),.35)]", "border-accent") : "border-transparent")}>
                  {art.style(i)}
                  {!s.free && <Box className={cx("absolute right-1 top-1 rounded-[5px] px-1", pick("bg-[var(--bx-gold)]", "bg-accent"))}><Txt as="span" className={cx("text-[9px] font-extrabold", pick("text-[var(--bx-on-gold)]", "text-on-accent"))}>{ok ? "AI" : "Pro"}</Txt></Box>}
                </Box>
                <Txt as="span" className={cx("text-center text-[10.5px] font-bold", INK)}>{say(s.name)}</Txt>
              </Go>); })}
          </Grid>
        </Box>
      </>}
      {row("🎙", [STORY_OPTIONS.narrator[0], voice ? `${voice.label} · ${say(voiceGroup(voice))}` : say(voiceLine)], <Chip on={false} off={!onVoice} onPress={() => onVoice?.()}>{say("Change")}</Chip>, { credits: true })}
      {look === "pictures" && row("Aa", [STORY_OPTIONS.captions[0], say(STORY_OPTIONS.captions[1])], <Switch on={captions} onPress={onCaptions} label={say("Captions")} />)}
      {look === "pictures" && row("▶", [STORY_OPTIONS.clips[0], ownLine || say(STORY_OPTIONS.clips[1])], add(own > 0, onOwn), { optional: true })}
      {row("♪", [STORY_OPTIONS.song[0], song || say(STORY_OPTIONS.song[1])], add(!!song, onSong), { optional: true })}
    </Box>
  );
}

/** the narrators: Indian voices and the others; the list scrolls in its own box (`list`) */
export function VoicePick({ voices, groups, group, onGroup, voice, onVoice, list, say }: { voices: readonly StoryVoice[]; groups: string[]; group: string; onGroup: (g: string) => void; voice: string; onVoice: (key: string) => void; list: (rows: ReactNode) => ReactNode; say: Say }) {
  return (
    <>
      <Txt className={cx("text-[13.5px]", MUTED)}>{say("Indian voices speak Hindi, Marathi and English well; the others speak any language.")}</Txt>
      {groups.length > 1 && <Box className="flex-row flex-wrap gap-1.5">{groups.map((g) => <Chip key={g} on={g === group} onPress={() => onGroup(g)}>{say(g)}</Chip>)}</Box>}
      {list(voices.filter((v) => voiceGroup(v) === group).map((v) => { const on = v.key === voice; return (
        <Go key={v.key} role="radio" checked={on} onPress={() => onVoice(v.key)} className={cx("flex-row items-center gap-2.5 rounded-[11px] px-2.5 py-2", pick("flex! rounded-[11px]!", ""), on && pick("bg-[rgba(var(--bx-gold-rgb),.14)]!", "bg-accent/[0.14]"))}>
          <Box hidden className={cx("h-[18px] w-[18px] flex-none rounded-full", on ? "border-[5px]" : "border-[1.5px]", on ? pick("border-[var(--bx-gold)]", "border-accent") : pick("border-[var(--bx-line2)]", "border-foreground/[0.16]"))} />
          <Box><Txt as="b" className={cx("text-[13px] font-bold", INK)}>{v.label}</Txt>{!!v.gender && <Txt as="span" className={cx("text-[11px]", MUTED)}>{say(v.gender === "female" ? "Female" : v.gender === "male" ? "Male" : v.gender)}</Txt>}</Box>
        </Go>); }))}
    </>
  );
}
