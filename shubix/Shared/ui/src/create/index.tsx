import type { ReactNode } from "react";
import { Box, Go, GoldFill, Txt, cx, pick } from "../tw";

/** The Create flow's parts (Your song, Add your clips), written ONCE for the website's studio flow
 * (FE/web-app/components/beat/BeatSync.tsx) and the Android app (FE/mobile-app/components/organisms/CreateFlow.tsx).
 * The website's look is the master (it was bx.ts): its studio colours (--bx-*) there, the app's theme here, by
 * `pick(web, app)`. `!`: the studio's old CSS (studio.css) is outside Tailwind's layers and would win.
 *
 * Each platform keeps what is truly its own: the file pickers, the clip cards (drag, players), the song's waveform and
 * its frame. The words are the caller's (Shared/core create-words.ts), already in the person's language. */
const INK = pick("text-[var(--bx-fg)]", "text-foreground"), DIM = pick("text-[var(--bx-dim)]", "text-foreground/45"), MUTED = pick("text-[var(--bx-muted)]", "text-muted"), GOLD = pick("text-[var(--bx-gold)]", "text-accent");
const GOLD_BG = pick("bg-[image:var(--bx-gold-grad)]!", "overflow-hidden"), ON_GOLD = pick("text-[var(--bx-on-gold)]", "text-on-accent");
const DISPLAY = pick("font-[family-name:var(--font-display)]", "font-display");
const LINE = pick("border-[var(--bx-line2)]!", "border-foreground/[0.16]"), CARD = pick("bg-[var(--bx-card)]! border! border-[var(--bx-line)]!", "border border-foreground/10 bg-foreground/[0.05]");
const PULSE = pick("animate-[bxpulse_2.4s_ease-in-out_infinite]", "");

/** a small gold label: ✦ what Shubix AI does */
const Tag = ({ children }: { children: string }) => <Box className={cx("mt-1 rounded-[9px] px-2.5 py-[5px]", GOLD_BG)}><GoldFill /><Txt as="span" className={cx("text-[11.5px] font-extrabold", ON_GOLD)}>{`✦ ${children}`}</Txt></Box>;

/** Shubix AI's strip, on every step: ✦, what it is doing, and ✦ Chat */
export function AiStrip({ title, line, chat, chatLabel = "Chat" }: { title: string; line: string; chat?: () => void; chatLabel?: string }) {
  return (
    <Box className={pick("flex-row items-center gap-2.5 rounded-[14px] border border-[rgba(var(--bx-gold-rgb),.35)] bg-[linear-gradient(120deg,rgba(var(--bx-gold-rgb),.16),rgba(185,166,255,.12))] px-3 py-[11px]",
      "flex-row items-center gap-2.5 overflow-hidden rounded-[14px] border border-accent/35 px-3 py-[11px]")}>
      <GoldFill soft />
      <Box hidden className={cx("h-[30px] w-[30px] flex-none items-center justify-center rounded-[10px]", GOLD_BG)}><GoldFill /><Txt as="span" className={cx("text-[14px] font-extrabold", ON_GOLD)}>✦</Txt></Box>
      <Box className="min-w-0 flex-1">
        <Txt as="b" className={cx("text-[14px] font-bold", INK)}>{title}</Txt>
        <Txt as="span" className={cx("text-[11.5px] leading-[15.5px]", MUTED)}>{line}</Txt>
      </Box>
      {chat && <Go onPress={chat} className={cx("h-8 flex-none items-center justify-center rounded-[10px]", GOLD_BG, pick("flex! px-3!", "px-3"))}><GoldFill /><Txt as="span" className={cx("text-[12.5px] font-extrabold", ON_GOLD)}>{`✦ ${chatLabel}`}</Txt></Go>}
    </Box>
  );
}

/** the big dashed gold box that adds the song or the clips (`tall`: the clips' on a phone). `mark`: a + or the song's sign */
export function AddBox({ title, line, tag, mark, busy, tall, onPress, children }: { title: string; line: string; tag?: string; mark: ReactNode; busy?: boolean; tall?: boolean; onPress: () => void; children?: ReactNode }) {
  return (
    <Go onPress={onPress} disabled={busy} label={title} className={cx("items-center justify-center gap-1.5 px-4",
      pick(cx("bx-add flex! w-full rounded-[22px]! border-2! border-dashed! border-[rgba(var(--bx-gold-rgb),.55)]! bg-[rgba(var(--bx-gold-rgb),.06)]! text-center!", PULSE), "rounded-[22px] border-2 border-dashed border-accent/55 bg-accent/[0.06]"),
      tall ? pick("h-[300px] lg:h-auto lg:min-h-[340px]", "h-[300px]") : pick("h-[186px] lg:max-w-[760px]", "h-[186px]"), busy && pick("pointer-events-none opacity-70", "opacity-70"))}>
      <GoldFill pulse />
      <Box hidden className={cx("h-[58px] w-[58px] items-center justify-center rounded-full", pick("bg-[var(--bx-gold)] text-[var(--bx-on-gold)]", "overflow-hidden"))}><GoldFill />{typeof mark === "string" ? <Txt as="span" className={cx("text-[30px] font-extrabold", ON_GOLD)}>{mark}</Txt> : mark}</Box>
      <Txt as="b" className={cx("text-[19px] font-extrabold", DISPLAY, INK)}>{title}</Txt>
      <Txt as="span" className={cx("max-w-[280px] text-center text-[12.5px]", DIM)}>{line}</Txt>
      {tag && <Tag>{tag}</Tag>}
      {children}
    </Go>
  );
}

