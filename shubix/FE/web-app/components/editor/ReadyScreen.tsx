"use client";
/** Your Reel is ready (owner, 2026-12-12; design "Your Reel is ready · Shubix design"): after Making, Shubix's Reel plays
 * first, with Export and Edit in the editor. The editor edits a copy (engine rvApi); once an edit is kept there are two
 * versions, ✦ Shubix AI and ✎ My edit, each watched and exported from here. Phones and computers. */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Live, press, rvOf, studioOf, type EditorState } from "./studioLink";
import { AskSheet } from "./AskSheet";
import { LOW_MATCH, MATCH_PARTS, lowMatchWhy, matchLine } from "@shubix/core/lib/match-style";
import { talkBeforeAfter, talkDidLine, type TalkDone } from "@shubix/core/lib/talk-style";

/** a Talking Reel: what Shubix did to the talk (engine.ts __studio.talkDone), read now and then (the captions come after) */
function useTalk(root: HTMLElement) {
  const get = () => (root as unknown as { __studio?: { talkDone?: TalkDone | null } }).__studio?.talkDone ?? null;
  const [d, setD] = useState(get);
  useEffect(() => { const t = setInterval(() => setD((o) => { const n = get(); return JSON.stringify(n) === JSON.stringify(o) ? o : n; }), 1000); return () => clearInterval(t); }, [root]);   // eslint-disable-line react-hooks/exhaustive-deps
  return d;
}

/** What Shubix did (board TV-Phone 7): the talk before and after, the parts kept along the whole video (the pauses cut
 * between them in red) */
function TalkCard({ d }: { d: TalkDone }) {
  const gaps: [number, number][] = [];
  let at = 0;
  for (const [a, b] of d.kept) { if (a - at > 0.05) gaps.push([at, a]); at = Math.max(at, b); }
  if (d.total - at > 0.05) gaps.push([at, d.total]);
  return (
    <div className="grid gap-2 rounded-[14px] border border-accent/35 bg-accent/8 p-2.5">
      <div className="flex items-center gap-2"><b className="flex-1 text-[14px] font-extrabold">What Shubix did</b><span className="rounded-[8px] bg-emerald-500/15 px-2 py-0.5 text-[12px] font-extrabold text-emerald-500">{talkBeforeAfter(d)}</span></div>
      <div className="relative h-[22px] overflow-hidden rounded-[7px] bg-accent/55" aria-hidden="true">
        {d.total > 0 && gaps.map(([a, b]) => <i key={a} className="absolute inset-y-0 bg-[repeating-linear-gradient(135deg,rgba(255,107,107,.7)_0_4px,transparent_4px_8px)]" style={{ left: `${(a / d.total) * 100}%`, width: `${Math.max(0.4, ((b - a) / d.total) * 100)}%` }} />)}
      </div>
      <small className="block text-[11.5px] text-muted">{talkDidLine(d) || "Every take kept in order"}</small>
    </div>
  );
}

type Match = { total: number; rhythm: number; transitions: number; moves: number; look: number | null };
/** Match a Reel's Style: the Reel matched and how close the new one came (engine.ts __studio.copy), read now and then
 * (the look's score comes a moment after the Reel) */
function useMatch(root: HTMLElement) {
  const get = () => { const c = (root as unknown as { __studio?: { copy?: { now: { match: Match | null; url: string } } } }).__studio?.copy?.now; return c && c.match ? { m: c.match, url: c.url } : null; };
  const [m, setM] = useState(get);
  useEffect(() => { const t = setInterval(() => setM((o) => { const n = get(); return JSON.stringify(n) === JSON.stringify(o) ? o : n; }), 1000); return () => clearInterval(t); }, [root]);   // eslint-disable-line react-hooks/exhaustive-deps
  return m;
}

