"use client";

/** Opening a saved Reel (My Reels, Home's drafts, Back from Pricing) and putting a Manual edit's clips on the timeline:
 * a page as Crafting your Reel (boards BS-Phone 10 / BS-Desk 17), never a popup over a blank page. From the server's
 * first paint (FastStudio's `opening`) until the studio takes the root's class "opening" off; a small draft that opens in
 * under half a second never shows more than its background (the page fades in after it).
 * The studio says where it is with "open-progress" ({ step, name, n, dur, i }) and its clips' reading with "studio-task";
 * clips no longer on this device: "open-ask" (Add them again / Open without them / Back to My Reels); the Reel could not
 * be opened: the root's class "openfail" (Try again / Back to My Reels). */
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { OPEN_STEPS, OPEN_STEPS_MANUAL, OPEN_TIPS, makingLeft, makingPercent, withoutFileNames } from "@shubix/core/lib/beat-sync";
import { AdSlot } from "@/components/organisms/AdSlot";
import * as X from "./bx";

type Task = { run: boolean; done: boolean; p: number | null; detail: string; at?: number };
type Ask = { n: number; res: (v: "back" | null | File[]) => void };

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const POP = "fixed inset-0 z-[2] grid place-items-center bg-black/60 p-4 animate-[bxfade_.2s_ease]";
const CARD = "grid w-full max-w-[420px] gap-3 rounded-3xl border border-[var(--bx-line)] bg-[var(--bx-sheet)] p-5 text-[var(--bx-fg)] shadow-[0_30px_80px_rgba(0,0,0,.5)]";

