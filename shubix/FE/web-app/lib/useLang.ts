"use client";

import { useSyncExternalStore } from "react";
import { DEFAULT_LANG, isUiLang, LANG_KEY, type UiLang } from "@shubix/core/lib/lang";

/** The language of the app's words, chosen by the person (the switch in the header and the menu). Kept on this
 * device; every open page (and another tab) changes at once. */
const listeners = new Set<() => void>();
export function readLang(): UiLang {
  try {
    const v = typeof window !== "undefined" ? window.localStorage.getItem(LANG_KEY) : null;
    if (isUiLang(v)) return v;
  } catch {
    /* private mode: the default */
  }
  return DEFAULT_LANG;
}
export function setLang(lang: UiLang) {
  try { window.localStorage.setItem(LANG_KEY, lang); } catch { /* private mode: for this page only */ }
  applyLang(lang);
  listeners.forEach((fn) => fn());
}
/** the page's lang attribute (screen readers read Hindi and Marathi with the right voice) */
export function applyLang(lang: UiLang = readLang()) {
  if (typeof document !== "undefined") document.documentElement.lang = lang;
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  const onStore = (e: StorageEvent) => { if (e.key === LANG_KEY) { applyLang(); fn(); } };
  window.addEventListener("storage", onStore);
  return () => { listeners.delete(fn); window.removeEventListener("storage", onStore); };
}
export function useLang(): UiLang {
  return useSyncExternalStore(subscribe, readLang, () => DEFAULT_LANG);
}
