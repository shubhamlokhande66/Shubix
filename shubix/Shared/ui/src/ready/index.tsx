import type { ComponentType, ReactNode } from "react";
import { Box, Go, Txt, cx, pick, web } from "../tw";

/** Your Reel is ready: after Making, Shubix's Reel first, Export and Edit in the editor (a copy); once an edit is kept,
 * two versions (✦ Shubix AI / ✎ My edit). Written ONCE for the website (FE/web-app/components/editor/ReadyScreen.tsx)
 * and the Android app (components/organisms/EditorParts.tsx ReadyPanel); the website's look is the master. Here: the
 * words and buttons under the picture, the versions, What Shubix did. Each platform keeps its picture (the studio's
 * canvas, the phone's player) and its page round it. Who made it (`made`) and what was done to a talk (`talk`) come from
 * the shared flow (Shared/core make-flow.ts madeBy, talk-style.ts), which each platform reads from its own copy. */
export type ReadyMade = { versions: readonly [string, string] | string[]; tag: string; title: string; line: string };
/** a Talking Reel: the parts kept along the video [from, to], its length, and its two lines (talkBeforeAfter, talkDidLine) */
export type ReadyTalkDone = { kept: [number, number][]; total: number; before: string; did: string };
export interface ReadyArt {
  /** the app's gold fill behind a gold button (a gradient); the website's buttons are bg-gold and need none */
  Gold?: ComponentType;
}
type Say = (s: string, v?: Record<string, string | number>) => string;
const same: Say = (s, v) => (v ? s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? "")) : s);

