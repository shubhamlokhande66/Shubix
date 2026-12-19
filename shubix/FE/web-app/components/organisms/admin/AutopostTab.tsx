"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Badge, Button, Card, Heading, Input, Spinner, SpinnerIcon, Toggle } from "@/components/atoms";
import { EmptyState, ErrorBanner, Field } from "@/components/molecules";
import { ProgressBar } from "@/components/molecules/ProgressBar";
import { confirmAction } from "@/components/molecules/ConfirmDialog";
import { AutopostAiSettings } from "./AutopostAiSettings";
import { api, errorMessage, type AutopostJob, type AutopostPlanItem, type AutopostSong, type MotionStyle, type TrendDay } from "@/lib/api";

/** Admin → Autopost: Shubix's own daily marketing video (shubix/Marketing/autopost). Songs: the songs those videos are made
 * with, only for marketing (never in the studio, never shown to people). A video can be given, a Reel saved from
 * Instagram: only its sound is kept. A song that is not royalty-free is never posted to YouTube (a copyright claim there
 * stops the channel earning), only to Instagram and Facebook, where it may be muted. */

const MOODS = ["energetic", "happy", "calm", "romantic", "emotional", "devotional", "cinematic", "festive"];
const clock = (s: number) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, "0")}`; };

type Part = "plan" | "videos" | "trends" | "motion" | "people" | "results" | "songs" | "clips" | "ai";
const PARTS: { id: Part; label: string }[] = [{ id: "plan", label: "Month plan" }, { id: "videos", label: "Videos" }, { id: "trends", label: "Trends" }, { id: "motion", label: "Motion styles" }, { id: "people", label: "From people" }, { id: "results", label: "Results" }, { id: "songs", label: "Songs" }, { id: "clips", label: "Clips" }, { id: "ai", label: "AI & limits" }];

export function AutopostTab() {
  const [part, setPart] = useState<Part>("videos");
  return (
    <div className="mx-auto grid w-full max-w-5xl gap-5">
      <p className="m-0 text-[12.5px] text-muted">Shubix&apos;s own daily video for Instagram, Facebook and YouTube: made every morning from a song and clips below, posted at its hour once you approve it. The songs and clips here are only for these marketing videos: people never see them.</p>
      <AutopostSettingsCard />
      <div className="flex gap-2" role="tablist">
        {PARTS.map((p) => <Button key={p.id} size="sm" role="tab" aria-selected={part === p.id} variant={part === p.id ? "primary" : "secondary"} onClick={() => setPart(p.id)}>{p.label}</Button>)}
      </div>
      {part === "plan" && <AutopostMonthPlan />}
      {part === "videos" && <AutopostVideos />}
      {part === "trends" && <AutopostTrends />}
      {part === "motion" && <MotionStyles />}
      {part === "results" && <AutopostResults />}
      {part === "people" && <FromPeople />}
      {part === "songs" && <><FreeSongs /><AutopostSongs /></>}
      {part === "clips" && <AutopostClips />}
      {part === "ai" && <AutopostAiSettings />}
    </div>
  );
}

// ------------------------------------------------------------------ Where it runs, and when it posts
const RUNNERS = [
  { id: "github" as const, label: "GitHub", hint: "GitHub Actions: free while the repository is public; it looks every 6 hours, so a video may go out up to 6 hours after its time" },
  { id: "cloudflare" as const, label: "Cloudflare", hint: "Cloudflare: about ₹300 a month, the repository can be private; each video goes out at its minute" },
];
const ampm = (t: string) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`; };

/** Both are scheduled at the same hours; each asks first and only the chosen one makes and posts. The other is the
 * fallback when one breaks: one click here. The posting times are for the videos made from the next morning on. */
function AutopostSettingsCard() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "autopost-settings"], queryFn: api.autopostSettings });
  const set = useMutation({ meta: { errorShown: true }, mutationFn: api.setAutopostSettings, onSuccess: (d) => { qc.setQueryData(["admin", "autopost-settings"], d); setTimes(null); } });
  const [times, setTimes] = useState<string[] | null>(null), [add, setAdd] = useState("");
  const now = useMutation({ meta: { errorShown: true }, mutationFn: api.runAutopostNow, onSuccess: () => { void qc.invalidateQueries({ queryKey: ["admin", "autopost-jobs"] }); void qc.invalidateQueries({ queryKey: ["admin", "autopost-run"] }); } });
  const saved = q.data?.times ?? [], shown = times ?? saved, runner = set.isPending && set.variables?.runner ? set.variables.runner : q.data?.runner;
  const changed = times !== null && times.join() !== saved.join();
  const addTime = () => { if (!/^([01]\d|2[0-3]):(00|30)$/.test(add) || shown.includes(add) || shown.length >= 4) return; setTimes([...shown, add].sort()); setAdd(""); };
  const live = set.isPending && typeof set.variables?.live === "boolean" ? set.variables.live : !!q.data?.live;
  const on = set.isPending && typeof set.variables?.on === "boolean" ? set.variables.on : q.data?.on !== false;
  const stop = useMutation({ meta: { errorShown: true }, mutationFn: api.stopAutopost, onSuccess: () => { void qc.invalidateQueries({ queryKey: ["admin", "autopost-run"] }); void qc.invalidateQueries({ queryKey: ["admin", "autopost-jobs"] }); } });
  // Off: nothing is made or posted (the schedule starts nothing; a video being made is stopped now)
  const setOn = async (next: boolean) => {
    if (!next && !(await confirmAction({ title: "Turn Autopost off?", body: "No video is made and nothing is posted until you turn it on again. A video being made right now is stopped.", ok: "Turn off", danger: true }))) return;
    set.mutate({ on: next }, { onSuccess: () => { if (!next) stop.mutate(); } });
  };
  const setLive = async (on: boolean) => {
    if (on && !(await confirmAction({ title: "Turn live posting on?", body: "From the next posting time, every approved video is posted to Instagram, Facebook and YouTube by itself, with the title and caption Shubix AI wrote.", ok: "Turn on" }))) return;
    set.mutate({ live: on });
  };
  return (
    <Card className="grid gap-4">
      <div className={`grid gap-1 rounded-2xl border p-3.5 ${on ? "border-emerald-500/30 bg-emerald-500/5" : "border-red-500/35 bg-red-500/5"}`}>
        <Toggle label="Autopost" on={on} disabled={q.isLoading || set.isPending} onChange={(v) => void setOn(v)}
          hint={on ? "On: videos are made every morning at 6 and posted at the times below (when Live posting is on)." : "Off: no video is made and nothing is posted, by the schedule or by hand. Turn it on to start again."} />
      </div>
      <Toggle label="Live posting" on={live} disabled={q.isLoading || set.isPending} onChange={(on) => void setLive(on)}
        hint={live ? "On: the videos are posted to Instagram, Facebook and YouTube at the times below." : "Off: the videos are made, nothing is posted (a dry run: the log says what it would post)."} />
      <div className="flex flex-wrap items-center gap-3">
        <div className="grid gap-0.5">
          <span className="text-[13.5px] font-semibold">Where it runs</span>
          <span className="text-[12px] text-muted">{RUNNERS.find((r) => r.id === runner)?.hint ?? "…"}.</span>
        </div>
        <div className="ml-auto flex gap-2" role="radiogroup" aria-label="Where Autopost runs">
          {RUNNERS.map((r) => <Button key={r.id} size="sm" role="radio" aria-checked={runner === r.id} variant={runner === r.id ? "primary" : "secondary"} disabled={q.isLoading || set.isPending}
            onClick={() => { if (runner !== r.id) set.mutate({ runner: r.id }); }}>{r.label}</Button>)}
        </div>
      </div>
      <div className="grid gap-2">
        <div className="grid gap-0.5">
          <span className="text-[13.5px] font-semibold">When it posts (India time)</span>
          <span className="text-[12px] text-muted">One video at each time, up to 4 a day, on the hour or the half hour. Videos made from the next morning on use these times.</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {shown.map((t) => (
            <span key={t} className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 py-1 pl-3 pr-1 text-[13px]">
              {ampm(t)}
              <button type="button" aria-label={`Remove ${ampm(t)}`} disabled={shown.length <= 1 || set.isPending} onClick={() => setTimes(shown.filter((x) => x !== t))}
                className="grid h-6 w-6 place-items-center rounded-full text-muted hover:bg-surface disabled:opacity-40">×</button>
            </span>
          ))}
          {shown.length < 4 && (
            <span className="inline-flex items-center gap-1">
              <input type="time" step={1800} value={add} onChange={(e) => setAdd(e.target.value)} aria-label="A posting time"
                className="h-8 rounded-lg border border-line bg-surface px-2 text-[13px]" />
              <Button size="sm" variant="secondary" disabled={!/^([01]\d|2[0-3]):(00|30)$/.test(add) || shown.includes(add)} onClick={addTime}>Add</Button>
            </span>
          )}
          {add && !/^([01]\d|2[0-3]):(00|30)$/.test(add) && <span className="text-[12px] text-muted">On the hour or the half hour (like 6:30 pm).</span>}
        </div>
        {changed && (
          <div className="flex gap-2">
            <Button size="sm" disabled={set.isPending} onClick={() => set.mutate({ times: shown })}>Save times</Button>
            <Button size="sm" variant="secondary" disabled={set.isPending} onClick={() => setTimes(null)}>Cancel</Button>
          </div>
        )}
      </div>
      <div className="grid gap-2">
        <div className="grid gap-0.5">
          <span className="text-[13.5px] font-semibold">Run now</span>
          <span className="text-[12px] text-muted">The same run the schedule starts, at once, on {runner === "cloudflare" ? "Cloudflare" : "GitHub"}: a new video (it waits here for your approval), or the approved videos whose time has come posted.</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" disabled={now.isPending || q.isLoading || !on} onClick={() => now.mutate("make")}>Make a video now</Button>
          <Button size="sm" variant="secondary" disabled={now.isPending || q.isLoading || !on} onClick={() => now.mutate("publish")}>Post now</Button>
          <Button size="sm" variant="danger" disabled={stop.isPending} onClick={async () => { if (await confirmAction({ title: "Stop it now?", body: "The video being made (or the posting) is stopped at once. It is not posted; it can be made again later.", ok: "Stop now", danger: true })) stop.mutate(); }}>Stop now</Button>
          {stop.data && <span className="text-[12.5px] text-muted">{stop.data.message}</span>}
          {now.isPending && <Spinner />}
          {now.data && <span className="text-[12.5px] text-muted">{now.data.message}</span>}
          {now.data?.open && <a href={now.data.open} target="_blank" rel="noreferrer" className="text-[12.5px] font-semibold text-brand underline">Open Actions ↗</a>}
        </div>
        <RunStatusLine />
      </div>
      {(q.isError || set.isError || now.isError || stop.isError) && <ErrorBanner message={errorMessage(q.error ?? set.error ?? now.error ?? stop.error)} />}
    </Card>
  );
}

