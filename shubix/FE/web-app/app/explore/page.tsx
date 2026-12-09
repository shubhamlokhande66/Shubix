"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useQueryClient } from "@tanstack/react-query";
import { Icon, Spinner } from "@/components/atoms";
import { AdSlot } from "@/components/organisms/AdSlot";
import { useList, useMe, useText } from "@/hooks/useApi";
import { api, type Explore } from "@/lib/api";
import { useSafeQuery as useQuery } from "@/lib/useSafeQuery";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/cn";

const AD_EVERY = 8; // one ad in the feed every 8 Reels (free plan only: AdSlot decides)

/** Explore (the mockup "Explore"): today's challenge, Reels made with Shubix (shared with their yes and approved) with
 * likes and "Remix with my clips", your week, trending songs, short tips and inviting friends. Only real data
 * (BE/api server/explore.ts); a part with nothing to show is left out. */
export default function ExplorePage() {
  const text = useText();
  const q = useQuery({ queryKey: ["explore"], queryFn: api.explore, staleTime: 60_000 });
  const d = q.data;
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-6 pb-10">
      <header className="sx-rise grid gap-1.5">
        <h1 className="m-0 font-[family-name:var(--font-display)] text-[30px] font-extrabold tracking-[-0.02em] md:text-[38px]">{text("explore.title")}</h1>
        <p className="sx-muted m-0 text-[15px]">{text("explore.sub")}</p>
      </header>
      {!d ? (q.isError ? <p className="sx-muted">{text("common.error")}</p> : <Spinner label={text("explore.title")} />) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
          <div className="grid min-w-0 content-start gap-6">
            {d.challenge && <Challenge c={d.challenge} />}
            <Feed feed={d.feed} />
          </div>
          <aside className="grid content-start gap-4">
            <Week week={d.week} />
            {d.songs.length > 0 && <Songs songs={d.songs} />}
            <Learn />
            <Invite />
          </aside>
        </div>
      )}
    </div>
  );
}

function useCountdown(endsAt: string | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { if (!endsAt) return; const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, [endsAt]);
  if (!endsAt) return "";
  const left = Math.max(0, Date.parse(endsAt) - now), h = Math.floor(left / 3600_000), m = Math.floor(left / 60_000) % 60, s = Math.floor(left / 1000) % 60;
  return h >= 48 ? `${Math.floor(h / 24)}d ${h % 24}h` : [h, m, s].map((x) => String(x).padStart(2, "0")).join(":");
}

function Challenge({ c }: { c: NonNullable<Explore["challenge"]> }) {
  const text = useText(), left = useCountdown(c.endsAt);
  const href = `/create/music${/^[0-9a-f]{24}$/.test(c.song) ? `?song=${c.song}` : ""}`;
  const join = () => { try { localStorage.setItem("shubix.challenge", c.title); } catch { /* private mode */ } };
  return (
    <section aria-label={text("explore.challengeTag")} className="sx-rise relative overflow-hidden rounded-[24px] border border-[color-mix(in_srgb,var(--accent)_35%,transparent)] bg-[radial-gradient(120%_120%_at_100%_0%,color-mix(in_srgb,#ff4f9a_26%,transparent),transparent_55%),radial-gradient(90%_90%_at_0%_100%,color-mix(in_srgb,#8b6cff_26%,transparent),transparent_60%),var(--surface)] p-5 md:p-7">
      <p className="m-0 flex flex-wrap items-center gap-2 text-[12px] font-extrabold uppercase tracking-[.14em] text-accent">
        <span>🔥 {text("explore.challengeTag")}</span>{left && <span className="sx-muted normal-case tracking-normal">· {text("explore.endsIn", { t: left })}</span>}
      </p>
      <h2 className="m-0 mt-2 font-[family-name:var(--font-display)] text-[26px] font-extrabold tracking-[-0.02em] md:text-[32px]">{c.title}</h2>
      {c.text && <p className="sx-muted m-0 mt-2 max-w-[60ch] text-[15px] leading-relaxed">{c.text}</p>}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <a href={href} onClick={join} className="inline-flex h-12 items-center gap-2 rounded-[14px] bg-[linear-gradient(140deg,#f5d88e,#ebc66e_50%,#d9a94e)] px-6 text-[15px] font-extrabold text-[#1a1206] shadow-[0_16px_34px_-16px_rgba(235,198,110,.9)] transition-transform hover:-translate-y-0.5">
          <Icon name="plus" size={18} /> {text("explore.join")}
        </a>
        {c.joined > 0 && <span className="sx-muted text-[13px] font-semibold">{text("explore.joined", { n: c.joined })}</span>}
      </div>
    </section>
  );
}

