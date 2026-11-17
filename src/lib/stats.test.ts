import { describe, expect, it } from "vitest";
import { makeRequest } from "@/test/factories";
import { activityStats, attentionItems, costBreakdown, myCost, popularCategories } from "./stats";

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
    expect(s.saved).toEqual({ USD: 1480 - 740 });
    expect(s.spent).toEqual({ USD: 740 });
    expect(s.pendingSavings).toEqual({ USD: 600 - 150 });
    expect(s.partners).toBe(2);
  });

  it("is all zeros for a new member", () => {
    expect(activityStats([], "u-me")).toMatchObject({ saved: {}, spent: {}, pendingSavings: {}, partners: 0 });
  });

  it("never adds amounts across currencies", () => {
    const eur = { ...completed, id: "e", currency: "EUR" };
    const s = activityStats([completed, eur], "u-me");
    expect(s.saved).toEqual({ USD: 740, EUR: 740 });
  });
});

describe("attention items", () => {
  const now = Date.parse("2026-05-01T12:00:00Z");
  it("lists only what this member can move forward, most urgent first", () => {
    const buying = makeRequest({
      id: "buy",
      status: "purchasing",
      purchaser: "u-me",
      shares: [
        ["u-me", 50],
        ["u-a", 50],
      ],
    });
    const matched = makeRequest({
      id: "match",
      status: "fully_matched",
      shares: [
        ["u-me", 50],
        ["u-a", 50],
      ],
    });
    const owe = makeRequest({
      id: "owe",
      status: "completed",
      purchaser: "u-a",
      actual_total_cents: 1000,
      shares: [
        ["u-a", 50],
        ["u-me", 50],
      ],
    });
    const ending = makeRequest({
      id: "end",
      status: "open",
      creator: "u-me",
      deadline: new Date(now + 3600e3).toISOString(),
      shares: [["u-me", 50]],
    });
    const notMine = makeRequest({ id: "other", status: "fully_matched", shares: [["u-a", 100]] });
    const items = attentionItems([owe, ending, matched, buying, notMine], "u-me", now);
    expect(items.map((i) => [i.kind, i.request.id])).toEqual([
      ["confirmPurchase", "buy"],
      ["decideBuyer", "match"],
      ["endingSoon", "end"],
      ["payBack", "owe"],
    ]);
    expect(items[3]!.cents).toBe(500);
  });
});

describe("popular categories", () => {
  it("counts non-cancelled requests per category", () => {
    const rs = [
      makeRequest({ id: "1", category: "food" }),
      makeRequest({ id: "2", category: "food" }),
      makeRequest({ id: "3", category: "office" }),
      makeRequest({ id: "4", category: "office", status: "cancelled" }),
    ];
    expect(popularCategories(rs)).toEqual([
      ["food", 2],
      ["office", 1],
    ]);
  });
});