const hm = (ms: number) => new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
const WHAT: Record<string, string> = { make: "Making a video", publish: "Posting the due videos", report: "Writing the report" };

/** what Autopost is doing now on Cloudflare: started when, at which stage, ready about when; and how the last run
 * ended. Asked every 20 seconds while a job runs, every 2 minutes otherwise. */
function RunStatusLine() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "autopost-run"], queryFn: api.autopostRunStatus, refetchInterval: (x) => (x.state.data?.busy ? 20_000 : 120_000) });
  const s = q.data, [wasBusy, setWasBusy] = useState(false);
  // a job just ended: the Videos list shows its video
  if (s && wasBusy !== s.busy) { setWasBusy(s.busy); if (!s.busy) void qc.invalidateQueries({ queryKey: ["admin", "autopost-jobs"] }); }
  if (!s?.known) return null;
  if (s.busy && s.startedAt) {
    const mins = Math.max(0, Math.round((Date.now() - s.startedAt) / 60000)), expect = s.expectMin ?? 30, pct = Math.min(95, Math.round((mins / expect) * 100));
    return (
      <div className="grid gap-1.5 rounded-lg border border-line bg-surface-2 p-3" role="status">
        <span className="text-[13px] font-semibold">{WHAT[s.what ?? ""] ?? "Running"} — started {hm(s.startedAt)} ({mins} min ago)</span>
        <ProgressBar value={pct} label="How far the run is" size="sm" />
        <span className="text-[12.5px] text-muted">Now: {s.stage}. {mins < expect ? `Ready about ${hm(s.startedAt + expect * 60000)} (it takes about ${expect} min).` : "Taking longer than usual: it is still working."}
          {s.what === "make" ? " The video then waits in Videos below for your approval; it is posted only after you approve it, at its time." : ""}</span>
      </div>
    );
  }
  if (s.last) return <span className="text-[12.5px] text-muted">Nothing running now. Last run: {WHAT[s.last.what]?.toLowerCase() ?? s.last.what}, {s.last.ok ? "done" : "did not finish"} at {hm(s.last.endedAt)} ({Math.round((s.last.endedAt - s.last.startedAt) / 60000)} min).</span>;
  return <span className="text-[12.5px] text-muted">Nothing running now.</span>;
}

// ------------------------------------------------------------------ Videos: waiting for approval, and what was posted
const STATUS: Record<string, { text: string; tone: "success" | "neutral" | "brand" | "warning" | "danger" }> = {
  planned: { text: "Being made", tone: "neutral" }, waiting: { text: "Waiting for you", tone: "warning" }, approved: { text: "Approved", tone: "brand" },
  remake: { text: "Being made again", tone: "neutral" }, posted: { text: "Posted", tone: "success" }, skipped: { text: "Skipped", tone: "neutral" }, missed: { text: "Missed", tone: "neutral" }, failed: { text: "Failed", tone: "danger" },
};
const when = (ms: number) => new Date(ms).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

function AutopostVideos() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["admin", "autopost-jobs"], queryFn: api.autopostJobs, refetchInterval: 60_000 });
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin", "autopost-jobs"] });
  const act = useMutation({ meta: { errorShown: true }, mutationFn: ({ id, c }: { id: string; c: Parameters<typeof api.changeAutopostJob>[1] }) => api.changeAutopostJob(id, c), onSuccess: refresh });
  const del = useMutation({ meta: { errorShown: true }, mutationFn: api.deleteAutopostJob, onSuccess: refresh });
  const onDelete = async (j: AutopostJob) => { if (await confirmAction({ title: "Delete this video?", body: j.posts.some((p) => p.remoteId) ? "It is taken out of the list and its files are deleted. Its posts on Instagram, Facebook and YouTube stay, and their numbers are kept for learning. This cannot be undone." : "It is taken out of the list and its files are deleted. This cannot be undone.", ok: "Delete", danger: true })) del.mutate(j.jobId); };
  if (list.isError) return <ErrorBanner message={errorMessage(list.error)} onRetry={() => void list.refetch()} />;
  if (list.isLoading) return <Spinner />;
  const jobs = list.data?.jobs ?? [];
  if (!jobs.length) return <EmptyState icon="send" title="No videos yet" hint="The first one is made by the next morning's run (Actions → Autopost). It needs songs and at least 3 clips (Songs, Clips above). Free stock clips are added only when PIXABAY_API_KEY or PEXELS_API_KEY is set." />;
  return (
    <section className="grid gap-3" aria-label="Marketing videos">
      {jobs.map((j) => <VideoCard key={j.jobId} j={j} busy={act.isPending || del.isPending} onAct={(c) => act.mutate({ id: j.jobId, c })} onDelete={() => void onDelete(j)} />)}
    </section>
  );
}

