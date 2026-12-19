import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { Box, Go, Grid, Txt, cx, pick, web } from "../tw";
import { useScreenKit, type Say } from "../screenKit";
import { useHome } from "../home/kit";
import { PANEL } from "../home/parts";

/** Explore (the mockup "Explore"): today's challenge, Reels made with Shubix (shared with their yes and approved) with
 * likes and "Remix with my clips", your week, trending songs, short tips and inviting friends. Only real data
 * (BE/api server/explore.ts); a part with nothing to show is left out. Written ONCE for the website
 * (app/explore/page.tsx) and the Android app (app/explore.tsx), inside each one's Home kit (its gradients); the
 * website's look is the master. Each platform gives the Reel's video tile, the ad, and its own storage. */
export interface ExploreData {
  challenge: { title: string; text?: string; song: string; endsAt: string | null; joined: number } | null;
  feed: { id: string; url: string; handle?: string | null; likes: number; liked: boolean }[];
  week: { days: boolean[]; streak: number } | null;
  songs: { id: string; name: string; artist?: string | null; uses: number; bpm?: number | null }[];
}
export interface ExploreProps {
  say: Say;
  data?: ExploreData;
  failed?: boolean;
  tips: { id: string; title?: string; text?: string }[];
  /** the Reel's picture (9:16): the website plays it under the mouse, the app when tapped (one player at a time) */
  Clip: ComponentType<{ url: string; label: string }>;
  /** an ad in the feed every 8 Reels (free plan only: the platform's ad decides) */
  Ad?: ComponentType;
  /** keeps the challenge joined, for the Create flow */
  remember: (title: string) => void;
  /** may this person like (signed in)? */
  canLike: boolean;
  like: (id: string) => Promise<{ liked: boolean; likes: number }>;
}
const AD_EVERY = 8;
const H2 = "font-display font-extrabold text-foreground";
const LINE = pick("border border-[var(--line1)]", "border border-foreground/10");

function countdown(endsAt: string | null, now: number) {
  if (!endsAt) return "";
  const left = Math.max(0, Date.parse(endsAt) - now), h = Math.floor(left / 3600_000), m = Math.floor(left / 60_000) % 60, s = Math.floor(left / 1000) % 60;
  return h >= 48 ? `${Math.floor(h / 24)}d ${h % 24}h` : [h, m, s].map((x) => String(x).padStart(2, "0")).join(":");
}

export function ExplorePage(p: ExploreProps) {
  const { say, data: d } = p, K = useScreenKit();
  return (
    <Box className={pick("mx-auto w-full max-w-6xl gap-6 pb-10", "gap-6")}>
      <Box as="header" className={cx(pick("sx-rise", ""), "gap-1.5")}>
        <Txt as="h1" className={cx(H2, "text-[30px] leading-[34px] tracking-[-0.6px] md:text-[38px] md:leading-[44px]")}>{say("explore.title")}</Txt>
        <Txt className="text-[15px] leading-[22px] text-muted">{say("explore.sub")}</Txt>
      </Box>
      {!d ? (p.failed ? <Txt className="text-muted">{say("common.error")}</Txt> : <K.Loader label={say("explore.title")} />) : (
        <Box className={pick("grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]", "gap-6")}>
          <Box className="min-w-0 gap-6">
            {d.challenge && <Challenge say={say} c={d.challenge} remember={p.remember} />}
            <Feed {...p} feed={d.feed} />
          </Box>
          <Box as="aside" className="gap-4">
            <Week say={say} week={d.week} />
            {d.songs.length > 0 && <Songs say={say} songs={d.songs} />}
            <Learn say={say} tips={p.tips} />
            <Invite say={say} />
          </Box>
        </Box>
      )}
    </Box>
  );
}

/** the challenge's gold Join button */
function GoldLink({ href, onPress, icon, title, big }: { href: string; onPress?: () => void; icon: string; title: string; big?: boolean }) {
  const K = useScreenKit(), { art } = useHome();
  return (
    <K.Link href={href} label={title} onPress={onPress} className={cx("flex-row items-center justify-center gap-2 self-start overflow-hidden rounded-[14px]", big ? "h-12 px-6" : "h-11 px-5",
      pick("inline-flex bg-[linear-gradient(140deg,#f5d88e,#ebc66e_50%,#d9a94e)] shadow-[0_16px_34px_-16px_rgba(235,198,110,.9)] transition-transform hover:-translate-y-0.5", ""))}>
      {!web && <art.Fill colors={["#f5d88e", "#ebc66e", "#d9a94e"]} angle={140} className="absolute inset-0" />}
      <Box className="flex-row items-center gap-2"><K.Icon name={icon} size={big ? 18 : 16} color="onAccent" /><Txt as="span" className={cx("font-extrabold text-[#1a1206]", big ? "text-[15px]" : "text-[14px]")}>{title}</Txt></Box>
    </K.Link>
  );
}

