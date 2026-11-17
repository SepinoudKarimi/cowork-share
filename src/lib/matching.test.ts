import { describe, expect, it } from "vitest";
import { makeRequest } from "@/test/factories";
import { findSimilarRequests, itemSimilarity, itemTokens } from "./matching";

describe("item tokens & similarity", () => {
  it("normalizes names", () => {
    expect(itemTokens("Sourdough Loaf (1kg)!")).toEqual(["sourdough", "loaf"]);
    expect(itemTokens("Free-range eggs")).toEqual(["free", "range", "egg"]);
    expect(itemTokens("Café crème")).toEqual(["cafe", "creme"]);
  });

  it("matches the same item phrased differently", () => {
    expect(itemSimilarity("bread", "Rye bread loaf")).toBeGreaterThanOrEqual(0.75);
    expect(itemSimilarity("Eggs", "Free-range eggs (dozen)")).toBeGreaterThanOrEqual(0.75);
    expect(itemSimilarity("coffee beans", "Ethiopian coffee beans, 1kg")).toBeGreaterThanOrEqual(0.75);
  });

  it("does not match unrelated items", () => {
    expect(itemSimilarity("bread", "AA batteries")).toBe(0);
    expect(itemSimilarity("", "bread")).toBe(0);
  });
});

describe("findSimilarRequests", () => {
  const future = new Date(Date.now() + 3 * 3600e3).toISOString();
  const bread = {
    ...makeRequest({ id: "b", item_name: "Rye bread loaf", shares: [["u-alex", 50]], deadline: future }),
    space_id: "s-berlin",
  };
  const otherSpaceBread = {
    ...makeRequest({ id: "x", item_name: "Sourdough bread", shares: [["u-x", 50]], deadline: future }),
    space_id: "s-other",
  };
  const full = {
    ...makeRequest({ id: "f", item_name: "White bread", status: "fully_matched", shares: [["u-y", 100]], deadline: future }),
    space_id: "s-berlin",
  };
  const mine = { ...makeRequest({ id: "m", item_name: "Bread rolls", shares: [["u-me", 50]], deadline: future }), space_id: "s-berlin" };
  const expired = {
    ...makeRequest({ id: "e", item_name: "Bread", shares: [["u-z", 50]], deadline: new Date(Date.now() - 1000).toISOString() }),
    space_id: "s-berlin",
  };
  const all = [bread, otherSpaceBread, full, mine, expired];

  it("suggests an open bread request in the same Space", () => {
    const res = findSimilarRequests({ space_id: "s-berlin", item_name: "bread", category: "food" }, all, "u-me");
    expect(res.map((m) => m.request.id)).toEqual(["b"]);
  });

  it("never matches across Spaces, full, own or expired requests", () => {
    const res = findSimilarRequests({ space_id: "s-berlin", item_name: "bread" }, all, "u-me");
    expect(res.some((m) => ["x", "f", "m", "e"].includes(m.request.id))).toBe(false);
  });

  it("returns nothing for an empty or unrelated draft", () => {
    expect(findSimilarRequests({ space_id: "s-berlin", item_name: "" }, all, "u-me")).toEqual([]);
    expect(findSimilarRequests({ space_id: "s-berlin", item_name: "batteries" }, all, "u-me")).toEqual([]);
  });
});
