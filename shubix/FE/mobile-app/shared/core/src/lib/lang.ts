/** The language of the app's own words (menus, pages, buttons), chosen by the person: English, Hindi or Marathi.
 * Kept on the device. A text has its Hindi and Marathi in texts-hi.ts and texts-mr.ts; one without them stays in
 * English (the administrator's English text from Admin → CMS, else the default in texts.ts). The Reel's captions and
 * voices have their own language, chosen where a Reel is made. */
import { TEXTS_HI } from "./texts-hi";
import { TEXTS_MR } from "./texts-mr";

export type UiLang = "en" | "hi" | "mr";
export const UI_LANGS: { id: UiLang; name: string; short: string }[] = [
  { id: "en", name: "English", short: "EN" },
  { id: "hi", name: "हिन्दी", short: "हि" },
  { id: "mr", name: "मराठी", short: "म" },
];
export const LANG_KEY = "shubix-lang";
export const DEFAULT_LANG: UiLang = "en";
export const isUiLang = (v: unknown): v is UiLang => v === "en" || v === "hi" || v === "mr";

/** a language's own words, by key; English has none (its words are the texts themselves) */
export const TRANSLATIONS: Record<UiLang, Record<string, string> | null> = { en: null, hi: TEXTS_HI, mr: TEXTS_MR };
