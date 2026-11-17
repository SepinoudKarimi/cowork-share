import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
import {
  FALLBACK_LANGUAGE,
  isSupportedLanguage,
  LANGUAGE_STORAGE_KEY,
  LANGUAGES,
  type Language,
  normalizeLanguage,
  SUPPORTED_LANGUAGES,
} from "./languages";
import de from "./locales/de.json";
import en from "./locales/en.json";
import fa from "./locales/fa.json";

export * from "./languages";

export function currentLanguage(): Language {
  return normalizeLanguage(i18n.resolvedLanguage ?? i18n.language);
}

/** BCP-47 tag used for Intl formatting (numbers, currency, dates). */
export function intlLocale(lng: string | null | undefined = currentLanguage()) {
  return LANGUAGES[normalizeLanguage(lng)].intl;
}

/** Keep <html lang dir> in sync so the whole layout (and CSS logical properties) flips. */
export function applyDocumentLanguage(lng: string | null | undefined) {
  if (typeof document === "undefined") return;
  const lang = normalizeLanguage(lng);
  document.documentElement.lang = lang;
  document.documentElement.dir = LANGUAGES[lang].dir;
}

export function readStoredLanguage(): Language | null {
  try {
    const v = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isSupportedLanguage(v) ? v : null;
  } catch {
    return null;
  }
}

export function storeLanguage(lng: Language) {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, lng);
  } catch {
    /* storage unavailable (private mode) — language still applies for this session */
  }
}

/** Change language instantly (no reload) and remember it on this device. */
export async function setLanguage(lng: Language) {
  storeLanguage(lng);
  await i18n.changeLanguage(lng);
}

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en }, fa: { translation: fa }, de: { translation: de } },
    fallbackLng: FALLBACK_LANGUAGE,
    supportedLngs: SUPPORTED_LANGUAGES,
    nonExplicitSupportedLngs: true,
    load: "languageOnly",
    detection: {
      // 1) explicit choice saved on this device, 2) browser preference on first visit.
      order: ["localStorage", "navigator"],
      lookupLocalStorage: LANGUAGE_STORAGE_KEY,
      caches: ["localStorage"],
    },
    interpolation: { escapeValue: false },
    returnNull: false,
  });

// Wrap interpolated user content ({{name, bidi}}) in Unicode isolates so Latin names
// inside Persian sentences (and vice versa) never scramble surrounding punctuation.
i18n.services.formatter?.add("bidi", (value) => `⁨${String(value)}⁩`);

applyDocumentLanguage(i18n.resolvedLanguage);
i18n.on("languageChanged", applyDocumentLanguage);

export default i18n;
