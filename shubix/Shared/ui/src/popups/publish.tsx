import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Box, Go, GoldFill, Txt, cx, pick } from "../tw";
import { useScreenKit } from "../screenKit";

/** Publish a saved Reel to the person's own Instagram (a Reel) and YouTube (a Short), written ONCE for the website
 * (components/organisms/PublishDialog.tsx) and the Android app (PublishPanel.tsx): the accounts, the title and caption
 * (Shubix AI can write it), now or at a time, and this Reel's posts with their state and, once up, their figures.
 * Connecting an account and choosing the time are the platform's own (`api.connect`, `when`). */
export type SocialId = "youtube" | "instagram";
export interface SocialAccount { id: SocialId; ready: boolean; connected: boolean; name: string; needsReconnect: boolean }
export interface SocialItem { id: string; platform: SocialId; reelId: string; at: string; status: "scheduled" | "working" | "published" | "failed" | "cancelled"; step: string; url: string; error: string; stats: { views?: number; likes?: number; comments?: number } | null }
export interface PublishApi {
  read: () => Promise<{ platforms: SocialAccount[]; posts: SocialItem[] }>;
  connect: (p: SocialId) => Promise<void>;
  disconnect: (p: SocialId) => Promise<unknown>;
  publish: (b: { reelId: string; platforms: SocialId[]; caption: string; title: string; at: string | null }) => Promise<unknown>;
  cancel: (id: string) => Promise<unknown>;
  caption: (about: string, p: SocialId) => Promise<{ title: string; caption: string }>;
  why: (e: unknown) => string;
}
export const SOCIAL_NAME: Record<SocialId, string> = { youtube: "YouTube Shorts", instagram: "Instagram Reels" };
export const POST_STATUS: Record<SocialItem["status"], { label: string; tone: "neutral" | "success" | "danger" | "brand" }> = {
  scheduled: { label: "Scheduled", tone: "neutral" }, working: { label: "Publishing…", tone: "brand" }, published: { label: "Published", tone: "success" },
  failed: { label: "Failed", tone: "danger" }, cancelled: { label: "Cancelled", tone: "neutral" },
};
/** a figure, short: 950, 1.2K, 3.4M (none yet: –) */
export const shortCount = (x?: number) => (x === undefined ? "–" : x >= 1e6 ? `${(x / 1e6).toFixed(1)}M` : x >= 1e3 ? `${(x / 1e3).toFixed(1)}K` : String(x));
/** a post is on its way (or due within a minute): the panel asks again, which also moves the work on */
export const moving = (p: Pick<SocialItem, "status" | "at">, now: number) => p.status === "working" || (p.status === "scheduled" && new Date(p.at).getTime() <= now + 60_000);
export const TOO_SOON = "Choose a time at least 5 minutes from now.";
export const tooSoon = (at: Date, now: number) => !(at.getTime() >= now + 5 * 60_000);

