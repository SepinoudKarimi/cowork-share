/** Supported languages — no i18next dependency, so schemas and the backend can import it. */
export const LANGUAGES = {
  en: { native: "English", flag: "🇬🇧", dir: "ltr", intl: "en-US" },
  fa: { native: "فارسی", flag: "🇮🇷", dir: "rtl", intl: "fa-IR" },
  de: { native: "Deutsch", flag: "🇩🇪", dir: "ltr", intl: "de-DE" },
} as const;

export type Language = keyof typeof LANGUAGES;
export const SUPPORTED_LANGUAGES = Object.keys(LANGUAGES) as Language[];
export const FALLBACK_LANGUAGE: Language = "en";
export const LANGUAGE_STORAGE_KEY = "sharebite:lang";

/** Map anything ("de-AT", "FA", undefined, "xx") to a supported language. */
export function normalizeLanguage(lng: string | null | undefined): Language {
  const base = (lng ?? "").toLowerCase().split(/[-_]/)[0] as Language;
  return SUPPORTED_LANGUAGES.includes(base) ? base : FALLBACK_LANGUAGE;
}

export function isSupportedLanguage(lng: unknown): lng is Language {
  return typeof lng === "string" && (SUPPORTED_LANGUAGES as string[]).includes(lng);
}

export function directionOf(lng: string | null | undefined): "ltr" | "rtl" {
  return LANGUAGES[normalizeLanguage(lng)].dir;
}
