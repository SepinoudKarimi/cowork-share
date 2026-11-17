import { describe, expect, it } from "vitest";
import type { NotificationPrefs, NotificationType } from "@/types";
import { DEFAULT_PREFS, decideDelivery, digestDue, isInQuietHours, priorityOf } from "./notification-policy";

const prefs = (over: Partial<NotificationPrefs> = {}): NotificationPrefs => ({ ...structuredClone(DEFAULT_PREFS), ...over });
const noon = new Date("2026-06-01T12:00:00");
const decide = (type: NotificationType, over: Partial<NotificationPrefs> = {}, extra: Partial<Parameters<typeof decideDelivery>[0]> = {}) =>
  decideDelivery({ type, prefs: prefs(over), spaceLevel: "all", now: noon, category: "food", ...extra });

describe("priorities", () => {
  it("classifies notification types", () => {
    expect(priorityOf("new_request")).toBe("discovery");
    expect(priorityOf("digest")).toBe("discovery");
    expect(priorityOf("joined")).toBe("critical");
    expect(priorityOf("purchase_confirmed")).toBe("critical");
    expect(priorityOf("deadline_soon")).toBe("critical");
    expect(priorityOf("join_request")).toBe("membership");
  });
});

describe("decideDelivery", () => {
  it("delivers by default", () => {
    expect(decide("new_request")).toEqual({ deliver: true, mode: "inbox", silent: false });
  });

  it("respects topic switches", () => {
    expect(decide("message", { messages: false })).toMatchObject({ deliver: false, reason: "topic_off" });
    expect(decide("joined", { joins: false })).toMatchObject({ deliver: false });
  });

  it("muted Spaces drop discovery and membership but keep critical purchase updates", () => {
    expect(decide("new_request", {}, { spaceLevel: "muted" })).toMatchObject({ deliver: false, reason: "space_muted" });
    expect(decide("member_joined", {}, { spaceLevel: "muted" })).toMatchObject({ deliver: false });
    expect(decide("purchase_confirmed", {}, { spaceLevel: "muted" })).toMatchObject({ deliver: true });
    expect(decide("fully_matched", {}, { spaceLevel: "muted" })).toMatchObject({ deliver: true });
  });

  it("'important only' (Space or global) drops discovery only", () => {
    expect(decide("new_request", {}, { spaceLevel: "important" })).toMatchObject({ deliver: false });
    expect(decide("member_joined", {}, { spaceLevel: "important" })).toMatchObject({ deliver: true });
    expect(decide("new_request", { important_only: true })).toMatchObject({ deliver: false, reason: "important_only" });
    expect(decide("purchasing", { important_only: true })).toMatchObject({ deliver: true });
  });

  it("filters new requests by followed categories", () => {
    expect(decide("new_request", { followed_categories: ["snacks"] })).toMatchObject({ deliver: false, reason: "category_not_followed" });
    expect(decide("new_request", { followed_categories: ["snacks", "food"] })).toMatchObject({ deliver: true });
    expect(decide("new_request", { followed_categories: ["snacks"] }, { category: null })).toMatchObject({ deliver: false });
  });

  it("batches new requests into the digest but never critical updates", () => {
    expect(decide("new_request", { frequency: "digest" })).toEqual({ deliver: true, mode: "digest" });
    expect(decide("joined", { frequency: "digest" })).toMatchObject({ deliver: true, mode: "inbox" });
  });

  it("delivers silently during quiet hours", () => {
    const quiet = { quiet_hours: { enabled: true, start: "22:00", end: "07:00" } };
    expect(decide("joined", quiet, { now: new Date("2026-06-01T23:30:00") })).toEqual({ deliver: true, mode: "inbox", silent: true });
    expect(decide("joined", quiet, { now: noon })).toEqual({ deliver: true, mode: "inbox", silent: false });
  });

  it("drops duplicates", () => {
    expect(decide("deadline_soon", {}, { duplicate: true })).toMatchObject({ deliver: false, reason: "duplicate" });
  });
});

describe("quiet hours", () => {
  const at = (t: string) => new Date(`2026-06-01T${t}:00`);
  it("handles windows that wrap midnight", () => {
    const q = { enabled: true, start: "22:00", end: "07:00" };
    expect(isInQuietHours(q, at("22:00"))).toBe(true);
    expect(isInQuietHours(q, at("03:15"))).toBe(true);
    expect(isInQuietHours(q, at("07:00"))).toBe(false);
    expect(isInQuietHours(q, at("12:00"))).toBe(false);
  });
  it("handles same-day windows and disabled/empty ones", () => {
    expect(isInQuietHours({ enabled: true, start: "13:00", end: "14:00" }, at("13:30"))).toBe(true);
    expect(isInQuietHours({ enabled: false, start: "13:00", end: "14:00" }, at("13:30"))).toBe(false);
    expect(isInQuietHours({ enabled: true, start: "13:00", end: "13:00" }, at("13:00"))).toBe(false);
  });
});

describe("digest timing", () => {
  it("is due once per day after the chosen hour", () => {
    const p = prefs({ frequency: "digest", digest_hour: 18 });
    expect(digestDue(p, null, new Date("2026-06-01T17:59:00"))).toBe(false);
    expect(digestDue(p, null, new Date("2026-06-01T18:00:00"))).toBe(true);
    expect(digestDue(p, new Date("2026-06-01T18:00:00").toISOString().slice(0, 10), new Date("2026-06-01T20:00:00"))).toBe(false);
    expect(digestDue(prefs(), null, new Date("2026-06-01T20:00:00"))).toBe(false);
  });
});