/** Original beside Yours, the match and its parts (board MR-8) */
function MatchCard({ url, m }: { url: string; m: Match }) {
  return (
    <div className="grid gap-2 rounded-[14px] border border-accent/35 bg-accent/8 p-2.5">
      <div className="flex items-center gap-2.5">
        {url && <div className="relative w-[46px] flex-none overflow-hidden rounded-[8px] bg-black shadow-[0_0_0_1.5px_rgba(235,198,110,.55)] aspect-[9/16]"><video src={url} muted loop playsInline autoPlay className="size-full object-cover" /><span className="absolute inset-x-0 bottom-0 bg-black/60 text-center text-[8px] font-extrabold text-white">Original</span></div>}
        <div className="min-w-0 flex-1"><b className="block text-[15px] font-extrabold text-accent">{matchLine(m.total)}</b><small className="block text-[11.5px] text-muted">{m.total < LOW_MATCH ? lowMatchWhy(m) : "Its cuts, moves and look, on your clips."}</small></div>
      </div>
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
        {MATCH_PARTS.map(([k, name]) => { const v = k === "look" ? m.look : m[k]; return v === null ? null : (
          <div key={k} className="grid gap-0.5 text-[11px]"><span className="flex justify-between"><span className="text-muted">{name}</span><b>{v}%</b></span><span className="h-1 overflow-hidden rounded-full bg-foreground/10"><i className="block h-full rounded-full bg-gold" style={{ width: `${v}%` }} /></span></div>
        ); })}
      </div>
    </div>
  );
}

/** over the picture: "Preview loading…" while its picture is not there yet (Play waits), then "Ready · tap Play" for 2 s,
 * so a slow clip never looks broken (owner, 2026-12-12) */
export function PreviewNote({ loading }: { loading: boolean }) {
  const [ready, setReady] = useState(false), was = useRef(false);
  useEffect(() => {
    if (loading) { was.current = true; setReady(false); return; }
    if (!was.current) return;
    was.current = false; setReady(true); const t = setTimeout(() => setReady(false), 2000); return () => clearTimeout(t);
  }, [loading]);
  if (!loading && !ready) return null;
  return (
    <span role="status" className="pointer-events-none absolute left-1/2 top-1/2 z-[5] flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-black/70 px-3.5 py-2 text-[12.5px] font-bold text-white backdrop-blur">
      {loading ? <><span aria-hidden="true" className="size-3.5 animate-spin rounded-full border-2 border-white/30 border-t-white" />Preview loading…</> : <>✓ Ready · tap Play</>}
    </span>
  );
}

const mmss = (t: number) => { const s = Math.max(0, Math.floor(t + 0.05));   // (as the editor shows it: 2.9 s said 0:03 here, 0:02 there)
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };

/** the picture's box in pixels: the room there and the Reel's shape */
function useFit(root: HTMLElement) {
  const ref = useRef<HTMLDivElement>(null), [fit, setFit] = useState<[number, number] | null>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    const size = () => {
      const c = root.querySelector<HTMLCanvasElement>("canvas#out"), a = c && c.width && c.height ? c.width / c.height : 9 / 16;
      const w = el.clientWidth, h = el.clientHeight; if (w <= 0 || h <= 0) return;
      const bw = Math.min(w, h * a), next: [number, number] = [Math.floor(bw), Math.floor(bw / a)];
      setFit((f) => (f && f[0] === next[0] && f[1] === next[1] ? f : next));
    };
    size();
    const ro = new ResizeObserver(size); ro.observe(el);
    const t = setInterval(size, 500);
    return () => { ro.disconnect(); clearInterval(t); };
  }, [root]);
  return [ref, fit] as const;
}

