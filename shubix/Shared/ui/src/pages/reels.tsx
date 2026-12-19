import { useEffect, useState, type ComponentType, type ReactNode } from "react";
import { BackHandler, Vibration } from "react-native";
import { Box, Go, Grid, Txt, cx, pick, web } from "../tw";
import { useScreenKit, type Say } from "../screenKit";
import { useHome } from "../home/kit";
import { Eyebrow, H, PANEL } from "../home/parts";
import { SxChip, Slide, CARD } from "./look";

/** My Reels (like Instagram Edits' Projects): the Reels being made, kept on this device (All, Ready made by Shubix,
 * Drafts never made), and Saved, the finished Reels kept in the account (watch, download, publish, share a link,
 * delete). Many can be chosen and deleted at once. Written ONCE for the website (app/reels/page.tsx) and the Android app
 * (app/reels.tsx), inside each one's Home kit; the website's look is the master. Each platform gives its lists, the
 * cover picture, what opening, downloading, sharing and watching do. Every text: Admin → CMS → My Reels. */
export type ReelStatus = "ready" | "draft" | "manual";
export interface DraftItem { id: string; name: string; thumb?: string | null; dur: number; status: ReelStatus; talk?: boolean; two?: boolean; edited: string }
export interface SavedItem { id: string; name: string; thumb?: string | null; dur: number; shared: boolean; line: string }
export type ReelsTab = "all" | "ready" | "drafts" | "saved";
export interface ReelsProps {
  say: Say;
  drafts: DraftItem[] | null;
  saved: { reels: SavedItem[]; usage: { used: number; limit: number; keepDays?: number } } | null;
  savedError?: string | null;
  retrySaved: () => void;
  tab: ReelsTab;
  setTab: (t: ReelsTab) => void;
  /** the cover: the picture (3:4), its length; `children` over it */
  Cover: ComponentType<{ thumb?: string | null; dur: number; children?: ReactNode }>;
  /** a draft: its link (website) or what a press does (app), and its ⋯ menu */
  draftHref?: (d: DraftItem) => string;
  openDraft?: (d: DraftItem) => void;
  DraftMenu: ComponentType<{ d: DraftItem; remove: () => void }>;
  removeDraft: (id: string) => Promise<void>;
  /** the drafts gone (the list reads again, or drops them) */
  draftsGone: (ids: string[]) => void;
  /** a saved Reel: watch (a link on the website, a player in the app), download, publish, share its link, delete */
  watchHref?: (r: SavedItem) => string;
  watch?: (r: SavedItem) => Promise<void>;
  downloadHref?: (r: SavedItem) => string;
  download?: (r: SavedItem) => Promise<string | void>;
  publish: (r: SavedItem) => void;
  share: (r: SavedItem) => Promise<string | void>;
  removeSaved: (id: string) => Promise<void>;
  savedGone: (ids: string[]) => void;
  /** how many deletions at once (the website a few; the phone's list is one file: one after another) */
  together?: number;
  ad?: ReactNode;
  /** over the page: the player, the publish panel */
  children?: ReactNode;
}
const TAG: Record<ReelStatus, [string, string, string]> = {
  ready: ["reels.tagReady", "bg-success/15", "text-success"],
  draft: ["reels.tagDraft", "bg-accent/15", "text-accent"],
  manual: ["reels.tagManual", "bg-[#b9a6ff]/15", "text-[#b9a6ff]"],
};
const COLS = { base: 2, sm: 3, md: 4, lg: 5 };
const words = (e: unknown, or: string) => (e instanceof Error && e.message ? e.message : or);

