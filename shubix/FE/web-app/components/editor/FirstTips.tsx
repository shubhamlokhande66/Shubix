"use client";
import { useEffect, useState } from "react";

/** The editor, the first time (boards BS-Desk 8 and BS-Phone 5, screen 18): three tips over the editor, once on this
 * device; Got it closes them for good */
const KEY = "shubix.editorTips";
const DESK: [string, string, string][] = [
  ["All tools are here", "Ask Shubix, media, filters, text…", "left-[92px] top-[130px]"],
  ["Click a shot to edit it", "Right-click for Replace, Copy, Delete", "left-[38%] bottom-[150px]"],
  ["+ adds more", "Clips, photos, text, music, sounds", "left-[200px] bottom-[64px]"],
];
const PHONE: [string, string, string][] = [
  ["Pinch the timeline", "to zoom in for small cuts", "left-3 top-[34%]"],
  ["Tap a shot to edit it", "Tap it again for Replace, Copy, Delete", "right-3 top-[50%]"],
  ["Tap + to add more", "Clips, photos, text, music or sounds", "left-3 bottom-[96px]"],
];

export function FirstTips({ phone }: { phone: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => { try { if (!localStorage.getItem(KEY)) setShow(true); } catch {} }, []);
  if (!show) return null;
  const done = () => { try { localStorage.setItem(KEY, "1"); } catch {} setShow(false); };
  return (
    <div role="dialog" aria-label="Tips for the editor" className="fixed inset-0 z-[96] bg-black/55 backdrop-blur-[1px]">
      {(phone ? PHONE : DESK).map(([b, small, at], i) => (
        <div key={b} className={`absolute ${at} flex max-w-[260px] items-start gap-2.5 rounded-[14px] border border-accent/40 bg-surface p-3 text-foreground shadow-[0_14px_40px_rgba(0,0,0,.45)]`}>
          <span className="grid size-6 flex-none place-items-center rounded-full bg-gold text-[12px] font-black text-[#1a1405]">{i + 1}</span>
          <span className="grid gap-0.5"><b className="text-[13.5px]">{b}</b><small className="text-[12px] leading-[1.4] text-muted">{small}</small></span>
        </div>
      ))}
      <button type="button" autoFocus onClick={done}
        className={`absolute ${phone ? "inset-x-6 bottom-6" : "bottom-8 left-1/2 w-[220px] -translate-x-1/2"} h-11 rounded-[14px] bg-gold text-[14.5px] font-extrabold text-[#1a1405]`}>Got it</button>
    </div>
  );
}