function VideoCard({ j, busy, onAct, onDelete }: { j: AutopostJob; busy: boolean; onAct: (c: { action: "approve" | "skip" | "edit" | "postnow" | "remake" | "retry"; caption?: string; title?: string; comment?: string }) => void; onDelete: () => void }) {
  const [caption, setCaption] = useState(j.caption ?? ""), [title, setTitle] = useState(j.title ?? ""), [comment, setComment] = useState("");
  const st = STATUS[j.status] ?? { text: j.status, tone: "neutral" as const }, open = j.status === "waiting" || j.status === "approved" || j.status === "skipped";
  const changed = caption !== (j.caption ?? "") || title !== (j.title ?? "");
  // platforms that failed and never posted this video (Facebook posted, Instagram failed): Post again tries only those
  const failedOn = [...new Set(j.posts.filter((p) => !p.remoteId).map((p) => p.platform))].filter((n) => !j.posts.some((p) => p.platform === n && p.remoteId));
  const canRetry = (j.status === "posted" || j.status === "failed") && !!j.videoUrl && failedOn.length > 0;
  return (
    <Card className="grid gap-3 md:grid-cols-[220px_1fr]">
      {j.videoGone ? <div className="grid aspect-[9/16] w-full place-items-center rounded-xl bg-surface-2 p-3 text-center text-[12.5px] text-muted">Posted on every platform: the file was deleted to free the storage</div> : j.videoUrl ? <video src={j.videoUrl} controls preload="metadata" playsInline className="aspect-[9/16] w-full rounded-xl bg-black" /> : <div className="grid aspect-[9/16] w-full place-items-center rounded-xl bg-surface-2 text-[12.5px] text-muted">{j.status === "failed" ? "Not made" : "Being made…"}</div>}
      <div className="grid content-start gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={st.tone}>{st.text}</Badge>
          <span className="text-[12.5px] text-muted">Posts {when(j.postAt)}{j.seconds ? ` · ${j.seconds} s` : ""}</span>
        </div>
        {j.plan && <div className="flex flex-wrap gap-1.5">{Object.entries(j.plan).filter(([k]) => !["idea", "planHook", "note", "fromPlan"].includes(k)).map(([k, v]) => <Badge key={k}>{k}: {String(v)}</Badge>)}{j.plan.fromPlan ? <Badge tone="brand">month plan</Badge> : null}</div>}
        {j.plan?.idea && <span className="text-[12.5px] text-muted">Plan: {String(j.plan.idea)}</span>}
        {j.song && <span className="text-[12.5px] text-muted">Song: {j.song.name}{j.noYoutube ? " · not royalty-free: Instagram and Facebook only" : ""}</span>}
        {j.error && <ErrorBanner message={j.error} />}
        {j.videoUrl && (
          <>
            <Field label="Title (YouTube) and the words on screen are made from it"><Input value={title} maxLength={100} disabled={!open} onChange={(e) => setTitle(e.target.value)} /></Field>
            <Field label="Caption"><textarea className="min-h-[110px] w-full rounded-xl border border-border bg-surface p-2 text-[13px]" value={caption} maxLength={2200} disabled={!open} onChange={(e) => setCaption(e.target.value)} /></Field>
            <small className="text-[12px] text-muted">The link to shubix.in is added when it is posted, each platform its own (so Results knows which post brought a visit); Instagram says &quot;link in bio&quot;.</small>
          </>
        )}
        {open && (
          <div className="flex flex-wrap gap-2">
            {changed && <Button size="sm" variant="secondary" disabled={busy || !title.trim()} onClick={() => onAct({ action: "edit", caption, title: title.trim() })}>Save the words</Button>}
            {j.status !== "approved" && <Button size="sm" icon="check" disabled={busy || changed} onClick={() => onAct({ action: "approve" })}>Approve</Button>}
            {j.videoUrl && <Button size="sm" icon="send" disabled={busy || changed} onClick={async () => { if (await confirmAction({ title: "Post this video now?", body: "It goes to Instagram, Facebook and YouTube now (when Live posting is on), not at its time.", ok: "Post now" })) onAct({ action: "postnow" }); }}>Post now</Button>}
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => onAct({ action: "skip" })}>Skip: make a new one</Button>
          </div>
        )}
        {open && j.videoUrl && (
          <div className="grid gap-1.5">
            <Field label="What should change? A new video is made from it (and Shubix remembers it for every next video)">
              <textarea className="min-h-[64px] w-full rounded-xl border border-border bg-surface p-2 text-[13px]" value={comment} maxLength={1000} placeholder="e.g. The hook is boring, start with the twist. Voice too fast. Use Marathi." onChange={(e) => setComment(e.target.value)} />
            </Field>
            <div><Button size="sm" variant="secondary" disabled={busy || comment.trim().length < 3} onClick={() => { onAct({ action: "remake", comment: comment.trim() }); setComment(""); }}>Make it again with this change</Button></div>
          </div>
        )}
        {canRetry && (
          <div className="flex flex-wrap items-center gap-2">
            {j.retryNow ? <span className="text-[12.5px] text-muted">Trying {failedOn.join(", ")} again…</span>
              : <Button size="sm" icon="send" disabled={busy} onClick={async () => { if (await confirmAction({ title: `Post again to ${failedOn.join(", ")}?`, body: "Only the platforms where it failed. The ones where it is posted are not posted again.", ok: "Post again" })) onAct({ action: "retry" }); }}>Post again to {failedOn.join(", ")}</Button>}
          </div>
        )}
        {j.status === "remake" && j.remakeNote && <span className="text-[12.5px] text-muted">Being made again: {j.remakeNote}</span>}
        <div><Button size="sm" variant="danger" icon="trash" disabled={busy} onClick={onDelete}>Delete</Button></div>
        {j.videoUrl && (
          <div className="flex flex-wrap gap-2">
            {!j.videoGone && <Button size="sm" variant="secondary" icon="download" href={j.videoUrl}>Download</Button>}
            {j.noMusicUrl && !j.videoGone && <Button size="sm" variant="secondary" icon="music" href={j.noMusicUrl}>Without the song</Button>}
            {j.caption && <Button size="sm" variant="secondary" icon="copy" onClick={() => void navigator.clipboard?.writeText(j.caption ?? "")}>Copy caption</Button>}
          </div>
        )}
        {j.noMusicUrl && !j.videoGone && <span className="text-[12px] text-muted">For a trending sound on Instagram: download it without the song, post it from the Instagram app and add the sound there.</span>}
        {j.posts.length > 0 && (
          <ul className="m-0 grid gap-1 p-0 text-[12.5px]">
            {j.posts.map((p, i) => <li key={i} className="list-none">{p.platform}: {p.remoteId ? `posted${p.day ? ` · ${p.day.views ?? 0} views after a day` : ""}` : `failed (${p.error ?? "?"})`}</li>)}
          </ul>
        )}
      </div>
    </Card>
  );
}

// ------------------------------------------------------------------ Month plan: the AI plans a month, the owner approves it
const KIND_LABEL: Record<string, string> = { reel: "App Reel", "before-after": "Before/after", "app-demo": "App demo", "copy-style": "Copy a Reel", tip: "Tips", "why-shubix": "Why Shubix", story: "Story", series: "Series", comedy: "Comedy cartoon", podcast: "Podcast", motion: "Motion graphics" };
const monthName = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
const istMonth = (add = 0) => { const d = new Date(Date.now() + 330 * 60_000); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + add); return d.toISOString().slice(0, 7); };
const lengthText = (s: number) => (s >= 60 ? `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ""}` : `${s} s`);

/** The month's plan: made by the AI 15 days before the month (or here), changed day by day in words, approved once; then
 * each video is made the day before it is posted and posts at its time (Videos: Post now, Skip, or ask for a change). */
