import AsyncStorage from "@react-native-async-storage/async-storage";
import { setUiLang } from "@mobile/hooks";
import { isUiLang, LANG_KEY, type UiLang } from "@mobile/core/lib/lang";

/** The app's language (EN / हिन्दी / मराठी), kept on this phone like the website keeps it in the browser. */
export async function loadLang() {
  try { const v = await AsyncStorage.getItem(LANG_KEY); if (isUiLang(v)) setUiLang(v); } catch { /* English */ }
}
export function chooseLang(lang: UiLang) {
  setUiLang(lang);
  AsyncStorage.setItem(LANG_KEY, lang).catch(() => {});
}