function Challenge({ say, c, remember }: { say: Say; c: NonNullable<ExploreData["challenge"]>; remember: (t: string) => void }) {
  const { art } = useHome(), [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!c.endsAt) return; const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [c.endsAt]);
  const left = countdown(c.endsAt, now), href = `/create/music${/^[0-9a-f]{24}$/.test(c.song) ? `?song=${c.song}` : ""}`;
  return (
    <Box as="section" label={say("explore.challengeTag")} className={cx("relative gap-2 overflow-hidden rounded-[24px] p-5", pick(
      "sx-rise border border-[color-mix(in_srgb,var(--accent)_35%,transparent)] bg-[radial-gradient(120%_120%_at_100%_0%,color-mix(in_srgb,#ff4f9a_26%,transparent),transparent_55%),radial-gradient(90%_90%_at_0%_100%,color-mix(in_srgb,#8b6cff_30%,transparent),transparent_60%),var(--surface)] md:p-7",
      "border border-accent/35"))}>
      {!web && <art.Fill colors={["rgba(139,108,255,.32)", "rgba(255,79,154,.22)", "rgba(235,198,110,.12)"]} angle={45} className="absolute inset-0" />}
      <Box className="flex-row flex-wrap items-center gap-2">
        <Txt as="span" className="text-[12px] font-extrabold uppercase tracking-[1.6px] text-accent">{`🔥 ${say("explore.challengeTag")}`}</Txt>
        {!!left && <Txt as="span" className="text-[12px] font-extrabold text-muted">{`· ${say("explore.endsIn", { t: left })}`}</Txt>}
      </Box>
      <Txt as="h2" className={cx(H2, "text-[26px] leading-[30px] tracking-[-0.5px] md:text-[32px] md:leading-[36px]")}>{c.title}</Txt>
      {!!c.text && <Txt className="max-w-[60ch] text-[15px] leading-[22px] text-muted">{c.text}</Txt>}
      <Box className="mt-2 flex-row flex-wrap items-center gap-3">
        <GoldLink big href={href} icon="plus" title={say("explore.join")} onPress={() => remember(c.title)} />
        {c.joined > 0 && <Txt as="span" className="text-[13px] font-semibold text-muted">{say("explore.joined", { n: c.joined })}</Txt>}
      </Box>
    </Box>
  );
}

function Feed({ say, feed, Clip, Ad, canLike, like }: ExploreProps & { feed: ExploreData["feed"] }) {
  const { art } = useHome(), K = useScreenKit();
  return (
    <Box as="section" label={say("explore.feed")} className="gap-3">
      <Txt as="h2" className={cx(H2, "text-[22px]")}>{say("explore.feed")}</Txt>
      {!feed.length ? (
        <Box className={cx(PANEL, "items-center gap-3 p-8")}>
          <Box className={cx("h-14 w-14 items-center justify-center overflow-hidden rounded-[18px]", pick("bg-[linear-gradient(140deg,#7a4dff,#c13bff)]", ""))}>
            {!web && <art.Fill colors={["#7a4dff", "#c13bff"]} angle={140} className="absolute inset-0" />}
            <art.Icon name="video" size={26} color="#ffffff" />
          </Box>
          <Txt className="max-w-[44ch] text-center text-[14px] leading-[21px] text-muted">{say("explore.empty")}</Txt>
          <Box className="flex-row justify-center self-stretch"><K.Button href="/create/music" icon="plus" title={say("nav.newReel")} /></Box>
        </Box>
      ) : (
        <>
          <Grid cols={{ base: 2, sm: 3 }} gap={12} className={pick("xl:grid-cols-4", "")}>
            {feed.slice(0, AD_EVERY).map((r) => <Item key={r.id} say={say} r={r} Clip={Clip} canLike={canLike} like={like} />)}
          </Grid>
          {/* then an ad, and the next eight, and so on */}
          {Array.from({ length: Math.ceil(feed.length / AD_EVERY) - 1 }, (_, k) => (
            <Box key={k} className="gap-3">
              {Ad && <Ad />}
              <Grid cols={{ base: 2, sm: 3 }} gap={12} className={pick("xl:grid-cols-4", "")}>
                {feed.slice((k + 1) * AD_EVERY, (k + 2) * AD_EVERY).map((r) => <Item key={r.id} say={say} r={r} Clip={Clip} canLike={canLike} like={like} />)}
              </Grid>
            </Box>
          ))}
        </>
      )}
    </Box>
  );
}