function AutopostMonthPlan() {
  const qc = useQueryClient(), [month, setMonth] = useState(istMonth(0)), [ask, setAsk] = useState("");
  const key = ["admin", "autopost-plan", month], q = useQuery({ queryKey: key, queryFn: () => api.autopostPlan(month) });
  const done = () => void qc.invalidateQueries({ queryKey: key });
  const make = useMutation({ meta: { errorShown: true }, mutationFn: () => api.makeAutopostPlan({ month, ask: ask.trim() || undefined }), onSuccess: () => { setAsk(""); done(); } });
  const approve = useMutation({ meta: { errorShown: true }, mutationFn: () => api.approveAutopostPlan(month), onSuccess: done });
  const improve = useMutation({ meta: { errorShown: true }, mutationFn: () => api.improveAutopostPlan(month), onSuccess: done });
  const plan = q.data?.plan, days = plan ? [...new Set(plan.items.map((i) => i.day))] : [];
  const onApprove = async () => {
    if (await confirmAction({ title: `Approve the plan for ${monthName(month)}?`, body: "From now on each video is made the day before its day and posted at its time (when Live posting is on). You can still change any day, and skip or remake any video.", ok: "Approve" })) approve.mutate();
  };
  return (
    <section className="grid gap-3" aria-label="Month plan">
      <div className="flex flex-wrap items-center gap-2">
        {[0, 1].map((n) => { const m = istMonth(n); return <Button key={m} size="sm" variant={month === m ? "primary" : "secondary"} onClick={() => setMonth(m)}>{monthName(m)}</Button>; })}
        {plan && <Badge tone={plan.status === "approved" ? "success" : "warning"}>{plan.status === "approved" ? "Approved: being followed" : "Draft: waiting for your approval"}</Badge>}
      </div>
      {q.isError && <ErrorBanner message={errorMessage(q.error)} onRetry={() => void q.refetch()} />}
      {q.isLoading ? <Spinner /> : (
        <Card className="grid gap-3">
          {plan && (
            <div className="flex flex-wrap items-center gap-2">
              <Button size="sm" variant="secondary" disabled={improve.isPending || make.isPending} onClick={() => improve.mutate()}>
                {improve.isPending ? "The AI is checking every idea… (1-3 min)" : "Make ideas stronger"}
              </Button>
              <span className="text-[12px] text-muted">{improve.isSuccess ? `${improve.data.changed} weak ideas rewritten.` : "Stories, comedy, podcasts and series parts from tomorrow on: weak ones are rewritten (days you changed are kept)."}</span>
            </div>
          )}
          {plan ? <p className="m-0 whitespace-pre-line text-[13px]">{plan.summary}</p>
            : <span className="text-[13px] text-muted">No plan for {monthName(month)} yet. It is made by itself 15 days before the month starts, or now:</span>}
          {plan?.status !== "approved" && (
            <div className="grid gap-2">
              <Field label={plan ? "Make the whole plan again (optional: say what you want)" : "Anything the plan should have? (optional)"}>
                <Input value={ask} maxLength={600} placeholder="e.g. More comedy, Mahabharat every day, a Diwali special" onChange={(e) => setAsk(e.target.value)} />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant={plan ? "secondary" : "primary"} disabled={make.isPending} onClick={() => make.mutate()}>
                  {make.isPending ? "The AI is planning the month… (1-5 min)" : plan ? "Make the plan again" : `Make the plan for ${monthName(month)}`}
                </Button>
                {plan && <Button size="sm" icon="check" disabled={approve.isPending || make.isPending} onClick={() => void onApprove()}>Approve the plan</Button>}
              </div>
            </div>
          )}
        </Card>
      )}
      {plan && days.map((d) => (
        <Card key={d} className="grid gap-2">
          <span className="text-[13.5px] font-semibold">{new Date(`${d}T12:00:00Z`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}</span>
          {plan.items.filter((i) => i.day === d).map((i) => <PlanItemRow key={i.id} month={month} it={i} onDone={done} />)}
        </Card>
      ))}
      <Lessons />
    </section>
  );
}

/** the kinds the story maker writes (Marketing/autopost story.mjs STORY_KINDS): the ones an owner's script is for */
const SCRIPT_KINDS = ["story", "series", "comedy", "podcast", "motion"];
function PlanItemRow({ month, it, onDone }: { month: string; it: AutopostPlanItem; onDone: () => void }) {
  const [ask, setAsk] = useState(""), [open, setOpen] = useState(false);
  const change = useMutation({ meta: { errorShown: true }, mutationFn: () => api.changeAutopostPlanItem({ month, id: it.id, ask: ask.trim() }), onSuccess: () => { setAsk(""); setOpen(false); onDone(); } });
  // the owner's own script for this day: its words kept, the AI splits it into scenes and designs the video
  const [script, setScript] = useState(it.script ?? ""), [scriptOpen, setScriptOpen] = useState(false);
  const saveScript = useMutation({ meta: { errorShown: true }, mutationFn: (v: string) => api.changeAutopostPlanItem({ month, id: it.id, script: v }), onSuccess: () => { setScriptOpen(false); onDone(); } });
  const words = script.trim() ? script.trim().split(/s+/).length : 0;
  const qc = useQueryClient();
  const preview = useMutation({ meta: { errorShown: true }, mutationFn: () => api.previewAutopostPlanItem({ month, id: it.id }), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["admin", "autopost-jobs"] }); void qc.invalidateQueries({ queryKey: ["admin", "autopost-run"] }); } });
  const [future] = useState(() => Date.parse(`${it.day}T${it.time}:00+05:30`) > Date.now());   // read once: Date.now() is not for render
  return (
    <div className="grid gap-1.5 border-t border-border pt-2 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
        <Badge tone="brand">{ampm(it.time)}</Badge><Badge>{KIND_LABEL[it.kind] ?? it.kind}</Badge><Badge>{it.lang}</Badge><Badge>{lengthText(it.seconds)}</Badge>
        {it.edited && <Badge tone="warning">changed</Badge>}
      </div>
      <span className="text-[13px]">{it.idea}</span>
      {it.hook && <span className="text-[12.5px] text-muted">Hook: {it.hook}</span>}
      {it.why && <span className="text-[12px] text-muted">Why: {it.why}</span>}
      {it.script && !scriptOpen && <span className="line-clamp-2 text-[12.5px]"><Badge tone="brand">My script</Badge> {it.script}</span>}
      {scriptOpen && (
        <div className="grid gap-2">
          <textarea className="min-h-32 rounded-lg border border-border bg-surface px-3 py-2 text-[13px]" value={script} maxLength={6000} aria-label="Your own script for this day"
            placeholder="Write or paste what the video should say. Its words are kept; the AI splits it into scenes and designs every card, picture and voice line." onChange={(e) => setScript(e.target.value)} />
          <span className="text-[12px] text-muted">{words ? `${words} words, about ${Math.max(20, Math.min(300, Math.round(words / 2.3)))} s` : "Its length follows the script: about 2.3 words a second."}</span>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" disabled={saveScript.isPending || script.trim().length < 10} onClick={() => saveScript.mutate(script.trim())}>{saveScript.isPending ? "Saving…" : "Save script"}</Button>
            {it.script && <Button size="sm" variant="secondary" disabled={saveScript.isPending} onClick={() => { setScript(""); saveScript.mutate(""); }}>Remove script</Button>}
            <Button size="sm" variant="secondary" onClick={() => { setScript(it.script ?? ""); setScriptOpen(false); }}>Cancel</Button>
          </div>
        </div>
      )}
      {open ? (
        <div className="flex flex-wrap gap-2">
          <Input value={ask} maxLength={600} placeholder="What should this day be? e.g. a comedy about exams, in Marathi" onChange={(e) => setAsk(e.target.value)} />
          <Button size="sm" disabled={change.isPending || ask.trim().length < 3} onClick={() => change.mutate()}>{change.isPending ? "Changing…" : "Change"}</Button>
          <Button size="sm" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>Change this day</Button>
          {!scriptOpen && SCRIPT_KINDS.includes(it.kind) && <Button size="sm" variant="secondary" onClick={() => setScriptOpen(true)}>{it.script ? "Change my script" : "Use my own script"}</Button>}
          {future && !preview.isSuccess && <Button size="sm" variant="secondary" icon="play" disabled={preview.isPending} onClick={() => preview.mutate()}>{preview.isPending ? "Starting…" : "Make it now to see"}</Button>}
          {preview.isSuccess && <span className="text-[12.5px] text-muted">{preview.data.run?.started === false ? `Saved; the run did not start (${preview.data.run.message}): use Make a video now.` : "Being made: it shows in Videos in about 20-40 min, waiting for your approval (not posted by itself)."}</span>}
        </div>
      )}
    </div>
  );
}

