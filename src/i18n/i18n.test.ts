import { describe, expect, it } from "vitest";
import { formatDeadline, formatMoney, formatNumber, formatPercent, formatUnits, parseAmountToCents, timeAgo, timeLeft } from "./format";
import i18n, {
  applyDocumentLanguage,
  currentLanguage,
  directionOf,
  intlLocale,
  isSupportedLanguage,
  LANGUAGE_STORAGE_KEY,
  normalizeLanguage,
  readStoredLanguage,
  setLanguage,
  storeLanguage,
} from "./index";
import de from "./locales/de.json";
import en from "./locales/en.json";
import fa from "./locales/fa.json";

function keys(obj: object, prefix = ""): string[] {
  return Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
}
const placeholders = (s: string) => [...s.matchAll(/{{\s*(\w+)/g)].map((m) => m[1]).sort();

describe("translation catalogs", () => {
  const enKeys = keys(en).sort();
  it.each([
    ["fa", fa],
    ["de", de],
  ])("%s has exactly the same keys as English", (_, catalog) => {
    expect(keys(catalog).sort()).toEqual(enKeys);
  });

  it.each([
    ["fa", fa],
    ["de", de],
  ])("%s uses the same interpolation variables as English", (_, catalog) => {
    const get = (o: unknown, path: string) => path.split(".").reduce((a: unknown, k) => (a as Record<string, unknown>)[k], o) as string;
    for (const k of enKeys) expect(placeholders(get(catalog, k)), k).toEqual(placeholders(get(en, k)));
  });

  it("has no empty strings", () => {
    for (const catalog of [en, fa, de]) {
      const get = (path: string) => path.split(".").reduce((a: unknown, k) => (a as Record<string, unknown>)[k], catalog) as string;
      for (const k of keys(catalog)) expect(get(k).trim(), k).not.toBe("");
    }
  });
});

describe("language utilities", () => {
  it("normalizes browser tags to supported languages with English fallback", () => {
    expect(normalizeLanguage("de-AT")).toBe("de");
    expect(normalizeLanguage("FA_IR")).toBe("fa");
    expect(normalizeLanguage("fr")).toBe("en");
    expect(normalizeLanguage(undefined)).toBe("en");
    expect(isSupportedLanguage("fa")).toBe(true);
    expect(isSupportedLanguage("xx")).toBe(false);
  });

  it("knows the direction of each language", () => {
    expect(directionOf("fa")).toBe("rtl");
    expect(directionOf("en")).toBe("ltr");
    expect(directionOf("de")).toBe("ltr");
    expect(intlLocale("de")).toBe("de-DE");
  });

  it("switches instantly, persists the choice and flips the document direction", async () => {
    await setLanguage("fa");
    expect(currentLanguage()).toBe("fa");
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe("fa");
    expect(readStoredLanguage()).toBe("fa");
    expect(document.documentElement.dir).toBe("rtl");
    expect(document.documentElement.lang).toBe("fa");
    expect(i18n.t("nav.home")).toBe("خانه");

    await setLanguage("de");
    expect(document.documentElement.dir).toBe("ltr");
    expect(i18n.t("nav.home")).toBe("Start");
  });

  it("ignores invalid stored values", () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, "klingon");
    expect(readStoredLanguage()).toBeNull();
    storeLanguage("de");
    expect(readStoredLanguage()).toBe("de");
  });

  it("applyDocumentLanguage falls back to English for unknown tags", () => {
    applyDocumentLanguage("xx");
    expect(document.documentElement.lang).toBe("en");
    expect(document.documentElement.dir).toBe("ltr");
  });

  it("falls back to English for missing keys", () => {
    expect(i18n.t("nav.home", { lng: "fr" })).toBe("Home");
  });
});

describe("pluralization and interpolation", () => {
  it("pluralizes per language", () => {
    expect(i18n.t("explore.results", { count: 1, lng: "en" })).toBe("1 request");
    expect(i18n.t("explore.results", { count: 3, lng: "en" })).toBe("3 requests");
    expect(i18n.t("explore.results", { count: 1, lng: "de" })).toBe("1 Anfrage");
    expect(i18n.t("explore.results", { count: 3, lng: "de" })).toBe("3 Anfragen");
    expect(i18n.t("common.members", { count: 2, lng: "fa" })).toBe("۲ عضو");
  });

  it("isolates Latin names inside Persian sentences", () => {
    const s = i18n.t("dashboard.greeting_morning", { name: "Alex", lng: "fa" });
    expect(s).toContain("⁨Alex⁩");
  });
});

