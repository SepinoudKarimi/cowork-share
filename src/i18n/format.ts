/** Locale-aware formatting. Every function takes an optional language and defaults to the active one. */
import i18n, { currentLanguage, intlLocale } from "@/i18n";
import type { ShareMode } from "@/types";

type Lng = string | undefined;
const loc = (lng: Lng) => intlLocale(lng ?? currentLanguage());

/** Money in the request's/Space's currency, formatted for the reader's language. */
export function formatMoney(cents: number, currency = "USD", lng?: Lng) {
  return new Intl.NumberFormat(loc(lng), { style: "currency", currency }).format(cents / 100);
}

/** Totals that may span currencies: "€12.40 · $27.40" (never added across currencies). */
export function formatMoneyByCurrency(amounts: Record<string, number>, fallbackCurrency = "USD", lng?: Lng) {
  const entries = Object.entries(amounts).filter(([, v]) => v);
  if (!entries.length) return formatMoney(0, fallbackCurrency, lng);
  return entries
    .sort((a, b) => b[1] - a[1])
    .map(([c, v]) => formatMoney(v, c, lng))
    .join(" · ");
}

/** "€", "$", "CHF" … for input adornments. */
export function currencySymbol(currency: string, lng?: Lng) {
  return (
    new Intl.NumberFormat(loc(lng), { style: "currency", currency, currencyDisplay: "narrowSymbol" })
      .formatToParts(0)
      .find((p) => p.type === "currency")?.value ?? currency
  );
}

export function formatNumber(n: number, lng?: Lng, opts?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(loc(lng), opts).format(n);
}

/** `pct` is 0–100. */
export function formatPercent(pct: number, lng?: Lng) {
  return new Intl.NumberFormat(loc(lng), { style: "percent", maximumFractionDigits: 0 }).format(pct / 100);
}

function formatMeasure(value: number, unit: "gram" | "kilogram" | "milliliter" | "liter", lng: Lng) {
  return new Intl.NumberFormat(loc(lng), { style: "unit", unit, unitDisplay: "short", maximumFractionDigits: 2 }).format(value);
}

/**
 * A share in its natural unit: "50%", "3 eggs", "300 g", "1.5 kg", "750 ml", "1 L", "2 portions".
 * `units` are base units (grams for weight, millilitres for volume). Custom unit labels are user-entered.
 */
export function formatUnits(units: number, mode: ShareMode, unitLabel: string, lng?: Lng) {
  switch (mode) {
    case "percent":
      return formatPercent(units, lng);
    case "weight":
      return units >= 1000 ? formatMeasure(units / 1000, "kilogram", lng) : formatMeasure(units, "gram", lng);
    case "volume":
      return units >= 1000 ? formatMeasure(units / 1000, "liter", lng) : formatMeasure(units, "milliliter", lng);
    case "equal":
      return i18n.t("units.portions", { count: units, lng, formatted: formatNumber(units, lng) });
    default:
      return `${formatNumber(units, lng)} ${unitLabel || i18n.t("units.defaultLabel", { lng })}`;
  }
}

export function timeAgo(iso: string, now = Date.now(), lng?: Lng) {
  const diff = (new Date(iso).getTime() - now) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return i18n.t("time.justNow", { lng });
  const rtf = new Intl.RelativeTimeFormat(loc(lng), { numeric: "auto" });
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  return rtf.format(Math.round(diff / 86400), "day");
}

function capitalize(s: string, locale: string) {
  return s.charAt(0).toLocaleUpperCase(locale) + s.slice(1);
}

/** "Today, 5:00 PM" · "Morgen, 17:00" · "امروز، ۱۷:۰۰" · "Mon, Nov 17, 2:00 PM" */
export function formatDeadline(iso: string, now = new Date(), lng?: Lng) {
  const locale = loc(lng);
  const d = new Date(iso);
  const time = new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(d);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((startOf(d) - startOf(now)) / 86400000);
  const sep = locale.startsWith("fa") ? "، " : ", ";
  if (Math.abs(days) <= 1) {
    const rel = new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(days, "day");
    return `${capitalize(rel, locale)}${sep}${time}`;
  }
  const date = new Intl.DateTimeFormat(locale, { weekday: "short", month: "short", day: "numeric" }).format(d);
  return `${date}${sep}${time}`;
}

export function timeLeft(iso: string, now = Date.now(), lng?: Lng) {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return i18n.t("time.passed", { lng });
  const n = (v: number) => formatNumber(v, lng);
  const mins = Math.floor(ms / 60000);
  const hrs = Math.floor(mins / 60);
  const time =
    mins < 60
      ? i18n.t("time.minutes", { lng, m: n(mins) })
      : hrs < 24
        ? i18n.t("time.hoursMinutes", { lng, h: n(hrs), m: n(mins % 60) })
        : i18n.t("time.daysHours", { lng, d: n(Math.floor(hrs / 24)), h: n(hrs % 24) });
  return i18n.t("time.left", { lng, time });
}

/** Parse a user-typed amount ("6.50", "6,50", "۶٫۵") into cents. Returns null when invalid. */
export function parseAmountToCents(input: string): number | null {
  const western = input
    .trim()
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)))
    .replace(/[٫,]/g, ".");
  if (!/^\d+(\.\d{0,2})?$/.test(western)) return null;
  return Math.round(parseFloat(western) * 100);
}
