/**
 * Local demo backend. It behaves like the Supabase backend so the app is fully usable offline:
 *  - All data lives in IndexedDB and is shared by every tab of this browser.
 *  - Each tab has its own signed-in member (sessionStorage), so two tabs = two members.
 *  - Every mutation is one IndexedDB read-write transaction (read → authorize → validate → write),
 *    serialized across tabs — the same guarantee as the row locks in the SQL functions
 *    (two members can never claim the same remaining share; see ./store.ts).
 *  - Authorization mirrors the Postgres RLS policies + SECURITY DEFINER functions: Space membership
 *    and role (src/lib/permissions.ts) are checked on every call. Non-members get "not found",
 *    so the existence of a private Space never leaks.
 *  - Notifications are fanned out "server-side" through src/lib/notification-policy.ts
 *    (topics, per-Space levels, followed categories, quiet hours, digests, de-duplication).
 *    They carry structured `params` so each client renders them in its own language.
 *  - Changes are broadcast to other tabs via BroadcastChannel (stand-in for Supabase Realtime).
 */
import { ApiError, type ApiErrorCode, type DataApi, type JoinResult, type RealtimeEvent, type Session, type Table } from "@/api/types";
import type { DemoDb } from "@/data/seed";
import { generateInviteCode, inviteStatus, isRateLimited, parseInviteInput } from "@/lib/invites";
import { DEFAULT_PREFS, decideDelivery, digestDue, priorityOf } from "@/lib/notification-policy";
import { can, canChangeRole, canRemoveMember, type Permission } from "@/lib/permissions";
import { createInviteSchema, createRequestSchema, createSpaceSchema, notificationPrefsSchema, updateSpaceSchema } from "@/lib/schemas";
import { claimedUnits, isActive, shareCost, splitCosts } from "@/lib/share-math";
import { firstName, uid } from "@/lib/utils";
import type {
  AppNotification,
  Category,
  MemberView,
  NotificationParams,
  NotificationType,
  RequestView,
  SharingRequest,
  Space,
  SpaceActivity,
  SpaceDetail,
  SpacePreview,
  SpaceRole,
  SpaceSummary,
} from "@/types";
import { clearStore, transact } from "./store";

export const SESSION_KEY = "sharebite:session-user";
const CHANNEL = "sharebite:realtime";

/** Simulated network latency so loading states are visible. Disabled under unit tests. */
const LATENCY = import.meta.env.MODE === "test" ? 0 : 120;
const latency = () => (LATENCY ? new Promise((r) => setTimeout(r, LATENCY + Math.random() * 180)) : Promise.resolve());

/** English fallbacks for error keys (the UI translates by key). */
const ERROR_TEXT: Record<string, string> = {
  unauthorized: "Please sign in.",
  notMember: "You're not a member of this Space.",
  spaceNotFound: "Space not found.",
  notFound: "Request not found.",
  forbidden: "You don't have permission to do that.",
  spaceArchived: "This Space is archived and read-only.",
  validation: "Some fields are invalid.",
  nameRequired: "Give the item a name.",
  priceRequired: "Price must be greater than zero.",
  unitsMin: "The item must be splittable into at least 2 parts.",
  creatorShare: "Keep some of the item available for others.",
  deadlineFuture: "The deadline must be in the future.",
  notOpen: "This request is no longer accepting members.",
  deadlinePassed: "The deadline has passed.",
  unitsInvalid: "Choose at least 1 unit.",
  creatorAll: "Leave some for others — or just buy it yourself!",
  onlyAvailable: "Only part of the item is still available — someone may have just joined. Try a smaller share.",
  nothingLeft: "Someone just claimed the rest of this item.",
  notParticipant: "You're not part of this request.",
  creatorCantLeave: "Creators can cancel the request instead.",
  cantLeaveNow: "You can't leave once the purchase has started.",
  onlyParticipantsBuy: "Only participants can buy this item.",
  notMatched: "The item needs to be fully matched first.",
  notPurchasing: "This request isn't being purchased.",
  onlyBuyerConfirm: "Only the buyer or creator can confirm the purchase.",
  amountRequired: "Enter the amount you paid.",
  onlyCreatorCancel: "Only the creator or a Space admin can cancel this request.",
  alreadyClosed: "This request is already closed.",
  onlyBuyerPaid: "Only the buyer or that member can update payment.",
  participantNotFound: "Participant not found.",
  joinToChat: "Join the request to chat with its members.",
  messageEmpty: "Message is empty.",
  messageTooLong: "Message is too long.",
  inviteInvalid: "That invite code doesn't exist.",
  inviteExpired: "This invite has expired.",
  inviteRevoked: "This invite was revoked.",
  inviteExhausted: "This invite has been used up.",
  tooManyAttempts: "Too many attempts. Please wait a few minutes and try again.",
  notDiscoverable: "This Space can only be joined with an invite.",
  ownerCantLeave: "Transfer ownership before leaving your Space.",
  cantRemoveMember: "You can't remove this member.",
  cantChangeRole: "You can't change this member's role.",
  notAMember: "That person isn't a member of this Space.",
  joinRequestNotFound: "Join request not found.",
  hasActivePurchases: "Finish or cancel the purchases in progress first.",
};

function fail(key: string, code: ApiErrorCode = "invalid", params?: Record<string, string | number>): never {
  throw new ApiError(ERROR_TEXT[key] ?? key, code, key, params);
}

interface Parser<T> {
  safeParse: (v: unknown) => { success: true; data: T } | { success: false; error: { issues: { message: string; path: PropertyKey[] }[] } };
}

/** Validate with a shared Zod schema; the first issue's i18n key becomes the error key. */
function parse<T>(schema: Parser<T>, value: unknown): T {
  const res = schema.safeParse(value);
  if (res.success) return res.data;
  const issue = res.error.issues[0]!;
  const key = issue.message.startsWith("validation.") ? issue.message.slice("validation.".length) : "validation";
  return fail(key, "invalid", { field: String(issue.path[0] ?? "") });
}

const unitParams = (r: SharingRequest, units: number) => ({ units, mode: r.share_mode, unit: r.unit_label });
const fmtUnitsEn = (r: SharingRequest, units: number) => {
  switch (r.share_mode) {
    case "percent":
      return `${units}%`;
    case "weight":
      return units >= 1000 ? `${units / 1000} kg` : `${units} g`;
    case "volume":
      return units >= 1000 ? `${units / 1000} L` : `${units} ml`;
    case "equal":
      return `${units} portion${units === 1 ? "" : "s"}`;
    default:
      return `${units} ${r.unit_label}`;
  }
};
const money = (cents: number, currency: string) => new Intl.NumberFormat("en-US", { style: "currency", currency }).format(cents / 100);
const ROLE_ORDER: Record<SpaceRole, number> = { owner: 0, admin: 1, member: 2 };