export function ReelsPage(p: ReelsProps) {
  const { say, drafts, saved, tab } = p, { art } = useHome();
  const ready = drafts?.filter((d) => d.status !== "draft"), notMade = drafts?.filter((d) => d.status === "draft");
  const shown = tab === "ready" ? ready : tab === "drafts" ? notMade : drafts;
  const used = saved?.usage.used, limit = saved?.usage.limit;
  const stats: [string, string, string][] = [
    ["projects", say("reels.drafts"), notMade ? String(notMade.length) : "–"],   // (as the Drafts tab: it counted every Reel)
    ["upload", say("reels.saved"), saved ? String(saved.reels.length) : "–"],
    ["reels", say("reels.spaceTitle"), used !== undefined && limit ? say("reels.space", { used, limit }) : "–"],
  ];
  const tabs: [ReelsTab, string, number | undefined][] = [["all", say("reels.all"), drafts?.length], ["ready", say("reels.ready"), ready?.length], ["drafts", say("reels.drafts"), notMade?.length], ["saved", say("reels.saved"), saved?.reels.length]];
  const K = useScreenKit();
  return (
    <Box className={pick("mx-auto w-full max-w-6xl gap-5 md:gap-6", "gap-4")}>
      <Box as="header" className={cx(pick("sx-rise", ""), "flex-row flex-wrap items-end justify-between gap-4")}>
        <Box className="min-w-0 gap-2">
          <Eyebrow>{say("reels.welcome")}</Eyebrow>
          <H as="h1" size={[30, 4.4, 48]} lh={1.02} className="tracking-[-0.9px]">{say("nav.reels")}</H>
          <Txt className="text-[14px] text-muted md:text-[15px]">{say("reels.sub")}</Txt>
        </Box>
        {web && <Box className="max-md:hidden"><art.Button title={`+ ${say("nav.newReel")}`} href="/create/music" /></Box>}
      </Box>
      <Box className={pick("sx-rise sx-d1 grid grid-cols-3 gap-2.5 md:gap-4", "flex-row gap-2.5")}>
        {stats.map(([icon, label, value]) => (
          <Box key={label} className={cx(PANEL, "min-w-0 flex-row items-center gap-3 p-3 md:p-4", pick("", "flex-1"))}>
            {web && <Box className="h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] max-sm:hidden"><K.Icon name={icon} size={19} color="accent" /></Box>}
            <Box className="min-w-0 flex-1">
              <Txt as="span" lines={1} className="text-[11.5px] font-semibold text-muted">{label}</Txt>
              <Txt as="b" className="font-display text-[15px] font-extrabold leading-[19px] text-foreground sm:text-[17px] md:text-[20px] md:leading-[24px]">{value}</Txt>
            </Box>
          </Box>
        ))}
      </Box>
      {p.ad}
      <Slide label={say("nav.reels")}>
        {tabs.map(([k, label, n]) => <SxChip key={k} on={tab === k} onPress={() => p.setTab(k)} label={label} count={n} />)}
      </Slide>
      <Box>
        {tab !== "saved" ? <Drafts {...p} list={shown ?? null} filtered={tab !== "all" && !!drafts?.length} /> : <Saved {...p} />}
      </Box>
      {/* the trend band: the turning ring, beats, the title and line, the gold button */}
      <Go href="/create/copy" label={say("reels.trendTitle")}>
        <art.Ring>
          <Box className={pick("flex-row flex-wrap items-center gap-4 p-5 md:p-6", "gap-4 p-5")}>
            <art.Beats count={8} />
            <Box className="min-w-0 flex-1 gap-1">
              <Txt as="b" className="font-display text-[18px] font-extrabold text-foreground md:text-[20px]">{say("reels.trendTitle")}</Txt>
              <Txt as="span" className="text-[13.5px] text-muted">{say("reels.trendText")}</Txt>
            </Box>
            <Box className={cx("h-9 justify-center self-start overflow-hidden rounded-[14px] px-3.5", pick("sx-btn sx-btn-gold sx-btn-sm", ""))}>
              {!web && K.Gold && <K.Gold />}
              <Txt as="span" className={pick("", "text-[13px] font-bold text-[#1a1405]")}>{`${say("reels.trendButton")} →`}</Txt>
            </Box>
          </Box>
        </art.Ring>
      </Go>
      {p.children}
    </Box>
  );
}

const MakeReel = ({ say }: { say: Say }) => { const K = useScreenKit(); return <K.Button icon="plus" title={say("reels.makeReel")} href="/create/music" />; };

/** Choosing many at once: Select (or a long press in the app), tap the Reels (or Select all), delete them in one go.
 * The ones that could not be deleted stay chosen. */