describe("locale-aware formatting", () => {
  it("formats money per locale", () => {
    expect(formatMoney(300, "USD", "en")).toBe("$3.00");
    expect(formatMoney(1250, "EUR", "en")).toBe("€12.50");
    expect(formatMoney(1250, "EUR", "de")).toMatch(/^12,50\s€$/);
    expect(formatMoney(300, "USD", "de")).toMatch(/^3,00\s\$$/);
    expect(formatMoney(300, "USD", "fa")).toMatch(/[۰-۹]/);
  });

  it("formats numbers and percentages with native digits", () => {
    expect(formatNumber(1234, "en")).toBe("1,234");
    expect(formatNumber(1234, "de")).toBe("1.234");
    expect(formatPercent(50, "en")).toBe("50%");
    expect(formatPercent(50, "de")).toMatch(/50\s%/);
    expect(formatPercent(50, "fa")).toMatch(/۵۰/);
  });

  it("formats quantities", () => {
    expect(formatUnits(50, "percent", "%", "en")).toBe("50%");
    expect(formatUnits(3, "quantity", "eggs", "en")).toBe("3 eggs");
    expect(formatUnits(3, "quantity", "", "en")).toBe("3 units");
    expect(formatUnits(3, "quantity", "Eier", "fa")).toBe("۳ Eier");
  });

  it("formats relative time", () => {
    const now = new Date("2026-06-01T12:00:00Z").getTime();
    expect(timeAgo(new Date(now - 10_000).toISOString(), now, "en")).toBe("just now");
    expect(timeAgo(new Date(now - 5 * 60_000).toISOString(), now, "en")).toBe("5 minutes ago");
    expect(timeAgo(new Date(now - 3 * 3600_000).toISOString(), now, "de")).toBe("vor 3 Stunden");
    expect(timeAgo(new Date(now - 2 * 86400_000).toISOString(), now, "en")).toBe("2 days ago");
  });

  it("formats time left until a deadline", () => {
    const now = new Date("2026-06-01T12:00:00Z").getTime();
    const plus = (ms: number) => new Date(now + ms).toISOString();
    expect(timeLeft(plus(-1), now, "en")).toBe("Deadline passed");
    expect(timeLeft(plus(45 * 60_000), now, "en")).toBe("45m left");
    expect(timeLeft(plus((2 * 60 + 5) * 60_000), now, "en")).toBe("2h 5m left");
    expect(timeLeft(plus(26 * 3600_000), now, "en")).toBe("1d 2h left");
    expect(timeLeft(plus(45 * 60_000), now, "de")).toBe("noch 45 Min.");
    expect(timeLeft(plus(45 * 60_000), now, "fa")).toBe("۴۵ دقیقه مانده");
  });

  it("formats deadlines relative to today", () => {
    const now = new Date("2026-06-01T09:00:00");
    expect(formatDeadline(new Date("2026-06-01T17:00:00").toISOString(), now, "en")).toBe("Today, 5:00 PM");
    expect(formatDeadline(new Date("2026-06-02T12:00:00").toISOString(), now, "de")).toBe("Morgen, 12:00");
    expect(formatDeadline(new Date("2026-06-01T17:00:00").toISOString(), now, "fa")).toMatch(/^امروز، /);
    expect(formatDeadline(new Date("2026-06-05T12:00:00").toISOString(), now, "en")).toMatch(/^Fri, Jun 5, 12:00 PM$/);
  });

  it.each([
    ["6", 600],
    ["6.5", 650],
    ["6,50", 650],
    ["۶٫۵۰", 650],
    ["٦٫٥", 650],
    ["0", 0],
    ["", null],
    ["abc", null],
    ["1.234", null],
    ["-1", null],
  ])("parses amount %j", (input, cents) => {
    expect(parseAmountToCents(input)).toBe(cents);
  });
});
