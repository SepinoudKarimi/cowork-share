import { describe, expect, it } from "vitest";
import { savingsFor, shareCost, splitCosts, validateJoin } from "./share-math";

describe("share math", () => {
  it("splits the bread example: $6, 50% → $3", () => {
    expect(shareCost(600, 50, 100)).toBe(300);
    expect(savingsFor({ total_price_cents: 600, total_units: 100 }, 50)).toBe(300);
  });

  it("splits a $12 item 50/25/25 → $6/$3/$3", () => {
    const parts = splitCosts(1200, 100, [{ units: 50 }, { units: 25 }, { units: 25 }]);
    expect(parts.map((p) => p.cost_cents)).toEqual([600, 300, 300]);
  });

  it("never loses or invents a cent", () => {
    const parts = splitCosts(1000, 100, [{ units: 33 }, { units: 33 }, { units: 34 }]);
    expect(parts.reduce((s, p) => s + p.cost_cents, 0)).toBe(1000);
  });

  it("only covers the claimed portion while still open", () => {
    const parts = splitCosts(720, 12, [{ units: 6 }, { units: 3 }]);
    expect(parts.map((p) => p.cost_cents)).toEqual([360, 180]);
  });

  it("rejects joins larger than what remains", () => {
    expect(validateJoin({ status: "open", remaining_units: 25 }, 30)).toMatch(/Only 25/);
    expect(validateJoin({ status: "open", remaining_units: 25 }, 25)).toBeNull();
    expect(validateJoin({ status: "fully_matched", remaining_units: 0 }, 1)).not.toBeNull();
  });
});
