import { describe, expect, it } from "vitest";
import { type CreateFormValues, toCreateInput, validateCreateForm } from "./validation";

const NOW = new Date("2026-06-01T10:00:00").getTime();
const base: CreateFormValues = {
  item_name: "Sourdough loaf",
  description: "",
  category: "food",
  price: "6",
  share_mode: "percent",
  total_units: 6,
  unit_label: "pieces",
  creator_units: 50,
  deadline: "2026-06-01T17:00",
  store: "",
  notes: "",
  image_url: null,
};

describe("validateCreateForm", () => {
  it("accepts a valid bread request", () => {
    expect(validateCreateForm(base, NOW)).toEqual({});
  });

  it("requires a name and caps its length", () => {
    expect(validateCreateForm({ ...base, item_name: "   " }, NOW).item_name?.key).toBe("validation.nameRequired");
    expect(validateCreateForm({ ...base, item_name: "x".repeat(81) }, NOW).item_name).toEqual({
      key: "validation.nameTooLong",
      params: { max: 80 },
    });
  });

  it.each([
    ["", "validation.priceRequired"],
    ["0", "validation.priceRequired"],
    ["0.00", "validation.priceRequired"],
    ["abc", "validation.priceInvalid"],
    ["-5", "validation.priceInvalid"],
    ["6.505", "validation.priceInvalid"],
  ])("rejects price %j", (price, key) => {
    expect(validateCreateForm({ ...base, price }, NOW).price?.key).toBe(key);
  });

  it.each(["6,50", "۶٫۵", "6.5", "12"])("accepts locale-typed price %j", (price) => {
    expect(validateCreateForm({ ...base, price }, NOW).price).toBeUndefined();
  });

  it("requires a future deadline", () => {
    expect(validateCreateForm({ ...base, deadline: "2026-06-01T09:00" }, NOW).deadline).toBeDefined();
    expect(validateCreateForm({ ...base, deadline: "" }, NOW).deadline).toBeDefined();
    expect(validateCreateForm({ ...base, deadline: "not-a-date" }, NOW).deadline).toBeDefined();
  });

  it("validates quantity mode totals (zero, one, fractional, too many)", () => {
    const q = { ...base, share_mode: "quantity" as const, creator_units: 1 };
    expect(validateCreateForm({ ...q, total_units: 0 }, NOW).units?.key).toBe("validation.unitsMin");
    expect(validateCreateForm({ ...q, total_units: 1 }, NOW).units?.key).toBe("validation.unitsMin");
    expect(validateCreateForm({ ...q, total_units: 2.5 }, NOW).units?.key).toBe("validation.unitsMin");
    expect(validateCreateForm({ ...q, total_units: 1001 }, NOW).units?.key).toBe("validation.unitsMax");
    expect(validateCreateForm({ ...q, total_units: 12 }, NOW)).toEqual({});
  });

  it("requires the creator to leave something for others", () => {
    expect(validateCreateForm({ ...base, creator_units: 100 }, NOW).creator_units).toBeDefined();
    expect(validateCreateForm({ ...base, creator_units: 0 }, NOW).creator_units).toBeDefined();
    expect(validateCreateForm({ ...base, share_mode: "quantity", total_units: 6, creator_units: 6 }, NOW).creator_units).toBeDefined();
  });
});

describe("toCreateInput", () => {
  it("normalizes the payload", () => {
    const input = toCreateInput({ ...base, item_name: "  Bread ", price: "6,50", store: "  ", notes: " Pickup at 5 " });
    expect(input).toMatchObject({
      item_name: "Bread",
      total_price_cents: 650,
      total_units: 100,
      creator_units: 50,
      store: null,
      notes: "Pickup at 5",
    });
    expect(new Date(input.deadline).toISOString()).toBe(input.deadline);
  });

  it("uses the typed total in quantity mode", () => {
    expect(toCreateInput({ ...base, share_mode: "quantity", total_units: 12 }).total_units).toBe(12);
  });
});