function useSelect(ids: string[], remove: (id: string) => Promise<void>, gone: (ids: string[]) => void, together: number) {
  const K = useScreenKit();
  const [on, setOn] = useState(false), [picked, setPicked] = useState<string[]>([]), [left, setLeft] = useState<number | null>(null);
  const chosen = picked.filter((id) => ids.includes(id)), all = ids.length > 0 && chosen.length === ids.length;
  const stop = () => { setOn(false); setPicked([]); };
  // the phone's Back leaves choosing first (as the gallery), not the page
  useEffect(() => {
    if (web || !on) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { if (left === null) stop(); return true; });
    return () => sub.remove();
  }, [on, left]);
  const toggle = (id: string) => setPicked((x) => (x.includes(id) ? x.filter((y) => y !== id) : [...x, id]));
  async function del() {
    const n = chosen.length;
    if (!n || left !== null) return;
    if (!(await K.confirm({ title: `Delete ${n} Reel${n === 1 ? "" : "s"}?`, body: "They are gone for good. This cannot be undone.", ok: `Delete ${n}`, danger: true }))) return;
    const failed: string[] = [], ok: string[] = [], queue = [...chosen];
    setLeft(n);
    const worker = async () => { for (let id = queue.shift(); id; id = queue.shift()) { try { await remove(id); ok.push(id); } catch { failed.push(id); } setLeft((x) => (x ?? 1) - 1); } };
    await Promise.all(Array.from({ length: Math.max(1, together) }, worker));
    setLeft(null); gone(ok); setPicked(failed);
    if (failed.length) K.tell(`${failed.length} of ${n} could not be deleted. Please try again.`, "error");
    else { K.tell(`${n} Reel${n === 1 ? "" : "s"} deleted.`, "success"); stop(); }
  }
  const busy = left !== null;
  const bar = !ids.length ? null : !on
    ? <Box className="flex-row justify-end"><K.Button size="sm" variant="secondary" icon="check" title="Select" onPress={() => setOn(true)} /></Box>
    : (
      <Box className={cx("flex-row flex-wrap items-center gap-2 rounded-2xl border bg-surface p-2", pick("sticky top-[72px] z-20 border-border shadow-lg lg:top-2", "border-accent/30"))}>
        <K.IconButton icon="close" plain label="Cancel" onPress={() => !busy && stop()} />
        <Txt as="b" lines={1} className="min-w-0 flex-1 px-1 text-[13px] font-bold text-foreground">{busy ? `Deleting… ${left} left` : `${chosen.length} selected`}</Txt>
        <K.Button size="sm" variant="secondary" disabled={busy} title={all ? "Select none" : "Select all"} onPress={() => setPicked(all ? [] : ids)} />
        <K.Button size="sm" variant="danger" icon="trash" loading={busy} disabled={!chosen.length} title={`Delete${chosen.length ? ` (${chosen.length})` : ""}`} onPress={() => void del()} />
      </Box>
    );
  // a long press on a Reel (the app, as the phone's gallery): choosing starts with that Reel ticked
  const start = (id: string) => { if (busy) return; if (!web) Vibration.vibrate(15); setOn(true); setPicked((x) => (x.includes(id) ? x : [...x, id])); };
  return { on, bar, has: (id: string) => chosen.includes(id), toggle, start, busy };
}
type Select = ReturnType<typeof useSelect>;

/** over a Reel's card while choosing: the whole card is the tick */
function SelectOver({ sel, id, name }: { sel: Select; id: string; name: string }) {
  const K = useScreenKit();
  if (!sel.on) return null;
  const on = sel.has(id);
  return (
    <Go pressed={on} label={`Select ${name}`} disabled={sel.busy} onPress={() => sel.toggle(id)}
      className={cx("absolute inset-0 z-10 rounded-2xl", on ? pick("bg-accent/20 outline-2 outline-accent", "border-[3px] border-accent bg-accent/15") : pick("", "bg-black/10"))}>
      <Box className={cx("absolute left-2 top-2 h-7 w-7 items-center justify-center rounded-full border-2", on ? "border-white bg-accent" : "border-white bg-black/45")}>
        {on && <K.Icon name="check" size={15} stroke={3} color="onAccent" />}
      </Box>
    </Go>
  );
}

