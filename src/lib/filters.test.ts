import { describe, expect, it } from "vitest";
import { makeRequest } from "@/test/factories";
import { applyFilters } from "./filters";

const NOW = new Date("2026-06-01T10:00:00").getTime();
const at = (h: number) => new Date(NOW + h * 3600e3).toISOString();

const list = [
  makeRequest({
    id: "bread",
    item_name: "Sourdough loaf",
    category: "food",
    total_price_cents: 600,
    shares: [["u-a", 50]],
    deadline: at(2),
    created_at: at(-1),
  }),
  makeRequest({
    id: "eggs",
    item_name: "Eggs",
    category: "groceries",
    share_mode: "quantity",
    total_units: 12,
    total_price_cents: 720,
    shares: [["u-b", 9]],
    deadline: at(30),
    created_at: at(-3),
    store: "Farmers market",
  }),
  makeRequest({
    id: "coffee",
    item_name: "Coffee beans",
    category: "beverages",
    total_price_cents: 2400,
    status: "fully_matched",
    shares: [["u-c", 100]],
    deadline: at(5),
    created_at: at(-2),
  }),
  makeRequest({
    id: "paper",
    item_name: "Printer paper",
    category: "office",
    total_price_cents: 2500,
    status: "cancelled",
    shares: [["u-a", 40]],
    deadline: at(-5),
    created_at: at(-10),
  }),
  makeRequest({
    id: "beans",
    item_name: "Coffee beans decaf",
    category: "beverages",
    total_price_cents: 1800,
    shares: [["u-d", 10]],
    deadline: at(24 * 6),
    created_at: at(-0.5),
  }),
];
const ids = (rs: { id: string }[]) => rs.map((r) => r.id);

describe("applyFilters", () => {
  it("searches item name, description, store and creator (case-insensitive)", () => {
    expect(ids(applyFilters(list, { search: "COFFEE", status: "all" }, NOW))).toEqual(["coffee", "beans"]);
    expect(ids(applyFilters(list, { search: "farmers", status: "all" }, NOW))).toEqual(["eggs"]);
    expect(ids(applyFilters(list, { search: "u-d", status: "all" }, NOW))).toEqual(["beans"]);
    expect(applyFilters(list, { search: "zzz", status: "all" }, NOW)).toEqual([]);
  });

  it("filters by category", () => {
    expect(ids(applyFilters(list, { category: "beverages", status: "all" }, NOW))).toEqual(["coffee", "beans"]);
  });

  it("filters by status, including the 'active' group", () => {
    expect(ids(applyFilters(list, { status: "open" }, NOW))).toEqual(["bread", "eggs", "beans"]);
    expect(ids(applyFilters(list, { status: "active" }, NOW))).toEqual(["bread", "coffee", "eggs", "beans"]);
    expect(ids(applyFilters(list, { status: "cancelled" }, NOW))).toEqual(["paper"]);
  });

  it("filters by minimum available share", () => {
    expect(ids(applyFilters(list, { status: "all", minAvailablePct: 50 }, NOW))).toEqual(["paper", "bread", "beans"]);
  });

  it("filters by maximum price", () => {
    expect(ids(applyFilters(list, { status: "all", maxPriceCents: 1000 }, NOW))).toEqual(["bread", "eggs"]);
    expect(applyFilters(list, { status: "all", maxPriceCents: 0 }, NOW)).toEqual([]);
  });

  it("filters by deadline window and drops past deadlines", () => {
    expect(ids(applyFilters(list, { status: "all", deadline: "24h" }, NOW))).toEqual(["bread", "coffee"]);
    expect(ids(applyFilters(list, { status: "all", deadline: "week" }, NOW))).toEqual(["bread", "coffee", "eggs", "beans"]);
    expect(ids(applyFilters(list, { status: "all", deadline: "today" }, NOW))).toEqual(["bread", "coffee"]);
  });

  it("sorts", () => {
    expect(ids(applyFilters(list, { status: "open", sort: "newest" }, NOW))).toEqual(["beans", "bread", "eggs"]);
    expect(ids(applyFilters(list, { status: "open", sort: "price_asc" }, NOW))).toEqual(["bread", "eggs", "beans"]);
    expect(ids(applyFilters(list, { status: "open", sort: "available" }, NOW))).toEqual(["beans", "bread", "eggs"]);
  });

  it("combines filters", () => {
    expect(ids(applyFilters(list, { search: "coffee", status: "open", maxPriceCents: 2000 }, NOW))).toEqual(["beans"]);
  });
});