/** (`api`: the same object every time, or the panel reads again and again) */
export function usePublish(api: PublishApi, reel: { id: string; name: string } | null) {
  const [platforms, setPlatforms] = useState<SocialAccount[] | null>(null), [posts, setPosts] = useState<SocialItem[]>([]), [picked, setPicked] = useState<SocialId[]>([]);
  const [title, setTitle] = useState(reel?.name ?? ""), [caption, setCaption] = useState(""), [busy, setBusy] = useState<"" | "post" | "ai" | SocialId>(""), [error, setError] = useState<string | null>(null);
  const load = useCallback(async (first = false) => {
    try {
      const s = await api.read();
      setPlatforms(s.platforms); setPosts(s.posts); setError(null);
      if (first) setPicked(s.platforms.filter((p) => p.connected).map((p) => p.id));
    } catch (e) { setError(api.why(e)); }
  }, [api]);
  const id = reel?.id;
  useEffect(() => { if (id) void Promise.resolve().then(() => load(true)); }, [id, load]);
  useEffect(() => {
    if (!id || !posts.some((p) => p.reelId === id && moving(p, Date.now()))) return;
    const t = setTimeout(() => void load(), 4000);
    return () => clearTimeout(t);
  }, [id, posts, load]);
  const run = async (what: typeof busy, work: () => Promise<unknown>) => {
    setBusy(what); setError(null);
    try { await work(); return true; } catch (e) { setError(api.why(e)); return false; } finally { setBusy(""); }
  };
  return {
    platforms, mine: posts.filter((p) => p.reelId === id), picked, title, setTitle, caption, setCaption, busy, error, connected: platforms?.filter((p) => p.connected) ?? [],
    toggle: (p: SocialId) => setPicked((x) => (x.includes(p) ? x.filter((y) => y !== p) : [...x, p])),
    connect: (p: SocialId) => run(p, () => api.connect(p)),
    disconnect: (p: SocialId) => run(p, async () => { await api.disconnect(p); await load(true); }),
    cancel: (post: string) => run("post", async () => { await api.cancel(post); await load(); }),
    write: () => run("ai", async () => {
      if (!reel) return;
      const r = await api.caption([title, caption].filter(Boolean).join(". ").trim() || reel.name, picked[0] ?? "instagram");
      setTitle(r.title || title); setCaption(r.caption);
    }),
    async post(at: Date | null) {
      if (!reel || !picked.length) return false;
      if (at && tooSoon(at, Date.now())) { setError(TOO_SOON); return false; }
      return run("post", async () => { await api.publish({ reelId: reel.id, platforms: picked, caption, title, at: at ? at.toISOString() : null }); await load(); });
    },
  };
}
export type PublishState = ReturnType<typeof usePublish>;