/** Use the song from a video: a row with a green play tile */
export function VideoSongRow({ title, line, icon, disabled, onPress }: { title: string; line: string; icon: ReactNode; disabled?: boolean; onPress: () => void }) {
  return (
    <Go onPress={onPress} disabled={disabled} className={cx("flex-row items-center gap-3 rounded-2xl", CARD, pick("flex! px-3.5! py-3! lg:max-w-[760px]", "px-3.5 py-3"))}>
      <Box hidden className="h-[34px] w-[34px] items-center justify-center rounded-[10px] bg-[#25d366] text-[#0a0910]">{icon}</Box>
      <Box className="min-w-0 flex-1"><Txt as="b" className={cx("text-[14px] font-bold", INK)}>{title}</Txt><Txt as="span" className={cx("text-[11.5px]", DIM)}>{line}</Txt></Box>
      <Txt as="span" hidden className={cx("text-[18px]", MUTED)}>›</Txt>
    </Go>
  );
}

/** Videos · Photos · Mix */
export function MediaTabs<T extends string>({ tabs, on, onPick, label }: { tabs: readonly (readonly [T, string])[]; on: T; onPick: (t: T) => void; label: string }) {
  return (
    <Box label={label} className={cx("max-w-[360px] flex-row rounded-[14px] p-1", pick("w-full bg-[var(--bx-soft)]", "bg-foreground/[0.08]"))}>
      {tabs.map(([t, words]) => (
        <Go key={t} pressed={on === t} onPress={() => onPick(t)} className={cx("h-[30px] flex-1 items-center justify-center", pick("flex! rounded-[11px]!", "overflow-hidden rounded-[11px]"), on === t && GOLD_BG)}>
          {on === t && <GoldFill />}
          <Txt as="span" className={cx("text-[13px] font-bold", on === t ? ON_GOLD : INK)}>{words}</Txt>
        </Go>
      ))}
    </Box>
  );
}

/** the song over the clips: its name and part, Auto or the length; a tap goes back to it */
export function SongBar({ art, name, line, auto, change, onPress }: { art: ReactNode; name: string; line: string; auto?: string; change: string; onPress: () => void }) {
  return (
    <Go onPress={onPress} label={`${change}: ${name}`} className={cx("flex-row items-center gap-2.5", CARD, pick("flex! max-w-[560px] rounded-[14px]! px-2.5! py-2!", "rounded-[14px] px-2.5 py-2"))}>
      {art}
      <Box className="min-w-0 flex-1">
        <Txt as="b" lines={1} className={cx("text-[13.5px] font-bold", INK)}>{name}</Txt>
        <Txt as="span" lines={1} className={cx("text-[11px]", DIM)}>{auto ? <Txt as="b" className={cx("text-[11px] font-bold", GOLD)}>{`✦ ${auto}`}</Txt> : null}{auto ? ` · ${line}` : line}</Txt>
      </Box>
      <Txt as="span" className={cx("text-[12.5px] font-bold", MUTED)}>›</Txt>
    </Go>
  );
}

