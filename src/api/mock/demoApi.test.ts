import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type RealtimeEvent } from "@/api/types";
import { DEMO_INVITES } from "@/data/seed";
import { isWellFormedInviteCode } from "@/lib/invites";
import type { CreateRequestInput, CreateSpaceInput } from "@/types";
import { createDemoApi, SESSION_KEY } from "./demoApi";
import { readDb, writeDb } from "./store";

const as = (id: string | null) => (id ? sessionStorage.setItem(SESSION_KEY, id) : sessionStorage.removeItem(SESSION_KEY));

async function expectApiError(p: Promise<unknown>, key: string, code?: string) {
  const e = await p.then(
    () => null,
    (err: unknown) => err,
  );
  expect(e, `expected ${key}`).toBeInstanceOf(ApiError);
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

const spaceInput = (over: Partial<CreateSpaceInput> = {}): CreateSpaceInput => ({
  name: "Lena's Flat",
  description: "Shared groceries",
  type: "household",
  emoji: "🏠",
  color: "#f97316",
  cover_url: null,
  language: "de",
  currency: "EUR",
  location: null,
  visibility: "private",
  join_policy: "open",
  ...over,
});

const notificationsFor = async (userId: string) => (await readDb()).notifications.filter((n) => n.user_id === userId);

describe("demo backend", () => {
  let api: ReturnType<typeof createDemoApi>;
  beforeEach(async () => {
    api = createDemoApi();
    await api.listDemoMembers!(); // seeds the sample data
    as("u-jordan");
  });

  /* ───────────── Sessions ───────────── */

  describe("sessions", () => {
    it("is signed out without a session; signed-out calls are rejected", async () => {
      as(null);
      expect(await api.getSession()).toBeNull();
      await expectApiError(api.listMySpaces(), "unauthorized", "unauthorized");
      await expectApiError(api.previewInvite(DEMO_INVITES.berlin), "unauthorized");
    });

    it("signs in, out, and treats an unknown user as signed out", async () => {
      await api.switchUser!("u-alex");
      expect((await api.getSession())?.user.full_name).toBe("Alex Rivera");
      await api.signOut();
      expect(await api.getSession()).toBeNull();
      as("u-ghost");
      expect(await api.getSession()).toBeNull();
    });
  });

  /* ───────────── Spaces ───────────── */

  describe("spaces", () => {
    it("lists every Space I belong to with my role", async () => {
      const spaces = await api.listMySpaces();
      expect(spaces.map((s) => [s.name, s.role])).toEqual([
        ["Berlin Apartment", "owner"],
        ["Juniper Works", "member"],
        ["University Friends", "admin"],
      ]);
      expect(spaces.find((s) => s.id === "s-juniper")).toMatchObject({ member_count: 9, currency: "USD" });
    });

    it("a new user has no Spaces until they create or join one", async () => {
      as("u-lena");
      expect(await api.listMySpaces()).toEqual([]);
    });

    it("creates a Space: creator becomes owner and gets a secure invite", async () => {
      as("u-lena");
      const s = await api.createSpace(spaceInput());
      expect(s).toMatchObject({ name: "Lena's Flat", currency: "EUR", created_by: "u-lena" });
      const detail = await api.getSpace(s.id);
      expect(detail.role).toBe("owner");
      expect(detail.members.map((m) => m.user_id)).toEqual(["u-lena"]);
      expect(detail.invites).toHaveLength(1);
      expect(detail.invites[0]!.code).toMatch(/^LENA-/);
      expect(isWellFormedInviteCode(detail.invites[0]!.code)).toBe(true);
    });

    it.each([
      [{ name: "x" }, "spaceNameMin"],
      [{ name: "x".repeat(61) }, "spaceNameMax"],
      [{ currency: "euro" }, "currencyInvalid"],
      [{ description: "x".repeat(281) }, "descriptionMax"],
      [{ cover_url: "javascript:alert(1)" }, "imageInvalid"],
    ])("validates new Spaces server-side %j", async (over, key) => {
      await expectApiError(api.createSpace(spaceInput(over)), key, "invalid");
    });

    it("only owners/admins update settings", async () => {
      await expectApiError(api.updateSpace("s-juniper", { name: "Hacked" }), "forbidden", "forbidden");
      as("u-priya"); // admin
      expect((await api.updateSpace("s-juniper", { description: "New text" })).description).toBe("New text");
    });

    it("archives (read-only) and restores a Space; refuses while a purchase is in progress", async () => {
      as("u-leo");
      await expectApiError(api.setSpaceArchived("s-juniper", true), "hasActivePurchases", "conflict"); // r-soap is purchasing
      as("u-jordan");
      await api.setSpaceArchived("s-berlin", true);
      expect((await api.getRequest("r-apt-rice")).status).toBe("cancelled");
      await expectApiError(api.createRequest("s-berlin", breadInput()), "spaceArchived", "conflict");
      expect((await api.listAllRequests()).some((r) => r.space_id === "s-berlin")).toBe(false);
      await api.setSpaceArchived("s-berlin", false);
      expect((await api.createRequest("s-berlin", breadInput())).currency).toBe("EUR");
    });

    it("deletes a Space and all of its data (owner only)", async () => {
      as("u-alex");
      await expectApiError(api.deleteSpace("s-berlin"), "forbidden");
      as("u-jordan");
      await api.deleteSpace("s-berlin");
      expect((await api.listMySpaces()).some((s) => s.id === "s-berlin")).toBe(false);
      const db = await readDb();
      expect(db.requests.some((r) => r.space_id === "s-berlin")).toBe(false);
      expect(db.notifications.some((n) => n.space_id === "s-berlin")).toBe(false);
    });

    it("builds an activity feed", async () => {
      const feed = await api.listSpaceActivity("s-berlin");
      expect(feed.map((a) => a.kind)).toEqual(expect.arrayContaining(["request_created", "member_joined"]));
      expect(feed.every((a) => a.space_id === "s-berlin")).toBe(true);
    });
  });

  /* ───────────── Isolation ───────────── */

  describe("isolation between Spaces", () => {
    it("hides private Spaces and their requests from non-members (no existence leak)", async () => {
      await expectApiError(api.getSpace("s-north"), "spaceNotFound", "not_found");
      await expectApiError(api.getSpace("does-not-exist"), "spaceNotFound", "not_found");
      await expectApiError(api.listRequests("s-north"), "spaceNotFound", "not_found");
      await expectApiError(api.getRequest("r-north-coffee"), "notFound", "not_found");
      await expectApiError(api.joinRequest("r-north-coffee", 10), "notFound");
      await expectApiError(api.sendMessage("r-river-compost", "hi"), "notFound");
      await expectApiError(api.createRequest("s-north", breadInput()), "spaceNotFound");
      await expectApiError(api.listSpaceActivity("s-riverside"), "spaceNotFound");
    });

    it("lists requests only from my Spaces", async () => {
      const all = await api.listAllRequests();
      expect(new Set(all.map((r) => r.space_id))).toEqual(new Set(["s-juniper", "s-berlin", "s-uni"]));
      const berlin = await api.listRequests("s-berlin");
      expect(berlin.every((r) => r.space_id === "s-berlin" && r.currency === "EUR")).toBe(true);
    });

    it("notifies only the Space where the request was created, labelled with that Space", async () => {
      as("u-alex");
      const r = await api.createRequest("s-berlin", breadInput({ item_name: "Pizza dough" }));
      const db = await readDb();
      const recipients = db.notifications.filter((n) => n.request_id === r.id).map((n) => n.user_id);
      expect(recipients.sort()).toEqual(["u-jordan", "u-mia"]);
      const note = db.notifications.find((n) => n.request_id === r.id && n.user_id === "u-jordan")!;
      expect(note).toMatchObject({ space_id: "s-berlin", priority: "discovery" });
      expect(note.title).toBe("Berlin Apartment: New sharing request");
      expect(note.params).toMatchObject({ space: "Berlin Apartment", currency: "EUR", cost: 300 });
    });
  });

  /* ───────────── Invitations ───────────── */

  describe("invitations", () => {
    it("previews and joins with a code (open Space), counting uses and notifying the owner", async () => {
      as("u-lena");
      const preview = await api.previewInvite(` ${DEMO_INVITES.berlin.toLowerCase()} `);
      expect(preview).toMatchObject({ name: "Berlin Apartment", invite_status: "active", already_member: false, member_count: 3 });
      expect(preview).not.toHaveProperty("members");
      expect(await api.joinWithCode(DEMO_INVITES.berlin)).toEqual({ status: "joined", space_id: "s-berlin" });
      expect((await api.listMySpaces()).map((s) => s.id)).toEqual(["s-berlin"]);
      expect(await api.joinWithCode(`https://x.test/join/${DEMO_INVITES.berlin}`)).toEqual({ status: "member", space_id: "s-berlin" });
      const db = await readDb();
      expect(db.invites.find((i) => i.code === DEMO_INVITES.berlin)!.uses).toBe(3);
      expect(db.notifications.some((n) => n.user_id === "u-jordan" && n.type === "member_joined")).toBe(true);
    });

    it("rejects invalid, expired and revoked invites", async () => {
      as("u-lena");
      await expectApiError(api.previewInvite("NOPE-2345-6789"), "inviteInvalid", "not_found");
      expect((await api.previewInvite(DEMO_INVITES.berlinExpired)).invite_status).toBe("expired");
      await expectApiError(api.joinWithCode(DEMO_INVITES.berlinExpired), "inviteExpired", "conflict");
      await expectApiError(api.joinWithCode(DEMO_INVITES.berlinRevoked), "inviteRevoked", "conflict");
      expect(await api.listMySpaces()).toEqual([]);
    });

    it("limits invites by number of uses", async () => {
      const invite = await api.createInvite("s-berlin", { expiresInDays: 7, maxUses: 1 });
      as("u-lena");
      await api.joinWithCode(invite.code);
      as("u-omar");
      await expectApiError(api.joinWithCode(invite.code), "inviteExhausted");
    });

    it("rate-limits failed lookups to stop brute force", async () => {
      as("u-lena");
      for (let i = 0; i < 8; i++) await expectApiError(api.previewInvite(`GUESS-2345-${"ABCDEFGH"[i]}AAA`), "inviteInvalid");
      await expectApiError(api.previewInvite(DEMO_INVITES.berlin), "tooManyAttempts", "rate_limited");
      // Other users are unaffected.
      as("u-omar");
      expect((await api.previewInvite(DEMO_INVITES.berlin)).name).toBe("Berlin Apartment");
    });

    it("lets owners/admins create and revoke invites; members cannot", async () => {
      await expectApiError(api.createInvite("s-juniper", { expiresInDays: null, maxUses: null }), "forbidden");
      as("u-priya");
      const invite = await api.createInvite("s-juniper", { expiresInDays: 3, maxUses: 10 });
      expect(isWellFormedInviteCode(invite.code)).toBe(true);
      await api.revokeInvite(invite.id);
      as("u-lena");
      await expectApiError(api.joinWithCode(invite.code), "inviteRevoked");
      as("u-jordan");
      await expectApiError(api.revokeInvite("i-north"), "inviteInvalid", "not_found");
    });

    it("approval Spaces create a join request that an owner/admin decides", async () => {
      as("u-lena");
      expect(await api.joinWithCode(DEMO_INVITES.riverside)).toEqual({ status: "pending", space_id: "s-riverside" });
      expect((await api.previewInvite(DEMO_INVITES.riverside)).pending_request).toBe(true);
      await expectApiError(api.getSpace("s-riverside"), "spaceNotFound");

      as("u-jonas"); // plain member
      expect((await api.getSpace("s-riverside")).join_requests).toEqual([]);
      as("u-hana"); // owner
      const [jr] = (await api.getSpace("s-riverside")).join_requests;
      expect(jr?.profile.full_name).toBe("Lena Fischer");
      as("u-jonas");
      await expectApiError(api.decideJoinRequest(jr!.id, true), "forbidden");
      as("u-hana");
      await api.decideJoinRequest(jr!.id, true);

      as("u-lena");
      expect((await api.getSpace("s-riverside")).role).toBe("member");
      expect((await notificationsFor("u-lena")).map((n) => n.type)).toContain("join_approved");
    });
  });

  /* ───────────── Discovery ───────────── */

  describe("discovery", () => {
    it("lists discoverable Spaces I'm not in, never private ones", async () => {
      const found = await api.listDiscoverableSpaces();
      expect(found.map((s) => s.id).sort()).toEqual(["s-hikers", "s-riverside"]);
      expect(found[0]).not.toHaveProperty("invites");
    });

    it("joins open discoverable Spaces, requests approval for others, and refuses private ones", async () => {
      expect(await api.requestToJoin("s-hikers")).toEqual({ status: "joined", space_id: "s-hikers" });
      expect(await api.requestToJoin("s-riverside")).toEqual({ status: "pending", space_id: "s-riverside" });
      await expectApiError(api.requestToJoin("s-north"), "spaceNotFound", "not_found");
    });
  });

  /* ───────────── Roles & membership ───────────── */

  describe("roles and membership", () => {
    it("only the owner changes roles", async () => {
      as("u-priya");
      await expectApiError(api.setMemberRole("s-juniper", "u-jordan", "admin"), "cantChangeRole", "forbidden");
      as("u-leo");
      await api.setMemberRole("s-juniper", "u-jordan", "admin");
      as("u-jordan");
      expect((await api.getSpace("s-juniper")).role).toBe("admin");
      expect((await notificationsFor("u-jordan")).some((n) => n.type === "role_changed")).toBe(true);
    });

    it("removing a member releases their open claims and revokes access", async () => {
      as("u-priya"); // admin
      await expectApiError(api.removeMember("s-juniper", "u-leo"), "cantRemoveMember", "forbidden");
      await api.removeMember("s-juniper", "u-mia");
      as("u-jordan");
      const bananas = await api.getRequest("r-bananas");
      expect(bananas.participants.some((p) => p.user_id === "u-mia")).toBe(false);
      expect(bananas.remaining_units).toBe(4);
      // Mia keeps her completed purchases (as a former member) but can't see the Space anymore.
      const pastries = await api.getRequest("r-pastries");
      expect(pastries.participants.find((p) => p.user_id === "u-mia")).toMatchObject({ is_member: false });
      as("u-mia");
      await expectApiError(api.getSpace("s-juniper"), "spaceNotFound");
      expect((await notificationsFor("u-mia")).some((n) => n.type === "member_removed")).toBe(true);
    });

    it("leaving cancels my open requests; owners must transfer first", async () => {
      await expectApiError(api.leaveSpace("s-berlin"), "ownerCantLeave", "conflict");
      await api.leaveSpace("s-juniper");
      as("u-mia");
      expect((await api.getRequest("r-bananas")).status).toBe("cancelled");
    });

    it("transfers ownership", async () => {
      await api.transferOwnership("s-berlin", "u-alex");
      expect((await api.getSpace("s-berlin")).role).toBe("admin");
      as("u-alex");
      expect((await api.getSpace("s-berlin")).role).toBe("owner");
      as("u-jordan");
      await api.leaveSpace("s-berlin");
      expect((await api.listMySpaces()).some((s) => s.id === "s-berlin")).toBe(false);
    });
  });

  /* ───────────── Requests ───────────── */

  describe("requests", () => {
    it("creates a request with the Space's currency and validates input", async () => {
      const r = await api.createRequest("s-berlin", breadInput());
      expect(r).toMatchObject({
        status: "open",
        claimed_units: 50,
        remaining_units: 50,
        currency: "EUR",
        space: { name: "Berlin Apartment" },
      });
      await expectApiError(api.createRequest("s-berlin", breadInput({ item_name: " " })), "nameRequired");
      await expectApiError(api.createRequest("s-berlin", breadInput({ total_price_cents: 0 })), "priceRequired");
      await expectApiError(api.createRequest("s-berlin", breadInput({ total_price_cents: 12.5 })), "priceInvalid");
      await expectApiError(api.createRequest("s-berlin", breadInput({ creator_units: 100 })), "creatorShare");
      await expectApiError(
        api.createRequest("s-berlin", breadInput({ deadline: new Date(Date.now() - 1000).toISOString() })),
        "deadlineFuture",
      );
      await expectApiError(
        api.createRequest("s-berlin", breadInput({ share_mode: "equal", total_units: 51, creator_units: 1 })),
        "unitsMax",
      );
    });

    it("supports weight, volume and equal splits", async () => {
      const rice = await api.joinRequest("r-apt-rice", 1500);
      expect(rice.remaining_units).toBe(1500);
      expect(rice.participants.find((p) => p.user_id === "u-jordan")!.units).toBe(1500);
      const snacks = await api.joinRequest("r-uni-snacks", 1);
      expect(snacks.remaining_units).toBe(1);
      as("u-mia");
      await expectApiError(api.joinRequest("r-apt-detergent", 1001), "onlyAvailable");
      const r = await api.createRequest(
        "s-berlin",
        breadInput({ share_mode: "weight", total_units: 1000, creator_units: 300, unit_label: "" }),
      );
      expect(r).toMatchObject({ unit_label: "g", remaining_units: 700 });
    });

    it("recalculates remaining share and becomes fully matched at 100%", async () => {
      expect(await api.joinRequest("r-bread", 25)).toMatchObject({ claimed_units: 75, remaining_units: 25, status: "open" });
      as("u-sam");
      expect(await api.joinRequest("r-bread", 25)).toMatchObject({ remaining_units: 0, status: "fully_matched" });
      const types = (await notificationsFor("u-alex")).filter((n) => n.request_id === "r-bread").map((n) => n.type);
      expect(types).toEqual(expect.arrayContaining(["joined", "fully_matched"]));
    });

    it("prevents over-allocation and invalid quantities", async () => {
      await expectApiError(api.joinRequest("r-eggs", 4), "onlyAvailable", "conflict");
      for (const bad of [0, -2, 1.5]) await expectApiError(api.joinRequest("r-eggs", bad), "unitsInvalid");
      const e = await expectApiError(api.joinRequest("r-bread", 51), "onlyAvailable");
      expect(e.params).toEqual({ units: 50, mode: "percent", unit: "%" });
      as("u-alex");
      await expectApiError(api.joinRequest("r-bread", 100), "creatorAll");
    });

    it("rejects joining closed, matched or overdue requests", async () => {
      await expectApiError(api.joinRequest("r-coffee", 1), "notOpen", "conflict");
      await expectApiError(api.joinRequest("r-avocado", 1), "notOpen");
      await writeDb((db) => {
        db.requests.find((r) => r.id === "r-bread")!.deadline = new Date(Date.now() - 1000).toISOString();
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
      expect(["nothingLeft", "notOpen"]).toContain((rejected.reason as ApiError).key);
      as("u-jordan");
      expect(await api.getRequest("r-bread")).toMatchObject({ claimed_units: 100, status: "fully_matched" });
    });

    it("never over-allocates under many concurrent joiners", async () => {
      const users = ["u-jordan", "u-priya", "u-sam", "u-mia", "u-hana", "u-jonas", "u-zoe"];
      const attempts = users.map((u) => {
        as(u);
        return api.joinRequest("r-sticky", 4);
      });
      const results = await Promise.allSettled(attempts);
      as("u-jordan");
      const r = await api.getRequest("r-sticky");
      expect(r.claimed_units).toBeLessThanOrEqual(24);
      expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(4);
      expect(r.status).toBe("fully_matched");
    });

    it("runs the purchase lifecycle with receipt-based shares", async () => {
      await api.joinRequest("r-bread", 50);
      as("u-sam");
      await expectApiError(api.startPurchase("r-bread"), "onlyParticipantsBuy", "forbidden");
      as("u-alex");
      expect(await api.startPurchase("r-bread")).toMatchObject({ status: "purchasing", purchaser_id: "u-alex" });
      await expectApiError(api.completePurchase("r-bread", 0, null), "amountRequired");
      as("u-sam");
      await expectApiError(api.completePurchase("r-bread", 580, null), "onlyBuyerConfirm");
      as("u-alex");
      const done = await api.completePurchase("r-bread", 580, " Got a discount ");
      expect(done).toMatchObject({ status: "completed", purchase: { actual_total_cents: 580, note: "Got a discount" } });
      const confirmed = (await notificationsFor("u-jordan")).find((n) => n.type === "purchase_confirmed" && n.request_id === "r-bread");
      expect(confirmed?.params).toMatchObject({ share: 290, total: 580, buyer: "Alex", currency: "USD" });
    });

    it("lets the creator or a Space admin cancel, nobody else", async () => {
      as("u-sam");
      await expectApiError(api.cancelRequest("r-bread"), "onlyCreatorCancel", "forbidden");
      as("u-priya"); // admin moderates
      expect((await api.cancelRequest("r-bread")).status).toBe("cancelled");
      await expectApiError(api.cancelRequest("r-bread"), "alreadyClosed", "conflict");
    });

    it("keeps chat private to participants", async () => {
      await expectApiError(api.sendMessage("r-bread", "hi"), "joinToChat", "forbidden");
      expect(await api.listMessages("r-bread")).toEqual([]);
      expect(await api.listMessages("r-coffee")).not.toHaveLength(0);
      await expectApiError(api.sendMessage("r-coffee", "   "), "messageEmpty");
    });

    it("tracks manual payment", async () => {
      as("u-jonas");
      const r = await api.setPaid("r-soap", "u-priya", true);
      expect(r.participants.find((p) => p.user_id === "u-priya")?.has_paid).toBe(true);
      as("u-jordan");
      await expectApiError(api.setPaid("r-soap", "u-priya", false), "onlyBuyerPaid", "forbidden");
    });
  });

  /* ───────────── Notification preferences ───────────── */

  describe("notification preferences", () => {
    it("muted Spaces get no discovery notifications but still critical ones", async () => {
      await api.setSpaceLevel("s-berlin", "muted");
      expect(await api.listSpaceLevels()).toEqual({ "s-berlin": "muted" });
      as("u-alex");
      const r = await api.createRequest("s-berlin", breadInput({ item_name: "Muted bread" }));
      expect((await notificationsFor("u-jordan")).some((n) => n.request_id === r.id)).toBe(false);
      as("u-jordan");
      await api.joinRequest(r.id, 50);
      as("u-alex");
      await api.startPurchase(r.id);
      expect((await notificationsFor("u-jordan")).some((n) => n.request_id === r.id && n.type === "purchasing")).toBe(true);
    });

    it("followed categories filter new requests", async () => {
      await api.updatePrefs({ followed_categories: ["snacks"] });
      as("u-alex");
      const bread = await api.createRequest("s-berlin", breadInput());
      const snack = await api.createRequest("s-berlin", breadInput({ item_name: "Chips", category: "snacks" }));
      const mine = await notificationsFor("u-jordan");
      expect(mine.some((n) => n.request_id === bread.id)).toBe(false);
      expect(mine.some((n) => n.request_id === snack.id)).toBe(true);
    });

    it("digest mode batches new requests into one daily summary per Space", async () => {
      await api.updatePrefs({ frequency: "digest", digest_hour: 0 });
      as("u-alex");
      await api.createRequest("s-berlin", breadInput());
      await api.createRequest("s-berlin", breadInput({ item_name: "Milk" }));
      expect((await notificationsFor("u-jordan")).filter((n) => n.type === "new_request" && n.space_id === "s-berlin")).toHaveLength(1); // seed only
      await api.runMaintenance();
      await api.runMaintenance(); // once per day
      const digests = (await notificationsFor("u-jordan")).filter((n) => n.type === "digest");
      expect(digests).toHaveLength(1);
      expect(digests[0]!.params).toMatchObject({ count: 2, space: "Berlin Apartment" });
    });

    it("quiet hours deliver silently", async () => {
      await api.updatePrefs({ quiet_hours: { enabled: true, start: "00:00", end: "23:59" } });
      as("u-alex");
      const r = await api.createRequest("s-berlin", breadInput());
      expect((await notificationsFor("u-jordan")).find((n) => n.request_id === r.id)?.silent).toBe(true);
    });

    it("validates preferences server-side", async () => {
      await expectApiError(api.updatePrefs({ digest_hour: 25 }), "validation");
      await expectApiError(api.setSpaceLevel("s-north", "muted"), "spaceNotFound");
    });

    it("marks notifications read globally or per Space", async () => {
      await api.markAllNotificationsRead("s-berlin");
      const after = await api.listNotifications();
      expect(after.filter((n) => n.space_id === "s-berlin").every((n) => n.read)).toBe(true);
      expect(after.some((n) => n.space_id === "s-juniper" && !n.read)).toBe(true);
      await api.markAllNotificationsRead();
      expect((await api.listNotifications()).every((n) => n.read)).toBe(true);
    });
  });

  /* ───────────── Maintenance, favorites, misc ───────────── */

  describe("maintenance", () => {
    it("expires overdue open requests and sends one deadline reminder", async () => {
      await writeDb((db) => {
        db.requests.find((r) => r.id === "r-bread")!.deadline = new Date(Date.now() - 60_000).toISOString();
        db.requests.find((r) => r.id === "r-eggs")!.deadline = new Date(Date.now() + 30 * 60_000).toISOString();
      });
      await api.runMaintenance();
      await api.runMaintenance(); // idempotent
      expect((await api.getRequest("r-bread")).status).toBe("expired");
      const db = await readDb();
      const reminders = db.notifications.filter((n) => n.type === "deadline_soon" && n.request_id === "r-eggs");
      expect(reminders.map((n) => n.user_id).sort()).toEqual(["u-priya", "u-sam"]);
    });
  });

  describe("favorites", () => {
    it("saves, de-duplicates and deletes favourite items", async () => {
      const before = await api.listFavorites();
      const fav = await api.saveFavorite({
        item_name: "Coffee beans, 1kg",
        category: "beverages",
        share_mode: "weight",
        total_units: 1000,
        unit_label: "g",
        total_price_cents: 2600,
        store: null,
      });
      const after = await api.listFavorites();
      expect(after).toHaveLength(before.length); // replaced the existing one
      expect(after[0]).toMatchObject({ id: fav.id, total_price_cents: 2600 });
      await api.deleteFavorite(fav.id);
      expect(await api.listFavorites()).toHaveLength(before.length - 1);
    });
  });

  describe("profile & realtime", () => {
    it("saves the preferred language on the profile", async () => {
      expect((await api.updateProfile({ locale: "fa" })).locale).toBe("fa");
      expect((await api.getSession())?.user.locale).toBe("fa");
      await expectApiError(api.updateProfile({ full_name: " " }), "nameRequired");
    });

    it("broadcasts committed changes and supports unsubscribing", async () => {
      const events: RealtimeEvent[] = [];
      const off = api.subscribe((e) => events.push(e));
      await api.joinRequest("r-bread", 10);
      expect(events.at(-1)?.tables).toEqual(expect.arrayContaining(["requests", "participants", "notifications"]));
      off();
      const handler = vi.fn();
      api.subscribe(handler)();
      await api.joinRequest("r-bread", 20);
      expect(handler).not.toHaveBeenCalled();
    });

    it("resets demo data", async () => {
      await api.cancelRequest("r-bananas");
      await api.resetDemo!();
      as("u-jordan");
      expect((await api.getRequest("r-bananas")).status).toBe("open");
    });
  });
});
