import { z } from "zod";
import { isActive, pct } from "@/lib/share-math";
import type { RequestFilters, RequestView } from "@/types";

function endOfToday(now: number) {
  const d = new Date(now);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

const CATEGORY_KEYS = ["food", "beverages", "groceries", "office", "household", "snacks", "other"] as const;
const STATUS_KEYS = ["open", "fully_matched", "purchasing", "completed", "cancelled", "expired"] as const;

/** Typed, validated URL search params for the requests list (invalid values fall back to defaults). */
export const requestSearchSchema = z.object({
  q: z.string().max(80).optional().catch(undefined),
  category: z
    .enum(["all", ...CATEGORY_KEYS])
    .optional()
    .catch(undefined),
  status: z
    .enum(["all", "active", ...STATUS_KEYS])
    .optional()
    .catch(undefined),
  deadline: z.enum(["any", "today", "24h", "week"]).optional().catch(undefined),
  sort: z.enum(["deadline", "newest", "price_asc", "available"]).optional().catch(undefined),
  min: z.number().int().min(0).max(90).optional().catch(undefined),
  max: z.number().min(0).max(100_000).optional().catch(undefined),
});
export type RequestSearch = z.infer<typeof requestSearchSchema>;

export function filtersFromSearch(s: RequestSearch): RequestFilters {
  return {
    search: s.q ?? "",
    category: s.category ?? "all",
    status: s.status ?? "open",
    deadline: s.deadline ?? "any",
    sort: s.sort ?? "deadline",
    minAvailablePct: s.min ?? 0,
    maxPriceCents: s.max != null ? Math.round(s.max * 100) : null,
  };
}

/** Search + filter + sort for the Explore page. Pure, so it is unit-tested directly. */
export function applyFilters(list: RequestView[], f: RequestFilters, now: number) {
  const q = f.search?.trim().toLocaleLowerCase();
  const horizon = { any: Infinity, today: endOfToday(now) - now, "24h": 864e5, week: 7 * 864e5 }[f.deadline ?? "any"];
  const out = list.filter((r) => {
    if (q && !`${r.item_name} ${r.description} ${r.store ?? ""} ${r.creator.full_name}`.toLocaleLowerCase().includes(q)) return false;
    if (f.category && f.category !== "all" && r.category !== f.category) return false;
    if (f.status === "active" ? !isActive(r) : f.status && f.status !== "all" && r.status !== f.status) return false;
    if (f.minAvailablePct && pct(r.remaining_units, r.total_units) < f.minAvailablePct) return false;
    if (f.maxPriceCents != null && r.total_price_cents > f.maxPriceCents) return false;
    if (horizon !== Infinity) {
      const ms = new Date(r.deadline).getTime() - now;
      if (ms < 0 || ms > horizon) return false;
    }
    return true;
  });
  const sorters: Record<NonNullable<RequestFilters["sort"]>, (a: RequestView, b: RequestView) => number> = {
    deadline: (a, b) => a.deadline.localeCompare(b.deadline),
    newest: (a, b) => b.created_at.localeCompare(a.created_at),
    price_asc: (a, b) => a.total_price_cents - b.total_price_cents,
    available: (a, b) => pct(b.remaining_units, b.total_units) - pct(a.remaining_units, a.total_units),
  };
  return out.sort(sorters[f.sort ?? "deadline"]);
}
