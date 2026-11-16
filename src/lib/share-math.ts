import type { Participant, RequestView, SharingRequest } from "@/types";

/** Cost of `units` out of `totalUnits` for an item costing `totalCents`. Rounded to the cent. */
export function shareCost(totalCents: number, units: number, totalUnits: number) {
  if (totalUnits <= 0) return 0;
  return Math.round((totalCents * units) / totalUnits);
}

/**
 * Split a price among participants so the parts add up exactly to the covered amount
 * (largest-remainder method, so nobody is charged a phantom cent).
 */
export function splitCosts<T extends { units: number }>(totalCents: number, totalUnits: number, parts: T[]) {
  const claimed = parts.reduce((s, p) => s + p.units, 0);
  const covered = claimed >= totalUnits ? totalCents : shareCost(totalCents, claimed, totalUnits);
  const raw = parts.map((p) => (claimed ? (covered * p.units) / claimed : 0));
  const floored = raw.map(Math.floor);
  let leftover = covered - floored.reduce((s, v) => s + v, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) {
    if (leftover <= 0) break;
    floored[i]! += 1;
    leftover -= 1;
  }
  return parts.map((p, i) => ({ ...p, cost_cents: floored[i]! }));
}

export function pct(units: number, totalUnits: number) {
  return totalUnits ? (units / totalUnits) * 100 : 0;
}

export function claimedUnits(participants: Pick<Participant, "units">[]) {
  return participants.reduce((s, p) => s + p.units, 0);
}

/** The price the split is based on: the actual receipt once purchased, else the estimate. */
export function effectivePrice(r: Pick<RequestView, "total_price_cents" | "purchase">) {
  return r.purchase?.actual_total_cents ?? r.total_price_cents;
}

/** What a member saves by sharing vs. buying the whole item alone. */
export function savingsFor(req: Pick<SharingRequest, "total_price_cents" | "total_units">, units: number) {
  return req.total_price_cents - shareCost(req.total_price_cents, units, req.total_units);
}

export function isActive(r: Pick<SharingRequest, "status">) {
  return r.status === "open" || r.status === "fully_matched" || r.status === "purchasing";
}

export function myParticipation(r: RequestView, userId: string) {
  return r.participants.find((p) => p.user_id === userId) ?? null;
}

export function validateJoin(r: Pick<RequestView, "status" | "remaining_units">, units: number): string | null {
  if (r.status !== "open") return "This request is no longer accepting new members.";
  if (!Number.isInteger(units) || units < 1) return "Choose at least 1 unit.";
  if (units > r.remaining_units) return `Only ${r.remaining_units} left to claim.`;
  return null;
}

/** The most a member can hold: what's free plus what they already have (creators must leave ≥1 unit). */
export function maxClaimable(
  r: Pick<RequestView, "remaining_units" | "total_units">,
  mine?: Pick<Participant, "units" | "is_creator"> | null,
) {
  return Math.max(0, Math.min(r.remaining_units + (mine?.units ?? 0), mine?.is_creator ? r.total_units - 1 : r.total_units));
}

/** A sensible starting point for the join slider: about half of what's left, 25% in percent mode. */
export function defaultClaim(mode: SharingRequest["share_mode"], max: number) {
  if (max <= 1) return Math.max(1, max);
  if (mode === "percent") return Math.min(max, Math.max(25, Math.round(max / 2 / 5) * 5));
  return Math.min(max, Math.ceil(max / 2));
}
