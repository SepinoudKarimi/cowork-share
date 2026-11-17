import { describe, expect, it } from "vitest";
import { ApiError } from "@/api/types";
import i18n from "@/i18n";
import { makeNotification } from "@/test/factories";
import { groupByDay, unreadCount } from "./notification-groups";
import { renderNotification, translateError } from "./notifications";

const t = i18n.t.bind(i18n);
const strip = (s: string) => s.replace(/[⁨⁩]/g, "");

describe("renderNotification", () => {
  const newRequest = makeNotification({
    type: "new_request",
    params: { actor: "Alex", item: "Bread", units: 50, mode: "percent", unit: "%", cost: 300, space: "Juniper" },
  });

  it("renders the bread example in English", () => {
    expect(renderNotification(newRequest, t, "en")).toEqual({
      title: "New request: Bread",
      body: "Alex wants to buy Bread and is looking for someone to share the remaining 50%. Join and pay only $3.00!",
      space: "Juniper",
    });
  });

  it("renders the same notification in German and Persian", () => {
    expect(renderNotification(newRequest, t, "de").body).toMatch(/restlichen 50\s%/);
    const fa = renderNotification(newRequest, t, "fa");
    expect(strip(fa.title)).toBe("درخواست تازه: Bread");
    expect(strip(fa.body)).toContain("Alex می‌خواهد Bread بخرد");
    expect(fa.body).toMatch(/۵۰/);
  });

  it("describes joins, including remaining quantity and share changes", () => {
    const joined = makeNotification({
      type: "joined",
      params: { actor: "Mia", item: "Eggs", units: 3, mode: "quantity", unit: "eggs", cost: 180, remaining: 3, changed: false },
    });
    expect(renderNotification(joined, t, "en")).toEqual({
      title: "Mia joined Eggs",
      body: "Mia claimed 3 eggs for $1.80. 3 eggs left.",
      space: null,
    });
    const full = makeNotification({ ...joined, params: { ...joined.params, remaining: 0, changed: true } });
    expect(renderNotification(full, t, "en")).toEqual({
      title: "Mia changed their share",
      body: "Mia claimed 3 eggs for $1.80. Nothing left to claim.",
      space: null,
    });
  });

  it("renders every lifecycle notification", () => {
    const cases = [
      makeNotification({ type: "left", params: { actor: "Sam", item: "Milk", units: 2, mode: "quantity", unit: "cartons" } }),
      makeNotification({ type: "fully_matched", params: { item: "Coffee" } }),
      makeNotification({ type: "purchasing", params: { actor: "Jonas", item: "Soap" } }),
      makeNotification({ type: "purchase_confirmed", params: { item: "Bread", total: 580, share: 290, buyer: "Alex" } }),
      makeNotification({ type: "cancelled", params: { actor: "Leo", item: "Paper" } }),
      makeNotification({ type: "expired", params: { item: "Avocados" } }),
      makeNotification({ type: "deadline_soon", params: { item: "Melon", units: 50, mode: "percent", unit: "%" } }),
      makeNotification({ type: "message", params: { actor: "Mia", item: "Coffee", text: "I'll buy it" } }),
    ];
    const bodies = cases.map((n) => renderNotification(n, t, "en").body);
    expect(bodies).toEqual([
      "2 cartons is available again.",
      "Coffee is 100% claimed. Decide who buys it in the chat.",
      "Jonas is buying Soap. Check the chat for pickup details.",
      "Bread was bought for $5.80. Your share: $2.90 — settle up with Alex.",
      "Leo cancelled Paper. No payment is needed.",
      "Avocados reached its deadline before it was fully matched.",
      "Melon still has 50% unclaimed. Share it with your desk neighbours!",
      "I'll buy it",
    ]);
    // Every type also has a Persian and German rendering (no missing keys leak through).
    for (const n of cases)
      for (const lng of ["fa", "de"]) {
        const r = renderNotification(n, t, lng);
        expect(r.title).not.toContain("notifications.types");
        expect(r.body).not.toContain("notifications.types");
      }
  });

  it("falls back to the stored English text when params are missing", () => {
    expect(renderNotification(makeNotification({ params: null }), t, "fa")).toEqual({
      title: "Fallback title",
      body: "Fallback body",
      space: null,
    });
  });
});

describe("translateError", () => {
  it("translates keyed API errors with formatted params", () => {
    const e = new ApiError("Only part…", "conflict", "onlyAvailable", { units: 25, mode: "percent", unit: "%" });
    expect(translateError(e, t, "en")).toBe("Only 25% is still available — someone may have just joined. Try a smaller share.");
    expect(translateError(e, t, "de")).toMatch(/^Nur noch 25\s%/);
  });

  it("uses the message for unkeyed errors and a generic text otherwise", () => {
    expect(translateError(new Error("Network down"), t, "en")).toBe("Network down");
    expect(translateError("weird", t, "en")).toBe("Something went wrong.");
    expect(translateError(new ApiError("Raw SQL text", "invalid"), t, "en")).toBe("Raw SQL text");
  });
});

describe("notification grouping", () => {
  const now = new Date("2026-06-03T15:00:00");
  it("groups into today, yesterday and earlier", () => {
    const list = [
      makeNotification({ id: "a", created_at: new Date("2026-06-03T09:00:00").toISOString() }),
      makeNotification({ id: "b", created_at: new Date("2026-06-02T22:00:00").toISOString(), read: true }),
      makeNotification({ id: "c", created_at: new Date("2026-05-20T10:00:00").toISOString() }),
    ];
    expect(groupByDay(list, now).map((g) => [g.group, g.items.map((n) => n.id)])).toEqual([
      ["today", ["a"]],
      ["yesterday", ["b"]],
      ["earlier", ["c"]],
    ]);
    expect(unreadCount(list)).toBe(2);
  });

  it("omits empty groups", () => {
    expect(groupByDay([], now)).toEqual([]);
  });
});
