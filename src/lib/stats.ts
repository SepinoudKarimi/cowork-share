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

export function activityStats(requests: RequestView[], userId: string) {
  const mine = requests.filter((r) => myParticipation(r, userId));
  const completed = mine.filter((r) => r.status === "completed");
  const active = mine.filter(isActive);
  // Savings = what buying the whole item alone would have cost minus what you paid for your share.
  const saved = completed.reduce((s, r) => s + (effectivePrice(r) - myCost(r, userId)), 0);
  const pendingSavings = active.reduce((s, r) => s + (r.total_price_cents - myCost(r, userId)), 0);
  const spent = completed.reduce((s, r) => s + myCost(r, userId), 0);
  const partners = new Set(completed.flatMap((r) => r.participants.map((p) => p.user_id)).filter((id) => id !== userId));
  return { mine, completed, active, saved, pendingSavings, spent, partners: partners.size };
}
