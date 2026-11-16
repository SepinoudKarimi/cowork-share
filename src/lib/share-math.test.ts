import { describe, expect, it } from "vitest";
import {
  claimedUnits,
  defaultClaim,
  effectivePrice,
  isActive,
  maxClaimable,
  myParticipation,
  pct,
  savingsFor,
  shareCost,
  splitCosts,
  validateJoin,
} from "./share-math";
import { makeRequest } from "@/test/factories";

describe("shareCost", () => {
  it("splits the bread example: $6, 50% → $3", () => {
    expect(shareCost(600, 50, 100)).toBe(300);
  });

  it("rounds to the nearest cent", () => {
    expect(shareCost(1000, 1, 3)).toBe(333);
    expect(shareCost(1000, 2, 3)).toBe(667);
  });

  it("returns 0 for a zero or negative total quantity instead of dividing by zero", () => {
    expect(shareCost(600, 1, 0)).toBe(0);
    expect(shareCost(600, 1, -5)).toBe(0);
  });

  it("is 0 for a zero share", () => {
    expect(shareCost(600, 0, 100)).toBe(0);
  });
});

describe("splitCosts", () => {
  it("splits a $12 item 50/25/25 → $6/$3/$3", () => {
    const parts = splitCosts(1200, 100, [{ units: 50 }, { units: 25 }, { units: 25 }]);
    expect(parts.map((p) => p.cost_cents)).toEqual([600, 300, 300]);
  });

  it("never loses or invents a cent (largest-remainder)", () => {
    for (const total of [1, 99, 1000, 1001, 1999, 333]) {
      const parts = splitCosts(total, 100, [{ units: 33 }, { units: 33 }, { units: 34 }]);
      expect(parts.reduce((s, p) => s + p.cost_cents, 0)).toBe(total);
    }
  });

  it("gives the leftover cent to the largest fractional remainder", () => {
    // $10.00 / 3 equal shares → 334 / 333 / 333.
    const parts = splitCosts(1000, 3, [{ units: 1 }, { units: 1 }, { units: 1 }]);
    expect(parts.map((p) => p.cost_cents).sort()).toEqual([333, 333, 334]);
  });

  it("only covers the claimed portion while still open", () => {
    const parts = splitCosts(720, 12, [{ units: 6 }, { units: 3 }]);
    expect(parts.map((p) => p.cost_cents)).toEqual([360, 180]);
  });

  it("re-splits the actual receipt total once purchased", () => {
    const parts = splitCosts(750, 100, [{ units: 25 }, { units: 25 }, { units: 50 }]);
    expect(parts.map((p) => p.cost_cents)).toEqual([188, 187, 375]);
  });

  it("handles no participants", () => {
    expect(splitCosts(600, 100, [])).toEqual([]);
  });

  it("preserves extra fields on each part", () => {
    const [p] = splitCosts(600, 100, [{ units: 100, user_id: "u1" }]);
    expect(p).toMatchObject({ user_id: "u1", cost_cents: 600 });
  });
});

describe("allocation helpers", () => {
  it("pct and claimedUnits", () => {
    expect(pct(3, 12)).toBe(25);
    expect(pct(1, 0)).toBe(0);
    expect(claimedUnits([{ units: 6 }, { units: 3 }])).toBe(9);
    expect(claimedUnits([])).toBe(0);
  });

  it("savingsFor = full price minus your share", () => {
    expect(savingsFor({ total_price_cents: 600, total_units: 100 }, 50)).toBe(300);
    expect(savingsFor({ total_price_cents: 720, total_units: 12 }, 3)).toBe(540);
  });

  it("effectivePrice prefers the receipt", () => {
    expect(effectivePrice({ total_price_cents: 800, purchase: null })).toBe(800);
    expect(effectivePrice({ total_price_cents: 800, purchase: { actual_total_cents: 750 } as never })).toBe(750);
  });

  it("isActive for open, matched and purchasing only", () => {
    expect(["open", "fully_matched", "purchasing"].every((s) => isActive({ status: s as never }))).toBe(true);
    expect(["completed", "cancelled", "expired"].some((s) => isActive({ status: s as never }))).toBe(false);
  });

  it("myParticipation finds the member's row", () => {
    const r = makeRequest({
      shares: [
        ["u-a", 50],
        ["u-b", 25],
      ],
    });
    expect(myParticipation(r, "u-b")?.units).toBe(25);
    expect(myParticipation(r, "u-x")).toBeNull();
  });
});

describe("maxClaimable", () => {
  it("is what's left for a newcomer", () => {
    expect(maxClaimable({ remaining_units: 25, total_units: 100 })).toBe(25);
  });

  it("adds back the member's existing share when editing", () => {
    expect(maxClaimable({ remaining_units: 25, total_units: 100 }, { units: 25, is_creator: false })).toBe(50);
  });

  it("never lets the creator take the whole item", () => {
    expect(maxClaimable({ remaining_units: 50, total_units: 100 }, { units: 50, is_creator: true })).toBe(99);
  });

  it("is zero, never negative, when nothing is left", () => {
    expect(maxClaimable({ remaining_units: 0, total_units: 100 })).toBe(0);
  });
});

describe("defaultClaim", () => {
  it("suggests 25% or half of what's left in percent mode", () => {
    expect(defaultClaim("percent", 50)).toBe(25);
    expect(defaultClaim("percent", 80)).toBe(40);
    expect(defaultClaim("percent", 10)).toBe(10);
  });

  it("suggests half (rounded up) in quantity mode", () => {
    expect(defaultClaim("quantity", 3)).toBe(2);
    expect(defaultClaim("quantity", 1)).toBe(1);
  });
});

describe("validateJoin", () => {
  it("rejects joins larger than what remains", () => {
    expect(validateJoin({ status: "open", remaining_units: 25 }, 30)).toMatch(/Only 25/);
    expect(validateJoin({ status: "open", remaining_units: 25 }, 25)).toBeNull();
  });

  it("rejects zero, negative and fractional quantities", () => {
    for (const bad of [0, -1, 1.5, Number.NaN]) expect(validateJoin({ status: "open", remaining_units: 25 }, bad)).not.toBeNull();
  });

  it("rejects joining a request that is not open", () => {
    expect(validateJoin({ status: "fully_matched", remaining_units: 0 }, 1)).not.toBeNull();
    expect(validateJoin({ status: "expired", remaining_units: 10 }, 1)).not.toBeNull();
  });
});