/** What Autopost learnt from the owner's comments: every next plan, script and caption is told them */
function Lessons() {
  const qc = useQueryClient(), q = useQuery({ queryKey: ["admin", "autopost-lessons"], queryFn: api.autopostLessons });
  const del = useMutation({ meta: { errorShown: true }, mutationFn: api.deleteAutopostLesson, onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "autopost-lessons"] }) });
  const l = q.data?.lessons ?? [];
  if (!l.length) return null;
  return (
    <Card className="grid gap-2">
      <span className="text-[13.5px] font-semibold">What Shubix learnt from your comments</span>
      <span className="text-[12px] text-muted">Every next plan, script and caption follows these. Remove one that no longer applies.</span>
      {l.map((x) => (
        <div key={x.id} className="flex items-start justify-between gap-2 text-[13px]">
          <span>{x.text}</span>
          <Button size="sm" variant="secondary" disabled={del.isPending} onClick={() => del.mutate(x.id)}>Remove</Button>
        </div>
      ))}
    </Card>
  );
}

// ------------------------------------------------------------------ Trends: what the AI found each morning, day by day
function List({ title, items }: { title: string; items: string[] }) {
  if (!items.length) return null;
  return <div><b className="text-[13px]">{title}</b><ul className="m-0 mt-1 grid gap-0.5 pl-5 text-[13px]">{items.map((x, i) => <li key={i}>{x}</li>)}</ul></div>;
}
function TrendCard({ t, open }: { t: TrendDay; open: boolean }) {
  const r = t.report, [lang, setLang] = useState<"hinglish" | "marathi" | "english">("hinglish"), w = r.words[lang];
  return (
    <details open={open} className="rounded-xl border border-border p-3">
      <summary className="cursor-pointer text-[14px] font-semibold">{t.day} <span className="font-normal text-muted">· {r.summary.slice(0, 110)}{r.summary.length > 110 ? "…" : ""}</span></summary>
      <div className="mt-3 grid gap-3">
        <p className="m-0 text-[13.5px]">{r.summary}</p>
        <List title="Why videos reach the top" items={r.whyTop} />
        <List title="Formats working now" items={r.formats.map((f) => `${f.name}: ${f.why}${f.example ? ` (e.g. ${f.example})` : ""}`)} />
        <List title="Hooks getting views" items={r.hookPatterns.map((h) => `${h.pattern}: "${h.example}"`)} />
        <List title="Text on screen" items={r.textStyle ? [r.textStyle] : []} />
        <List title="Audio" items={r.audio} />
        <List title="Length and hours (IST)" items={[r.length, r.bestTimesIST.join(", ")].filter(Boolean)} />
        <List title="Topics" items={r.topics.length ? [r.topics.join(", ")] : []} />
        <List title="Hashtags" items={r.hashtags.length ? [r.hashtags.join(" ")] : []} />
        <List title="Avoid" items={r.avoid} />
        <List title="What our own posts say" items={r.ourLessons} />
        <div className="grid gap-2 rounded-lg bg-surface-2 p-2.5">
          <div className="flex flex-wrap items-center gap-2"><b className="text-[13px]">Today&apos;s words for Shubix (the &quot;trend&quot; hook)</b>
            {(["hinglish", "marathi", "english"] as const).map((l) => <Button key={l} size="sm" variant={lang === l ? "primary" : "secondary"} onClick={() => setLang(l)}>{l}</Button>)}</div>
          <List title="Hooks (on screen · spoken)" items={w.hooks.map((h) => `${h.screen} · ${h.say}`)} />
          <List title="Captions" items={w.captions} />
          <List title="Tips" items={w.tips.map((s) => s.join(" / "))} />
        </div>
        {!!t.sources.length && <div><b className="text-[13px]">Sources</b><ul className="m-0 mt-1 grid gap-0.5 pl-5 text-[12.5px]">{t.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer" className="underline">{s.title}</a></li>)}</ul></div>}
        <span className="text-[12px] text-muted">Researched {new Date(t.createdAt).toLocaleString("en-IN")} · {t.model}</span>
      </div>
    </details>
  );
}
function AutopostTrends() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["admin", "autopost-trends"], queryFn: () => api.trends(90) });
  const now = useMutation({ meta: { errorShown: true }, mutationFn: api.researchTrends, onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin", "autopost-trends"] }) });
  if (q.isError) return <ErrorBanner message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  if (q.isLoading) return <Spinner />;
  const days = q.data?.days ?? [];
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="m-0 flex-1 text-[12.5px] text-muted">Each morning before the day&apos;s videos are made, the AI searches the web for what short videos in India are doing today and reads how our own posts did. Each day is kept here. Videos with the &quot;trend&quot; hook say that day&apos;s words.</p>
        <Button size="sm" disabled={now.isPending} onClick={() => now.mutate()}>{now.isPending ? "Researching… (1–4 min)" : "Research now"}</Button>
      </div>
      {!days.length && <EmptyState icon="star" title="No trend reports yet" hint="The first comes with tomorrow morning's run, or press Research now." />}
      {days.map((t, i) => <TrendCard key={t.day} t={t} open={i === 0} />)}
    </div>
  );
}

// ------------------------------------------------------------------ From people: Reels shared to be featured (with their yes)
function FromPeople() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["admin", "showcase"], queryFn: api.showcase });
  const act = useMutation({ meta: { errorShown: true }, mutationFn: ({ id, action }: { id: string; action: "approve" | "reject" }) => api.decideShowcase(id, action),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["admin", "showcase"] }); void qc.invalidateQueries({ queryKey: ["admin", "autopost-jobs"] }); } });
  if (list.isError) return <ErrorBanner message={errorMessage(list.error)} onRetry={() => void list.refetch()} />;
  if (list.isLoading) return <Spinner />;
  const items = list.data?.items ?? [];
  return (
    <div className="grid gap-3">
      <p className="m-0 text-[12.5px] text-muted">Reels people made with Shubix and shared with their yes (Reel Exported → Get featured). Approved: &quot;Made with Shubix by @name&quot; and the end card are added, and it is posted at the next free hour on Instagram and Facebook. Never on YouTube: its song is theirs, its licence unknown.</p>
      {!items.length && <EmptyState icon="star" title="Nothing shared yet" hint="When people export a Reel they can send it here to be featured." />}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Shared Reels">
        {items.map((x) => (
          <Card key={x.id} className="grid gap-1.5 p-2">
            <video src={x.url} preload="metadata" controls playsInline className="aspect-[9/16] w-full rounded-lg bg-black object-cover" />
            <span className="text-[12.5px]">{x.handle ? `@${x.handle}` : "No name given"} · {x.dur} s</span>
            {x.status === "new" ? (
              <div className="flex gap-1.5">
                <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ id: x.id, action: "approve" })}>Approve</Button>
                <Button size="sm" variant="secondary" disabled={act.isPending} onClick={() => act.mutate({ id: x.id, action: "reject" })}>Reject</Button>
              </div>
            ) : <Badge tone={x.status === "approved" ? "success" : "neutral"}>{x.status === "approved" ? "Approved: in Videos" : "Rejected"}</Badge>}
          </Card>
        ))}
      </section>
    </div>
  );
}

// ------------------------------------------------------------------ Results: who came from the videos, and what they paid
const PLATFORM: Record<string, string> = { ig: "Instagram", fb: "Facebook", yt: "YouTube" };
/** ap-yt-2026-11-30-abc -> "YouTube · 2026-11-30-abc"; ap-ig-bio -> "Instagram · bio link" */
const srcName = (src: string) => { const [, p, ...rest] = src.split("-"), what = rest.join("-"); return `${PLATFORM[p] ?? p} · ${what === "bio" ? "bio link" : what || "—"}`; };

