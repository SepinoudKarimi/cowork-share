import type { TFunction } from "i18next";
import { ApiError } from "@/api/types";
import { formatMoney, formatNumber, formatUnits } from "@/i18n/format";
import type { AppNotification, NotificationParams, ShareMode } from "@/types";

const num = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0));
const str = (v: unknown) => (v == null ? "" : String(v));

/**
 * Render a notification in the reader's language from its structured params.
 * Returns the originating Space separately so the UI can label it ("Berlin Apartment").
 * Falls back to the stored English title/body when params are missing (e.g. a backend that only stores text).
 */
export function renderNotification(n: Pick<AppNotification, "type" | "title" | "body" | "params">, t: TFunction, lng?: string) {
  const p: NotificationParams | null | undefined = n.params;
  if (!p) return { title: n.title, body: n.body, space: null as string | null };

  const mode = (str(p.mode) || "percent") as ShareMode;
  const units = (key = "units") => formatUnits(num(p[key]), mode, str(p.unit), lng);
  const currency = str(p.currency) || "USD";
  const money = (key: string) => formatMoney(num(p[key]), currency, lng);
  const base = { lng, actor: str(p.actor), item: str(p.item), space: str(p.space) };

  let key: string = n.type;
  let vars: Record<string, unknown> = base;
  switch (n.type) {
    case "new_request":
      vars = { ...base, units: units(), cost: money("cost") };
      break;
    case "joined": {
      key = p.changed ? "joined_changed" : "joined";
      const remaining = num(p.remaining);
      const remainingText =
        remaining > 0
          ? t("notifications.types.remaining", { lng, units: formatUnits(remaining, mode, str(p.unit), lng) })
          : t("notifications.types.nothingLeft", { lng });
      vars = { ...base, units: units(), cost: money("cost"), remainingText };
      break;
    }
    case "left":
    case "deadline_soon":
      vars = { ...base, units: units() };
      break;
    case "purchase_confirmed":
      vars = { ...base, total: money("total"), share: money("share"), buyer: str(p.buyer) };
      break;
    case "message":
      vars = { ...base, text: str(p.text) };
      break;
    case "role_changed":
      vars = { ...base, role: t(`roles.${str(p.role) || "member"}`, { lng }) };
      break;
    case "digest":
      vars = { ...base, count: num(p.count), formatted: formatNumber(num(p.count), lng) };
      break;
  }
  return {
    title: t(`notifications.types.${key}.title`, vars),
    body: t(`notifications.types.${key}.body`, vars),
    space: str(p.space) || null,
  };
}

/** Human-readable, translated message for any error thrown by the data layer. */
export function translateError(e: unknown, t: TFunction, lng?: string): string {
  if (e instanceof ApiError && e.key) {
    const params: Record<string, unknown> = { lng, ...e.params };
    if (e.params && "units" in e.params) {
      params.units = formatUnits(num(e.params.units), (str(e.params.mode) || "percent") as ShareMode, str(e.params.unit), lng);
    }
    return t(`errors.${e.key}`, { ...params, defaultValue: e.message });
  }
  if (e instanceof Error && e.message) return e.message;
  return t("common.error", { lng });
}
