import { effectivePrice, isActive, myParticipation, splitCosts } from "@/lib/share-math";
import type { RequestView } from "@/types";

/** What `userId` pays for `r`, using the receipt total once purchased. */
export function myCost(r: RequestView, userId: string) {
  const parts = splitCosts(effectivePrice(r), r.total_units, r.participants);
  return parts.find((p) => p.user_id === userId)?.cost_cents ?? 0;
}

export function costBreakdown(r: RequestView) {
  return splitCosts(effectivePrice(r), r.total_units, r.participants);
}

/** Money amounts per currency — Spaces can use different currencies, so totals are never mixed. */
export type MoneyByCurrency = Record<string, number>;

function addTo(acc: MoneyByCurrency, currency: string, cents: number) {
  if (cents) acc[currency] = (acc[currency] ?? 0) + cents;
  return acc;
}

export function activityStats(requests: RequestView[], userId: string) {
  const mine = requests.filter((r) => myParticipation(r, userId));
  const completed = mine.filter((r) => r.status === "completed");
  const active = mine.filter(isActive);
  // Savings = what buying the whole item alone would have cost minus what you paid for your share.
  const saved = completed.reduce<MoneyByCurrency>((acc, r) => addTo(acc, r.currency, effectivePrice(r) - myCost(r, userId)), {});
  const pendingSavings = active.reduce<MoneyByCurrency>((acc, r) => addTo(acc, r.currency, r.total_price_cents - myCost(r, userId)), {});
  const spent = completed.reduce<MoneyByCurrency>((acc, r) => addTo(acc, r.currency, myCost(r, userId)), {});
  const partners = new Set(completed.flatMap((r) => r.participants.map((p) => p.user_id)).filter((id) => id !== userId));
  return { mine, completed, active, saved, pendingSavings, spent, partners: partners.size };
}

export type AttentionKind = "decideBuyer" | "confirmPurchase" | "payBack" | "endingSoon";

export interface AttentionItem {
  kind: AttentionKind;
  request: RequestView;
  /** Amount owed for "payBack". */
  cents?: number;
}

/**
 * Things only this member can move forward, most urgent first:
 * pick a buyer, confirm a purchase they made, pay someone back, or an own request about to expire.
 */
export function attentionItems(requests: RequestView[], userId: string, now = Date.now()): AttentionItem[] {
  const items: AttentionItem[] = [];
  for (const r of requests) {
    const me = myParticipation(r, userId);
    if (!me) continue;
    if (r.status === "purchasing" && r.purchaser_id === userId) items.push({ kind: "confirmPurchase", request: r });
    else if (r.status === "fully_matched") items.push({ kind: "decideBuyer", request: r });
    else if (r.status === "completed" && r.purchaser_id !== userId && !me.has_paid)
      items.push({ kind: "payBack", request: r, cents: myCost(r, userId) });
    else if (r.status === "open" && r.creator_id === userId && r.remaining_units > 0) {
      const ms = new Date(r.deadline).getTime() - now;
      if (ms > 0 && ms < 3 * 3600e3) items.push({ kind: "endingSoon", request: r });
    }
  }
  const order: Record<AttentionKind, number> = { confirmPurchase: 0, decideBuyer: 1, endingSoon: 2, payBack: 3 };
  return items.sort((a, b) => order[a.kind] - order[b.kind] || a.request.deadline.localeCompare(b.request.deadline));
}

/** Most shared categories in a Space (completed + active requests). */
export function popularCategories(requests: RequestView[], limit = 4) {
  const counts = new Map<RequestView["category"], number>();
  for (const r of requests) if (r.status !== "cancelled") counts.set(r.category, (counts.get(r.category) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit);
}