function AutopostResults() {
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ["admin", "autopost-traffic", days], queryFn: () => api.autopostTraffic(days) });
  if (q.isError) return <ErrorBanner message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  if (q.isLoading || !q.data) return <Spinner />;
  const t = q.data.total, rupee = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
  const byPlatform = Object.entries(q.data.sources.reduce<Record<string, typeof t>>((m, r) => { const p = PLATFORM[r.src.split("-")[1]] ?? "Other", x = m[p] ?? { visits: 0, signups: 0, paying: 0, rupees: 0 };
    m[p] = { visits: x.visits + r.visits, signups: x.signups + r.signups, paying: x.paying + r.paying, rupees: x.rupees + r.rupees }; return m; }, {}));
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap gap-2">{[7, 30, 90].map((d) => <Button key={d} size="sm" variant={days === d ? "primary" : "secondary"} onClick={() => setDays(d)}>{d} days</Button>)}</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {[["Visits", t.visits], ["Sign-ups", t.signups], ["Paying", t.paying], ["Paid", rupee(t.rupees)]].map(([k, v]) => (
          <Card key={k} className="grid gap-0.5"><span className="text-[12px] text-muted">{k}</span><b className="text-[22px]">{v}</b></Card>
        ))}
      </div>
      <p className="m-0 text-[12.5px] text-muted">Counted from each post&apos;s own link (?src=…): a visit once per browser a day; a sign-up when a new account is made within two days of the visit. Instagram captions cannot hold a link: put https://shubix.in/?src=ap-ig-bio in the profile&apos;s bio.</p>
      {byPlatform.length > 0 && (
        <Card className="grid gap-1.5">
          <Heading as="h3">By platform</Heading>
          {byPlatform.map(([p, x]) => <div key={p} className="flex flex-wrap justify-between gap-2 text-[13px]"><b>{p}</b><span className="text-muted">{x.visits} visits · {x.signups} sign-ups · {x.paying} paying · {rupee(x.rupees)}</span></div>)}
        </Card>
      )}
      {q.data.sources.length ? (
        <Card className="grid gap-1.5">
          <Heading as="h3">By video</Heading>
          {q.data.sources.map((r) => <div key={r.src} className="flex flex-wrap justify-between gap-2 text-[13px]"><span>{srcName(r.src)}</span><span className="text-muted">{r.visits} visits · {r.signups} sign-ups · {r.paying} paying · {rupee(r.rupees)}</span></div>)}
        </Card>
      ) : <EmptyState icon="trend" title="Nobody has come from a video yet" hint="Once videos are posted, the people who open their links show here." />}
    </div>
  );
}