/** 0:24 (as the editor shows it: 2.9 s is 0:03) */
const mmss = (t: number) => { const s = Math.max(0, Math.floor(t + 0.05)); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

const C = {
  goldBtn: pick("bg-gold shadow-[0_8px_22px_-8px_rgba(217,164,65,.7)]", "overflow-hidden"),
  onGold: pick("text-[#1a1405]", "text-on-accent"),
  line: pick("border border-foreground/15 hover:bg-foreground/5", "border border-foreground/15"),
  card: pick("bg-accent/8", "bg-accent/[0.08]"),
};
const goldShadow = web ? undefined : { shadowColor: "#d9a441", shadowOpacity: 0.7, shadowRadius: 11, elevation: 8 };

/** ✦ Shubix AI · ✎ My edit: which one is watched and exported */
export function ReadyVersions({ on, show, made: m, t = same, className }: { on: "ai" | "mine"; show: (w: "ai" | "mine") => void; made: ReadyMade; t?: Say; className?: string }) {
  const seg = (w: "ai" | "mine", label: string) => (
    <Go key={w} pressed={on === w} onPress={() => show(w)} className={cx("h-10 flex-1 items-center justify-center rounded-[11px]", on === w ? "border border-accent/60 bg-accent/15" : "opacity-70")}>
      <Txt as="span" className={cx("text-[13px] font-extrabold", on === w ? "text-accent" : "text-foreground")}>{t(label)}</Txt>
    </Go>
  );
  return (
    <Box label={t("Version")} className={cx("flex-none flex-row gap-1.5 rounded-[14px] bg-foreground/[0.06] p-1", className)}>
      {seg("ai", m.versions[0])}{seg("mine", m.versions[1])}
    </Box>
  );
}

/** What Shubix did to the talk (board TV-Phone 7): before and after, the parts kept along the video, the pauses cut in red */
export function ReadyTalk({ d, t = same }: { d: ReadyTalkDone; t?: Say }) {
  const gaps: [number, number][] = [];
  let at = 0;
  for (const [a, b] of d.kept) { if (a - at > 0.05) gaps.push([at, a]); at = Math.max(at, b); }
  if (d.total - at > 0.05) gaps.push([at, d.total]);
  return (
    <Box className={cx("gap-2 rounded-[14px] border border-accent/35 p-2.5", C.card)}>
      <Box className="flex-row items-center gap-2">
        <Txt as="b" className="flex-1 text-[14px] font-extrabold">{t("What Shubix did")}</Txt>
        <Box className="rounded-[8px] bg-[#2ee6b0]/15 px-2 py-0.5"><Txt as="span" className="text-[12px] font-extrabold text-[#2ee6b0]">{d.before}</Txt></Box>
      </Box>
      <Box hidden className="h-[22px] overflow-hidden rounded-[7px] bg-[rgba(235,198,110,.55)]">
        {d.total > 0 && gaps.map(([a, b]) => (
          <Box key={a} className={cx("absolute inset-y-0", pick("bg-[repeating-linear-gradient(135deg,rgba(255,107,107,.7)_0_4px,transparent_4px_8px)]", "bg-[rgba(255,107,107,.75)]"))}
            style={{ left: `${(a / d.total) * 100}%`, width: `${Math.max(0.4, ((b - a) / d.total) * 100)}%` }} />
        ))}
      </Box>
      <Txt className="text-[11.5px] text-muted">{t(d.did || "Every take kept in order")}</Txt>
    </Box>
  );
}

/** under the picture: (the versions), who made it, its length and shots, Export, Edit, the note, (the extra cards),
 * and Want something changed? ✦ Chat. `versions`: draw the versions here (the website draws them over the picture on
 * a phone); `extra`: the website's Match card. */
export function ReadyPanel({ art = {}, made: m, two, on, dur, shots, talk, beat = true, versions = true, extra, onShow, onExport, onEdit, onChat, t = same, className }: {
  art?: ReadyArt; made: ReadyMade; two: boolean; on: "ai" | "mine"; dur: number; shots: number; talk?: ReadyTalkDone | null; /** cut on a song's beats (not a story or a talk) */ beat?: boolean; versions?: boolean | string; extra?: ReactNode;
  onShow: (w: "ai" | "mine") => void; onExport: () => void; onEdit: () => void; onChat: () => void; t?: Say; className?: string }) {
  const mine = on === "mine", G = art.Gold;
  const btn = "h-12 flex-row items-center justify-center gap-1.5 rounded-[14px]";
  return (
    <Box className={cx("gap-2.5 lg:gap-4", className)}>
      {two && versions && <ReadyVersions on={on} show={onShow} made={m} t={t} className={typeof versions === "string" ? versions : undefined} />}
      {web && <Txt as="span" className="hidden self-start rounded-full bg-accent/15 px-2.5 py-1 text-[11.5px] font-extrabold text-accent lg:flex">{t(m.tag)}</Txt>}
      <Box className="items-center gap-0.5 lg:items-start">
        <Txt as="h2" className="text-center font-display text-[21px] font-extrabold lg:text-left lg:text-[38px] lg:leading-[40px]">{t(m.title)}</Txt>
        <Txt className="text-center text-[12.5px] text-muted lg:text-left lg:text-[15px]">
          {mmss(dur)} · {t(talk || !beat ? (shots === 1 ? "{n} shot" : "{n} shots") : shots === 1 ? "{n} shot on the beat" : "{n} shots on the beat", { n: String(shots) })} · {t(m.line)}
        </Txt>
      </Box>
      <Box className="gap-2 lg:flex-row">
        <Go onPress={onExport} className={cx(btn, "lg:flex-1", C.goldBtn)} style={goldShadow}>
          {G && <G />}<Txt as="span" className={cx("text-[15px] font-extrabold", C.onGold)}>{t(two ? (mine ? "Export my edit" : "Export this one") : "Export")}</Txt>
        </Go>
        <Go onPress={onEdit} className={cx(btn, "lg:flex-1", C.line)}>
          <Txt as="span" className="text-[15px] font-extrabold">{t(mine ? "✎ Edit again" : "✎ Edit in the editor")}</Txt>
        </Go>
      </Box>
      <Txt className="text-center text-[11.5px] text-muted lg:text-left lg:text-[12.5px]">
        {t(!two ? "Editing makes your own copy. Shubix's Reel stays as it is." : mine ? "Both versions are kept. Pick one above to watch or export it." : "Keeping a new edit replaces My edit. Shubix's Reel stays as it is.")}
      </Txt>
      {!mine && extra}
      {talk && !mine && <ReadyTalk d={talk} t={t} />}
      <Box className={cx("flex-row items-center gap-2.5 rounded-[14px] border border-accent/35 p-2.5", C.card)}>
        <Box hidden className={cx("h-8 w-8 flex-none items-center justify-center rounded-[10px]", C.goldBtn)}>{G && <G />}<Txt as="span" className={cx("text-[14px] font-extrabold", C.onGold)}>✦</Txt></Box>
        <Box className="min-w-0 flex-1">
          <Txt as="b" className="text-[13px] font-bold">{t("Want something changed?")}</Txt>
          <Txt as="span" className="text-[11.5px] text-muted">{t("Tell Shubix AI in your words: \"slow the sunset\"")}</Txt>
        </Box>
        <Go onPress={onChat} className={cx("h-8 flex-none items-center justify-center rounded-[10px] px-3", C.goldBtn)}>
          {G && <G />}<Txt as="span" className={cx("text-[12px] font-extrabold", C.onGold)}>{t("✦ Chat")}</Txt>
        </Go>
      </Box>
    </Box>
  );
}
