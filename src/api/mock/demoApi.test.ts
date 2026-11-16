import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type RealtimeEvent } from "@/api/types";
import { SESSION_KEY, createDemoApi } from "./demoApi";
import { readDb, writeDb } from "./store";
import type { CreateRequestInput } from "@/types";

const as = (id: string | null) => (id ? sessionStorage.setItem(SESSION_KEY, id) : sessionStorage.removeItem(SESSION_KEY));

async function expectApiError(p: Promise<unknown>, key: string, code?: string) {
  const e = await p.then(
    () => null,
    (err: unknown) => err,
  );
  expect(e).toBeInstanceOf(ApiError);
  expect((e as ApiError).key).toBe(key);
  if (code) expect((e as ApiError).code).toBe(code);
  return e as ApiError;
}

const breadInput = (over: Partial<CreateRequestInput> = {}): CreateRequestInput => ({
  item_name: "Bread",
  description: "",
  category: "food",
  image_url: null,
  total_price_cents: 600,
  share_mode: "percent",
  total_units: 100,
  unit_label: "%",
  creator_units: 50,
  deadline: new Date(Date.now() + 3600e3 * 3).toISOString(),
  store: null,
  notes: null,
  ...over,
});

describe("demo backend", () => {
  let api: ReturnType<typeof createDemoApi>;
  beforeEach(async () => {
    api = createDemoApi();
    await api.listDemoMembers!(); // seeds the sample data
    as("u-jordan");
  });

  describe("sessions & authorization", () => {
    it("is signed out without a session and lists members to sign in as", async () => {
      as(null);
      expect(await api.getSession()).toBeNull();
      const members = await api.listDemoMembers!();
      expect(members.map((m) => m.id)).toContain("u-alex");
      await expectApiError(api.listRequests("s-juniper"), "unauthorized", "unauthorized");
    });

    it("signs in, out, and treats an unknown user as signed out", async () => {
      await api.switchUser!("u-alex");
      expect((await api.getSession())?.user.full_name).toBe("Alex Rivera");
      await api.signOut();
      expect(await api.getSession()).toBeNull();
      as("u-ghost");
      expect(await api.getSession()).toBeNull();
      expect(sessionStorage.getItem(SESSION_KEY)).toBeNull();
    });

    it("hides other coworking spaces entirely", async () => {
      const list = await api.listRequests("s-juniper");
      expect(list.some((r) => r.space_id !== "s-juniper")).toBe(false);
      await expectApiError(api.getRequest("r-north-coffee"), "notFound", "not_found");
      await expectApiError(api.joinRequest("r-north-coffee", 10), "notFound");
      await expectApiError(api.listRequests("s-north"), "notMember", "forbidden");
      await expectApiError(api.listMembers("s-north"), "notMember", "forbidden");
      await expectApiError(api.createRequest("s-north", breadInput()), "notMember", "forbidden");
      expect((await api.listMembers("s-juniper")).some((m) => m.id === "u-omar")).toBe(false);
    });

    it("only lets the creator (or a space admin) cancel", async () => {
      await expectApiError(api.cancelRequest("r-bread"), "onlyCreatorCancel", "forbidden");
      as("u-leo"); // admin
      expect((await api.cancelRequest("r-bread")).status).toBe("cancelled");
      await expectApiError(api.cancelRequest("r-bread"), "alreadyClosed", "conflict");
    });

    it("keeps chat private to participants", async () => {
      await expectApiError(api.sendMessage("r-bread", "hi"), "joinToChat", "forbidden");
      expect(await api.listMessages("r-bread")).toEqual([]);
      expect(await api.listMessages("r-coffee")).not.toHaveLength(0);
      await expectApiError(api.sendMessage("r-coffee", "   "), "messageEmpty");
      await expectApiError(api.sendMessage("r-coffee", "x".repeat(1001)), "messageTooLong");
    });
  });

  describe("creating requests", () => {
    it("creates a request, adds the creator's share and notifies the rest of the space", async () => {
      const events: RealtimeEvent[] = [];
      api.subscribe((e) => events.push(e));
      const r = await api.createRequest("s-juniper", breadInput());
      expect(r).toMatchObject({ status: "open", claimed_units: 50, remaining_units: 50, creator_id: "u-jordan" });
      const notes = (await readDb()).notifications.filter((n) => n.request_id === r.id);
      expect(notes).toHaveLength(8); // every Juniper member except the creator — not Omar from Northside
      expect(notes[0].params).toMatchObject({ actor: "Jordan", item: "Bread", units: 50, cost: 300 });
      expect(notes[0].body).toBe(
        "Jordan wants to buy Bread and is looking for someone to share the remaining 50%. Join and pay only $3.00!",
      );
      expect(events.at(-1)?.tables).toContain("notifications");
    });

    it("respects notification preferences", async () => {
      as("u-alex");
      await api.updatePrefs({ new_requests: false });
      as("u-jordan");
      const r = await api.createRequest("s-juniper", breadInput());
      expect((await readDb()).notifications.some((n) => n.request_id === r.id && n.user_id === "u-alex")).toBe(false);
    });

    it.each([
      [{ item_name: "  " }, "nameRequired"],
      [{ total_price_cents: 0 }, "priceRequired"],
      [{ total_price_cents: 12.5 }, "priceRequired"],
      [{ share_mode: "quantity" as const, total_units: 1, creator_units: 1 }, "unitsMin"],
      [{ share_mode: "quantity" as const, total_units: 0, creator_units: 0 }, "unitsMin"],
      [{ creator_units: 100 }, "creatorShare"],
      [{ creator_units: 0 }, "creatorShare"],
      [{ deadline: new Date(Date.now() - 1000).toISOString() }, "deadlineFuture"],
      [{ deadline: "garbage" }, "deadlineFuture"],
    ])("rejects invalid input %j", async (over, key) => {
      await expectApiError(api.createRequest("s-juniper", breadInput(over)), key);
    });

    it("stores quantity mode with a default unit label", async () => {
      const r = await api.createRequest(
        "s-juniper",
        breadInput({ share_mode: "quantity", total_units: 12, unit_label: " ", creator_units: 4 }),
      );
      expect(r).toMatchObject({ total_units: 12, unit_label: "units", remaining_units: 8 });
    });
  });

  describe("joining", () => {
    it("recalculates remaining share and becomes fully matched at 100%", async () => {
      const r1 = await api.joinRequest("r-bread", 25);
      expect(r1).toMatchObject({ claimed_units: 75, remaining_units: 25, status: "open" });
      as("u-sam");
      const r2 = await api.joinRequest("r-bread", 25);
      expect(r2).toMatchObject({ remaining_units: 0, status: "fully_matched" });
      const types = (await readDb()).notifications.filter((n) => n.request_id === "r-bread" && n.user_id === "u-alex").map((n) => n.type);
      expect(types).toEqual(expect.arrayContaining(["joined", "fully_matched"]));
    });

    it("prevents over-allocation and invalid quantities", async () => {
      await expectApiError(api.joinRequest("r-eggs", 4), "onlyAvailable", "conflict");
      await expectApiError(api.joinRequest("r-eggs", 0), "unitsInvalid");
      await expectApiError(api.joinRequest("r-eggs", -2), "unitsInvalid");
      await expectApiError(api.joinRequest("r-eggs", 1.5), "unitsInvalid");
      const e = await expectApiError(api.joinRequest("r-bread", 51), "onlyAvailable");
      expect(e.params).toEqual({ units: 50, mode: "percent", unit: "%" });
    });

    it("lets a member change their share within what's available", async () => {
      await api.joinRequest("r-bread", 10);
      const r = await api.joinRequest("r-bread", 40);
      expect(r.participants.find((p) => p.user_id === "u-jordan")?.units).toBe(40);
      expect((await readDb()).notifications.at(-1)?.params?.changed).toBe(true);
    });

    it("never lets the creator claim the whole item", async () => {
      as("u-alex");
      await expectApiError(api.joinRequest("r-bread", 100), "creatorAll");
    });

    it("rejects joining closed, matched or overdue requests", async () => {
      await expectApiError(api.joinRequest("r-coffee", 1), "notOpen", "conflict");
      await expectApiError(api.joinRequest("r-avocado", 1), "notOpen");
      await writeDb((raw) => {
        raw.requests.find((r) => r.id === "r-bread")!.deadline = new Date(Date.now() - 1000).toISOString();
      });
      await expectApiError(api.joinRequest("r-bread", 10), "deadlinePassed");
    });

    it("lets only one of two simultaneous joins claim the last share", async () => {
      as("u-jordan");
      const a = api.joinRequest("r-bread", 50);
      as("u-sam");
      const b = api.joinRequest("r-bread", 50);
      const results = await Promise.allSettled([a, b]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      // The loser is rejected either because nothing is left or because the request just became fully matched.
      expect(["nothingLeft", "notOpen"]).toContain((rejected.reason as ApiError).key);
      const bread = await api.getRequest("r-bread");
      expect(bread.claimed_units).toBe(100);
      expect(bread.status).toBe("fully_matched");
    });

    it("never over-allocates under many concurrent joiners", async () => {
      const users = ["u-jordan", "u-priya", "u-sam", "u-mia", "u-leo", "u-hana", "u-jonas"];
      const attempts = users.map((u) => {
        as(u);
        return api.joinRequest("r-sticky", 4);
      });
      const results = await Promise.allSettled(attempts);
      as("u-jordan");
      const r = await api.getRequest("r-sticky");
      expect(r.claimed_units).toBeLessThanOrEqual(24);
      expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(4); // 16 pads left / 4 each
      expect(r.status).toBe("fully_matched");
    });
  });

  describe("leaving", () => {
    it("frees the share and re-opens a fully matched request", async () => {
      as("u-leo");
      const r = await api.leaveRequest("r-coffee");
      expect(r).toMatchObject({ status: "open", remaining_units: 25 });
    });

    it("guards who can leave and when", async () => {
      await expectApiError(api.leaveRequest("r-bread"), "notParticipant");
      as("u-alex");
      await expectApiError(api.leaveRequest("r-bread"), "creatorCantLeave");
      as("u-priya");
      await expectApiError(api.leaveRequest("r-soap"), "cantLeaveNow", "conflict");
    });
  });

  describe("purchase lifecycle", () => {
    it("open → fully matched → purchasing → completed, with receipt-based shares", async () => {
      await api.joinRequest("r-bread", 50);
      await expectApiError(api.completePurchase("r-bread", 580, null), "notPurchasing");
      as("u-sam");
      await expectApiError(api.startPurchase("r-bread"), "onlyParticipantsBuy", "forbidden");
      as("u-alex");
      const purchasing = await api.startPurchase("r-bread");
      expect(purchasing).toMatchObject({ status: "purchasing", purchaser_id: "u-alex" });
      await expectApiError(api.startPurchase("r-bread"), "notMatched");
      await expectApiError(api.completePurchase("r-bread", 0, null), "amountRequired");
      as("u-sam");
      await expectApiError(api.completePurchase("r-bread", 580, null), "onlyBuyerConfirm", "forbidden");
      as("u-alex");
      const done = await api.completePurchase("r-bread", 580, " Got a discount ");
      expect(done.status).toBe("completed");
      expect(done.purchase).toMatchObject({ actual_total_cents: 580, note: "Got a discount", purchaser_id: "u-alex" });
      expect(done.participants.find((p) => p.user_id === "u-alex")?.has_paid).toBe(true);
      as("u-jordan");
      const notes = await api.listNotifications();
      expect(notes.find((n) => n.type === "purchase_confirmed" && n.request_id === "r-bread")?.params).toMatchObject({
        share: 290,
        total: 580,
        buyer: "Alex",
      });
    });

    it("tracks manual payment: the member or the buyer can tick it, nobody else", async () => {
      as("u-jonas");
      const r = await api.setPaid("r-soap", "u-priya", true);
      expect(r.participants.find((p) => p.user_id === "u-priya")?.has_paid).toBe(true);
      as("u-jordan");
      await api.setPaid("r-soap", "u-jordan", true);
      await expectApiError(api.setPaid("r-soap", "u-priya", false), "onlyBuyerPaid", "forbidden");
      as("u-jonas");
      await expectApiError(api.setPaid("r-soap", "u-ghost", true), "participantNotFound");
    });

    it("cancelling notifies participants", async () => {
      await api.joinRequest("r-bananas", 1).catch(() => undefined);
      await api.cancelRequest("r-bananas");
      as("u-mia");
      const notes = await api.listNotifications();
      expect(notes.some((n) => n.type === "cancelled" && n.request_id === "r-bananas")).toBe(true);
    });
  });

  describe("maintenance (pg_cron equivalent)", () => {
    it("expires overdue open requests and sends one deadline reminder", async () => {
      await writeDb((raw) => {
        raw.requests.find((r) => r.id === "r-bread")!.deadline = new Date(Date.now() - 60_000).toISOString();
        raw.requests.find((r) => r.id === "r-eggs")!.deadline = new Date(Date.now() + 30 * 60_000).toISOString();
      });

      await api.runMaintenance();
      await api.runMaintenance(); // idempotent
      expect((await api.getRequest("r-bread")).status).toBe("expired");
      const after = await readDb();
      const reminders = after.notifications.filter((n) => n.type === "deadline_soon" && n.request_id === "r-eggs");
      expect(reminders.map((n) => n.user_id).sort()).toEqual(["u-priya", "u-sam"]);
      expect(after.notifications.some((n) => n.type === "expired" && n.request_id === "r-bread")).toBe(true);
    });
  });

  describe("notifications & profile", () => {
    it("marks one or all notifications as read", async () => {
      const before = await api.listNotifications();
      expect(before.filter((n) => !n.read).length).toBeGreaterThan(1);
      await api.markNotificationRead(before[0]!.id);
      expect((await api.listNotifications())[0]!.read).toBe(true);
      await api.markAllNotificationsRead();
      expect((await api.listNotifications()).every((n) => n.read)).toBe(true);
    });

    it("saves the preferred language on the profile", async () => {
      const p = await api.updateProfile({ locale: "fa" });
      expect(p.locale).toBe("fa");
      expect((await api.getSession())?.user.locale).toBe("fa");
      await expectApiError(api.updateProfile({ full_name: " " }), "nameRequired");
    });

    it("resets demo data", async () => {
      await api.cancelRequest("r-bananas");
      await api.resetDemo!();
      as("u-jordan");
      expect((await api.getRequest("r-bananas")).status).toBe("open");
    });

    it("unsubscribes listeners", async () => {
      const handler = vi.fn();
      const off = api.subscribe(handler);
      off();
      await api.joinRequest("r-bread", 10);
      expect(handler).not.toHaveBeenCalled();
    });
  });
});