export function ReadyScreen({ root, s }: { root: HTMLElement; s: EditorState }) {
  const [box, fit] = useFit(root);
  const st = rvOf(root), info = st?.rv, mine = s.rv.on === "mine";
  const match = useMatch(root), talkDone = useTalk(root);
  // a Free edit is Shubix's quick cut on the beat, not Shubix AI's (it said "Made by Shubix AI": QA 2026-12-14)
  const by = root.dataset.how === "free" ? "Shubix" : "Shubix AI";
  // it plays by itself once, when its first picture is there
  const auto = useRef(false);
  useEffect(() => {
    if (auto.current || s.loading || s.playing) return;
    auto.current = true; const t = setTimeout(() => { if (!studioOf(root)?.playing) press(root, "#play"); }, 250);
    return () => clearTimeout(t);
  }, [root, s.loading, s.playing]);
  const edit = () => { st?.rvEdit?.(); press(root, "#fedit"); };
  // ✦ Chat: the chat as a popup here, not the editor (owner, 2026-12-17: "I did not tap the editor"); closed, a change is
  // kept as My edit and no change leaves the Reel as it was (engine rvChat / rvChatDone)
  const chatting = useRef(false);
  const chat = () => { chatting.current = true; st?.rvChat?.(); };
  useEffect(() => {
    const box = root.querySelector<HTMLElement>("#chatbox"); if (!box) return;
    const mo = new MutationObserver(() => { if (box.hidden && chatting.current) { chatting.current = false; rvOf(root)?.rvChatDone?.(); } });
    mo.observe(box, { attributes: true, attributeFilter: ["hidden"] });
    return () => mo.disconnect();
  }, [root]);
  const show = (w: "ai" | "mine") => { if (w !== s.rv.on) st?.rvShow?.(w); };
  const btn = "flex h-12 items-center justify-center gap-1.5 rounded-[14px] text-[15px] font-extrabold";
  return (
    <div data-neweditor="" className="fixed inset-x-0 top-0 z-[75] flex h-[100dvh] flex-col bg-background pb-[env(safe-area-inset-bottom)] text-foreground">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 opacity-70 in-data-[theme=light]:opacity-35 [background:radial-gradient(40%_50%_at_8%_0%,rgba(91,61,245,.35),transparent_70%),radial-gradient(40%_50%_at_100%_40%,rgba(194,48,122,.28),transparent_70%),radial-gradient(40%_40%_at_50%_100%,rgba(217,164,65,.14),transparent_70%)]" />
      <header className="flex h-[56px] flex-none items-center gap-3 px-3 lg:h-[60px] lg:border-b lg:border-foreground/8 lg:px-6">
        <button type="button" aria-label="Close" title="Close" onClick={() => press(root, "#tbback")} className="grid size-9 flex-none place-items-center rounded-[11px] bg-foreground/8 text-[15px] hover:bg-foreground/12 lg:size-[38px] lg:rounded-[12px]">✕</button>
        <b className="min-w-0 flex-1 truncate font-display text-[17px] font-extrabold lg:text-[18px]">Your Reel is ready</b>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-3 px-4 pb-3 pt-1 lg:flex-row lg:items-center lg:justify-center lg:gap-14 lg:px-[6vw] lg:py-8">
        {s.rv.two && <Versions on={s.rv.on} show={show} by={by} className="lg:hidden" />}
        <div ref={box} className="relative flex min-h-0 flex-1 items-center justify-center lg:h-full lg:max-w-[46%]">
          <div className="relative overflow-hidden rounded-[18px] shadow-[0_0_0_2px_rgba(235,198,110,.55),0_18px_50px_rgba(0,0,0,.45)]" style={fit ? { width: fit[0], height: fit[1] } : { height: "100%", aspectRatio: "9 / 16" }}>
            <Live root={root} sel="#s3 .pvbox, .pvbox" className="size-full"
              add="!relative !m-0 !grid !size-full !max-w-full !place-items-center !overflow-hidden !rounded-none !bg-black !p-0 !leading-none [&_canvas#out]:!size-full [&_canvas#out]:!rounded-none [&_canvas#out]:!shadow-none !shadow-none [&_.frameCounter]:!hidden [&_.previewPlay]:!hidden" />
            <span className="pointer-events-none absolute left-2 top-2 z-[4] rounded-[6px] bg-black/55 px-[7px] py-[3px] text-[10px] font-extrabold text-white">{mine ? "✎ My edit" : `✦ ${by}`}</span>
            <PreviewNote loading={s.loading} />
            <button type="button" aria-label={s.playing ? "Pause" : "Play"} disabled={s.loading} onClick={() => press(root, "#play")}
              className={`absolute inset-0 z-[3] grid place-items-center transition ${s.playing ? "opacity-0 hover:opacity-100" : ""}`}>
              <span className="grid size-14 place-items-center rounded-full bg-black/55 text-white backdrop-blur">
                {s.playing ? <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5h4v14H7zM13 5h4v14h-4z" /></svg> : <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z" /></svg>}
              </span>
            </button>
          </div>
        </div>
        <div className="grid flex-none gap-2.5 lg:w-[480px] lg:gap-4">
          {s.rv.two && <Versions on={s.rv.on} show={show} by={by} className="max-lg:hidden" />}
          <span className="hidden justify-self-start rounded-full bg-accent/15 px-2.5 py-1 text-[11.5px] font-extrabold text-accent lg:inline-block">{mine ? "✎ Edited by you" : by === "Shubix" ? "✦ Free edit by Shubix" : "✦ Made by Shubix AI"}</span>
          <div className="grid gap-0.5 text-center lg:text-left">
            <h2 className="m-0 font-display text-[21px] font-extrabold lg:text-[38px] lg:leading-[1.05]">{s.rv.two ? (mine ? "My edit" : by) : "Your Reel is ready"}</h2>
            <p className="m-0 text-[12.5px] text-muted lg:text-[15px]">
              {mmss(info?.dur ?? 0)} · {info?.shots ?? 0} shots on the beat · {mine ? `${by}'s Reel is kept too` : s.rv.two ? `as ${by} made it` : by === "Shubix" ? "a free edit by Shubix" : "made by Shubix AI"}
            </p>
          </div>
          <div className="grid gap-2 lg:grid-cols-2">
            <button type="button" onClick={() => press(root, "#topexport")} className={`${btn} bg-gold text-[#1a1405] shadow-[0_8px_22px_-8px_rgba(217,164,65,.7)]`}>{s.rv.two ? (mine ? "Export my edit" : "Export this one") : "Export"}</button>
            <button type="button" onClick={() => edit()} className={`${btn} border border-foreground/15 hover:bg-foreground/5`}>✎ {mine ? "Edit again" : "Edit in the editor"}</button>
          </div>
          <p className="m-0 text-center text-[11.5px] text-muted lg:text-left lg:text-[12.5px]">
            {!s.rv.two ? "Editing makes your own copy. Shubix's Reel stays as it is." : mine ? "Both versions are kept. Pick one above to watch or export it." : "Keeping a new edit replaces My edit. Shubix's Reel stays as it is."}
          </p>
          {match && !mine && <MatchCard url={match.url} m={match.m} />}
          {talkDone && !mine && <TalkCard d={talkDone} />}
          <div className="flex items-center gap-2.5 rounded-[14px] border border-accent/35 bg-accent/8 p-2.5">
            <span className="grid size-8 flex-none place-items-center rounded-[10px] bg-gold text-[14px] font-extrabold text-[#1a1405]">✦</span>
            <div className="min-w-0 flex-1"><b className="block text-[13px]">Want something changed?</b><small className="block text-[11.5px] text-muted">Tell Shubix AI in your words: &quot;slow the sunset&quot;</small></div>
            <button type="button" onClick={chat} className="h-8 flex-none rounded-[10px] bg-gold px-3 text-[12px] font-extrabold text-[#1a1405]">✦ Chat</button>
          </div>
        </div>
      </div>
      <AskSheet root={root} />
    </div>
  );
}

function Versions({ on, show, by, className = "" }: { on: "ai" | "mine"; show: (w: "ai" | "mine") => void; by: string; className?: string }) {
  const b = "flex h-10 flex-1 items-center justify-center rounded-[11px] text-[13px] font-extrabold opacity-70 aria-pressed:bg-accent/18 aria-pressed:text-accent aria-pressed:opacity-100 aria-pressed:shadow-[inset_0_0_0_1px_rgba(235,198,110,.55)]";
  return (
    <div role="group" aria-label="Version" className={`flex flex-none gap-1.5 rounded-[14px] bg-foreground/6 p-1 ${className}`}>
      <button type="button" aria-pressed={on === "ai"} onClick={() => show("ai")} className={b}>✦ {by}</button>
      <button type="button" aria-pressed={on === "mine"} onClick={() => show("mine")} className={b}>✎ My edit</button>
    </div>
  );
}
