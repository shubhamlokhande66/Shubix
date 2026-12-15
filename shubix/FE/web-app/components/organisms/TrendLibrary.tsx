"use client";

import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Dropzone } from "@/components/molecules/Dropzone";
import { ProgressBar } from "@/components/molecules/ProgressBar";
import { Badge, Button, Card, Heading, Icon, IconButton, Select, Spinner } from "@/components/atoms";
import { EmptyState, ErrorBanner, Field, PageHeader, SidePanel } from "@/components/molecules";
import { StatTile } from "@/components/molecules/StatTile";
import { api, errorMessage } from "@/lib/api";
import { askToNotify, stayAlive, titleDone, titleProgress } from "@/lib/background";
import { PICKER_VIDEO, isVideoFile } from "@/lib/format";
import { cn } from "@/lib/cn";
import { reelKey } from "@/lib/reelKey";
import type { LearningOdd, StyleSuggestion } from "@/types/api";

/** The studio's own reader (components/studio/engine.ts, window.shubixTeach): the same reading as "Copy a Reel", so the
 * styles learned here are the ones every Reel is made with. */
type TeachResult = { ok: number; bad: number; skip: number; cuts: number; newCuts: number; effects: number; stopped: boolean; kinds?: Record<string, number> };
/** a mixed bunch: Shubix decides each Reel's kind as it reads it (engine.ts reelKindOf, server/studio/reelKind.ts) */
const AUTO = "auto";
type Teacher = { run: (files: File[], kind: string, shared: boolean, say: (text: string, part?: number) => void, onReel?: (d: ReelDone) => void) => Promise<TeachResult>; stop: () => void; busy: () => boolean };
type KindSkill = { n: number; accuracy: { n: number; learned: number; baseline: number } | null };
const skillOf = async (kind: string): Promise<KindSkill> => {
  const r = await fetch(`/api/studio/styles/learned?category=${encodeURIComponent(kind)}&scope=all`, { credentials: "same-origin" });
  if (!r.ok) throw new Error(`Could not read the ${kind} style (${r.status})`);
  return r.json();
};
const pct = (x: number) => `${Math.round(x * 100)}%`;
const readerOf = (f: HTMLIFrameElement | null) => (f?.contentWindow as (Window & { shubixTeach?: Teacher }) | null | undefined)?.shubixTeach;

/** One Reel as the reader finished it (engine.ts teachMany's onReel): the "Just learned" and "not sure" lists */
type ReelDone = { name: string; ok: boolean; id?: string; kind?: string; sure?: number; by?: string; subjects?: string[]; cuts?: number; oneTake?: boolean; reason?: string };
/** below this Shubix's kind is shown for a check (the administrator may put it under another kind) */
const NOT_SURE = 0.75;
// what the reader says when it cannot learn a Reel, in plain words (never its error: safe-ui-messages)
const whyNot = (r?: string) => (r && /short/i.test(r) ? "too short to learn from" : "this video could not be read");
const kindName = (k?: string) => KINDS.find(([v]) => v === k)?.[1] ?? "Other";

/** Many Reels at once (any number), each read on this device by the studio's reader in a frame no one sees; the video
 * never leaves the device, only what was read goes to the database (all of it: styles.ts Reading). "Shubix decides":
 * a mixed bunch, each Reel's kind seen by Shubix AI from 6 small pictures (server/studio/reelKind.ts); or one kind for
 * all. Reels learned before (by their key, lib/reelKey.ts) are counted before the start and skipped. */