function Item({ say, r, Clip, canLike, like }: { say: Say; r: ExploreData["feed"][number]; Clip: ExploreProps["Clip"]; canLike: boolean; like: ExploreProps["like"] }) {
  const K = useScreenKit(), { art } = useHome();
  const [liked, setLiked] = useState(r.liked), [likes, setLikes] = useState(r.likes), [busy, setBusy] = useState(false);
  async function tap() {
    if (!canLike) { K.tell(say("explore.signInLike")); return; }
    if (busy) return;
    setBusy(true); const was = liked, n = likes; setLiked(!was); setLikes(n + (was ? -1 : 1));
    try { const x = await like(r.id); setLiked(x.liked); setLikes(x.likes); }
    catch (e) { setLiked(was); setLikes(n); K.tell(e instanceof Error ? e.message : String(e), "error"); }
    finally { setBusy(false); }
  }
  return (
    <Box as="article" className="gap-2">
      <Box className={cx("relative aspect-[9/16] w-full overflow-hidden rounded-[18px] bg-black", LINE)}>
        <Clip url={r.url} label={r.handle ? `@${r.handle}` : say("explore.feed")} />
        <Box hidden className={cx("pointer-events-none absolute inset-x-0 bottom-0 h-24", pick("bg-gradient-to-t from-black/75 to-transparent", ""))}>
          {!web && <art.Fill colors={["rgba(0,0,0,0)", "rgba(0,0,0,.75)"]} angle={180} className="absolute inset-0" />}
        </Box>
        {!!r.handle && <Txt as="span" className="pointer-events-none absolute bottom-2.5 left-2.5 text-[12.5px] font-bold text-white">{`@${r.handle}`}</Txt>}
        <Go pressed={liked} label={say("explore.like")} onPress={() => void tap()}
          className={cx("absolute bottom-2 right-2 h-8 flex-row items-center gap-1 rounded-[10px] px-2.5", pick("backdrop-blur transition-transform active:scale-90", ""), liked ? "bg-[#ff4f9a]" : "bg-black/45")}>
          <Txt as="span" className="text-[12px] font-extrabold text-white">{`♥ ${likes}`}</Txt>
        </Go>
      </Box>
      <K.Link href={`/create/copy?ref=${encodeURIComponent(r.url)}`} className={cx("h-9 flex-row items-center justify-center gap-1.5 rounded-full border",
        pick("inline-flex border-[color-mix(in_srgb,var(--foreground)_15%,transparent)] text-[12.5px] font-bold transition-colors hover:border-accent hover:text-accent", "border-foreground/15"))}>
        <K.Icon name="copy" size={14} color="foreground" /><Txt as="span" className="text-[12.5px] font-bold text-foreground">{say("explore.remix")}</Txt>
      </K.Link>
    </Box>
  );
}

function Week({ say, week }: { say: Say; week: ExploreData["week"] }) {
  const { art } = useHome(), letters = say("explore.days").split(",");
  return (
    <Box as="section" label={say("explore.week")} className={cx(PANEL, "gap-3 p-5")}>
      <Box className="flex-row items-center justify-between gap-2">
        <Txt as="h2" className={cx(H2, "min-w-0 shrink text-[18px]")}>{say("explore.week")}</Txt>
        {week && week.streak > 0 && (
          <Box className={cx("shrink-0 overflow-hidden rounded-[10px] px-3 py-1", pick("bg-[linear-gradient(90deg,#ebc66e,#ff4f9a)]", ""))}>
            {!web && <art.Fill colors={["#ebc66e", "#ff4f9a"]} angle={90} className="absolute inset-0" />}
            <Txt as="span" lines={1} className="text-[12px] font-extrabold text-[#1a1206]">{`🔥 ${say("explore.streak", { n: week.streak })}`}</Txt>
          </Box>
        )}
      </Box>
      {week ? (
        <>
          <Box className="flex-row justify-between">
            {week.days.map((on, i) => (
              <Box key={i} className="items-center gap-1">
                <Box className={cx("h-9 w-9 items-center justify-center overflow-hidden rounded-full", on ? pick("bg-[linear-gradient(140deg,#13b98a,#7be36a)]", "") : LINE)}>
                  {on && !web && <art.Fill colors={["#13b98a", "#7be36a"]} angle={140} className="absolute inset-0" />}
                  {on && <Txt as="span" className="text-[13px] font-extrabold text-white">✓</Txt>}
                </Box>
                <Txt as="span" className="text-[11px] font-bold text-muted">{letters[i] ?? ""}</Txt>
              </Box>
            ))}
          </Box>
          <Txt className="text-[13px] text-muted">{say("explore.weekHint")}</Txt>
        </>
      ) : <Txt className="text-[13px] text-muted">{say("explore.weekSignIn")}</Txt>}
    </Box>
  );
}

