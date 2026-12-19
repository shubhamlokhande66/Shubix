"use client";
/** The new editor's link to the studio (components/studio/engine.ts, views.ts): what it shows is read from the studio,
 * what it does is the studio's own control pressed, and the studio's live parts (the preview picture, the timeline, a
 * tool's controls) are moved into the new editor while it is open. Nothing is done twice. */
import { useLayoutEffect, useRef, useSyncExternalStore, createElement } from "react";

export type ShotTool = { act: string; name: string; off: boolean };
export type Look = { key: string; name: string };
export type EditorState = {
  made: boolean; editing: boolean; editLocked: boolean;
  tool: string; locked: Record<string, boolean>;
  title: string; saved: string;
  playing: boolean; loading: boolean;
  looks: Look[]; look: string;
  picked: boolean; shotTitle: string; shotLen: string; shotTools: ShotTool[];
  sheet: "" | "shot" | "tool";
  canUndo: boolean; canRedo: boolean;
  /** Ask Shubix open as the computer's left panel (AskSheet: data-asking) */
  asking: boolean;
  /** Your Reel is ready (engine rvApi): shown first after Making; a copy edited; two versions once one is kept */
  rv: { seen: boolean; two: boolean; on: "ai" | "mine"; editing: boolean };
};

type Studio = { playing?: boolean; now?: number; dur?: number };
export const studioOf = (root: HTMLElement) => (root as HTMLElement & { __studio?: Studio }).__studio;

/** press one of the studio's own controls (one the studio turned off is turned on for this press) */
/** clicks one of the studio's own controls; false when it is not there */
export function press(root: HTMLElement, selector: string): boolean {
  const el = root.querySelector<HTMLElement>(selector);
  if (!el) return false;
  if (el instanceof HTMLButtonElement && el.disabled) el.disabled = false;
  el.click();
  return true;
}

const txt = (root: HTMLElement, sel: string) => root.querySelector(sel)?.textContent?.trim() ?? "";

export type RvApi = { rv?: { seen: boolean; two: boolean; on: "ai" | "mine"; editing: boolean; dur: number; shots: number }; rvShow?: (w: "ai" | "mine") => boolean; rvEdit?: () => void; rvChat?: () => void; rvChatDone?: () => void; rvChanged?: () => boolean; rvKeep?: () => void; rvThrow?: () => void; rvBack?: () => void };
export const rvOf = (root: HTMLElement) => studioOf(root) as (Studio & RvApi) | undefined;

function read(root: HTMLElement): EditorState {
  const R = rvOf(root)?.rv;
  const looks = [...root.querySelectorAll<HTMLButtonElement>("#look [data-l]")].map((b) => ({ key: b.dataset.l ?? "", name: b.textContent?.trim() ?? "" }));
  const locked: Record<string, boolean> = {};
  root.querySelectorAll<HTMLElement>("#dock .tool[data-tool]").forEach((b) => { locked[b.dataset.tool!] = b.dataset.locked === "true"; });
  const saved = txt(root, "#psaved-status");
  const shotsheet = root.querySelector<HTMLElement>("#shotsheet"), ctpop = root.querySelector<HTMLElement>("#ctpop");
  return {
    // made, and past the Beat Sync screens (song, clips, Making: bnew-on): a phone unlocks the Reel step as soon as clips are in
    made: root.classList.contains("made") && !root.classList.contains("bnew-on"),
    editing: root.classList.contains("editing"),
    editLocked: root.querySelector("#fedit")?.getAttribute("data-locked") === "true",
    tool: root.dataset.tool ?? "",
    locked,
    title: txt(root, "#tbrename") || "Your Reel",
    saved: !saved || /saved/i.test(saved) ? "Saved" : saved,
    playing: !!studioOf(root)?.playing,
    loading: !!(studioOf(root) as { pvLoading?: boolean } | undefined)?.pvLoading,
    looks,
    look: root.querySelector('#look [aria-pressed="true"]')?.textContent?.trim() || "Original",
    picked: root.classList.contains("shotpick"),
    shotTitle: txt(root, "#inspect-shot-title").replace(/^Shot 0?/, "Shot "),
    shotLen: txt(root, "#inspect-shot-dur"),
    shotTools: [...root.querySelectorAll<HTMLButtonElement>("#shottoolgrid [data-st]")].map((b) => ({ act: b.dataset.st!, name: b.dataset.stname ?? b.textContent?.trim() ?? "", off: b.disabled })),
    sheet: shotsheet && !shotsheet.hidden ? "shot" : ctpop && !ctpop.hidden ? "tool" : "",
    canUndo: !root.querySelector<HTMLButtonElement>("#undo")?.disabled,
    canRedo: !root.querySelector<HTMLButtonElement>("#redo")?.disabled,
    asking: root.dataset.asking === "1",
    rv: { seen: !!R?.seen, two: !!R?.two, on: R?.on === "mine" ? "mine" : "ai", editing: !!R?.editing },
  };
}

/** the studio's state, read again a few times a second and when the studio changes its classes */
export function useEditorState(root: HTMLElement): EditorState {
  const cache = useRef<{ key: string; val: EditorState } | null>(null);
  const get = () => {
    const val = read(root), key = JSON.stringify(val);
    if (cache.current?.key !== key) cache.current = { key, val };
    return cache.current.val;
  };
  const subscribe = (cb: () => void) => {
    const mo = new MutationObserver(cb);
    mo.observe(root, { attributes: true, attributeFilter: ["class", "data-tool", "data-asking"] });
    const t = setInterval(cb, 250);
    return () => { mo.disconnect(); clearInterval(t); };
  };
  return useSyncExternalStore(subscribe, get, get);
}

export const useWide = () => useSyncExternalStore(
  (cb) => { const m = matchMedia("(min-width: 1024px)"); m.addEventListener("change", cb); return () => m.removeEventListener("change", cb); },
  () => matchMedia("(min-width: 1024px)").matches, () => false);

/** puts one of the studio's live parts (by selector) into this box while it is on screen, and back home after; `add`:
 * classes it wears while here (Tailwind, `!` to win over the studio's own placing) */
export function Live({ root, sel, add = "", className }: { root: HTMLElement; sel: string; add?: string; className?: string }) {
  const slot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = root.querySelector<HTMLElement>(sel), box = slot.current;
    if (!el || !box) return;
    const home = el.parentNode, after = el.nextSibling, extra = add.split(/\s+/).filter(Boolean);
    el.classList.add(...extra);
    box.appendChild(el);
    window.dispatchEvent(new Event("resize"));   // the timeline and the picture redraw for their new size
    return () => {
      el.classList.remove(...extra);
      // put back only while it is still here: another screen may have taken it since (Leave: the Beat Sync clips screen
      // took the clips, then the editor closing put them back under the old flow, 2026-12-12)
      if (box.contains(el) && home?.isConnected) home.insertBefore(el, after && after.parentNode === home ? after : null);
      window.dispatchEvent(new Event("resize"));
    };
  }, [root, sel, add]);
  return createElement("div", { ref: slot, className });
}
