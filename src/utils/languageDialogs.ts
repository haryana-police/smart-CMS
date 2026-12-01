import { LANGUAGE_STORAGE_KEY } from "@/context/LanguageContext";

function currentAppLanguage(): "hi" | "en" {
  if (typeof window === "undefined") return "en";
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === "hi" ? "hi" : "en";
  } catch {
    return "en";
  }
}

/**
 * Native alert()/confirm() dialogs bypass the universal DOM translator, so any
 * bilingual string passed to them always renders both languages. These helpers
 * pick the single language matching the user's global language selection.
 */
export function biAlert(hi: string, en: string): void {
  if (typeof window === "undefined") return;
  window.alert(currentAppLanguage() === "hi" ? hi : en);
}

export function biConfirm(hi: string, en: string): boolean {
  if (typeof window === "undefined") return false;
  return window.confirm(currentAppLanguage() === "hi" ? hi : en);
}