// ------------------------------------------------------------------ Songs: free ones found on Openverse (CC0, CC BY)
function FreeSongs() {
  const qc = useQueryClient();
  const [mood, setMood] = useState("energetic"), [q, setQ] = useState(""), [asked, setAsked] = useState<{ q: string; mood: string } | null>(null), [note, setNote] = useState("");
  const found = useQuery({ queryKey: ["admin", "free-songs", asked], queryFn: () => api.freeSongs(asked!.q, asked!.mood), enabled: !!asked });
  const done = (r: { added: unknown[]; failed: number }) => { setNote(`${r.added.length} added${r.failed ? `, ${r.failed} could not be fetched` : ""}.`); void qc.invalidateQueries({ queryKey: ["admin", "autopost-songs"] }); void found.refetch(); };
  const add = useMutation({ meta: { errorShown: true }, mutationFn: (ids: string[]) => api.addFreeSongs({ ids, mood }), onSuccess: done });
  const auto = useMutation({ meta: { errorShown: true }, mutationFn: () => api.addFreeSongs({ auto: 10, mood, q }), onSuccess: done });
  return (
    <Card className="grid gap-3">
      <Heading as="h3">Find free songs</Heading>
      <p className="m-0 text-[13px] text-muted">From Openverse: only CC0 (free, no conditions) and CC BY (free; the artist&apos;s credit is added to the caption by itself). Mostly instrumental and western; for Indian songs, add your own below.</p>
      <div className="flex flex-wrap gap-2">
        {MOODS.map((m) => <Button key={m} size="sm" variant={mood === m ? "primary" : "secondary"} onClick={() => setMood(m)}>{m}</Button>)}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Or words (optional)"><Input value={q} maxLength={60} placeholder="e.g. lofi, epic, party" onChange={(e) => setQ(e.target.value)} /></Field>
        <Button icon="search" onClick={() => { setNote(""); setAsked({ q, mood }); }}>Search</Button>
        <Button variant="secondary" disabled={auto.isPending} onClick={() => auto.mutate()}>{auto.isPending ? "Adding…" : "Add 10 automatically"}</Button>
      </div>
      {note && <p className="m-0 text-[13px]">{note}</p>}
      {found.isError && <ErrorBanner message={errorMessage(found.error)} onRetry={() => void found.refetch()} />}
      {found.isFetching && <Spinner />}
      {found.data && !found.data.songs.length && <p className="m-0 text-[13px] text-muted">Nothing found: try other words.</p>}
      {found.data && found.data.songs.length > 0 && (
        <ul className="m-0 grid gap-2 p-0">
          {found.data.songs.map((s) => (
            <li key={s.id} className="grid list-none gap-1 rounded-xl border border-border p-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13.5px]"><b>{s.title}</b>{s.creator ? ` · ${s.creator}` : ""} <span className="text-muted">· {clock(s.dur)} · {s.licence}</span></span>
                {s.added ? <Badge tone="success">Added</Badge> : <Button size="sm" disabled={add.isPending} onClick={() => add.mutate([s.id])}>Add</Button>}
              </div>
              <audio controls preload="none" src={s.preview} className="w-full" />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// ------------------------------------------------------------------ Clips: the brand's own raw clips
/** a big box to click (or drop files on): the browser's own file input is a line of grey text, easy to miss */
function FilePick({ accept, files, what, onPick }: { accept: string; files: File[]; what: string; onPick: (f: File[]) => void }) {
  const [over, setOver] = useState(false);
  return (
    <label onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); onPick([...e.dataTransfer.files]); }}
      className={`grid cursor-pointer place-items-center gap-1 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition-colors ${over ? "border-[var(--brand)] bg-[var(--brand)]/10" : "border-[var(--border)] hover:border-[var(--brand)]"}`}>
      <input type="file" multiple accept={accept} className="sr-only" onChange={(e) => { onPick([...(e.target.files ?? [])]); e.target.value = ""; }} />
      <b className="text-[14px]">{files.length ? `${files.length} chosen: ${files.slice(0, 3).map((f) => f.name).join(", ")}${files.length > 3 ? "…" : ""}` : `Click to choose ${what}`}</b>
      <span className="text-[12px] text-muted">{files.length ? "Click to choose others" : "or drop them here"}</span>
    </label>
  );
}

const MAX_CLIP = 95 * 1024 * 1024;

// ------------------------------------------------------------------ Motion styles: learnt from the owner's trend videos
/** a video's frames taken in the browser (about one a second, at most 16, 432 px wide JPEGs): only these are sent, never
 * the video */
async function framesOf(file: File, most = 16): Promise<{ frames: string[]; times: number[]; seconds: number }> {
  const url = URL.createObjectURL(file), v = document.createElement("video");
  v.muted = true; v.playsInline = true; v.preload = "auto"; v.src = url;
  try {
    await new Promise<void>((ok, bad) => { v.onloadeddata = () => ok(); v.onerror = () => bad(new Error("This video could not be opened here.")); });
    const seconds = v.duration || 0, n = Math.max(3, Math.min(most, Math.round(seconds)));
    const c = document.createElement("canvas"); c.width = 432; c.height = Math.round(432 * (v.videoHeight / v.videoWidth || 16 / 9));
    const g = c.getContext("2d"); if (!g) throw new Error("This browser cannot read video frames.");
    const frames: string[] = [], times: number[] = [];
    for (let k = 0; k < n; k++) {
      const t = Math.min(seconds - 0.05, (k + 0.5) * seconds / n);
      await new Promise<void>((ok) => { v.onseeked = () => ok(); v.currentTime = Math.max(0, t); });
      g.drawImage(v, 0, 0, c.width, c.height); frames.push(c.toDataURL("image/jpeg", 0.78)); times.push(+t.toFixed(2));
    }
    return { frames, times, seconds };
  } finally { URL.revokeObjectURL(url); }
}

function MotionStyles() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["admin", "motion-styles"], queryFn: api.motionStyles });
  const [files, setFiles] = useState<File[]>([]), [step, setStep] = useState(""), [note, setNote] = useState("");
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin", "motion-styles"] });
  const learn = useMutation({ meta: { errorShown: true }, mutationFn: async () => {
      const failed: string[] = []; let done = 0;
      for (const [i, f] of files.entries()) {
        try { setStep(`Reading ${f.name} (${i + 1} of ${files.length})…`); const fr = await framesOf(f);
          setStep(`The AI is studying ${f.name}…`); await api.learnMotionStyle({ name: f.name.replace(/\.[^.]+$/, "").slice(0, 80), ...fr }); done++; refresh(); }
        catch { failed.push(f.name); }
      }
      return { done, failed };
    },
    onSuccess: (r) => { setNote(`${r.done} learnt${r.failed.length ? `; not learnt: ${r.failed.join(", ")}` : ""}.`); setFiles([]); setStep(""); } });
  const change = useMutation({ mutationFn: api.changeMotionStyle, onSuccess: refresh });
  const del = useMutation({ meta: { success: "Deleted" }, mutationFn: api.deleteMotionStyle, onSuccess: refresh });
  const styles = list.data?.styles ?? [];
  return (
    <div className="grid gap-4">
      <Card className="grid gap-3">
        <Heading as="h3">Learn from trend videos</Heading>
        <p className="m-0 text-[13px] text-muted">Give motion-graphics Reels you like. The AI studies each one like a motion designer: its colours, what its cards are made of (checkboxes, labels, boxes, arrows, shapes, numbers), where they sit, how they come in and how fast. Every motion video then designs its own cards in the manner of the styles that are on. Only frames are sent, not the video.</p>
        <Field label="Trend videos (as many as you like)"><FilePick accept="video/*" files={files} what="videos" onPick={(f) => { setFiles(f); setNote(""); }} /></Field>
        {learn.isPending ? <p className="m-0 flex items-center gap-2 text-[13px]" role="status"><SpinnerIcon size={16} /> {step}</p>
          : <Button icon="upload" disabled={!files.length} onClick={() => learn.mutate()}>{files.length ? `Learn from ${files.length} video${files.length > 1 ? "s" : ""}` : "Learn"}</Button>}
        {note && <p className="m-0 text-[13px]">{note}</p>}
      </Card>
      {list.isError && <ErrorBanner message={errorMessage(list.error)} onRetry={() => void list.refetch()} />}
      {list.isLoading && <Spinner />}
      {list.data && !styles.length && <EmptyState icon="video" title="No styles learnt yet" hint="Until then motion videos are designed from what the AI knows of trending motion Reels." />}
      {styles.map((m) => <MotionStyleCard key={m.id} m={m} onOn={(on) => change.mutate({ id: m.id, on })} onDelete={async () => { if (await confirmAction({ title: `Delete ${m.name}?`, body: "Motion videos stop following it.", ok: "Delete", danger: true })) del.mutate(m.id); }} />)}
    </div>
  );
}

function MotionStyleCard({ m, onOn, onDelete }: { m: MotionStyle; onOn: (on: boolean) => void; onDelete: () => void }) {
  const [open, setOpen] = useState(false), s = m.style;
  return (
    <Card className="grid gap-2">
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={m.thumb} alt="" className="w-20 shrink-0 rounded-lg" />
        <div className="grid min-w-0 flex-1 gap-1">
          <b className="text-[14px]">{m.name}</b>
          <span className="flex gap-1">{[...s.palette.bg, s.palette.accent, s.palette.soft].filter(Boolean).map((h, i) => <span key={i} title={`#${h}`} className="inline-block h-4 w-4 rounded-full border border-[var(--border)]" style={{ background: `#${h}` }} />)}</span>
          <p className="m-0 text-[13px]">{s.summary}</p>
          <span className="text-[12px] text-muted">{new Date(m.at).toLocaleDateString()} · {m.frames} frames · {s.examples.length} cards rebuilt</span>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Toggle on={m.on} onChange={onOn} label="Followed" />
        <Button size="sm" variant="secondary" onClick={() => setOpen(!open)}>{open ? "Less" : "What it learnt"}</Button>
        <Button size="sm" variant="secondary" onClick={onDelete}>Delete</Button>
      </div>
      {open && <div className="grid gap-1 text-[13px]">
        <p className="m-0"><b>Cards:</b> {s.parts}</p><p className="m-0"><b>Motion:</b> {s.motion}</p><p className="m-0"><b>Text:</b> {s.text}</p>
        {s.rules.length > 0 && <ul className="m-0 pl-5">{s.rules.map((r, i) => <li key={i}>{r}</li>)}</ul>}
      </div>}
    </Card>
  );
}
function AutopostClips() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["admin", "autopost-clips"], queryFn: api.autopostClips });
  const [files, setFiles] = useState<File[]>([]), [topic, setTopic] = useState(""), [pct, setPct] = useState(0), [note, setNote] = useState("");
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin", "autopost-clips"] });
  // one clip per request (a phone clip is often 30–90 MB and a request holds about 100 MB): any number can be chosen
  const fits = files.filter((f) => f.size <= MAX_CLIP), big = files.filter((f) => f.size > MAX_CLIP);
  const add = useMutation({ meta: { errorShown: true }, mutationFn: async () => {
      const total = fits.reduce((t, f) => t + f.size, 0) || 1, failed: string[] = []; let done = 0, added = 0;
      for (const f of fits) {
        try { const r = await api.addAutopostClips([f], topic, (x) => setPct(Math.round(((done + x * f.size) / total) * 100))); added += r.added.length; failed.push(...r.failed); }
        catch { failed.push(f.name); }
        done += f.size; refresh();
      }
      return { added, failed: [...failed, ...big.map((f) => f.name)] };
    },
    onSuccess: (r) => { setNote(`${r.added} added${r.failed.length ? `; not added: ${r.failed.join(", ")}` : ""}.`); setFiles([]); setPct(0); refresh(); } });
  const change = useMutation({ mutationFn: ({ id, c }: { id: string; c: { on?: boolean; topic?: string } }) => api.changeAutopostClip(id, c), onSuccess: refresh });
  const del = useMutation({ meta: { success: "Deleted" }, mutationFn: api.deleteAutopostClip, onSuccess: refresh });
  const clips = list.data?.clips ?? [];
  const mb = fits.reduce((t, f) => t + f.size, 0) / 1048576;
  return (
    <div className="grid gap-4">
      <Card className="grid gap-3">
        <Heading as="h3">Add clips</Heading>
        <p className="m-0 text-[13px] text-muted">Your own raw clips (a shoot, the app on a screen). They are used before free stock clips, the least used first. Free Pixabay and Pexels clips for the day&apos;s topic join them only when their keys are set; without the keys, add at least 3 clips here.</p>
        <Field label="Video clips (as many as you like; up to 95 MB each)"><FilePick accept="video/*" files={files} what="clips" onPick={(f) => { setFiles(f); setNote(""); }} /></Field>
        <Field label="Topic (optional: travel, gym, food… empty = any video)"><Input value={topic} maxLength={40} onChange={(e) => setTopic(e.target.value)} /></Field>
        {add.isPending ? <ProgressBar value={pct} label="Uploading…" /> : <Button icon="upload" disabled={!fits.length} onClick={() => add.mutate()}>{fits.length ? `Add ${fits.length} clip${fits.length > 1 ? "s" : ""} (${mb.toFixed(0)} MB)` : "Add clips"}</Button>}
        {big.length > 0 && <p className="m-0 text-[12.5px] text-danger">Over 95 MB, left out: {big.map((f) => f.name).join(", ")}. Trim or export it smaller (1080p) first.</p>}
        {note && <p className="m-0 text-[13px]">{note}</p>}
      </Card>
      {list.isError && <ErrorBanner message={errorMessage(list.error)} onRetry={() => void list.refetch()} />}
      {list.isLoading && <Spinner />}
      {list.data && !clips.length && <EmptyState icon="video" title="No clips of your own" hint="That is fine: free stock clips are used. Your own make the videos more yours." />}
      {clips.length > 0 && (
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4" aria-label="Clips">
          {clips.map((c) => (
            <Card key={c.id} className="grid gap-1.5 p-2">
              <video src={c.url} preload="metadata" controls playsInline className="aspect-[9/16] w-full rounded-lg bg-black object-cover" />
              <span className="truncate text-[12.5px]" title={c.name}>{c.name}</span>
              <span className="text-[12px] text-muted">{c.dur.toFixed(1)} s · {c.topic || "any"} · used {c.uses}×</span>
              <Toggle on={c.on} onChange={(on) => change.mutate({ id: c.id, c: { on } })} label="In use" />
              <Button size="sm" variant="secondary" onClick={async () => { if (await confirmAction({ title: `Delete ${c.name}?`, body: "The clip's file is deleted too.", ok: "Delete", danger: true })) del.mutate(c.id); }}>Delete</Button>
            </Card>
          ))}
        </section>
      )}
    </div>
  );
}