function Drafts(p: ReelsProps & { list: DraftItem[] | null; filtered: boolean }) {
  const { say, list } = p, K = useScreenKit();
  const sel = useSelect((list ?? []).map((d) => d.id), p.removeDraft, p.draftsGone, p.together ?? 1);
  async function remove(d: DraftItem) {
    if (!(await K.confirm({ title: say("reels.deleteDraftTitle", { name: d.name }), body: say("reels.deleteDraftText"), ok: say("reels.delete"), danger: true }))) return;
    try { await p.removeDraft(d.id); p.draftsGone([d.id]); K.tell(say("reels.deleted", { name: d.name }), "success"); }
    catch { K.tell(say("reels.deleteFailed"), "error"); }
  }
  if (list === null) return <K.Loader />;
  if (!list.length) return p.filtered ? <Txt className="py-8 text-center text-[14px] text-muted">{say("reels.noneHere")}</Txt>
    : <K.Empty icon="projects" title={say("reels.noDrafts")} hint={say("reels.noDraftsText")} action={<MakeReel say={say} />} />;
  return (
    <Box className="gap-3">
      {sel.bar}
      <Grid cols={COLS} gap={12} className={pick("md:gap-4", "")}>
        {list.map((d) => {
          const [k, bg, fg] = TAG[d.status], href = p.draftHref?.(d), go = p.openDraft ? () => p.openDraft!(d) : undefined;
          return (
            <Box key={d.id} as="article" className={cx("relative min-w-0 gap-2", pick("group", ""))}>
              <Go href={href} onPress={go} onHold={() => sel.start(d.id)} label={say("reels.open", { name: d.name })}><p.Cover thumb={d.thumb} dur={d.dur} /></Go>
              <SelectOver sel={sel} id={d.id} name={d.name} />
              <Box className="flex-row items-start gap-1">
                <Go href={href} onPress={go} className="min-w-0 flex-1">
                  <Txt as="b" lines={1} className={cx("text-[13.5px] font-bold text-foreground", pick("group-hover:text-accent", ""))}>{d.name}</Txt>
                  <Box className="min-w-0 flex-row items-center gap-1.5 overflow-hidden">
                    <Box className={cx("shrink-0 rounded-md px-1.5 py-px", bg)}><Txt as="span" className={cx("text-[10px] font-extrabold uppercase tracking-[0.6px]", fg)}>{say(k)}</Txt></Box>
                    {d.talk && <K.Badge>{say("reels.talking")}</K.Badge>}
                    {d.two && <K.Badge>{say("reels.versions")}</K.Badge>}
                    <Txt as="span" lines={1} className="min-w-0 shrink text-[11.5px] text-muted">{say("reels.edited", { when: d.edited })}</Txt>
                  </Box>
                </Go>
                <p.DraftMenu d={d} remove={() => void remove(d)} />
              </Box>
            </Box>
          );
        })}
      </Grid>
    </Box>
  );
}

function Saved(p: ReelsProps) {
  const { say, saved } = p, K = useScreenKit(), { art } = useHome();
  const sel = useSelect((saved?.reels ?? []).map((r) => r.id), p.removeSaved, p.savedGone, p.together ?? 1);
  if (p.savedError) return <Box className="gap-2"><K.ErrorBanner message={p.savedError} /><Box className="self-start"><K.Button size="sm" variant="secondary" title={say("common.retry")} onPress={p.retrySaved} /></Box></Box>;
  if (!saved) return <K.Loader />;
  const { reels, usage } = saved, share = Math.min(100, (usage.used / Math.max(1, usage.limit)) * 100);
  return (
    <Box className="gap-4">
      <Box label={say("reels.spaceTitle")} className={cx(CARD, "gap-2.5", pick("sm:flex-row sm:items-center sm:gap-5", ""))}>
        <Box className="min-w-0 flex-1 gap-2">
          <Box className="flex-row items-baseline justify-between gap-2">
            <Txt as="b" className="text-[14px] font-bold text-foreground">{say("reels.spaceTitle")}</Txt>
            <Txt as="span" className="text-[12.5px] text-muted">{say("reels.space", { used: usage.used, limit: usage.limit })}</Txt>
          </Box>
          <Box className="h-2 overflow-hidden rounded-full bg-surface-2">
            <Box className={cx("h-full overflow-hidden rounded-full", share > 85 ? "bg-warning" : pick("[background:var(--gold-gradient)]", ""))} style={{ width: `${Math.max(share, usage.used ? 3 : 0)}%` }}>
              {share <= 85 && !web && <art.Fill colors={["#f5d88e", "#ebc66e", "#d9a94e"]} angle={90} />}
            </Box>
          </Box>
          {!!usage.keepDays && <Txt className="text-[11.5px] text-muted">{say("reels.keepDays", { days: usage.keepDays })}</Txt>}
        </Box>
        {web && <Box className="self-start sm:self-center"><K.Button href="/pricing" size="sm" variant="secondary" icon="crown" title={say("reels.moreSpace")} /></Box>}
      </Box>
      {!reels.length ? <K.Empty icon="upload" title={say("reels.noSaved")} hint={say("reels.noSavedText")} action={<MakeReel say={say} />} /> : (
        <Box className="gap-3">
          {sel.bar}
          <Grid cols={COLS} gap={12} className={pick("md:gap-4", "")}>
            {reels.map((r) => <SavedCard key={r.id} {...p} r={r} sel={sel} />)}
          </Grid>
        </Box>
      )}
    </Box>
  );
}