function Songs({ say, songs }: { say: Say; songs: ExploreData["songs"] }) {
  const K = useScreenKit();
  return (
    <Box as="section" label={say("explore.songs")} className={cx(PANEL, "gap-2.5 p-5")}>
      <Txt as="h2" className={cx(H2, "text-[18px]")}>{say("explore.songs")}</Txt>
      {songs.map((s, i) => (
        <Box key={s.id} className="flex-row items-center gap-3">
          <Txt as="b" className="w-5 font-display text-[18px] text-accent">{String(i + 1)}</Txt>
          <Box className="min-w-0 flex-1">
            <Txt as="b" lines={1} className="text-[14px] font-bold text-foreground">{`${s.name}${s.artist ? ` · ${s.artist}` : ""}`}</Txt>
            <Txt as="span" className="text-[12px] text-muted">{`${say("explore.songUses", { n: s.uses })}${s.bpm ? ` · ${s.bpm} BPM` : ""}`}</Txt>
          </Box>
          <K.Link href={`/create/music?song=${s.id}`} className={cx("h-8 justify-center rounded-[10px] border px-3", pick("inline-flex items-center border-[color-mix(in_srgb,var(--foreground)_15%,transparent)] hover:border-accent hover:text-accent", "border-foreground/15"))}>
            <Txt as="span" className="text-[12px] font-bold text-foreground">{say("explore.useSong")}</Txt>
          </K.Link>
        </Box>
      ))}
    </Box>
  );
}

/** the administrator's tips (Admin → CMS → Home → Tips for Better Reels), each shut until tapped */
function Learn({ say, tips }: { say: Say; tips: ExploreProps["tips"] }) {
  const list = tips.filter((t) => t.title).slice(0, 4);
  if (!list.length) return null;
  return (
    <Box as="section" label={say("explore.learn")} className={cx(PANEL, "gap-2 p-5")}>
      <Txt as="h2" className={cx(H2, "text-[18px]")}>{say("explore.learn")}</Txt>
      {list.map((t) => <Tip key={t.id} title={t.title!} body={t.text} />)}
    </Box>
  );
}
function Tip({ title, body }: { title: string; body?: string }): ReactNode {
  const [on, setOn] = useState(false);
  return (
    <Go pressed={on} onPress={() => setOn(!on)} className={cx("w-full gap-1.5 rounded-[14px] px-3.5 py-2.5 text-left", LINE)}>
      <Txt as="span" className="text-[13.5px] font-bold text-foreground">{`${on ? "▼" : "▶"} ${title}`}</Txt>
      {on && !!body && <Txt as="span" className="text-[13px] leading-[20px] text-muted">{body}</Txt>}
    </Go>
  );
}

function Invite({ say }: { say: Say }) {
  const K = useScreenKit(), { art } = useHome();
  return (
    <Box as="section" className={cx("relative gap-3 overflow-hidden rounded-[20px] p-5", pick("border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[linear-gradient(160deg,color-mix(in_srgb,var(--accent)_18%,var(--surface)),var(--surface))]", "border border-accent/30 bg-surface"))}>
      {!web && <art.Fill colors={["rgba(235,198,110,.18)", "rgba(235,198,110,0)"]} angle={160} className="absolute inset-0" />}
      <Txt as="b" className="text-[15px] font-extrabold text-foreground">{`🎁 ${say("explore.invite")}`}</Txt>
      {/* the website's: the accent button, its arrow after the words */}
      <K.Link href="/rewards" className={cx("h-10 flex-row items-center gap-2 self-start rounded-[14px] bg-accent px-5", pick("inline-flex", ""))}>
        <Txt as="span" className="text-[13.5px] font-extrabold text-on-accent">{`${say("explore.inviteButton")} →`}</Txt>
      </K.Link>
    </Box>
  );
}
