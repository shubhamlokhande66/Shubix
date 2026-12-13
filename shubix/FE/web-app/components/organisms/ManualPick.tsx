"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useText } from "@/hooks/useApi";
import { Icon } from "@/components/atoms/Icon";
import { IconButton } from "@/components/atoms";
import { buttonClass } from "@/components/atoms/Button";
import { cn } from "@/lib/cn";
import { toast } from "@/lib/toast";
import { fmt, keepForStudio } from "@/lib/clips/media";

/** Manual edit (the + sheet's second way, boards Phone-1 / Desk-1, 2026-12-13): the creator picks videos and photos in
 * the order they should play; "Open the editor" puts them on the timeline whole (FastStudio from=manual, engine
 * manualRun), with no song and nothing cut by Shubix. Nothing is uploaded. */
type Clip = { id: string; file: File; url: string; photo: boolean; dur: number };
const PHOTO_SECONDS = 3;   // a photo is a 3 s moving clip (components/studio/steps.ts photoClip)
const MAX_SECONDS = 180;
const isPhoto = (f: File) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|hei[cf])$/i.test(f.name);
const isVideo = (f: File) => /^video\//.test(f.type) || /\.(mp4|mov|m4v|webm|mkv|3gp)$/i.test(f.name);

export function ManualPick() {
  const text = useText(), router = useRouter();
  const [clips, setClips] = useState<Clip[]>([]);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const add = (list: FileList | File[] | null) => {
    const files = Array.from(list ?? []).filter((f) => isPhoto(f) || isVideo(f));
    if (!files.length) return;
    const fresh = files.map((file) => { const url = URL.createObjectURL(file); urls.current.push(url); return { id: Math.random().toString(36).slice(2), file, url, photo: isPhoto(file), dur: isPhoto(file) ? PHOTO_SECONDS : 0 }; });
    setClips((c) => [...c, ...fresh]);
    if (input.current) input.current.value = "";
  };
  const setDur = (id: string, dur: number) => setClips((c) => c.map((x) => (x.id === id && Number.isFinite(dur) ? { ...x, dur } : x)));
  const remove = (id: string) => setClips((c) => c.filter((x) => x.id !== id));
  const move = (i: number, by: number) => setClips((c) => { const j = i + by; if (j < 0 || j >= c.length) return c; const n = [...c]; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const total = useMemo(() => clips.reduce((a, c) => a + c.dur, 0), [clips]);
  const name = (c: Clip) => c.file.name.replace(/\.[^.]+$/, "");

  async function open() {
    if (!clips.length || busy) return;
    setBusy(true);
    try { await keepForStudio(clips.map((c) => c.file)); location.href = "/editor?session=1&from=manual"; }
    catch { setBusy(false); toast.error(text("manual.failed")); }
  }

  const back = () => (window.history.length > 1 ? router.back() : router.push("/"));
  return (
    <div className="mx-auto grid w-full max-w-6xl gap-4 px-4 pb-32 pt-4 md:px-6 lg:grid-cols-[1fr_340px] lg:gap-8 lg:pt-8"
      onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); add(e.dataTransfer.files); }}>
      <div className="grid content-start gap-4">
        <header className="flex items-center gap-3">
          <IconButton icon="back" label={text("common.back")} onClick={back} className="rounded-full" />
          <h1 className="m-0 flex-1 font-display text-[22px] font-extrabold leading-tight lg:text-[34px]">{text("manual.title")}</h1>
        </header>
        <p className="m-0 text-[13.5px] text-muted">{clips.length ? text("manual.clips") : text("manual.empty")}</p>
        <input ref={input} type="file" accept="video/*,image/*" multiple hidden onChange={(e) => add(e.target.files)} />
        {!clips.length ? (
          <button type="button" onClick={() => input.current?.click()}
            className="grid min-h-[260px] place-items-center gap-2 rounded-[22px] border-2 border-dashed border-[color-mix(in_srgb,var(--accent)_55%,transparent)] bg-[color-mix(in_srgb,var(--accent)_6%,transparent)] p-6 text-center transition-colors hover:border-accent">
            <span className="grid justify-items-center gap-2">
              <span className="grid size-14 place-items-center rounded-2xl bg-accent text-on-accent"><Icon name="plus" size={26} stroke={2.4} /></span>
              <b className="text-[16px]">{text("manual.add")}</b>
            </span>
          </button>
        ) : (
          <ol className="m-0 grid list-none grid-cols-3 gap-2 p-0 sm:grid-cols-4 lg:grid-cols-5">
            {clips.map((c, i) => (
              <li key={c.id} className="group relative aspect-[3/4] overflow-hidden rounded-[14px] border border-border bg-surface-2">
                {c.photo
                  ? <img src={c.url} alt="" className="size-full object-cover" />
                  : <video src={c.url} muted playsInline preload="metadata" className="size-full object-cover" onLoadedMetadata={(e) => setDur(c.id, e.currentTarget.duration)} />}
                <span className="absolute left-1.5 top-1.5 grid size-6 place-items-center rounded-full bg-accent text-[11.5px] font-extrabold text-on-accent">{i + 1}</span>
                <button type="button" aria-label={text("manual.remove", { name: name(c) })} onClick={() => remove(c.id)}
                  className="absolute right-1 top-1 grid size-8 place-items-center rounded-full bg-black/60 text-white"><Icon name="close" size={14} stroke={2.2} /></button>
                <span className="absolute inset-x-0 bottom-0 flex items-center gap-1 bg-gradient-to-t from-black/75 to-transparent p-1.5 pt-5 text-[11px] font-bold text-white">
                  <button type="button" aria-label={text("manual.left", { name: name(c) })} disabled={!i} onClick={() => move(i, -1)} className="grid size-7 place-items-center rounded-full bg-black/45 disabled:opacity-30"><Icon name="prev" size={13} /></button>
                  <span className="flex-1 text-center">{c.dur ? fmt(c.dur) : "…"}</span>
                  <button type="button" aria-label={text("manual.right", { name: name(c) })} disabled={i === clips.length - 1} onClick={() => move(i, 1)} className="grid size-7 place-items-center rounded-full bg-black/45 disabled:opacity-30"><Icon name="next" size={13} /></button>
                </span>
              </li>
            ))}
            <li>
              <button type="button" onClick={() => input.current?.click()}
                className="grid aspect-[3/4] w-full place-items-center rounded-[14px] border-2 border-dashed border-border text-[12.5px] font-bold text-muted transition-colors hover:border-accent hover:text-accent">
                <span className="grid justify-items-center gap-1"><Icon name="plus" size={20} />{text("manual.addMore")}</span>
              </button>
            </li>
          </ol>
        )}
      </div>
      {/* the side on a computer; on a phone the summary, then the button fixed at the bottom */}
      <aside className="grid content-start gap-3 lg:sticky lg:top-24 lg:self-start lg:rounded-[22px] lg:border lg:border-border lg:bg-surface lg:p-5">
        <p className="m-0 hidden text-[11px] font-extrabold uppercase tracking-[1.6px] text-accent lg:block">{text("manual.title")}</p>
        {!!clips.length && (
          <div className="grid gap-1 rounded-[16px] border border-border bg-surface-2 p-3.5">
            <b className="text-[14px]">{text("manual.sum", { n: String(clips.length), len: fmt(Math.min(total, MAX_SECONDS)) })}</b>
            <span className="text-[12.5px] text-muted">{text("manual.how")}</span>
            {total > MAX_SECONDS && <span className="text-[12.5px] font-semibold text-[var(--warn,#f5b84d)]">{text("manual.long")}</span>}
          </div>
        )}
        <p className="m-0 text-[12.5px] text-muted">
          {text("manual.auto")} <a href="/create/music" className="font-extrabold text-accent">{text("manual.autoLink")}</a>
        </p>
        <div className="fixed inset-x-0 bottom-0 z-30 grid gap-1.5 border-t border-border bg-[var(--bar,var(--surface))] px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 lg:static lg:border-0 lg:bg-transparent lg:p-0">
          <button type="button" disabled={!clips.length || busy} onClick={open} aria-busy={busy || undefined}
            className={cn(buttonClass({ variant: "primary", className: "h-12 w-full text-[15px]" }), (!clips.length || busy) && "opacity-50")}>
            {text("manual.open")}
          </button>
          <p className="m-0 text-center text-[11.5px] text-muted">{text("manual.free")}</p>
        </div>
      </aside>
    </div>
  );
}