export function createDemoApi(): DataApi {
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;
  const listeners = new Set<(e: RealtimeEvent) => void>();
  const emit = (e: RealtimeEvent) => {
    for (const l of listeners) l(e);
    channel?.postMessage(e);
  };
  channel?.addEventListener("message", (msg) => {
    for (const l of listeners) l(msg.data as RealtimeEvent);
  });

  const currentUserId = () => sessionStorage.getItem(SESSION_KEY);
  /** The caller is captured when the call is made (like a JWT on the request), not when it is processed. */
  let activeCaller: string | null = null;

  /* ───────────── Authorization helpers (≙ auth.uid() + RLS) ───────────── */

  function me(db: DemoDb) {
    const userId = activeCaller ?? currentUserId();
    const user = db.profiles.find((p) => p.id === userId);
    if (!user) fail("unauthorized", "unauthorized");
    return user;
  }

  const roleIn = (db: DemoDb, userId: string, spaceId: string): SpaceRole | null =>
    db.memberships.find((m) => m.user_id === userId && m.space_id === spaceId)?.role ?? null;

  const spaceById = (db: DemoDb, spaceId: string) => db.spaces.find((s) => s.id === spaceId);

  /** Require membership (and optionally a permission). Non-members get "not found" — no existence leak. */
  function requireSpace(db: DemoDb, userId: string, spaceId: string, permission: Permission = "space.view", { write = false } = {}) {
    const space = spaceById(db, spaceId);
    const role = roleIn(db, userId, spaceId);
    if (!space || !role) fail("spaceNotFound", "not_found");
    if (!can(role, permission)) fail("forbidden", "forbidden");
    if (write && space.archived_at) fail("spaceArchived", "conflict");
    return { space, role };
  }

  function requireRequest(db: DemoDb, userId: string, id: string, permission: Permission = "space.view", opts: { write?: boolean } = {}) {
    const r = db.requests.find((x) => x.id === id);
    if (!r || !roleIn(db, userId, r.space_id)) fail("notFound", "not_found");
    const { role, space } = requireSpace(db, userId, r.space_id, permission, opts);
    return { r, role, space };
  }

  /* ───────────── Views ───────────── */

  function view(db: DemoDb, r: SharingRequest): RequestView {
    const profile = (id: string) => db.profiles.find((p) => p.id === id)!;
    const s = spaceById(db, r.space_id)!;
    const parts = db.participants
      .filter((p) => p.request_id === r.id)
      .sort((a, b) => Number(b.is_creator) - Number(a.is_creator) || a.joined_at.localeCompare(b.joined_at))
      .map((p) => ({ ...p, profile: profile(p.user_id), is_member: !!roleIn(db, p.user_id, r.space_id) }));
    const claimed = claimedUnits(parts);
    return {
      ...r,
      space: { id: s.id, name: s.name, emoji: s.emoji, color: s.color },
      creator: profile(r.creator_id),
      participants: parts,
      claimed_units: claimed,
      remaining_units: Math.max(0, r.total_units - claimed),
      purchase: db.purchases.find((p) => p.request_id === r.id) ?? null,
    };
  }

  function summary(db: DemoDb, s: Space, userId: string): SpaceSummary {
    const reqs = db.requests.filter((r) => r.space_id === s.id);
    return {
      ...s,
      role: roleIn(db, userId, s.id)!,
      member_count: db.memberships.filter((m) => m.space_id === s.id).length,
      open_requests: reqs.filter((r) => r.status === "open").length,
      my_active_requests: reqs.filter((r) => isActive(r) && db.participants.some((p) => p.request_id === r.id && p.user_id === userId))
        .length,
      pending_join_requests: can(roleIn(db, userId, s.id), "members.approve")
        ? db.join_requests.filter((j) => j.space_id === s.id && j.status === "pending").length
        : 0,
    };
  }

  function preview(db: DemoDb, s: Space, userId: string, extra: Partial<SpacePreview> = {}): SpacePreview {
    return {
      id: s.id,
      name: s.name,
      description: s.description,
      type: s.type,
      emoji: s.emoji,
      color: s.color,
      location: s.location,
      member_count: db.memberships.filter((m) => m.space_id === s.id).length,
      join_policy: s.join_policy,
      already_member: !!roleIn(db, userId, s.id),
      pending_request: db.join_requests.some((j) => j.space_id === s.id && j.user_id === userId && j.status === "pending"),
      ...extra,
    };
  }

  /* ───────────── Notifications ───────────── */

  const spaceLevel = (db: DemoDb, userId: string, spaceId: string | null) =>
    (spaceId && db.space_prefs.find((p) => p.user_id === userId && p.space_id === spaceId)?.level) || "all";

  interface Outgoing {
    type: NotificationType;
    space_id: string;
    request_id: string | null;
    actor_id: string | null;
    title: string;
    body: string;
    params: NotificationParams;
    category?: Category;
    /** De-duplication key; combined with the recipient. */
    dedupe?: string;
  }

  function notify(db: DemoDb, out: AppNotification[], recipients: string[], n: Outgoing) {
    const s = spaceById(db, n.space_id);
    const params = { ...n.params, space: s?.name ?? null };
    for (const user_id of new Set(recipients)) {
      if (user_id === n.actor_id) continue;
      const dedupe_key = n.dedupe ? `${n.dedupe}:${user_id}` : null;
      const decision = decideDelivery({
        type: n.type,
        category: n.category,
        prefs: db.prefs[user_id] ?? DEFAULT_PREFS,
        spaceLevel: spaceLevel(db, user_id, n.space_id),
        now: new Date(),
        duplicate: !!dedupe_key && db.notifications.some((x) => x.dedupe_key === dedupe_key),
      });
      if (!decision.deliver) continue;
      if (decision.mode === "digest") {
        if (n.request_id)
          db.digest_queue.push({ user_id, space_id: n.space_id, request_id: n.request_id, created_at: new Date().toISOString() });
        continue;
      }
      const row = {
        id: uid(),
        user_id,
        space_id: n.space_id,
        request_id: n.request_id,
        actor_id: n.actor_id,
        type: n.type,
        priority: priorityOf(n.type),
        title: s ? `${s.name}: ${n.title}` : n.title,
        body: n.body,
        params,
        silent: decision.silent,
        read: false,
        created_at: new Date().toISOString(),
        dedupe_key,
      };
      db.notifications.push(row);
      out.push(row);
    }
  }

  const participantIds = (db: DemoDb, requestId: string) => db.participants.filter((p) => p.request_id === requestId).map((p) => p.user_id);
  const memberIds = (db: DemoDb, spaceId: string) => db.memberships.filter((m) => m.space_id === spaceId).map((m) => m.user_id);
  const managerIds = (db: DemoDb, spaceId: string) =>
    db.memberships.filter((m) => m.space_id === spaceId && can(m.role, "members.approve")).map((m) => m.user_id);

  /* ───────────── Transactions ───────────── */

  async function tx<T>(tables: Table[], fn: (db: DemoDb, out: AppNotification[]) => T): Promise<T> {
    const caller = currentUserId();
    await latency();
    const out: AppNotification[] = [];
    const result = await transact((db) => {
      activeCaller = caller;
      try {
        return fn(db, out); // throws → transaction aborted, nothing is saved (rollback)
      } finally {
        activeCaller = null;
      }
    });
    // Broadcast only after the transaction committed.
    if (tables.length || out.length) emit({ tables: out.length ? [...tables, "notifications"] : tables, notifications: out });
    return result;
  }

  async function read<T>(fn: (db: DemoDb) => T): Promise<T> {
    const caller = currentUserId();
    await latency();
    return transact(
      (db) => {
        activeCaller = caller;
        try {
          return fn(db);
        } finally {
          activeCaller = null;
        }
      },
      { write: false },
    );
  }

  const touch = (r: SharingRequest) => {
    r.updated_at = new Date().toISOString();
  };

  /**
   * A member left or was removed. Their claims on not-yet-purchased items are released so others
   * can take them; their own open requests are cancelled. Purchases already in progress or completed
   * keep the former member (they still owe or are owed money) — shown as "former member".
   */
  function releaseMember(db: DemoDb, out: AppNotification[], userId: string, spaceId: string, actorId: string) {
    const name = firstName(db.profiles.find((p) => p.id === userId)!.full_name);
    for (const r of db.requests.filter((x) => x.space_id === spaceId && (x.status === "open" || x.status === "fully_matched"))) {
      const p = db.participants.find((x) => x.request_id === r.id && x.user_id === userId);
      if (!p) continue;
      if (p.is_creator) {
        r.status = "cancelled";
        touch(r);
        notify(db, out, participantIds(db, r.id), {
          type: "cancelled",
          space_id: spaceId,
          request_id: r.id,
          actor_id: actorId,
          title: "Request cancelled",
          body: `${r.item_name} was cancelled because ${name} left the Space.`,
          params: { actor: name, item: r.item_name },
        });
      } else {
        db.participants = db.participants.filter((x) => x !== p);
        if (r.status === "fully_matched") r.status = "open";
        touch(r);
        notify(db, out, participantIds(db, r.id), {
          type: "left",
          space_id: spaceId,
          request_id: r.id,
          actor_id: userId,
          title: `${name} left ${r.item_name}`,
          body: `${fmtUnitsEn(r, p.units)} is available again.`,
          params: { actor: name, item: r.item_name, ...unitParams(r, p.units) },
        });
      }
    }
    db.memberships = db.memberships.filter((m) => !(m.space_id === spaceId && m.user_id === userId));
    db.space_prefs = db.space_prefs.filter((x) => !(x.space_id === spaceId && x.user_id === userId));
  }

  function addMember(db: DemoDb, out: AppNotification[], userId: string, spaceId: string, actorId: string | null) {
    db.memberships.push({ space_id: spaceId, user_id: userId, role: "member", joined_at: new Date().toISOString() });
    const name = firstName(db.profiles.find((p) => p.id === userId)!.full_name);
    notify(db, out, managerIds(db, spaceId), {
      type: "member_joined",
      space_id: spaceId,
      request_id: null,
      actor_id: actorId ?? userId,
      title: `${name} joined`,
      body: `${name} joined the Space.`,
      params: { actor: name },
    });
  }

  /** Join flow shared by invites and discovery. */
  function joinSpace(db: DemoDb, out: AppNotification[], userId: string, s: Space): JoinResult {
    if (roleIn(db, userId, s.id)) return { status: "member", space_id: s.id };
    if (s.join_policy === "approval") {
      if (!db.join_requests.some((j) => j.space_id === s.id && j.user_id === userId && j.status === "pending")) {
        db.join_requests.push({
          id: uid(),
          space_id: s.id,
          user_id: userId,
          status: "pending",
          created_at: new Date().toISOString(),
          decided_by: null,
          decided_at: null,
        });
        const name = firstName(db.profiles.find((p) => p.id === userId)!.full_name);
        notify(db, out, managerIds(db, s.id), {
          type: "join_request",
          space_id: s.id,
          request_id: null,
          actor_id: userId,
          title: `${name} wants to join`,
          body: `${name} asked to join the Space.`,
          params: { actor: name },
        });
      }
      return { status: "pending", space_id: s.id };
    }
    addMember(db, out, userId, s.id, null);
    return { status: "joined", space_id: s.id };
  }

  /** Brute-force protection for invite codes: failed lookups are counted per user. */
  function lookupInvite(db: DemoDb, userId: string, rawCode: string) {
    const now = Date.now();
    db.invite_attempts = db.invite_attempts.filter((a) => now - a.at < 60 * 60_000);
    const attempts = db.invite_attempts.filter((a) => a.user_id === userId).map((a) => a.at);
    if (isRateLimited(attempts, now)) fail("tooManyAttempts", "rate_limited");
    const code = parseInviteInput(rawCode);
    const invite = db.invites.find((i) => i.code === code);
    const s = invite && spaceById(db, invite.space_id);
    if (!invite || !s || s.archived_at) {
      db.invite_attempts.push({ user_id: userId, at: now });
      return null;
    }
    return { invite, space: s };
  }

  function expireOverdue(db: DemoDb, out: AppNotification[]) {
    const now = Date.now();
    let changed = false;
    for (const r of db.requests) {
      if (r.status === "open" && new Date(r.deadline).getTime() <= now) {
        r.status = "expired";
        touch(r);
        changed = true;
        notify(db, out, participantIds(db, r.id), {
          type: "expired",
          space_id: r.space_id,
          request_id: r.id,
          actor_id: null,
          title: "Request expired",
          body: `${r.item_name} reached its deadline before it was fully matched.`,
          params: { item: r.item_name },
        });
      }
    }
    return changed;
  }

  const memberStats = (db: DemoDb, spaceId: string, userId: string) => {
    const reqs = db.requests.filter((r) => r.space_id === spaceId);
    const mine = reqs.filter((r) => db.participants.some((p) => p.request_id === r.id && p.user_id === userId));
    return {
      completed_shares: mine.filter((r) => r.status === "completed").length,
      active_shares: mine.filter(isActive).length,
      requests_created: reqs.filter((r) => r.creator_id === userId).length,
    };
  };

  /** Bypasses per-Space muting: used for people who are no longer members (removed). */
  function directNotice(
    db: DemoDb,
    out: AppNotification[],
    userId: string,
    n: Omit<AppNotification, "id" | "user_id" | "read" | "created_at" | "silent">,
  ) {
    const row: AppNotification = { ...n, id: uid(), user_id: userId, silent: false, read: false, created_at: new Date().toISOString() };
    db.notifications.push(row);
    out.push(row);
  }

  const api: DataApi = {
    kind: "demo",

    /* ───────────── Session ───────────── */

    async getSession(): Promise<Session | null> {
      if (!currentUserId()) return null;
      return read((db) => ({ user: me(db) })).catch((e: unknown) => {
        // A stale session (e.g. after a data reset) behaves like being signed out.
        if (e instanceof ApiError && e.code === "unauthorized") {
          sessionStorage.removeItem(SESSION_KEY);
          return null;
        }
        throw e;
      });
    },

    async listDemoMembers() {
      await latency();
      return transact((db) => db.profiles, { write: false });
    },

    async switchUser(userId) {
      sessionStorage.setItem(SESSION_KEY, userId);
    },

    async signOut() {
      sessionStorage.removeItem(SESSION_KEY);
    },

    async resetDemo() {
      sessionStorage.removeItem(SESSION_KEY);
      await clearStore();
      emit({
        tables: ["spaces", "memberships", "requests", "participants", "messages", "notifications", "profiles", "prefs"],
        notifications: [],
      });
    },

    /* ───────────── Profile & preferences ───────────── */

    async updateProfile(patch) {
      return tx(["profiles"], (db) => {
        const user = me(db);
        if (patch.full_name !== undefined && !patch.full_name.trim()) fail("nameRequired");
        Object.assign(user, patch);
        return user;
      });
    },

    async getPrefs() {
      return read((db) => db.prefs[me(db).id] ?? structuredClone(DEFAULT_PREFS));
    },

    async updatePrefs(patch) {
      return tx(["prefs"], (db) => {
        const user = me(db);
        const next = parse(notificationPrefsSchema, { ...(db.prefs[user.id] ?? DEFAULT_PREFS), ...patch });
        db.prefs[user.id] = next;
        return next;
      });
    },

    async listSpaceLevels() {
      return read((db) => {
        const user = me(db);
        return Object.fromEntries(db.space_prefs.filter((p) => p.user_id === user.id).map((p) => [p.space_id, p.level]));
      });
    },

    async setSpaceLevel(spaceId, level) {
      await tx(["prefs"], (db) => {
        const user = me(db);
        requireSpace(db, user.id, spaceId);
        db.space_prefs = db.space_prefs.filter((p) => !(p.user_id === user.id && p.space_id === spaceId));
        if (level !== "all") db.space_prefs.push({ user_id: user.id, space_id: spaceId, level });
      });
    },

    async listFavorites() {
      return read((db) => {
        const user = me(db);
        return db.favorites.filter((f) => f.user_id === user.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
      });
    },

    async saveFavorite(input) {
      return tx(["favorites"], (db) => {
        const user = me(db);
        const name = input.item_name.trim();
        if (!name) fail("nameRequired");
        // Saving the same item again just refreshes it.
        db.favorites = db.favorites.filter((f) => !(f.user_id === user.id && f.item_name.toLowerCase() === name.toLowerCase()));
        const fav = { ...input, item_name: name, id: uid(), user_id: user.id, created_at: new Date().toISOString() };
        db.favorites.push(fav);
        return fav;
      });
    },

    async deleteFavorite(id) {
      await tx(["favorites"], (db) => {
        const user = me(db);
        db.favorites = db.favorites.filter((f) => !(f.id === id && f.user_id === user.id));
      });
    },

    /* ───────────── Spaces ───────────── */

    async listMySpaces() {
      return read((db) => {
        const user = me(db);
        const ids = new Set(db.memberships.filter((m) => m.user_id === user.id).map((m) => m.space_id));
        return db.spaces
          .filter((s) => ids.has(s.id))
          .map((s) => summary(db, s, user.id))
          .sort((a, b) => Number(!!a.archived_at) - Number(!!b.archived_at) || a.name.localeCompare(b.name));
      });
    },

    async getSpace(spaceId) {
      return read((db): SpaceDetail => {
        const user = me(db);
        const { space, role } = requireSpace(db, user.id, spaceId);
        const members: MemberView[] = db.memberships
          .filter((m) => m.space_id === spaceId)
          .map((m) => ({ ...m, profile: db.profiles.find((p) => p.id === m.user_id)!, stats: memberStats(db, spaceId, m.user_id) }))
          .sort((a, b) => ROLE_ORDER[a.role] - ROLE_ORDER[b.role] || a.joined_at.localeCompare(b.joined_at));
        return {
          space,
          role,
          members,
          invites: can(role, "invites.manage")
            ? db.invites.filter((i) => i.space_id === spaceId).sort((a, b) => b.created_at.localeCompare(a.created_at))
            : [],
          join_requests: can(role, "members.approve")
            ? db.join_requests
                .filter((j) => j.space_id === spaceId && j.status === "pending")
                .map((j) => ({ ...j, profile: db.profiles.find((p) => p.id === j.user_id)! }))
            : [],
        };
      });
    },

    async createSpace(input) {
      return tx(["spaces", "memberships", "invites"], (db) => {
        const user = me(db);
        const data = parse(createSpaceSchema, input);
        const now = new Date().toISOString();
        const s: Space = { ...data, type: data.type as Space["type"], id: uid(), archived_at: null, created_by: user.id, created_at: now };
        db.spaces.push(s);
        db.memberships.push({ space_id: s.id, user_id: user.id, role: "owner", joined_at: now });
        db.invites.push({
          id: uid(),
          space_id: s.id,
          code: generateInviteCode(s.name),
          created_by: user.id,
          created_at: now,
          expires_at: null,
          max_uses: null,
          uses: 0,
          revoked_at: null,
        });
        return s;
      });
    },

    async updateSpace(spaceId, patch) {
      return tx(["spaces"], (db) => {
        const user = me(db);
        const { space } = requireSpace(db, user.id, spaceId, "space.update", { write: true });
        const data = parse(updateSpaceSchema, patch);
        Object.assign(space, data);
        return space;
      });
    },

    async setSpaceArchived(spaceId, archived) {
      return tx(["spaces", "requests"], (db) => {
        const user = me(db);
        const { space } = requireSpace(db, user.id, spaceId, "space.archive");
        if (archived && db.requests.some((r) => r.space_id === spaceId && r.status === "purchasing"))
          fail("hasActivePurchases", "conflict");
        space.archived_at = archived ? new Date().toISOString() : null;
        if (archived) {
          // Nobody can claim anything in an archived Space.
          for (const r of db.requests.filter((x) => x.space_id === spaceId && (x.status === "open" || x.status === "fully_matched"))) {
            r.status = "cancelled";
            touch(r);
          }
        }
        return space;
      });
    },

    async deleteSpace(spaceId) {
      await tx(["spaces", "memberships", "requests"], (db) => {
        const user = me(db);
        requireSpace(db, user.id, spaceId, "space.delete");
        if (db.requests.some((r) => r.space_id === spaceId && r.status === "purchasing")) fail("hasActivePurchases", "conflict");
        const reqIds = new Set(db.requests.filter((r) => r.space_id === spaceId).map((r) => r.id));
        db.requests = db.requests.filter((r) => !reqIds.has(r.id));
        db.participants = db.participants.filter((p) => !reqIds.has(p.request_id));
        db.messages = db.messages.filter((m) => !reqIds.has(m.request_id));
        db.purchases = db.purchases.filter((p) => !reqIds.has(p.request_id));
        db.notifications = db.notifications.filter((n) => n.space_id !== spaceId);
        db.memberships = db.memberships.filter((m) => m.space_id !== spaceId);
        db.invites = db.invites.filter((i) => i.space_id !== spaceId);
        db.join_requests = db.join_requests.filter((j) => j.space_id !== spaceId);
        db.space_prefs = db.space_prefs.filter((p) => p.space_id !== spaceId);
        db.digest_queue = db.digest_queue.filter((d) => d.space_id !== spaceId);
        db.spaces = db.spaces.filter((s) => s.id !== spaceId);
      });
    },

    async leaveSpace(spaceId) {
      await tx(["memberships", "requests", "participants"], (db, out) => {
        const user = me(db);
        const { role } = requireSpace(db, user.id, spaceId);
        if (!can(role, "space.leave")) fail("ownerCantLeave", "conflict");
        releaseMember(db, out, user.id, spaceId, user.id);
      });
    },

    async listDiscoverableSpaces() {
      return read((db) => {
        const user = me(db);
        return db.spaces
          .filter((s) => s.visibility === "discoverable" && !s.archived_at && !roleIn(db, user.id, s.id))
          .map((s) => preview(db, s, user.id));
      });
    },

    async listSpaceActivity(spaceId) {
      return read((db) => {
        const user = me(db);
        requireSpace(db, user.id, spaceId);
        const profile = (id: string) => db.profiles.find((p) => p.id === id) ?? null;
        const items: SpaceActivity[] = [];
        for (const r of db.requests.filter((x) => x.space_id === spaceId)) {
          const base = { space_id: spaceId, request_id: r.id, item_name: r.item_name };
          items.push({ ...base, id: `c-${r.id}`, kind: "request_created", actor: profile(r.creator_id), created_at: r.created_at });
          const purchase = db.purchases.find((p) => p.request_id === r.id);
          if (purchase)
            items.push({
              ...base,
              id: `p-${r.id}`,
              kind: "request_completed",
              actor: profile(purchase.purchaser_id),
              created_at: purchase.purchased_at,
            });
          else if (r.status === "fully_matched")
            items.push({ ...base, id: `m-${r.id}`, kind: "request_matched", actor: null, created_at: r.updated_at });
        }
        for (const m of db.memberships.filter((x) => x.space_id === spaceId))
          items.push({
            id: `j-${m.user_id}`,
            kind: "member_joined",
            space_id: spaceId,
            actor: profile(m.user_id),
            request_id: null,
            item_name: null,
            created_at: m.joined_at,
          });
        return items.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 25);
      });
    },

    /* ───────────── Invitations & membership ───────────── */

    async previewInvite(code) {
      // A write even though it's a lookup: the failed-attempt counter is what makes brute force expensive.
      // The "invalid" result is returned (not thrown) so the transaction commits the counter; we throw after.
      const result = await tx([], (db) => {
        const user = me(db);
        const found = lookupInvite(db, user.id, code);
        return found ? preview(db, found.space, user.id, { invite_status: inviteStatus(found.invite) }) : null;
      });
      return result ?? fail("inviteInvalid", "not_found");
    },

    async joinWithCode(code) {
      const result = await tx(["memberships", "spaces", "invites"], (db, out): JoinResult | null => {
        const user = me(db);
        const found = lookupInvite(db, user.id, code);
        if (!found) return null; // commit the failed attempt, then reject below
        const { invite, space } = found;
        if (roleIn(db, user.id, space.id)) return { status: "member", space_id: space.id } as const;
        const status = inviteStatus(invite);
        if (status === "expired") fail("inviteExpired", "conflict");
        if (status === "revoked") fail("inviteRevoked", "conflict");
        if (status === "exhausted") fail("inviteExhausted", "conflict");
        const joined = joinSpace(db, out, user.id, space);
        if (joined.status === "joined") invite.uses += 1;
        return joined;
      });
      return result ?? fail("inviteInvalid", "not_found");
    },

    async requestToJoin(spaceId) {
      return tx(["memberships", "spaces"], (db, out) => {
        const user = me(db);
        const s = spaceById(db, spaceId);
        if (!s || s.archived_at) fail("spaceNotFound", "not_found");
        if (s.visibility !== "discoverable" && !roleIn(db, user.id, spaceId)) fail("spaceNotFound", "not_found");
        return joinSpace(db, out, user.id, s);
      });
    },

    async createInvite(spaceId, input) {
      return tx(["invites"], (db) => {
        const user = me(db);
        const { space } = requireSpace(db, user.id, spaceId, "invites.manage", { write: true });
        const { expiresInDays, maxUses } = parse(createInviteSchema, input);
        let code = generateInviteCode(space.name);
        while (db.invites.some((i) => i.code === code)) code = generateInviteCode(space.name);
        const invite = {
          id: uid(),
          space_id: spaceId,
          code,
          created_by: user.id,
          created_at: new Date().toISOString(),
          expires_at: expiresInDays ? new Date(Date.now() + expiresInDays * 864e5).toISOString() : null,
          max_uses: maxUses,
          uses: 0,
          revoked_at: null,
        };
        db.invites.push(invite);
        return invite;
      });
    },

    async revokeInvite(inviteId) {
      await tx(["invites"], (db) => {
        const user = me(db);
        const invite = db.invites.find((i) => i.id === inviteId);
        if (!invite || !roleIn(db, user.id, invite.space_id)) fail("inviteInvalid", "not_found");
        requireSpace(db, user.id, invite.space_id, "invites.manage");
        invite.revoked_at ??= new Date().toISOString();
      });
    },

    async decideJoinRequest(requestId, approve) {
      await tx(["memberships", "spaces"], (db, out) => {
        const user = me(db);
        const jr = db.join_requests.find((j) => j.id === requestId && j.status === "pending");
        if (!jr || !roleIn(db, user.id, jr.space_id)) fail("joinRequestNotFound", "not_found");
        requireSpace(db, user.id, jr.space_id, "members.approve", { write: true });
        jr.status = approve ? "approved" : "rejected";
        jr.decided_by = user.id;
        jr.decided_at = new Date().toISOString();
        if (approve && !roleIn(db, jr.user_id, jr.space_id)) addMember(db, out, jr.user_id, jr.space_id, user.id);
        const s = spaceById(db, jr.space_id)!;
        directNotice(db, out, jr.user_id, {
          space_id: s.id,
          request_id: null,
          actor_id: user.id,
          type: approve ? "join_approved" : "join_rejected",
          priority: "membership",
          title: `${s.name}: ${approve ? "You're in!" : "Join request declined"}`,
          body: approve ? `You can now share purchases in ${s.name}.` : `Your request to join ${s.name} was declined.`,
          params: { space: s.name },
        });
      });
    },

    async setMemberRole(spaceId, userId, role) {
      await tx(["memberships"], (db, out) => {
        const user = me(db);
        const { role: myRole } = requireSpace(db, user.id, spaceId, "space.view", { write: true });
        const target = db.memberships.find((m) => m.space_id === spaceId && m.user_id === userId);
        if (!target) fail("notAMember", "not_found");
        if (!canChangeRole(myRole, target.role, role, userId === user.id)) fail("cantChangeRole", "forbidden");
        target.role = role;
        notify(db, out, [userId], {
          type: "role_changed",
          space_id: spaceId,
          request_id: null,
          actor_id: user.id,
          title: "Your role changed",
          body: `You are now ${role === "admin" ? "an admin" : "a member"}.`,
          params: { role },
        });
      });
    },

    async removeMember(spaceId, userId) {
      await tx(["memberships", "requests", "participants"], (db, out) => {
        const user = me(db);
        const { role: myRole, space } = requireSpace(db, user.id, spaceId, "space.view");
        const target = db.memberships.find((m) => m.space_id === spaceId && m.user_id === userId);
        if (!target) fail("notAMember", "not_found");
        if (!canRemoveMember(myRole, target.role, userId === user.id)) fail("cantRemoveMember", "forbidden");
        releaseMember(db, out, userId, spaceId, user.id);
        directNotice(db, out, userId, {
          space_id: spaceId,
          request_id: null,
          actor_id: user.id,
          type: "member_removed",
          priority: "membership",
          title: `${space.name}: Removed from Space`,
          body: `You were removed from ${space.name}.`,
          params: { space: space.name },
        });
      });
    },

    async transferOwnership(spaceId, userId) {
      await tx(["memberships"], (db, out) => {
        const user = me(db);
        requireSpace(db, user.id, spaceId, "ownership.transfer", { write: true });
        const target = db.memberships.find((m) => m.space_id === spaceId && m.user_id === userId);
        if (!target || userId === user.id) fail("notAMember", "not_found");
        const mine = db.memberships.find((m) => m.space_id === spaceId && m.user_id === user.id)!;
        target.role = "owner";
        mine.role = "admin";
        notify(db, out, [userId], {
          type: "role_changed",
          space_id: spaceId,
          request_id: null,
          actor_id: user.id,
          title: "You're the owner now",
          body: "Ownership of the Space was transferred to you.",
          params: { role: "owner" },
        });
      });
    },

    /* ───────────── Requests ───────────── */

    async listRequests(spaceId) {
      return read((db) => {
        const user = me(db);
        requireSpace(db, user.id, spaceId);
        return db.requests.filter((r) => r.space_id === spaceId).map((r) => view(db, r));
      });
    },

    async listAllRequests() {
      return read((db) => {
        const user = me(db);
        const ids = new Set(
          db.memberships.filter((m) => m.user_id === user.id && !spaceById(db, m.space_id)?.archived_at).map((m) => m.space_id),
        );
        return db.requests.filter((r) => ids.has(r.space_id)).map((r) => view(db, r));
      });
    },

    async getRequest(id) {
      return read((db) => view(db, requireRequest(db, me(db).id, id).r));
    },

    async createRequest(spaceId, input) {
      return tx(["requests", "participants"], (db, out) => {
        const user = me(db);
        const { space } = requireSpace(db, user.id, spaceId, "request.create", { write: true });
        const data = parse(createRequestSchema, { ...input, total_units: input.share_mode === "percent" ? 100 : input.total_units });
        if (!(new Date(data.deadline).getTime() > Date.now())) fail("deadlineFuture");

        const now = new Date().toISOString();
        const unitLabel = { percent: "%", weight: "g", volume: "ml", equal: "portions", quantity: data.unit_label || "units" }[
          data.share_mode
        ];
        const r: SharingRequest = {
          id: uid(),
          space_id: spaceId,
          creator_id: user.id,
          item_name: data.item_name,
          description: data.description,
          category: data.category,
          image_url: data.image_url,
          total_price_cents: data.total_price_cents,
          currency: space.currency,
          share_mode: data.share_mode,
          total_units: data.total_units,
          unit_label: unitLabel,
          deadline: data.deadline,
          store: data.store || null,
          notes: data.notes || null,
          status: "open",
          purchaser_id: null,
          deadline_reminder_sent: false,
          created_at: now,
          updated_at: now,
        };
        db.requests.push(r);
        db.participants.push({
          request_id: r.id,
          user_id: user.id,
          units: data.creator_units,
          is_creator: true,
          has_paid: false,
          joined_at: now,
        });

        const remaining = r.total_units - data.creator_units;
        const remainingCost = shareCost(r.total_price_cents, remaining, r.total_units);
        const actor = firstName(user.full_name);
        notify(db, out, memberIds(db, spaceId), {
          type: "new_request",
          space_id: spaceId,
          request_id: r.id,
          actor_id: user.id,
          category: r.category,
          title: "New sharing request",
          body: `${actor} wants to buy ${r.item_name} and is looking for someone to share the remaining ${fmtUnitsEn(r, remaining)}. Join and pay only ${money(remainingCost, r.currency)}!`,
          params: { actor, item: r.item_name, ...unitParams(r, remaining), cost: remainingCost, currency: r.currency },
          dedupe: `new:${r.id}`,
        });
        return view(db, r);
      });
    },

    async joinRequest(id, units) {
      return tx(["requests", "participants"], (db, out) => {
        const user = me(db);
        const { r } = requireRequest(db, user.id, id, "request.join", { write: true });
        if (r.status !== "open") fail("notOpen", "conflict");
        if (new Date(r.deadline).getTime() <= Date.now()) fail("deadlinePassed", "conflict");
        if (!Number.isInteger(units) || units < 1) fail("unitsInvalid");

        const existing = db.participants.find((p) => p.request_id === id && p.user_id === user.id);
        const others = claimedUnits(db.participants.filter((p) => p.request_id === id && p.user_id !== user.id));
        const available = r.total_units - others;
        if (existing?.is_creator && units >= r.total_units) fail("creatorAll");
        if (units > available) {
          // Someone else claimed it first: the serialized transaction + fresh read catches the race.
          if (available > 0) fail("onlyAvailable", "conflict", unitParams(r, available));
          fail("nothingLeft", "conflict");
        }

        if (existing) existing.units = units;
        else
          db.participants.push({
            request_id: id,
            user_id: user.id,
            units,
            is_creator: false,
            has_paid: false,
            joined_at: new Date().toISOString(),
          });

        const remaining = r.total_units - others - units;
        const cost = shareCost(r.total_price_cents, units, r.total_units);
        const actor = firstName(user.full_name);
        const recipients = participantIds(db, id);
        notify(db, out, recipients, {
          type: "joined",
          space_id: r.space_id,
          request_id: id,
          actor_id: user.id,
          title: existing ? `${actor} changed their share` : `${actor} joined ${r.item_name}`,
          body: `${actor} claimed ${fmtUnitsEn(r, units)} for ${money(cost, r.currency)}. ${remaining > 0 ? `${fmtUnitsEn(r, remaining)} left.` : "Nothing left to claim."}`,
          params: { actor, item: r.item_name, ...unitParams(r, units), cost, currency: r.currency, remaining, changed: !!existing },
        });
        touch(r);
        if (remaining === 0) {
          r.status = "fully_matched";
          notify(db, out, recipients, {
            type: "fully_matched",
            space_id: r.space_id,
            request_id: id,
            actor_id: null,
            title: "Fully matched! 🎉",
            body: `${r.item_name} is 100% claimed. Decide who buys it in the chat.`,
            params: { item: r.item_name },
          });
        }
        return view(db, r);
      });
    },

    async leaveRequest(id) {
      return tx(["requests", "participants"], (db, out) => {
        const user = me(db);
        const { r } = requireRequest(db, user.id, id, "space.view", { write: true });
        const p = db.participants.find((x) => x.request_id === id && x.user_id === user.id);
        if (!p) fail("notParticipant");
        if (p.is_creator) fail("creatorCantLeave");
        if (r.status !== "open" && r.status !== "fully_matched") fail("cantLeaveNow", "conflict");
        db.participants = db.participants.filter((x) => x !== p);
        if (r.status === "fully_matched") r.status = "open";
        touch(r);
        const actor = firstName(user.full_name);
        notify(db, out, participantIds(db, id), {
          type: "left",
          space_id: r.space_id,
          request_id: id,
          actor_id: user.id,
          title: `${actor} left ${r.item_name}`,
          body: `${fmtUnitsEn(r, p.units)} is available again.`,
          params: { actor, item: r.item_name, ...unitParams(r, p.units) },
        });
        return view(db, r);
      });
    },

    async startPurchase(id) {
      return tx(["requests"], (db, out) => {
        const user = me(db);
        const { r } = requireRequest(db, user.id, id, "space.view", { write: true });
        if (!participantIds(db, id).includes(user.id)) fail("onlyParticipantsBuy", "forbidden");
        if (r.status !== "fully_matched") fail("notMatched", "conflict");
        r.status = "purchasing";
        r.purchaser_id = user.id;
        touch(r);
        const actor = firstName(user.full_name);
        notify(db, out, participantIds(db, id), {
          type: "purchasing",
          space_id: r.space_id,
          request_id: id,
          actor_id: user.id,
          title: "Purchase in progress",
          body: `${actor} is buying ${r.item_name}. Check the chat for pickup details.`,
          params: { actor, item: r.item_name },
        });
        return view(db, r);
      });
    },

    async completePurchase(id, actualTotalCents, note) {
      return tx(["requests", "purchases", "participants"], (db, out) => {
        const user = me(db);
        // Not blocked by archiving: a purchase in progress must always be completable.
        const { r } = requireRequest(db, user.id, id);
        if (r.status !== "purchasing") fail("notPurchasing", "conflict");
        if (user.id !== r.purchaser_id && user.id !== r.creator_id) fail("onlyBuyerConfirm", "forbidden");
        if (!Number.isInteger(actualTotalCents) || actualTotalCents <= 0) fail("amountRequired");
        db.purchases.push({
          id: uid(),
          request_id: id,
          purchaser_id: r.purchaser_id!,
          actual_total_cents: actualTotalCents,
          purchased_at: new Date().toISOString(),
          note: note?.trim() || null,
        });
        r.status = "completed";
        touch(r);
        // The buyer has obviously paid their own part.
        const buyer = db.participants.find((p) => p.request_id === id && p.user_id === r.purchaser_id);
        if (buyer) buyer.has_paid = true;
        const parts = splitCosts(
          actualTotalCents,
          r.total_units,
          db.participants.filter((p) => p.request_id === id),
        );
        const buyerName = firstName(db.profiles.find((p) => p.id === r.purchaser_id)!.full_name);
        for (const p of parts) {
          notify(db, out, [p.user_id], {
            type: "purchase_confirmed",
            space_id: r.space_id,
            request_id: id,
            actor_id: user.id,
            title: "Purchase confirmed",
            body: `${r.item_name} was bought for ${money(actualTotalCents, r.currency)}. Your share: ${money(p.cost_cents, r.currency)} — settle up with ${buyerName}.`,
            params: { item: r.item_name, total: actualTotalCents, share: p.cost_cents, buyer: buyerName, currency: r.currency },
          });
        }
        return view(db, r);
      });
    },

    async cancelRequest(id) {
      return tx(["requests"], (db, out) => {
        const user = me(db);
        const { r, role } = requireRequest(db, user.id, id);
        if (r.creator_id !== user.id && !can(role, "request.moderate")) fail("onlyCreatorCancel", "forbidden");
        if (!isActive(r)) fail("alreadyClosed", "conflict");
        r.status = "cancelled";
        touch(r);
        const actor = firstName(user.full_name);
        notify(db, out, participantIds(db, id), {
          type: "cancelled",
          space_id: r.space_id,
          request_id: id,
          actor_id: user.id,
          title: "Request cancelled",
          body: `${actor} cancelled ${r.item_name}. No payment is needed.`,
          params: { actor, item: r.item_name },
        });
        return view(db, r);
      });
    },

    async setPaid(id, userId, paid) {
      return tx(["participants"], (db) => {
        const user = me(db);
        const { r } = requireRequest(db, user.id, id);
        // The participant themselves, or the buyer who received the money, can tick it.
        if (user.id !== userId && user.id !== r.purchaser_id) fail("onlyBuyerPaid", "forbidden");
        const p = db.participants.find((x) => x.request_id === id && x.user_id === userId);
        if (!p) fail("participantNotFound", "not_found");
        p.has_paid = paid;
        return view(db, r);
      });
    },

    async listMessages(requestId) {
      return read((db) => {
        const user = me(db);
        requireRequest(db, user.id, requestId);
        if (!participantIds(db, requestId).includes(user.id)) return [];
        return db.messages.filter((m) => m.request_id === requestId).sort((a, b) => a.created_at.localeCompare(b.created_at));
      });
    },

    async sendMessage(requestId, body) {
      return tx(["messages"], (db, out) => {
        const user = me(db);
        const { r } = requireRequest(db, user.id, requestId, "chat.post");
        if (!participantIds(db, requestId).includes(user.id)) fail("joinToChat", "forbidden");
        const text = body.trim();
        if (!text) fail("messageEmpty");
        if (text.length > 1000) fail("messageTooLong");
        const m = { id: uid(), request_id: requestId, user_id: user.id, body: text, created_at: new Date().toISOString() };
        db.messages.push(m);
        const actor = firstName(user.full_name);
        const preview = text.length > 120 ? `${text.slice(0, 117)}…` : text;
        notify(db, out, participantIds(db, requestId), {
          type: "message",
          space_id: r.space_id,
          request_id: requestId,
          actor_id: user.id,
          title: `${actor} · ${r.item_name}`,
          body: preview,
          params: { actor, item: r.item_name, text: preview },
        });
        return m;
      });
    },

    /* ───────────── Notifications ───────────── */

    async listNotifications() {
      return read((db) => {
        const user = me(db);
        return db.notifications
          .filter((n) => n.user_id === user.id)
          .map(({ dedupe_key: _dedupe, ...n }) => n)
          .sort((a, b) => b.created_at.localeCompare(a.created_at));
      });
    },

    async markNotificationRead(id) {
      await tx(["notifications"], (db) => {
        const user = me(db);
        const n = db.notifications.find((x) => x.id === id && x.user_id === user.id);
        if (n) n.read = true;
      });
    },

    async markAllNotificationsRead(spaceId) {
      await tx(["notifications"], (db) => {
        const user = me(db);
        for (const n of db.notifications) if (n.user_id === user.id && (!spaceId || n.space_id === spaceId)) n.read = true;
      });
    },

    async runMaintenance() {
      const out: AppNotification[] = [];
      const changed = await transact((db) => {
        let changed = expireOverdue(db, out);
        const now = new Date();
        const soon = now.getTime() + 60 * 60000;
        for (const r of db.requests) {
          if (r.status === "open" && !r.deadline_reminder_sent && new Date(r.deadline).getTime() <= soon) {
            r.deadline_reminder_sent = true;
            changed = true;
            const remaining = r.total_units - claimedUnits(db.participants.filter((p) => p.request_id === r.id));
            notify(db, out, participantIds(db, r.id), {
              type: "deadline_soon",
              space_id: r.space_id,
              request_id: r.id,
              actor_id: null,
              title: "Deadline in under an hour ⏰",
              body: `${r.item_name} still has ${fmtUnitsEn(r, remaining)} unclaimed. Share it with the others!`,
              params: { item: r.item_name, ...unitParams(r, remaining) },
              dedupe: `deadline:${r.id}`,
            });
          }
        }
        // Daily digests: one notification per Space for people who chose digest mode.
        for (const userId of new Set(db.digest_queue.map((d) => d.user_id))) {
          const prefs = db.prefs[userId] ?? DEFAULT_PREFS;
          if (!digestDue(prefs, db.last_digest[userId] ?? null, now)) continue;
          const mine = db.digest_queue.filter((d) => d.user_id === userId);
          for (const spaceId of new Set(mine.map((d) => d.space_id))) {
            const s = spaceById(db, spaceId);
            if (!s || !roleIn(db, userId, spaceId)) continue;
            const count = mine.filter((d) => d.space_id === spaceId).length;
            directNotice(db, out, userId, {
              space_id: spaceId,
              request_id: null,
              actor_id: null,
              type: "digest",
              priority: "discovery",
              title: `${s.name}: Your daily digest`,
              body: `${count} new sharing request${count === 1 ? "" : "s"} today.`,
              params: { space: s.name, count },
            });
          }
          db.digest_queue = db.digest_queue.filter((d) => d.user_id !== userId);
          db.last_digest[userId] = now.toISOString().slice(0, 10);
          changed = true;
        }
        return changed;
      });
      if (changed) emit({ tables: ["requests", "notifications"], notifications: out });
    },

    subscribe(handler) {
      listeners.add(handler);
      return () => {
        listeners.delete(handler);
      };
    },
  };
  return api;
}
