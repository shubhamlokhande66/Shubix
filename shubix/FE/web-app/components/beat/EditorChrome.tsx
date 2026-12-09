"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import "./editor.css";

/** The few pieces of the Beat Sync boards' editor that the studio has none of (editor.css places the studio's own parts):
 * Ask Shubix at the top of the tools, Saved and the look by the Reel's name, the look's name and Chat with Shubix on the
 * preview, and "Nothing selected" on the right until a shot is clicked. Each one presses the studio's own control.
 * Also: the editor opens straight into editing on a computer, with the Media panel open, as the boards show. */
type State = { made: boolean; editing: boolean; tool: string; look: string; looks: { key: string; name: string }[]; saved: string; editLocked: boolean };
const WIDE = "(min-width: 1024px)";

function readState(root: HTMLElement): State {
  const looks = [...root.querySelectorAll<HTMLButtonElement>("#look [data-l]")].map((b) => ({ key: b.dataset.l ?? "", name: b.textContent?.trim() ?? "" }));
  const on = root.querySelector<HTMLButtonElement>('#look [aria-pressed="true"]');
  const saved = root.querySelector("#psaved-status")?.textContent?.trim() ?? "";
  return {
    made: root.classList.contains("made"),
    editing: root.classList.contains("editing"),
    tool: root.dataset.tool ?? "",
    look: on?.textContent?.trim() || "Original",
    looks,
    saved: /saved/i.test(saved) || !saved ? "Saved" : saved,
    editLocked: root.querySelector("#fedit")?.getAttribute("data-locked") === "true",
  };
}

function useStudioState(root: HTMLElement): State {
  const cache = useRef<{ key: string; val: State } | null>(null);
  const get = () => {
    const val = readState(root), key = JSON.stringify(val);
    if (cache.current?.key !== key) cache.current = { key, val };
    return cache.current.val;
  };
  const subscribe = (cb: () => void) => {
    const mo = new MutationObserver(cb);
    mo.observe(root, { attributes: true, attributeFilter: ["class", "data-tool"] });
    const look = root.querySelector("#look"); if (look) mo.observe(look, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
    const saved = root.querySelector("#psaved-status"); if (saved) mo.observe(saved, { childList: true, characterData: true, subtree: true });
    const fedit = root.querySelector("#fedit"); if (fedit) mo.observe(fedit, { attributes: true, attributeFilter: ["data-locked"] });
    return () => mo.disconnect();
  };
  return useSyncExternalStore(subscribe, get, get);
}

const useWide = () => useSyncExternalStore(
  (cb) => { const m = matchMedia(WIDE); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
  () => matchMedia(WIDE).matches, () => false);

const click = (root: HTMLElement, sel: string) => root.querySelector<HTMLElement>(sel)?.click();

function LookMenu({ root, s }: { root: HTMLElement; s: State }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  if (!s.looks.length) return null;
  return (
    <span className="ex-lookbox" ref={box}>
      <button type="button" className="ex-fchip" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{s.look} ▾</button>
      {open && (
        <span className="ex-lookmenu" role="menu">
          {s.looks.map((l) => <button key={l.key} type="button" role="menuitemradio" aria-checked={l.name === s.look} onClick={() => { click(root, `#look [data-l="${l.key}"]`); setOpen(false); }}>{l.name}</button>)}
        </span>
      )}
    </span>
  );
}

const ASK = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z" /><path d="M19 15l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z" /></svg>;

export function EditorChrome({ root }: { root: HTMLElement }) {
  const s = useStudioState(root);
  const wide = useWide();
  // a computer: straight into editing once the Reel is made (unless editing is a plan's tool this account lacks), Media open
  const entered = useRef(false), opened = useRef(false);
  useEffect(() => {
    if (!wide || !s.made) { if (!s.made) { entered.current = false; opened.current = false; } return; }
    if (!s.editing && !entered.current && !s.editLocked) { entered.current = true; click(root, "#fedit"); return; }
    if (s.editing && !s.tool && !opened.current) { opened.current = true; click(root, '#dock .tool[data-tool="media"]'); }
  }, [root, wide, s.made, s.editing, s.tool, s.editLocked]);

  if (!wide || !s.made || !s.editing) return null;
  const topbar = root.querySelector("#topbar > div:first-of-type"), right = root.querySelector("#topbar > div:last-of-type");
  const dock = root.querySelector("#dock"), pv = root.querySelector("#s3 .pvbox"), insp = root.querySelector("#inspector-card");
  return (
    <>
      {topbar && createPortal(<span className="ex-saved">{s.saved}</span>, topbar)}
      {right && createPortal(<LookMenu root={root} s={s} />, right)}
      {dock && createPortal(<button type="button" className="ex-ask" onClick={() => click(root, "#tbchat")}>{ASK}<span>Ask Shubix</span></button>, dock)}
      {pv && createPortal(<><span className="ex-look-tag">{s.look}</span><button type="button" className="ex-chat" onClick={() => click(root, "#tbchat")}>✦ Chat with Shubix</button></>, pv)}
      {insp && createPortal(
        <div className="ex-none">
          <h4>Nothing selected</h4>
          <p>Click a shot, the song, a text or a photo on the timeline to change it here.</p>
          <div className="ex-keys"><b>Shortcuts</b><span>Space play · S split · Del delete · Ctrl Z undo</span></div>
        </div>, insp)}
    </>
  );
}