/** on or off, gold */
export function Switch({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  return (
    <Go onPress={onPress} label={label} role="switch" checked={on} className={cx("h-7 w-[46px] flex-none justify-center", pick(cx("flex! rounded-full! px-[3px]!", on ? "bg-[var(--bx-gold)]!" : "bg-[var(--bx-line2)]!"), cx("rounded-full px-[3px]", on ? "bg-accent" : "bg-foreground/[0.16]")))}>
      <Box className={cx("h-[22px] w-[22px] rounded-full", on ? "self-end" : "self-start", on ? pick("bg-[var(--bx-on-gold)]", "bg-[#1a1405]") : "bg-white")} />
    </Go>
  );
}

/** Order (In my order · Mix) and Opening text: a plain row on a phone, a box in the computer's side panel (`box`) */
export function ReelOptions({ order, hook, onOrder, onHook, box, words }: { order: "order" | "mix"; hook: boolean; onOrder: (o: "order" | "mix") => void; onHook: (on: boolean) => void; box?: boolean; words: { order: string; mine: string; mix: string; hook: string } }) {
  const name = cx("font-bold", box ? "text-[13.5px]" : "text-[12.5px]", INK);
  const chip = (o: "order" | "mix", t: string) => (
    <Go key={o} pressed={order === o} onPress={() => onOrder(o)} className={cx("h-[30px] justify-center", pick("flex! rounded-[10px]! border! px-3!", "rounded-[10px] border px-3"), order === o ? pick("border-[var(--bx-gold)]! bg-[rgba(var(--bx-gold-rgb),.16)]!", "border-accent bg-accent/[0.16]") : LINE)}>
      <Txt as="span" className={cx("text-[12.5px] font-bold", order === o ? GOLD : INK)}>{t}</Txt>
    </Go>
  );
  return (
    <Box className={box ? cx("gap-2.5 rounded-[14px] p-3", CARD) : "flex-row items-center gap-1.5"}>
      <Box className={cx("flex-row items-center gap-1.5", box && "w-full")}><Txt as="b" className={cx(name, box && "flex-1")}>{words.order}</Txt>{chip("order", words.mine)}{chip("mix", words.mix)}</Box>
      <Box className={cx("flex-row items-center gap-1.5", box ? "w-full" : "flex-1 justify-end")}><Txt as="b" className={cx(name, box && "flex-1")}>{words.hook}</Txt><Switch on={hook} onPress={() => onHook(!hook)} label={words.hook} /></Box>
    </Box>
  );
}

/** How to make it: Shubix AI (its credits) or the Free edit, with a radio dot; side by side on a phone, one over the
 * other in the computer's side panel (`stack`) */
export function HowToMake({ how, onPick, ai, free, stack, label }: { how: "ai" | "free"; onPick: (h: "ai" | "free") => void; ai: HowWay; free: HowWay; stack?: boolean; label: string }) {
  return (
    <Box label={label} className={cx("gap-2", !stack && "flex-row")}>
      {([["ai", ai], ["free", free]] as const).map(([k, w]) => { const on = how === k; return (
        <Go key={k} onPress={() => onPick(k)} role="radio" checked={on} style={stack ? undefined : { flex: k === "ai" ? 1.25 : 1 }}
          className={cx("flex-row items-start gap-2", pick("flex! rounded-[14px]! border! px-2.5! py-[9px]!", "rounded-[14px] border px-2.5 py-[9px]"),
            on ? pick("border-[var(--bx-gold)]! bg-[rgba(var(--bx-gold-rgb),.1)]! shadow-[inset_0_0_0_1px_var(--bx-gold)]", "border-accent bg-accent/10") : pick("border-[var(--bx-line2)]! bg-[var(--bx-card)]!", "border-foreground/[0.16] bg-foreground/[0.05]"))}>
          <Box hidden className={cx("mt-px h-[18px] w-[18px] flex-none rounded-full", on ? "border-[5px]" : "border-2", on ? pick("border-[var(--bx-gold)]", "border-accent") : pick("border-[var(--bx-line2)]", "border-foreground/[0.16]"))} />
          <Box className="min-w-0 flex-1">
            <Box className="flex-row flex-wrap items-center gap-[5px]">
              {k === "ai" && <Txt as="span" className={cx("text-[13px] font-bold", GOLD)}>✦</Txt>}
              <Txt as="b" className={cx("text-[13px] font-bold", INK)}>{w.name}</Txt>
              <Box className={cx("rounded-md px-1.5 py-0.5", k === "free" ? "bg-[rgba(46,230,176,.18)]" : pick("bg-[rgba(var(--bx-gold-rgb),.2)]", "bg-accent/20"))}><Txt as="span" className={cx("text-[10px] font-extrabold", k === "free" ? pick("text-[var(--bx-teal)]", "text-[#2ee6b0]") : GOLD)}>{w.tag}</Txt></Box>
            </Box>
            <Txt as="span" className={cx("mt-0.5 text-[11.5px]", MUTED)}>{w.line}</Txt>
          </Box>
        </Go>); })}
    </Box>
  );
}
export interface HowWay { name: string; tag: string; line: string }

/** where the part starts (− and +: a second earlier or later) and ends (Auto in gold) */
export function PartTimes({ start, end, auto, onNudge, off, words }: { start: string; end: string; auto: boolean; onNudge: (d: -1 | 1) => void; off?: { less?: boolean; more?: boolean }; words: { start: string; end: string; earlier: string; later: string } }) {
  const tile = cx("flex-1 gap-[3px] rounded-[14px] border px-2.5 py-[7px]", pick("border-[var(--bx-line2)]", "border-foreground/[0.16]")), eyebrow = cx("text-[10.5px] font-extrabold uppercase tracking-[0.6px] opacity-60", INK);
  const time = cx("text-[19px] font-extrabold", DISPLAY);
  const btn = (d: -1 | 1, no?: boolean) => <Go onPress={() => onNudge(d)} disabled={no} label={d < 0 ? words.earlier : words.later} className={cx("h-[30px] w-[30px] items-center justify-center", pick("flex! rounded-full! border! border-[var(--bx-line2)]!", "rounded-full border border-foreground/[0.16]"), no && "opacity-35")}><Txt as="span" className={cx("text-[15px] font-extrabold", INK)}>{d < 0 ? "−" : "+"}</Txt></Go>;
  return (
    <Box className="flex-row gap-2.5">
      <Box className={tile}><Txt as="span" className={eyebrow}>{words.start}</Txt><Box className="min-h-[30px] flex-row items-center justify-between">{btn(-1, off?.less)}<Txt as="b" className={cx(time, INK)}>{start}</Txt>{btn(1, off?.more)}</Box></Box>
      <Box className={tile}><Txt as="span" className={eyebrow}>{words.end}</Txt><Box className="min-h-[30px] flex-row items-center"><Txt as="b" className={cx(time, auto ? GOLD : INK)}>{end}</Txt></Box></Box>
    </Box>
  );
}

/** Play this part, and how long it is */
export function PlayPart({ playing, words, length, auto, onPress }: { playing: boolean; words: { play: string; pause: string }; length: string; auto: boolean; onPress: () => void }) {
  return (
    <Box className="flex-row items-center justify-between gap-2.5">
      <Go onPress={onPress} pressed={playing} className={cx("h-10 items-center justify-center", pick("flex! rounded-[14px]! px-4!", "rounded-[14px] px-4"), GOLD_BG)}><GoldFill /><Txt as="span" className={cx("text-[14px] font-extrabold", ON_GOLD)}>{playing ? `❚❚ ${words.pause}` : `▶ ${words.play}`}</Txt></Go>
      <Txt as="b" className={cx("text-[14px] font-bold", auto ? GOLD : INK)}>{length}</Txt>
    </Box>
  );
}

/** ✦ Auto: the song as long as the clips */
export function AutoRow({ on, title, line, onPress }: { on: boolean; title: string; line: string; onPress: () => void }) {
  return (
    <Box className={cx("flex-row items-center gap-2.5 rounded-[14px] px-2.5 py-2", pick("bg-[rgba(var(--bx-gold-rgb),.1)]", "bg-accent/10"))}>
      <Box className="min-w-0 flex-1"><Txt as="b" className={cx("text-[14px] font-bold", INK)}>{`✦ ${title}`}</Txt><Txt as="span" className={cx("text-[11.5px] font-medium", DIM)}>{line}</Txt></Box>
      <Switch on={on} onPress={onPress} label={title} />
    </Box>
  );
}

/** 15 s · 30 s · 1 min · Custom (faded while Auto is on) */
export function LengthPicks({ picks, on, off, onPick, label }: { picks: readonly (readonly [number, string])[]; on: number | null; off: boolean; onPick: (n: number) => void; label: string }) {
  return (
    <Box label={label} className={cx("flex-row gap-1.5", off && "opacity-40")}>
      {picks.map(([n, t]) => { const here = !off && on === n; return (
        <Go key={n} pressed={here} disabled={off} onPress={() => onPick(n)} className={cx("h-[38px] flex-1 items-center justify-center", pick("flex! rounded-xl! border!", "overflow-hidden rounded-xl border"), here ? cx(GOLD_BG, pick("border-transparent!", "border-transparent")) : LINE)}>
          {here && <GoldFill />}<Txt as="span" className={cx("text-[12.5px] font-bold", here ? ON_GOLD : INK)}>{t}</Txt>
        </Go>); })}
    </Box>
  );
}

/** what happens, ticked (the start screens) */
export function StartChecks({ items }: { items: readonly string[] }) {
  return (
    <Box as="ul" className="gap-2 lg:gap-2.5">
      {items.map((t) => (
        <Box as="li" key={t} className="flex-row items-center gap-2.5">
          <Box hidden className="h-[18px] w-[18px] flex-none items-center justify-center rounded-full bg-[#2ee6b0]"><Txt as="span" className="text-[10px] font-black text-[#0a0910]">✓</Txt></Box>
          <Txt as="span" className={cx("flex-1 text-[14px] lg:text-[16px]", INK)}>{t}</Txt>
        </Box>
      ))}
    </Box>
  );
}