/** `when`: the platform's way to choose the time; `later`: a time is chosen (the button says Schedule) */
export function PublishBody({ p, when, later, onPost }: { p: PublishState; when: ReactNode; later: boolean; onPost: () => void }) {
  const K = useScreenKit(), any = !!p.busy;
  return (
    <Box className="gap-4">
      {!p.platforms && !p.error && <K.Loader />}
      {p.platforms && (
        <Box as="section" label="Accounts" className="gap-2">
          {p.platforms.map((a) => (
            <Box key={a.id} className="flex-row items-center gap-2 rounded-xl border border-border p-2.5">
              {a.connected ? (
                <Go role="checkbox" checked={p.picked.includes(a.id)} onPress={() => p.toggle(a.id)} label={SOCIAL_NAME[a.id]} className="min-w-0 flex-1 flex-row items-center gap-2.5">
                  <Box className={cx("h-5 w-5 shrink-0 items-center justify-center rounded-md border", p.picked.includes(a.id) ? "border-accent bg-accent" : "border-border")}>{p.picked.includes(a.id) && <K.Icon name="check" size={13} color="onAccent" />}</Box>
                  <Account a={a} />
                </Go>
              ) : <Account a={a} />}
              {a.ready && (!a.connected || a.needsReconnect) && <K.Button size="sm" title="Connect" loading={p.busy === a.id} disabled={any} onPress={() => void p.connect(a.id)} />}
              {a.connected && <K.Button size="sm" variant="secondary" title="Disconnect" disabled={any} onPress={() => void p.disconnect(a.id)} />}
            </Box>
          ))}
          {!p.connected.length && <Txt className="text-[12px] leading-[17px] text-muted">{`Instagram needs a Business or Creator account. YouTube posts it as a Short (vertical, up to 3 minutes).${pick("", " Connect opens your browser and comes back here.")}`}</Txt>}
        </Box>
      )}
      {p.connected.length > 0 && (
        <Box as="section" label="Post" className="gap-3">
          <K.Field label="Title (YouTube)"><K.Input value={p.title} onChange={p.setTitle} maxLength={100} /></K.Field>
          <K.Field label="Caption"><K.TextArea value={p.caption} onChange={p.setCaption} maxLength={2200} placeholder="What is this Reel about? Hashtags at the end…" /></K.Field>
          <K.Button size="sm" variant="secondary" icon="sparkle" title="Write it with Shubix AI" loading={p.busy === "ai"} disabled={any} onPress={() => void p.write()} />
          {when}
          <K.Button icon="send" full title={later ? "Schedule" : "Publish now"} loading={p.busy === "post"} disabled={any || !p.picked.length} onPress={onPost} />
        </Box>
      )}
      {p.error ? <K.ErrorBanner message={p.error} /> : null}
      {p.mine.length > 0 && (
        <Box as="section" label="Posts of this Reel" className="gap-2">
          <Txt as="b" className="text-[13.5px] font-bold leading-[19px]">This Reel&apos;s posts</Txt>
          {p.mine.map((x) => <Post key={x.id} x={x} cancel={() => void p.cancel(x.id)} />)}
        </Box>
      )}
    </Box>
  );
}
function Account({ a }: { a: SocialAccount }) {
  return (
    <Box className="min-w-0 flex-1">
      <Txt as="b" className="text-[13.5px] font-bold leading-[19px]">{SOCIAL_NAME[a.id]}</Txt>
      <Txt as="span" lines={1} className="text-[12px] leading-[17px] text-muted">{a.connected ? `${a.name}${a.needsReconnect ? " · connect again" : ""}` : a.ready ? "Not connected" : "Not available yet"}</Txt>
    </Box>
  );
}
function Post({ x, cancel }: { x: SocialItem; cancel: () => void }) {
  const K = useScreenKit(), line = x.status === "scheduled" ? `Goes out ${new Date(x.at).toLocaleString()}` : x.step || x.error;
  const figures = [["eye", x.stats?.views, "views"], ["heart", x.stats?.likes, "likes"], ["chat", x.stats?.comments, "comments"]] as const;
  return (
    <Box className="gap-1 rounded-xl border border-border p-2.5">
      <Box className="flex-row items-center justify-between gap-2">
        <Txt as="b" className="text-[12.5px] font-bold leading-[18px]">{SOCIAL_NAME[x.platform]}</Txt>
        <K.Badge tone={POST_STATUS[x.status].tone}>{POST_STATUS[x.status].label}</K.Badge>
      </Box>
      {line ? <Txt as="span" className="text-[12.5px] leading-[18px] text-muted">{line}</Txt> : null}
      {x.stats && <Box className="flex-row gap-3">{figures.map(([icon, n, name]) => (
        <Box key={icon} label={`${shortCount(n)} ${name}`} className="flex-row items-center gap-1"><K.Icon name={icon} size={13} color="foreground" /><Txt as="span" className="text-[12.5px] leading-[18px]">{shortCount(n)}</Txt></Box>
      ))}</Box>}
      <Box className="flex-row gap-4">
        {x.url ? <K.Link href={x.url}><Txt as="span" className="text-[12.5px] font-semibold leading-[18px] text-accent">Open</Txt></K.Link> : null}
        {x.status === "scheduled" && x.platform === "instagram" && <Go onPress={cancel}><Txt as="span" className="text-[12.5px] font-semibold leading-[18px] text-danger">Cancel</Txt></Go>}
      </Box>
    </Box>
  );
}

/** a choice of time (Now, Schedule, Tomorrow 9 am…) */
export function TimeChips<T extends string>({ list, on, onPick }: { list: { id: T; label: string }[]; on: T; onPick: (id: T) => void }) {
  return (
    <Box className="flex-row flex-wrap gap-2">
      {list.map((t) => (
        <Go key={t.id} role="radio" checked={on === t.id} onPress={() => onPick(t.id)} className={cx("overflow-hidden rounded-[10px] border px-3 py-1.5", on === t.id ? pick("border-transparent bg-gold", "border-transparent") : "border-border bg-surface")}>
          {on === t.id && <GoldFill />}<Txt as="span" className={cx("text-[12.5px] font-semibold leading-[18px]", on === t.id ? "text-on-accent" : "text-foreground")}>{t.label}</Txt>
        </Go>
      ))}
    </Box>
  );
}
