import { describe, expect, it } from "vitest";
import { makeRequest } from "@/test/factories";
import { activityStats, costBreakdown, myCost } from "./stats";

describe("activity stats", () => {
  const completed = makeRequest({
    id: "c",
    status: "completed",
    total_price_cents: 1600,
    actual_total_cents: 1480,
    purchaser: "u-me",
    shares: [
      ["u-me", 50],
      ["u-a", 25],
      ["u-b", 25],
    ],
  });
  const active = makeRequest({
    id: "a",
    status: "open",
    total_price_cents: 600,
    shares: [
      ["u-x", 50],
      ["u-me", 25],
    ],
  });
  const notMine = makeRequest({ id: "n", status: "completed", total_price_cents: 1000, actual_total_cents: 1000, shares: [["u-x", 100]] });
  const cancelled = makeRequest({ id: "z", status: "cancelled", shares: [["u-me", 40]] });

  it("uses the receipt total for completed requests", () => {
    expect(myCost(completed, "u-me")).toBe(740);
    expect(costBreakdown(completed).map((p) => p.cost_cents)).toEqual([740, 370, 370]);
  });

  it("returns 0 for non-participants", () => {
    expect(myCost(completed, "u-nobody")).toBe(0);
  });

  it("totals savings, spending and partners", () => {
    const s = activityStats([completed, active, notMine, cancelled], "u-me");
    expect(s.mine.map((r) => r.id)).toEqual(["c", "a", "z"]);
    expect(s.completed.map((r) => r.id)).toEqual(["c"]);
    expect(s.active.map((r) => r.id)).toEqual(["a"]);
    expect(s.saved).toBe(1480 - 740);
    expect(s.spent).toBe(740);
    expect(s.pendingSavings).toBe(600 - 150);
    expect(s.partners).toBe(2);
  });

  it("is all zeros for a new member", () => {
    expect(activityStats([], "u-me")).toMatchObject({ saved: 0, spent: 0, pendingSavings: 0, partners: 0 });
  });
});