function AutopostSongs() {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["admin", "autopost-songs"], queryFn: api.autopostSongs });
  const [files, setFiles] = useState<File[]>([]), [free, setFree] = useState(false), [moods, setMoods] = useState<string[]>([]), [source, setSource] = useState("");
  const [done, setDone] = useState(0), [pct, setPct] = useState(0), [failed, setFailed] = useState<string[]>([]);
  const refresh = () => void qc.invalidateQueries({ queryKey: ["admin", "autopost-songs"] });
  // one file after another (a phone's upload of ten Reels at once would be slow and all-or-nothing)
  const add = useMutation({ meta: { errorShown: true },
    mutationFn: async () => {
      const bad: string[] = [];
      for (let i = 0; i < files.length; i++) {
        setDone(i); setPct(0);
        try { await api.addAutopostSong(files[i], { name: "", royaltyFree: free ? "yes" : "no", source, moods: moods.join(","), bpm: "" }, (f) => setPct(Math.round(f * 100))); }
        catch (e) { bad.push(`${files[i].name}: ${errorMessage(e)}`); }
      }
      setFailed(bad); return bad;
    },
    onSettled: () => { setFiles([]); setDone(0); setPct(0); refresh(); } });
  const change = useMutation({ mutationFn: ({ id, c }: { id: string; c: Parameters<typeof api.changeAutopostSong>[1] }) => api.changeAutopostSong(id, c), onSuccess: refresh });
  const del = useMutation({ meta: { success: "Deleted" }, mutationFn: api.deleteAutopostSong, onSuccess: refresh });
  const songs = list.data?.songs ?? [], on = songs.filter((s) => s.on);
  return (
    <div className="grid gap-4">
      <Card className="grid gap-3">
        <Heading as="h3">Add songs</Heading>
        <p className="m-0 text-[13px] text-muted">Give a song, or a video (a Reel you saved): only its sound is kept. Several at once is fine. The name is taken from the file; change it below.</p>
        <Field label="Songs or videos (MP3, M4A, WAV · MP4, MOV, WEBM; up to 95 MB each)">
          <FilePick accept="audio/*,video/*" files={files} what="songs or videos" onPick={(f) => { setFiles(f); setFailed([]); }} />
        </Field>
        <Toggle on={free} onChange={setFree} label="Royalty-free (YouTube Audio Library, Pixabay, bought)"
          hint={free ? "Posted on Instagram, Facebook and YouTube." : "Not royalty-free (e.g. a film song from Instagram): never posted on YouTube; Instagram and Facebook may mute it."} />
        <Field label="Where it came from (optional link)"><Input value={source} maxLength={300} onChange={(e) => setSource(e.target.value)} /></Field>
        <Field label="Moods (optional: the maker picks a song to suit the video)">
          <div className="flex flex-wrap gap-2">
            {MOODS.map((m) => <Button key={m} size="sm" variant={moods.includes(m) ? "primary" : "secondary"} onClick={() => setMoods((x) => (x.includes(m) ? x.filter((y) => y !== m) : [...x, m]))}>{m}</Button>)}
          </div>
        </Field>
        {add.isPending
          ? <ProgressBar value={pct} label={`Adding ${done + 1} of ${files.length}…`} />
          : <Button icon="upload" disabled={!files.length} onClick={() => add.mutate()}>{files.length > 1 ? `Add ${files.length} songs` : "Add the song"}</Button>}
        {failed.length > 0 && <ErrorBanner message={`Not added: ${failed.join(" · ")}`} />}
      </Card>

      {list.isError && <ErrorBanner message={errorMessage(list.error)} onRetry={() => void list.refetch()} />}
      {list.isLoading && <Spinner />}
      {list.data && !songs.length && <EmptyState icon="music" title="No marketing songs yet" hint="Add songs or saved Reels here: the daily video is made with one of them." />}
      {songs.length > 0 && (
        <section className="grid gap-2" aria-label="Marketing songs">
          <p className="m-0 text-[12.5px] text-muted">{on.length} in use · {on.filter((s) => s.royaltyFree).length} royalty-free (the only ones YouTube gets)</p>
          {songs.map((s) => <SongRow key={s.id} s={s} onChange={(c) => change.mutate({ id: s.id, c })}
            onDelete={async () => { if (await confirmAction({ title: `Delete ${s.name}?`, body: "Its sound file is deleted too. Videos already posted keep their sound.", ok: "Delete", danger: true })) del.mutate(s.id); }} />)}
        </section>
      )}
    </div>
  );
}

function SongRow({ s, onChange, onDelete }: { s: AutopostSong; onChange: (c: { on?: boolean; royaltyFree?: boolean; name?: string; moods?: string[] }) => void; onDelete: () => void }) {
  const [name, setName] = useState(s.name);
  return (
    <Card className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Input className="max-w-sm" value={name} maxLength={80} aria-label="Name" onChange={(e) => setName(e.target.value)} onBlur={() => { if (name.trim() && name.trim() !== s.name) onChange({ name: name.trim() }); }} />
        <div className="flex items-center gap-2">
          <Toggle on={s.on} onChange={(on) => onChange({ on })} label="In use" />
          <Button size="sm" variant="secondary" onClick={onDelete}>Delete</Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[12.5px] text-muted">
        <span>{clock(s.dur)}</span>
        {s.fromVideo && <Badge>from a video</Badge>}
        <Badge tone={s.royaltyFree ? "success" : "warning"}>{s.royaltyFree ? "Royalty-free" : "Not on YouTube"}</Badge>
        {s.uses > 0 && <span>· used {s.uses}×</span>}
        {s.source && <a className="text-accent" href={s.source} target="_blank" rel="noreferrer">source</a>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {MOODS.map((m) => <Button key={m} size="sm" variant={s.moods.includes(m) ? "primary" : "secondary"} onClick={() => onChange({ moods: s.moods.includes(m) ? s.moods.filter((x) => x !== m) : [...s.moods, m] })}>{m}</Button>)}
      </div>
      <Toggle on={s.royaltyFree} onChange={(royaltyFree) => onChange({ royaltyFree })} label="Royalty-free" hint="Off: never posted on YouTube." />
      <audio controls preload="none" src={s.url} className="w-full" />
    </Card>
  );
}