function TeachForm({ first = AUTO, onBusy, onClose }: { first?: string; onBusy?: (busy: boolean) => void; onClose?: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const qc = useQueryClient();
  const [auto, setAuto] = useState(first === AUTO);
  const [one, setOne] = useState(first === AUTO ? "wedding" : first);
  const kind = auto ? AUTO : one;
  const [files, setFiles] = useState<File[]>([]);
  const [already, setAlready] = useState<number | null>(null);   // of the chosen Reels, how many are learned already
  const [load, setLoad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [part, setPart] = useState(0);
  const [done, setDone] = useState<ReelDone[]>([]);
  const [result, setResult] = useState<{ r: TeachResult; before: Record<string, KindSkill | null>; after: Record<string, KindSkill | null>; kind: string } | null>(null);
  const [moved, setMoved] = useState<Record<string, string>>({});
  const [allUnsure, setAllUnsure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const skill = useQuery({ queryKey: ["kind-skill", one], queryFn: () => skillOf(one), staleTime: 60_000, retry: 1, enabled: !auto });

  // the chosen Reels learned already (their keys in the learning log; older ones by name): counted before the start
  useEffect(() => {
    if (!files.length) { setAlready(null); return; }
    let stop = false; setAlready(null);
    (async () => {
      const r = await fetch(`/api/admin/learning?names=${encodeURIComponent(kind)}`, { credentials: "same-origin" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      const keys = new Set<string>(r?.keys ?? []), names = new Set<string>(r?.names ?? []);
      let n = 0;
      for (const f of files) {
        if (stop) return;
        const k = await reelKey(f);
        if ((k && keys.has(k)) || names.has(f.name.replace(/\.[^.]+$/, "").slice(0, 120))) n++;
      }
      if (!stop) setAlready(n);
    })();
    return () => { stop = true; };
  }, [files, kind]);

  // the reader: the studio page in a tiny frame (kept on screen: a frame that is not shown does not decode video)
  async function teacher(): Promise<Teacher> {
    setLoad(true);
    for (let i = 0; i < 240; i++) {
      const t = readerOf(frame.current);
      if (t) return t;
      await new Promise((ok) => setTimeout(ok, 250));
    }
    throw new Error("Shubix's reader did not start. Reload the page and try again.");
  }
  const skills = async (ks: string[]) => Object.fromEntries(await Promise.all(ks.map(async (k) => [k, await skillOf(k).catch(() => null)] as const)));
  async function start() {
    setError(null); setResult(null); setDone([]); setMoved({}); setAllUnsure(false); setBusy(true); setPart(0); setStatus("Starting Shubix's reader…"); onBusy?.(true);
    const rest = stayAlive(); askToNotify();   // from this tap: it goes on in another tab, and minimized
    const ask = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener("beforeunload", ask);
    const k = kind, list = files;
    try {
      const before = await skills(k === AUTO ? KINDS.map(([v]) => v) : [k]);
      const t = await teacher();
      const r = await t.run(list, k, true, (text, p) => { setStatus(text); if (p !== undefined) { setPart(p); titleProgress("learn", "Learning Reels", p); } },
        (d) => setDone((cur) => [...cur, d]));
      const touched = k === AUTO ? Object.keys(r.kinds ?? {}) : [k];
      const after = await skills(touched);
      setResult({ r, before, after, kind: k }); setFiles([]);
      qc.invalidateQueries({ queryKey: ["kind-skill"] });
      qc.invalidateQueries({ queryKey: ["learning-log"] }); qc.invalidateQueries({ queryKey: ["style-kinds"] });
    } catch (e) { setError(errorMessage(e)); }
    finally { rest(); titleDone("learn"); window.removeEventListener("beforeunload", ask); setBusy(false); setStatus(""); onBusy?.(false); }
  }
  const stop = () => { readerOf(frame.current)?.stop(); setStatus("Stopping after this Reel…"); };
  async function move(d: ReelDone, to: string) {
    if (!d.id) return;
    const r = await fetch(`/api/studio/styles/${encodeURIComponent(d.id)}`, { method: "PATCH", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ category: to }) });
    if (!r.ok) { setError(`Could not move ${d.name}. Please try again.`); return; }
    setMoved((m) => ({ ...m, [d.id!]: to })); qc.invalidateQueries({ queryKey: ["style-kinds"] });
  }
  const fresh = already === null ? files.length : files.length - already;
  const learned = done.filter((d) => d.ok), bad = done.length - learned.length, kindsSoFar = new Set(learned.map((d) => d.kind)).size;
  const unsure = result?.kind === AUTO ? done.filter((d) => d.ok && d.id && (d.sure ?? 0) < NOT_SURE) : [];
  const box = "rounded-[14px] border border-border bg-surface";

  return (
    <div className="flex min-h-full flex-col gap-4">
      {!busy && !result && (<>
        <p className="m-0 text-[13px] leading-relaxed text-muted">Drop Reels of any kind together, as many as you like. Shubix reads each one on this computer: its cuts, transitions, beat, zooms, effects and colours. Everything it reads is saved, so you never give a Reel twice.</p>
        <div className="flex flex-col gap-2">
          <span className="text-[12px] font-bold text-muted">Kind of Reel</span>
          <div className="grid grid-cols-2 gap-2" role="group" aria-label="Kind of Reel">
            <button type="button" aria-pressed={auto} onClick={() => setAuto(true)}
              className={cn("flex min-h-16 flex-col gap-0.5 rounded-[14px] border px-3 py-2.5 text-left", auto ? "border-accent bg-[var(--chip-on)]" : "border-border bg-surface")}>
              <span className={cn("text-[14px] font-extrabold", auto && "text-accent")}>✦ Shubix decides</span>
              <span className="text-[11.5px] text-muted">A mixed bunch: each Reel goes to its kind</span>
            </button>
            <button type="button" aria-pressed={!auto} onClick={() => setAuto(false)}
              className={cn("flex min-h-16 flex-col gap-0.5 rounded-[14px] border px-3 py-2.5 text-left", !auto ? "border-accent bg-[var(--chip-on)]" : "border-border bg-surface")}>
              <span className={cn("text-[14px] font-bold", !auto && "text-accent")}>I choose one kind</span>
              <span className="text-[11.5px] text-muted">All these Reels are Wedding, Food…</span>
            </button>
          </div>
          {!auto && (<>
            <Select aria-label="Kind of Reel" value={one} onChange={(e) => setOne(e.target.value)} className="h-10 text-[13px]">
              {KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </Select>
            <span className="text-[12px] text-muted" aria-live="polite">{skill.isLoading ? `Reading what Shubix knows about ${kindName(one)} Reels…`
              : !skill.data?.n ? `Shubix has not learned any ${kindName(one)} Reel yet.`
              : `Shubix knows ${skill.data.n} ${kindName(one)} Reel${skill.data.n === 1 ? "" : "s"}${skill.data.accuracy ? `: its style comes ${pct(skill.data.accuracy.learned)} close to a real one.` : "."}`}</span>
          </>)}
        </div>
        <Dropzone label="Drop Reels here" hint="MP4, MOV, WEBM · any number" accept={PICKER_VIDEO} multiple validate={isVideoFile}
          onReject={(n) => setError(`Not a video: ${n.join(", ")}`)} onFiles={(f) => { setError(null); setFiles((cur) => [...cur, ...f]); }} />
        {files.length > 0 && (<>
          <div className={cn(box, "flex items-center gap-2.5 px-3.5 py-2.5 text-[13px]")}>
            <Icon name="video" size={17} className="shrink-0 text-accent" />
            <span className="min-w-0 flex-1"><b>{files.length.toLocaleString()} Reel{files.length === 1 ? "" : "s"}</b> chosen · {(files.reduce((a, f) => a + f.size, 0) / 1e9).toFixed(1)} GB</span>
            <Button size="sm" variant="ghost" onClick={() => setFiles([])}>Clear</Button>
          </div>
          <div className={cn(box, "flex flex-col gap-2 px-3.5 py-3 text-[12.5px]")} aria-live="polite">
            <div className="flex justify-between"><span className="text-muted">Already learned (skipped)</span><b>{already === null ? "checking…" : already.toLocaleString()}</b></div>
            <div className="flex justify-between"><span className="text-muted">New to learn</span><b>{already === null ? "…" : fresh.toLocaleString()}</b></div>
            {auto && <div className="flex justify-between"><span className="text-muted">Shubix AI to see the kind</span><b>6 small pictures a Reel</b></div>}
          </div>
        </>)}
        {auto && <p className="m-0 text-[12px] leading-relaxed text-muted">Only 6 small pictures of each Reel go to Shubix AI to see its kind. The video stays on this computer.</p>}
      </>)}

      {busy && (<>
        <ProgressBar value={part * 100} label={status || "Reading"} showEta />
        <div className="grid grid-cols-3 gap-2">
          {[[learned.length, "learned"], [bad, "could not read"], ...(kind === AUTO ? [[kindsSoFar, "kinds so far"]] : [])].map(([n, l]) => (
            <div key={l} className={cn(box, "flex flex-col gap-0.5 px-3 py-2.5")}><span className="text-[20px] font-extrabold">{n}</span><span className="text-[11.5px] text-muted">{l}</span></div>
          ))}
        </div>
        {done.length > 0 && (
          <div className="flex flex-col gap-2">
            <span className="text-[12px] font-bold text-muted">Just learned</span>
            <ul className="m-0 flex list-none flex-col gap-1.5 p-0" aria-label="Reels just learned">
              {done.slice(-5).reverse().map((d, i) => (
                <li key={done.length - i} className={cn(box, "flex items-center gap-2.5 px-3 py-2.5")}>
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <b className="truncate text-[13px]">{d.name}</b>
                    <span className={cn("truncate text-[11.5px]", d.ok ? "text-muted" : "text-danger")}>{d.ok ? [d.subjects?.slice(0, 3).join(", "), d.oneTake ? "one take" : `${d.cuts} cuts`].filter(Boolean).join(" · ") : `Could not read: ${whyNot(d.reason)}`}</span>
                  </span>
                  {d.ok ? <Badge tone="brand">{kindName(d.kind)}</Badge> : <Badge tone="neutral">Skipped</Badge>}
                  {d.ok && kind === AUTO && <span className="w-9 text-right text-[11.5px] text-muted">{d.by === "ai" ? pct(d.sure ?? 0) : "—"}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="m-0 text-[12px] leading-relaxed text-muted">You can use another tab or minimize this window: it goes on. Keep this tab open and the computer awake. Stopped or closed, it goes on where it was next time.</p>
      </>)}

      {result && !busy && (<>
        <div className="flex items-center gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-success/15 text-success"><Icon name="check" size={20} /></span>
          <span className="flex flex-col gap-0.5">
            <b className="text-[16px]">{result.r.stopped ? "Stopped. " : ""}Learned from {result.r.ok.toLocaleString()} Reel{result.r.ok === 1 ? "" : "s"}</b>
            <span className="text-[12px] text-muted">{[result.r.skip ? `${result.r.skip} already learned, skipped` : "", result.r.bad ? `${result.r.bad} could not be read` : ""].filter(Boolean).join(" · ") || "Every Reel was read"}</span>
          </span>
        </div>
        {result.r.ok > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[12px] font-bold text-muted">{result.kind === AUTO ? "Sorted by Shubix into" : "Learned as"}</span>
            <div className={cn(box, "overflow-hidden")}>
              <div className="grid grid-cols-[minmax(0,1fr)_56px_130px] gap-2 border-b border-border px-3 py-2 text-[11px] font-bold text-muted"><span>Kind</span><span className="text-right">Reels</span><span className="text-right">Style comes close</span></div>
              {Object.entries(result.r.kinds ?? { [result.kind]: result.r.ok }).sort((a, b) => b[1] - a[1]).map(([k, n]) => {
                const a = result.after[k]?.accuracy, b = result.before[k]?.accuracy;
                return (
                  <div key={k} className="grid grid-cols-[minmax(0,1fr)_56px_130px] gap-2 border-b border-border/60 px-3 py-2 text-[13px] last:border-b-0">
                    <b>{kindName(k)}</b><span className="text-right">{n}</span>
                    <span className="text-right">{a ? <><b className="text-accent">{pct(a.learned)}</b> <span className="text-muted">{b ? `(was ${pct(b.learned)})` : "(new)"}</span></> : <span className="text-muted">needs 3 Reels</span>}</span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
        {result.r.cuts > 0 && <p className="m-0 text-[12px] text-muted">{result.r.cuts - result.r.newCuts} of {result.r.cuts} transitions known{result.r.newCuts ? `, ${result.r.newCuts} new ones Shubix cannot make yet` : ""}{result.r.effects ? `, ${result.r.effects} effects not learned yet` : ""}: see the Learning log.</p>}
        {unsure.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[12px] font-bold text-muted">Shubix was not sure about {unsure.length}</span>
              <span className="text-[11.5px] text-muted">Change the kind if it is wrong</span>
            </div>
            {(allUnsure ? unsure : unsure.slice(0, 2)).map((d) => (
              <div key={d.id} className={cn(box, "flex items-center gap-2.5 py-2 pl-3 pr-2")}>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <b className="truncate text-[13px]">{d.name}</b>
                  <span className="truncate text-[11.5px] text-muted">{[d.subjects?.slice(0, 3).join(", "), d.by === "ai" ? `${pct(d.sure ?? 0)} sure` : "decided without Shubix AI"].filter(Boolean).join(" · ")}</span>
                </span>
                <Select aria-label={`Kind of ${d.name}`} value={moved[d.id!] ?? d.kind} onChange={(e) => void move(d, e.target.value)} className="h-10 w-auto text-[13px] font-bold">
                  {KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                </Select>
              </div>
            ))}
            {unsure.length > 2 && !allUnsure && <button type="button" className="self-start py-1.5 text-[12.5px] font-bold text-accent" onClick={() => setAllUnsure(true)}>See all {unsure.length}</button>}
          </div>
        )}
      </>)}

      {error && <ErrorBanner title="Could not learn from these Reels" message={error} />}
      <div className="sticky bottom-0 -mx-4 -mb-4 mt-auto flex justify-end gap-2 border-t border-border bg-[var(--bar)] px-5 py-3 md:-mx-5 md:-mb-5">
        {busy && <><Button variant="secondary" onClick={stop}>Stop</Button><Button loading disabled>Learning…</Button></>}
        {!busy && result && <><Button variant="secondary" onClick={() => { setResult(null); setDone([]); }}>Teach more</Button><Button onClick={onClose}>Done</Button></>}
        {!busy && !result && (
          <Button icon="trend" disabled={!files.length || already === null || fresh === 0} onClick={() => void start()}>
            {!files.length ? "Teach Shubix" : already === null ? "Checking…" : fresh === 0 ? "All learned already" : `Teach Shubix ${fresh.toLocaleString()} Reel${fresh === 1 ? "" : "s"}`}
          </Button>
        )}
      </div>
      {load && <iframe ref={frame} src="/engine" title="Shubix's reader" aria-hidden tabIndex={-1} className="pointer-events-none fixed bottom-0 right-0 h-[4px] w-[4px] border-0 opacity-0" />}
    </div>
  );
}

const KINDS: [string, string][] = [["wedding", "Wedding"], ["travel", "Travel"], ["festival", "Festival"], ["dance", "Dance"], ["talking", "Talking"], ["product", "Product"],
  ["food", "Food"], ["fitness", "Fitness"], ["vlog", "Vlog"], ["birthday", "Birthday"], ["car", "Car & bike"], ["shop", "Shop & opening"], ["event", "Event & party"], ["other", "Other"]]; // server/studio/styles.ts CATEGORIES

function SuggestionRow({ s }: { s: StyleSuggestion }) {
  const qc = useQueryClient();
  const [kind, setKind] = useState("");
  const [error, setError] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: ["style-suggestions"] });
  const use = useMutation({ mutationFn: () => api.useStyleSuggestion(s.id, kind), onSuccess: refresh, onError: (e) => setError(errorMessage(e)) });
  const remove = useMutation({ meta: { success: "Removed" }, mutationFn: () => api.removeStyleSuggestion(s.id), onSuccess: refresh, onError: (e) => setError(errorMessage(e)) });
  const busy = use.isPending || remove.isPending;
  return (
    <li className="flex flex-col gap-2.5 rounded-xl border border-border bg-surface p-3">
      <div className="flex items-center gap-2">
        <Badge tone={s.from === "made" ? "success" : "brand"}>{s.from === "made" ? "Made & saved" : "Copied"}</Badge>
        <b className="min-w-0 flex-1 truncate text-[13.5px]">{s.name}</b>
      </div>
      <span className="text-[12px] text-muted">{s.dur}s{s.bpm ? ` · ${s.bpm} BPM` : ""} · {s.pace}{s.trans ? ` · ${s.trans}` : ""}</span>
      <div className="flex flex-wrap items-center gap-2">
        <Select aria-label={`Kind of Reel for ${s.name}`} value={kind} onChange={(e) => setKind(e.target.value)} className="h-9 min-w-0 flex-1 text-[13px]">
          <option value="">Kind of Reel…</option>
          {KINDS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </Select>
        <Button size="sm" loading={use.isPending} disabled={busy || !kind} onClick={() => { setError(null); use.mutate(); }}>Use</Button>
        <IconButton icon="trash" size={34} iconSize={15} plain label={`Remove ${s.name}`} className="text-danger" disabled={busy} onClick={() => { setError(null); remove.mutate(); }} />
      </div>
      {error && <ErrorBanner message={error} />}
    </li>
  );
}

/** Reels creators copied in the studio ("Copy a Reel") or made and saved: only their numbers are kept, never the video. Only the
 * administrator teaches the styles: each waits here until it is used (under a kind) or removed. */
function Suggestions() {
  const q = useQuery({ queryKey: ["style-suggestions"], queryFn: api.styleSuggestions });
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[12.5px] text-muted">Reels people gave to “Match a Reel&apos;s Style” (Copied) and Reels they made and saved (Made &amp; saved). They never see this. Only the numbers are kept (pace, cuts, transitions, look), never the video. Pick the kind and tap Use to teach Shubix&apos;s styles with it, or remove it.</p>
      {q.isLoading && <Spinner size="sm" label="Loading…" />}
      {q.error && <ErrorBanner message={errorMessage(q.error)} />}
      {q.data && q.data.items.length === 0 && <EmptyState icon="check" title="Nothing waiting" hint="New Reels from people show up here." />}
      {q.data && q.data.items.length > 0 && <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Reels from users">{q.data.items.map((s) => <SuggestionRow key={s.id} s={s} />)}</ul>}
      {q.data && q.data.total > q.data.items.length && <p className="m-0 text-[12px] text-muted">Showing the newest {q.data.items.length} of {q.data.total}.</p>}
    </div>
  );
}

/** One row of what could not be learned: what it looks like, how often, in how many Reels, and whether the studio has it */
function OddRow({ o }: { o: LearningOdd }) {
  return (
    <li className="flex flex-col gap-1 rounded-xl border border-border bg-surface-2/40 px-3 py-2.5 text-[13px]">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">{o.guess}</span>
        {o.ours ? <Badge tone="neutral">Studio has it: {o.ours}</Badge> : <Badge tone="brand">New: not in the studio</Badge>}
        <span className="ml-auto text-muted">{o.n}× in {o.reels} Reel{o.reels === 1 ? "" : "s"}</span>
      </div>
      {o.looks.length > 0 && <span className="text-[12px] text-muted">Looks like: {o.looks.map((l) => `${l.sig} (${l.n})`).join(" · ")}</span>}
    </li>
  );
}

/** The learning log: for the Reels taught from many, how many transitions the reader knew, and apart from them the
 * transitions it does not know and the effects in a shot it does not learn (new ones, and ones the studio has). */
function LearningLogView() {
  const q = useQuery({ queryKey: ["learning-log"], queryFn: api.learningLog, refetchInterval: 15000 });
  const d = q.data;
  return (
    <div className="flex flex-col gap-3">
      <p className="m-0 text-[12.5px] text-muted">Every Reel taught from “Learn a new trend → Many Reels”. Known: the transitions Shubix reads and learns. Not learned: what it saw but cannot learn yet, kept apart, so you see what the studio still lacks. Only the numbers are kept, never the video.</p>
      {q.isLoading && <Spinner size="sm" label="Loading…" />}
      {q.error && <ErrorBanner message={errorMessage(q.error)} />}
      {d && d.reels + d.failed === 0 && <EmptyState icon="trend" title="Nothing taught yet" hint="Teach from many Reels: each one shows up here." />}
      {d && d.reels + d.failed > 0 && (<>
        <div className="grid grid-cols-2 gap-2">
          <StatTile icon="video" label="Reels learned" value={d.reels} />
          <StatTile icon="close" label="Could not be read" value={d.failed} />
          <StatTile icon="check" label="Transitions known" value={d.cuts ? `${d.read} of ${d.cuts} (${Math.round((d.read / d.cuts) * 100)}%)` : "0"} />
          <StatTile icon="plus" label="Transitions not known" value={d.unreadCuts} />
        </div>
        <Heading size="section" as="h3">Transitions known</Heading>
        <p className="m-0 text-[12.5px] text-muted">{d.known.map((k) => `${k.kind} ${k.n}`).join(" · ") || "None yet"}</p>
        <Heading size="section" as="h3">Transitions not known</Heading>
        {d.newTransitions.length ? <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Transitions not known">{d.newTransitions.map((o) => <OddRow key={o.guess + o.ours} o={o} />)}</ul> : <p className="m-0 text-[12.5px] text-muted">None: every transition was read.</p>}
        <Heading size="section" as="h3">Effects in a shot not learned</Heading>
        {d.effects.length ? <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Effects not learned">{d.effects.map((o) => <OddRow key={o.guess + o.ours} o={o} />)}</ul> : <p className="m-0 text-[12.5px] text-muted">None seen.</p>}
        <Heading size="section" as="h3">Latest Reels</Heading>
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[12.5px]" aria-label="Latest Reels taught">
          {d.recent.map((r) => (
            <li key={r.category + r.name} className="flex flex-wrap gap-x-2 border-b border-border py-1.5">
              <span className="min-w-0 flex-1 truncate">{r.name}</span><span className="text-muted">{r.category}</span>
              <span className={r.ok ? "text-muted" : "text-danger"}>{r.ok ? `${r.cuts - r.unreadCuts}/${r.cuts} known${r.unreadCuts ? `, ${r.unreadCuts} not` : ""}${r.effects ? `, ${r.effects} effects` : ""}` : `not read: ${r.reason ?? ""}`}</span>
            </li>
          ))}
        </ul>
      </>)}
    </div>
  );
}

/** My trends (Admin → Tools → My trends, and /trends): what Shubix knows about each kind of Reel (taught from many
 * Reels, read on this device), the learning log, and the Reels people made or copied waiting to teach its styles.
 * Only these styles make Reels: a kind's style for its templates without the AI, and every kind's for Shubix AI. */
type Kinds = { categories: Record<string, { mine: number; shared: number }> };
const kindsNow = async (): Promise<Kinds> => {
  const r = await fetch("/api/studio/styles", { credentials: "same-origin" });
  if (!r.ok) throw new Error(`Could not read what Shubix knows (${r.status})`);
  return r.json();
};

export function TrendLibrary({ embedded = false }: { embedded?: boolean } = {}) {
  const q = useQuery({ queryKey: ["style-kinds"], queryFn: kindsNow });
  const waiting = useQuery({ queryKey: ["style-suggestions"], queryFn: api.styleSuggestions });
  const [panel, setPanel] = useState<"learn" | "users" | "log" | null>(null);
  const [startKind, setStartKind] = useState(AUTO), [teaching, setTeaching] = useState(false);
  const cats = q.data?.categories ?? {}, waitingN = waiting.data?.total ?? 0;
  // what every creator's Reels use: the shared Reels of each kind (the app's own Reels, and the ones taught here)
  const known = KINDS.map(([k, n]) => ({ k, n, reels: cats[k]?.shared ?? 0 }));
  const reels = known.reduce((a, x) => a + x.reels, 0), kindsOn = known.filter((x) => x.reels >= 2).length;
  const learn = (k: string) => { setStartKind(k); setPanel("learn"); };
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      {!embedded && <PageHeader title="My trends" subtitle="Teach Shubix from real Reels: each kind's cuts, pace, transitions and look." />}
      <div className="grid gap-2 sm:grid-cols-3 sm:gap-3">
        <StatTile icon="trend" label="Kinds Shubix knows" value={`${kindsOn} of ${KINDS.length}`} />
        <StatTile icon="video" label="Reels learned" value={reels} />
        <StatTile icon="user" label="Waiting from users" value={waitingN} />
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <button type="button" onClick={() => learn(AUTO)} aria-haspopup="dialog"
          className="flex items-center gap-3 rounded-2xl border border-accent/50 bg-[linear-gradient(120deg,color-mix(in_srgb,var(--accent)_14%,var(--surface)),var(--surface))] px-4 py-3.5 text-left shadow-[var(--shadow)] transition-colors hover:border-accent">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-on-accent [background:var(--gold-gradient)]"><Icon name="plus" size={19} /></span>
          <span className="min-w-0 flex-1"><Heading size="section" as="h2">Learn a new trend</Heading><span className="block truncate text-[12.5px] text-muted">Any Reels: Shubix sorts them by kind</span></span>
          <Icon name="chevron" size={18} className="shrink-0 text-muted" />
        </button>
        <button type="button" onClick={() => setPanel("log")} aria-haspopup="dialog"
          className="flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3.5 text-left shadow-[var(--shadow)] transition-colors hover:border-accent/60">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent"><Icon name="trend" size={19} /></span>
          <span className="min-w-0 flex-1"><Heading size="section" as="h2">Learning log</Heading><span className="block truncate text-[12.5px] text-muted">What was learned, and what could not be</span></span>
          <Icon name="chevron" size={18} className="shrink-0 text-muted" />
        </button>
        <button type="button" onClick={() => setPanel("users")} aria-haspopup="dialog"
          className="flex items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3.5 text-left shadow-[var(--shadow)] transition-colors hover:border-accent/60">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/12 text-accent"><Icon name="user" size={19} /></span>
          <span className="min-w-0 flex-1"><Heading size="section" as="h2">Reels from users</Heading><span className="block truncate text-[12.5px] text-muted">Copied and made Reels waiting to teach</span></span>
          {waitingN > 0 && <Badge tone="brand">{waitingN} waiting</Badge>}
          <Icon name="chevron" size={18} className="shrink-0 text-muted" />
        </button>
      </div>

      <div className="flex items-center justify-between gap-2.5">
        <Heading>What Shubix knows</Heading>
        <span className="text-[12.5px] text-muted">Tap a kind to teach it more</span>
      </div>
      {q.isLoading && <Spinner size="sm" label="Reading what Shubix knows…" />}
      {q.error && <ErrorBanner message={errorMessage(q.error)} />}
      {q.data && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {known.map(({ k, n, reels: r }) => (
            <button key={k} type="button" onClick={() => learn(k)} aria-label={`${n}: ${r} Reels learned. Teach more`}
              className="flex flex-col items-start gap-1 rounded-2xl border border-border bg-surface px-3.5 py-3 text-left shadow-[var(--shadow)] transition-colors hover:border-accent/60">
              <span className="text-[13.5px] font-semibold">{n}</span>
              <span className="text-[12px] text-muted">{r ? `${r} Reel${r === 1 ? "" : "s"} learned` : "Nothing learned yet"}</span>
              {r < 2 && <Badge tone="neutral">Needs Reels</Badge>}
            </button>
          ))}
        </div>
      )}

      <SidePanel open={panel === "learn"} onClose={() => { if (!teaching) setPanel(null); }} title="Learn a new trend" where="My trends"><TeachForm onBusy={setTeaching} key={startKind} first={startKind} onClose={() => setPanel(null)} /></SidePanel>
      <SidePanel open={panel === "log"} onClose={() => setPanel(null)} title="Learning log" where="My trends"><LearningLogView /></SidePanel>
      <SidePanel open={panel === "users"} onClose={() => setPanel(null)} title="Reels from users" where="My trends" badge={waitingN ? <Badge tone="brand">{waitingN} waiting</Badge> : undefined}><Suggestions /></SidePanel>
    </div>
  );
}