function Feed({ feed }: { feed: Explore["feed"] }) {
  const text = useText();
  return (
    <section aria-label={text("explore.feed")} className="grid gap-3">
      <h2 className="m-0 font-[family-name:var(--font-display)] text-[22px] font-extrabold">{text("explore.feed")}</h2>
      {!feed.length ? (
        <div className="sx-panel grid place-items-center gap-3 p-8 text-center">
          <span className="grid size-14 place-items-center rounded-[18px] bg-[linear-gradient(140deg,#7a4dff,#c13bff)] text-white"><Icon name="video" size={26} /></span>
          <p className="sx-muted m-0 max-w-[44ch] text-[14px]">{text("explore.empty")}</p>
          <a href="/create/music" className="inline-flex h-11 items-center gap-2 rounded-[14px] bg-accent px-5 text-[14px] font-extrabold text-[var(--on-accent,#1a1206)]"><Icon name="plus" size={16} /> {text("nav.newReel")}</a>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          {feed.map((r, i) => (
            <FeedItem key={r.id} r={r} ad={i > 0 && i % AD_EVERY === 0} />
          ))}
        </div>
      )}
    </section>
  );
}

function FeedItem({ r, ad }: { r: Explore["feed"][number]; ad: boolean }) {
  const text = useText(), me = useMe(), qc = useQueryClient(), video = useRef<HTMLVideoElement>(null);
  const [liked, setLiked] = useState(r.liked), [likes, setLikes] = useState(r.likes), [busy, setBusy] = useState(false);
  const like = async () => {
    if (me.data?.authEnabled && !me.data.user) { toast.info(text("explore.signInLike")); return; }
    if (busy) return; setBusy(true); setLiked(!liked); setLikes(likes + (liked ? -1 : 1));
    try { const x = await api.exploreLike(r.id); setLiked(x.liked); setLikes(x.likes); void qc.invalidateQueries({ queryKey: ["explore"] }); }
    catch (e) { setLiked(liked); setLikes(likes); toast.error((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <>
      {ad && <div className="col-span-full"><AdSlot place="reels" /></div>}
      <article className="group grid gap-2">
        <div className="relative aspect-[9/16] overflow-hidden rounded-[18px] border border-[var(--line1)] bg-black">
          <video ref={video} src={r.url} muted loop playsInline preload="metadata" className="size-full object-cover"
            onMouseEnter={() => void video.current?.play().catch(() => undefined)} onMouseLeave={() => video.current?.pause()}
            onClick={() => { const v = video.current; if (!v) return; if (v.paused) { v.muted = false; void v.play().catch(() => undefined); } else v.pause(); }} />
          <span className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/75 to-transparent" />
          {r.handle && <span className="pointer-events-none absolute bottom-2.5 left-2.5 text-[12.5px] font-bold text-white">@{r.handle}</span>}
          <button type="button" onClick={like} aria-pressed={liked} aria-label={text("explore.like")}
            className={cn("absolute bottom-2 right-2 inline-flex h-8 items-center gap-1 rounded-[10px] px-2.5 text-[12px] font-extrabold backdrop-blur transition-transform active:scale-90", liked ? "bg-[#ff4f9a] text-white" : "bg-black/45 text-white")}>
            ♥ {likes}
          </button>
        </div>
        <a href={`/create/copy?ref=${encodeURIComponent(r.url)}`} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-[color-mix(in_srgb,var(--foreground)_15%,transparent)] text-[12.5px] font-bold transition-colors hover:border-accent hover:text-accent">
          <Icon name="copy" size={14} /> {text("explore.remix")}
        </a>
      </article>
    </>
  );
}

function Week({ week }: { week: Explore["week"] }) {
  const text = useText(), letters = text("explore.days").split(",");
  return (
    <section aria-label={text("explore.week")} className="sx-panel grid gap-3 p-5">
      <div className="flex items-center justify-between gap-2">
        <h2 className="m-0 font-[family-name:var(--font-display)] text-[18px] font-extrabold">{text("explore.week")}</h2>
        {week && week.streak > 0 && <span className="rounded-[10px] bg-[linear-gradient(90deg,#ebc66e,#ff4f9a)] px-3 py-1 text-[12px] font-extrabold text-[#1a1206]">🔥 {text("explore.streak", { n: week.streak })}</span>}
      </div>
      {week ? (
        <>
          <div className="grid grid-cols-7 gap-1.5">
            {week.days.map((on, i) => (
              <div key={i} className="grid justify-items-center gap-1">
                <span className={cn("grid size-9 place-items-center rounded-full text-[13px] font-extrabold", on ? "bg-[linear-gradient(140deg,#13b98a,#7be36a)] text-white" : "border border-[var(--line1)] text-muted")}>{on ? "✓" : ""}</span>
                <span className="sx-muted text-[11px] font-bold">{letters[i] ?? ""}</span>
              </div>
            ))}
          </div>
          <p className="sx-muted m-0 text-[13px]">{text("explore.weekHint")}</p>
        </>
      ) : <p className="sx-muted m-0 text-[13px]">{text("explore.weekSignIn")}</p>}
    </section>
  );
}

function Songs({ songs }: { songs: Explore["songs"] }) {
  const text = useText();
  return (
    <section aria-label={text("explore.songs")} className="sx-panel grid gap-2.5 p-5">
      <h2 className="m-0 font-[family-name:var(--font-display)] text-[18px] font-extrabold">{text("explore.songs")}</h2>
      {songs.map((s, i) => (
        <div key={s.id} className="flex items-center gap-3">
          <b className="sx-gold w-5 font-[family-name:var(--font-display)] text-[18px]">{i + 1}</b>
          <span className="grid min-w-0 flex-1">
            <b className="truncate text-[14px]">{s.name}{s.artist ? ` · ${s.artist}` : ""}</b>
            <small className="sx-muted text-[12px]">{text("explore.songUses", { n: s.uses })}{s.bpm ? ` · ${s.bpm} BPM` : ""}</small>
          </span>
          <a href={`/create/music?song=${s.id}`} className="inline-flex h-8 items-center rounded-[10px] border border-[color-mix(in_srgb,var(--foreground)_15%,transparent)] px-3 text-[12px] font-bold hover:border-accent hover:text-accent">{text("explore.useSong")}</a>
        </div>
      ))}
    </section>
  );
}

/** the administrator's tips (Admin → CMS → Home → Tips for Better Reels) */
function Learn() {
  const text = useText(), tips = useList("home.tips").filter((t) => t.title).slice(0, 4);
  if (!tips.length) return null;
  return (
    <section aria-label={text("explore.learn")} className="sx-panel grid gap-2 p-5">
      <h2 className="m-0 font-[family-name:var(--font-display)] text-[18px] font-extrabold">{text("explore.learn")}</h2>
      {tips.map((t) => (
        <details key={t.id} className="sx-faq rounded-[14px] border border-[var(--line1)] px-3.5 py-2.5">
          <summary className="cursor-pointer text-[13.5px] font-bold">▶ {t.title}</summary>
          {t.text && <p className="sx-muted m-0 mt-1.5 text-[13px] leading-relaxed">{t.text}</p>}
        </details>
      ))}
    </section>
  );
}

function Invite() {
  const text = useText();
  return (
    <section className="relative overflow-hidden rounded-[20px] border border-[color-mix(in_srgb,var(--accent)_30%,transparent)] bg-[linear-gradient(160deg,color-mix(in_srgb,var(--accent)_18%,var(--surface)),var(--surface))] p-5">
      <b className="block text-[15px] font-extrabold">🎁 {text("explore.invite")}</b>
      <Link href="/rewards" className="mt-3 inline-flex h-10 items-center gap-2 rounded-[14px] bg-accent px-5 text-[13.5px] font-extrabold text-[var(--on-accent,#1a1206)]">{text("explore.inviteButton")} <Icon name="send" size={14} /></Link>
    </section>
  );
}
