/** Locale-aware formatting. Every function takes an optional language and defaults to the active one. */
import i18n, { currentLanguage, intlLocale } from "@/i18n";
import type { ShareMode } from "@/types";

type Lng = string | undefined;
const loc = (lng: Lng) => intlLocale(lng ?? currentLanguage());

export function formatMoney(cents: number, lng?: Lng, currency = "USD") {
  return new Intl.NumberFormat(loc(lng), { style: "currency", currency }).format(cents / 100);
}

export function formatNumber(n: number, lng?: Lng, opts?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(loc(lng), opts).format(n);
}

/** `pct` is 0–100. */
export function formatPercent(pct: number, lng?: Lng) {
  return new Intl.NumberFormat(loc(lng), { style: "percent", maximumFractionDigits: 0 }).format(pct / 100);
}

/** "50%" in percent mode, "3 eggs" in quantity mode (unit labels are user-entered, so not translated). */
export function formatUnits(units: number, mode: ShareMode, unitLabel: string, lng?: Lng) {
  if (mode === "percent") return formatPercent(units, lng);
  return `${formatNumber(units, lng)} ${unitLabel || i18n.t("units.defaultLabel", { lng })}`;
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