export function OpeningScreen({ rootRef, initial, manual = false }: { rootRef: RefObject<HTMLDivElement | null>; initial: boolean; manual?: boolean }) {
  const steps = manual ? OPEN_STEPS_MANUAL : OPEN_STEPS;
  const [on, setOn] = useState(initial), [failed, setFailed] = useState(false);
  const [info, setInfo] = useState<{ name: string; n: number; dur: number }>({ name: "", n: 0, dur: 0 });
  const [tasks, setTasks] = useState<Record<string, Task>>({});
  const [ask, setAsk] = useState<Ask | null>(null);
  const [now, setNow] = useState(() => Date.now()), began = useRef(Date.now());
  const [tip, setTip] = useState(0);
  const pick = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const root = rootRef.current; if (!root) return;
    const look = () => { const o = root.classList.contains("opening"), f = root.classList.contains("openfail"); setOn(o || f); setFailed(f); if (o) began.current = began.current || Date.now(); };
    look();
    const mo = new MutationObserver(look); mo.observe(root, { attributes: true, attributeFilter: ["class"] });
    // a step begins: the ones before it are done
    const onStep = (e: Event) => {
      const d = (e as CustomEvent<{ step: string; name?: string; n?: number; dur?: number; i?: number }>).detail; if (!d?.step) return;
      if (d.name !== undefined) setInfo({ name: d.name, n: d.n ?? 0, dur: d.dur ?? 0 });
      setTasks((old) => {
        const ids = steps.map(([id]) => id as string), at = ids.indexOf(d.step), next: Record<string, Task> = { ...old };
        // never back: the song read again once the clips are being readied took it 50% -> 25% (QA 2026-12-14)
        if (ids.some((id, k) => k > at && (old[id]?.run || old[id]?.done))) return old;
        ids.forEach((id, k) => { if (k < at) next[id] = { run: false, done: true, p: 1, detail: "" }; });
        const t = old[d.step];
        next[d.step] = { run: true, done: false, p: d.i && d.n ? d.i / d.n : t?.p ?? null, detail: d.i && d.n ? `Clip ${d.i} of ${d.n}` : t?.detail ?? "", at: t?.at ?? Date.now() };
        return next;
      });
    };
    // the clips' reading as the studio's own popup had it (hidden while this page is on): how far, what it does
    const onTask = (e: Event) => {
      const d = (e as CustomEvent<{ id: string; state: string; p: number | null; detail?: string }>).detail;
      if (!d || (d.id !== "clips" && d.id !== "song") || (d.state !== "start" && d.state !== "progress")) return;
      setTasks((old) => { const t = old[d.id]; if (!t?.run) return old; return { ...old, [d.id]: { ...t, p: d.p ?? t.p, detail: withoutFileNames(d.detail ?? "") || t.detail } }; });
    };
    const onAsk = (e: Event) => { e.preventDefault(); setAsk((e as CustomEvent<Ask>).detail); };
    root.addEventListener("open-progress", onStep); root.addEventListener("studio-task", onTask); root.addEventListener("open-ask", onAsk);
    return () => { mo.disconnect(); root.removeEventListener("open-progress", onStep); root.removeEventListener("studio-task", onTask); root.removeEventListener("open-ask", onAsk); };
  }, [rootRef, steps]);

  useEffect(() => {
    if (!on) return;
    const a = setInterval(() => setNow(Date.now()), 1000), b = setInterval(() => setTip((n) => (n + 1) % OPEN_TIPS.length), 4500);
    return () => { clearInterval(a); clearInterval(b); };
  }, [on]);

  if (!on) return null;
  const ids = steps.map(([id]) => id as string);
  const pct = Math.min(99, makingPercent(ids, tasks, now)), left = makingLeft((now - began.current) / 1000, pct);
  const running = ids.reduce((at, id, i) => (tasks[id]?.run ? i : at), -1);
  const meta = [info.name, info.n ? `${info.n} clip${info.n === 1 ? "" : "s"}` : "", info.dur ? clock(info.dur) : "", left].filter(Boolean).join(" · ");
  const back = () => location.assign("/reels");
  const answer = (v: "back" | null | File[]) => { const a = ask; setAsk(null); a?.res(v); };
  const tips = (
    <div className={X.TIPS}><p className={X.EYEBROW}>While you wait</p>
      <div className={X.TIP} key={tip}><b>{OPEN_TIPS[tip][0]}</b> {OPEN_TIPS[tip][1]}</div>
      <div className={X.TIP_DOTS} aria-hidden="true">{OPEN_TIPS.map((_, i) => <i key={i} className={X.TIP_DOT(i === tip)} />)}</div>
    </div>
  );
  const ad = <AdSlot place="reels" />;
  return (
    <div className={X.ROOT + " z-[96]!"} role="status" aria-live="polite" aria-label={manual ? "Putting your clips on the timeline" : "Opening your Reel"}>
      <div className={X.AURORA} aria-hidden="true">{X.GLOWS.map((g, i) => <i key={i} className={g} />)}</div>
      {/* (the page fades in: a small draft is open before it shows) */}
      <section className={X.SCREEN + " animate-[bxfade_.3s_ease_.45s_both]"}>
        <header className={X.TOP}>
          <button type="button" className={X.BACK} onClick={back} aria-label="Back to My Reels">✕</button>
          <b className={X.TITLE}>{manual ? "Manual edit" : "Opening your Reel"}</b>
          <span className={X.GROW} />
        </header>
        <div className={X.BODY}>
          <div className={X.MAIN + " lg:px-[60px]!"}>
            <div className={X.MK_HEAD}>
              <div className={X.MK_RING} style={{ "--p": pct } as CSSProperties}>
                <div className={X.MK_IN}><i className={X.MK_SCENE} /><i className={X.MK_SCAN} /><b className={X.MK_PCT}>{pct}%</b></div>
              </div>
              <div className="min-w-0"><p className={X.EYEBROW}>{manual ? "Shubix Studio" : "My Reels"}</p>
                <h2 className={X.MK_H}>{manual ? "Putting your clips in" : "Opening your Reel"}</h2>
                <p className={X.MUTED + " truncate"}>{meta || (manual ? "Your clips, whole and in order" : "Getting the song and the clips")}</p></div>
            </div>
            <ol className={X.STAGES} aria-label="Steps">
              {steps.map(([id, words], i) => {
                const t = tasks[id], ok = !!t?.done || (!t?.run && i < running), cur = !!t?.run && !ok, st = ok ? "ok" : cur ? "now" : "wt";
                return (
                  <li key={id} className={X.STAGE(st)}>
                    <span className={X.STAGE_MK(st)} aria-hidden="true">{ok ? "✓" : ""}</span>
                    {cur ? <div className={X.STNOW}><b>{words}</b>{t.detail && <small className={X.STNOW_SMALL}>{t.detail}</small>}{t.p !== null && <span className={X.STNOW_BAR}><i className={X.STNOW_FILL} style={{ width: Math.round(Math.min(1, Math.max(0, t.p)) * 100) + "%" }} /></span>}</div> : words}
                  </li>
                );
              })}
            </ol>
            <div className={X.PHONE + " grid gap-3"}>{tips}{ad}</div>
            <p className={X.MK_NOTE}>Nothing is changed while it opens. Keep Shubix open.</p>
            <div className={X.DESK}><button type="button" className={X.BTN("ghost", "lg") + " w-[220px]!"} onClick={back}>Back to My Reels</button></div>
          </div>
          <aside className={X.SIDE + " w-[380px]!"}>{tips}{ad}</aside>
        </div>
        <footer className={X.FOOT}><button type="button" className={X.BTN("ghost", "lg")} onClick={back}>Back to My Reels</button></footer>
      </section>

      <input ref={pick} type="file" multiple accept="video/*,image/*" hidden onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ""; if (f.length) answer(f); }} />
      {ask && (
        <div className={POP} role="alertdialog" aria-modal="true" aria-labelledby="oask-h">
          <div className={CARD}>
            <b id="oask-h" className="font-[family-name:var(--font-display)] text-[19px] font-extrabold">{ask.n} clip{ask.n === 1 ? " is" : "s are"} not on this device</b>
            <p className={X.MUTED}>{ask.n === 1 ? "It was" : "They were"} moved or deleted. Add {ask.n === 1 ? "it" : "them"} again, or open the Reel without {ask.n === 1 ? "it" : "them"}: Shubix edits it again with the clips that are here.</p>
            <button type="button" className={X.BTN("gold", "lg")} onClick={() => pick.current?.click()}>Add {ask.n === 1 ? "it" : "them"} again</button>
            <button type="button" className={X.BTN("ghost", "lg")} onClick={() => answer(null)}>Open without {ask.n === 1 ? "it" : "them"}</button>
            <button type="button" className={X.BTN("ghost", "lg")} onClick={() => answer("back")}>Back to My Reels</button>
          </div>
        </div>
      )}
      {failed && !ask && (
        <div className={POP} role="alertdialog" aria-modal="true" aria-labelledby="ofail-h">
          <div className={CARD}>
            <b id="ofail-h" className="font-[family-name:var(--font-display)] text-[19px] font-extrabold">This Reel could not be opened</b>
            <p className={X.MUTED}>Its song or clips are no longer on this device. Try again, or go back to My Reels.</p>
            <button type="button" className={X.BTN("gold", "lg")} onClick={() => location.reload()}>Try again</button>
            <button type="button" className={X.BTN("ghost", "lg")} onClick={back}>Back to My Reels</button>
          </div>
        </div>
      )}
    </div>
  );
}