function SavedCard(p: ReelsProps & { r: SavedItem; sel: Select }) {
  const { say, r, sel } = p, K = useScreenKit();
  const [busy, setBusy] = useState(false), [note, setNote] = useState<string | null>(null);
  const flash = (s: string) => { setNote(s); setTimeout(() => setNote(null), 2500); };
  const run = async (work: () => Promise<string | void>) => { setBusy(true); try { const s = await work(); if (s) flash(s); } catch (e) { flash(words(e, say("reels.failed"))); } finally { setBusy(false); } };
  async function remove() {
    if (!(await K.confirm({ title: say("reels.deleteDraftTitle", { name: r.name }), body: say("reels.deleteSavedText"), ok: say("reels.delete"), danger: true }))) return;
    await run(async () => { await p.removeSaved(r.id); p.savedGone([r.id]); K.tell(say("reels.deleted", { name: r.name }), "success"); });
  }
  const tool = "h-8 flex-1 items-center justify-center rounded-lg";
  return (
    <Box as="article" className={cx("relative min-w-0 gap-2", pick("group", ""))}>
      <Go href={p.watchHref?.(r)} onPress={p.watch ? () => void run(() => p.watch!(r)) : undefined} onHold={() => sel.start(r.id)} label={say("reels.watch", { name: r.name })}>
        <p.Cover thumb={r.thumb} dur={r.dur}>{r.shared && <Box className="absolute right-2 top-2"><K.Badge icon="share">{say("reels.linkOn")}</K.Badge></Box>}</p.Cover>
      </Go>
      <SelectOver sel={sel} id={r.id} name={r.name} />
      <Box className="min-w-0">
        <Txt as="b" lines={1} className="text-[13.5px] font-bold text-foreground">{r.name}</Txt>
        <Txt as="span" lines={1} className="text-[11.5px] text-muted">{r.line}</Txt>
      </Box>
      <Box className="flex-row items-center gap-1 rounded-xl border border-border bg-surface p-1">
        <Go href={p.downloadHref?.(r)} onPress={p.download ? () => void run(() => p.download!(r)) : undefined} disabled={busy} label={`${say("reels.download")} ${r.name}`}
          className={cx(tool, pick("transition-colors hover:bg-accent/10 hover:text-accent", ""))}><K.Icon name="download" size={15} color="foreground" /></Go>
        <Go onPress={() => p.publish(r)} disabled={busy} label={`Publish ${r.name} to Instagram or YouTube`} className={cx(tool, pick("hover:bg-accent/10", ""))}><K.Icon name="send" size={15} color="foreground" /></Go>
        <Go onPress={() => void run(() => p.share(r))} disabled={busy} label={`${say("reels.share")}: ${r.name}`} className={cx(tool, pick("hover:bg-accent/10", ""))}><K.Icon name="share" size={15} color="foreground" /></Go>
        <Go onPress={() => void remove()} disabled={busy} label={`${say("reels.delete")} ${r.name}`} className={cx(tool, pick("hover:bg-danger/10", ""))}><K.Icon name="trash" size={15} color="danger" /></Go>
      </Box>
      {busy && !web && <K.Loader small />}
      {!!note && <Txt as="span" className="text-[11.5px] font-semibold text-accent">{note}</Txt>}
    </Box>
  );
}
