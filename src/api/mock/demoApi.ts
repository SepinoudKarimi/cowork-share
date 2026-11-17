/**
 * Local demo backend. It behaves like the Supabase backend so the app is fully usable offline:
 *  - All data lives in IndexedDB and is shared by every tab of this browser.
 *  - Each tab has its own signed-in member (sessionStorage), so two tabs = two members.
 *  - Every mutation is one IndexedDB read-write transaction (read → validate → write), which is
 *    serialized across tabs — the same guarantee as the `join_request` SQL function's row lock:
 *    two members can never claim the same remaining share (see ./store.ts).
 *  - Authorization mirrors the Postgres RLS policies: you only see/act on your space's requests.
 *  - Notifications are created "server-side" here, like the SQL triggers do. They carry structured
 *    `params` so every client renders them in its own language; `title`/`body` are English fallbacks.
 *  - Errors carry a translation key + params for the same reason.
 *  - Changes are broadcast to other tabs via BroadcastChannel (stand-in for Supabase Realtime).
 */
import { ApiError, type ApiErrorCode, type DataApi, type RealtimeEvent, type Session, type Table } from "@/api/types";
import { DEFAULT_PREFS, type DemoDb } from "@/data/seed";
import { claimedUnits, shareCost, splitCosts } from "@/lib/share-math";
import { firstName, uid } from "@/lib/utils";
import type { AppNotification, NotificationParams, NotificationPrefs, NotificationType, RequestView, SharingRequest } from "@/types";
import { clearStore, transact } from "./store";

export const SESSION_KEY = "sharebite:session-user";
const CHANNEL = "sharebite:realtime";

/** Simulated network latency so loading states are visible. Disabled under unit tests. */
const LATENCY = import.meta.env.MODE === "test" ? 0 : 120;
const latency = () => (LATENCY ? new Promise((r) => setTimeout(r, LATENCY + Math.random() * 180)) : Promise.resolve());

const PREF_FOR: Record<NotificationType, keyof NotificationPrefs> = {
  new_request: "new_requests",
  joined: "joins",
  left: "joins",
  fully_matched: "matched",
  purchasing: "purchases",
  purchase_confirmed: "purchases",
  cancelled: "cancellations",
  expired: "cancellations",
  deadline_soon: "deadlines",
  message: "messages",
};

/** English fallbacks for error keys (the UI translates by key). */
const ERROR_TEXT: Record<string, string> = {
  unauthorized: "Please sign in.",
  notMember: "Not a member of this space.",
  notFound: "Request not found.",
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
  onlyCreatorCancel: "Only the creator can cancel this request.",
  alreadyClosed: "This request is already closed.",
  onlyBuyerPaid: "Only the buyer or that member can update payment.",
  participantNotFound: "Participant not found.",
  joinToChat: "Join the request to chat with its members.",
  messageEmpty: "Message is empty.",
  messageTooLong: "Message is too long.",
};

function fail(key: string, code: ApiErrorCode = "invalid", params?: Record<string, string | number>): never {
  throw new ApiError(ERROR_TEXT[key] ?? key, code, key, params);
}

const unitParams = (r: SharingRequest, units: number) => ({ units, mode: r.share_mode, unit: r.unit_label });
const fmtUnitsEn = (r: SharingRequest, units: number) => (r.share_mode === "percent" ? `${units}%` : `${units} ${r.unit_label}`);
const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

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

  /** Resolve the caller and their space, like `auth.uid()` + membership lookup in SQL. */
  function auth(db: DemoDb) {
    const userId = activeCaller ?? currentUserId();
    const user = db.profiles.find((p) => p.id === userId);
    const membership = db.memberships.find((m) => m.user_id === userId);
    if (!user || !membership) fail("unauthorized", "unauthorized");
    return { user, spaceId: membership.space_id, role: membership.role };
  }

  function getReq(db: DemoDb, id: string, spaceId: string) {
    const r = db.requests.find((x) => x.id === id);
    // Same response for "doesn't exist" and "other space" so nothing leaks across spaces.
    if (!r || r.space_id !== spaceId) fail("notFound", "not_found");
    return r;
  }

  function view(db: DemoDb, r: SharingRequest): RequestView {
    const profile = (id: string) => db.profiles.find((p) => p.id === id)!;
    const parts = db.participants
      .filter((p) => p.request_id === r.id)
      .sort((a, b) => Number(b.is_creator) - Number(a.is_creator) || a.joined_at.localeCompare(b.joined_at))
      .map((p) => ({ ...p, profile: profile(p.user_id) }));
    const claimed = claimedUnits(parts);
    return {
      ...r,
      creator: profile(r.creator_id),
      participants: parts,
      claimed_units: claimed,
      remaining_units: Math.max(0, r.total_units - claimed),
      purchase: db.purchases.find((p) => p.request_id === r.id) ?? null,
    };
  }

  function notify(
    db: DemoDb,
    out: AppNotification[],
    recipients: string[],
    n: {
      type: NotificationType;
      request_id: string | null;
      actor_id: string | null;
      title: string;
      body: string;
      params: NotificationParams;
    },
  ) {
    for (const user_id of new Set(recipients)) {
      if (user_id === n.actor_id) continue;
      const prefs = db.prefs[user_id] ?? DEFAULT_PREFS;
      if (!prefs[PREF_FOR[n.type]]) continue;
      const row: AppNotification = { id: uid(), user_id, read: false, created_at: new Date().toISOString(), ...n };
      db.notifications.push(row);
      out.push(row);
    }
  }

  const participantIds = (db: DemoDb, requestId: string) => db.participants.filter((p) => p.request_id === requestId).map((p) => p.user_id);

  /** Run a mutation transactionally: lock → fresh read → mutate → write → broadcast. */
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
    emit({ tables: out.length ? [...tables, "notifications"] : tables, notifications: out });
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

  const touch = (r: SharingRequest) => (r.updated_at = new Date().toISOString());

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

  const api: DataApi = {
    kind: "demo",

    async getSession(): Promise<Session | null> {
      if (!currentUserId()) return null;
      return read((db) => {
        const { user, spaceId } = auth(db);
        return { user, space: db.spaces.find((s) => s.id === spaceId)! };
      }).catch((e: unknown) => {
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
      return transact((db) => db.profiles.filter((p) => db.memberships.some((m) => m.user_id === p.id)), { write: false });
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
      emit({ tables: ["requests", "participants", "messages", "notifications", "profiles", "prefs"], notifications: [] });
    },

    async listMembers(spaceId) {
      return read((db) => {
        const me = auth(db);
        if (me.spaceId !== spaceId) fail("notMember", "forbidden");
        const ids = new Set(db.memberships.filter((m) => m.space_id === spaceId).map((m) => m.user_id));
        return db.profiles.filter((p) => ids.has(p.id));
      });
    },

    async updateProfile(patch) {
      return tx(["profiles"], (db) => {
        const { user } = auth(db);
        const p = db.profiles.find((x) => x.id === user.id)!;
        if (patch.full_name !== undefined && !patch.full_name.trim()) fail("nameRequired");
        Object.assign(p, patch);
        return p;
      });
    },

    async getPrefs() {
      return read((db) => db.prefs[auth(db).user.id] ?? { ...DEFAULT_PREFS });
    },

    async updatePrefs(patch) {
      return tx(["prefs"], (db) => {
        const { user } = auth(db);
        db.prefs[user.id] = { ...(db.prefs[user.id] ?? DEFAULT_PREFS), ...patch };
        return db.prefs[user.id]!;
      });
    },

    async listRequests(spaceId) {
      return read((db) => {
        const me = auth(db);
        if (me.spaceId !== spaceId) fail("notMember", "forbidden");
        return db.requests.filter((r) => r.space_id === spaceId).map((r) => view(db, r));
      });
    },

    async getRequest(id) {
      return read((db) => view(db, getReq(db, id, auth(db).spaceId)));
    },

    async createRequest(spaceId, input) {
      return tx(["requests", "participants"], (db, out) => {
        const me = auth(db);
        if (me.spaceId !== spaceId) fail("notMember", "forbidden");
        const name = input.item_name.trim();
        if (!name) fail("nameRequired");
        if (!Number.isInteger(input.total_price_cents) || input.total_price_cents <= 0) fail("priceRequired");
        const totalUnits = input.share_mode === "percent" ? 100 : input.total_units;
        if (!Number.isInteger(totalUnits) || totalUnits < 2) fail("unitsMin");
        if (!Number.isInteger(input.creator_units) || input.creator_units < 1 || input.creator_units >= totalUnits) fail("creatorShare");
        if (!(new Date(input.deadline).getTime() > Date.now())) fail("deadlineFuture");

        const now = new Date().toISOString();
        const r: SharingRequest = {
          id: uid(),
          space_id: spaceId,
          creator_id: me.user.id,
          item_name: name,
          description: input.description.trim(),
          category: input.category,
          image_url: input.image_url,
          total_price_cents: input.total_price_cents,
          share_mode: input.share_mode,
          total_units: totalUnits,
          unit_label: input.share_mode === "percent" ? "%" : input.unit_label.trim() || "units",
          deadline: input.deadline,
          store: input.store?.trim() || null,
          notes: input.notes?.trim() || null,
          status: "open",
          purchaser_id: null,
          deadline_reminder_sent: false,
          created_at: now,
          updated_at: now,
        };
        db.requests.push(r);
        db.participants.push({
          request_id: r.id,
          user_id: me.user.id,
          units: input.creator_units,
          is_creator: true,
          has_paid: false,
          joined_at: now,
        });

        const remaining = r.total_units - input.creator_units;
        const remainingCost = shareCost(r.total_price_cents, remaining, r.total_units);
        const actor = firstName(me.user.full_name);
        const members = db.memberships.filter((m) => m.space_id === spaceId).map((m) => m.user_id);
        notify(db, out, members, {
          type: "new_request",
          request_id: r.id,
          actor_id: me.user.id,
          title: "New sharing request",
          body: `${actor} wants to buy ${r.item_name} and is looking for someone to share the remaining ${fmtUnitsEn(r, remaining)}. Join and pay only ${usd(remainingCost)}!`,
          params: { actor, item: r.item_name, ...unitParams(r, remaining), cost: remainingCost },
        });
        return view(db, r);
      });
    },

    async joinRequest(id, units) {
      return tx(["requests", "participants"], (db, out) => {
        const me = auth(db);
        const r = getReq(db, id, me.spaceId);
        if (r.status !== "open") fail("notOpen", "conflict");
        if (new Date(r.deadline).getTime() <= Date.now()) fail("deadlinePassed", "conflict");
        if (!Number.isInteger(units) || units < 1) fail("unitsInvalid");

        const existing = db.participants.find((p) => p.request_id === id && p.user_id === me.user.id);
        const others = claimedUnits(db.participants.filter((p) => p.request_id === id && p.user_id !== me.user.id));
        const available = r.total_units - others;
        if (existing?.is_creator && units >= r.total_units) fail("creatorAll");
        if (units > available) {
          // Someone else claimed it first: the lock + fresh read catches the race.
          if (available > 0) fail("onlyAvailable", "conflict", unitParams(r, available));
          fail("nothingLeft", "conflict");
        }

        if (existing) existing.units = units;
        else
          db.participants.push({
            request_id: id,
            user_id: me.user.id,
            units,
            is_creator: false,
            has_paid: false,
            joined_at: new Date().toISOString(),
          });

        const remaining = r.total_units - others - units;
        const cost = shareCost(r.total_price_cents, units, r.total_units);
        const actor = firstName(me.user.full_name);
        const recipients = participantIds(db, id);
        notify(db, out, recipients, {
          type: "joined",
          request_id: id,
          actor_id: me.user.id,
          title: existing ? `${actor} changed their share` : `${actor} joined ${r.item_name}`,
          body: `${actor} claimed ${fmtUnitsEn(r, units)} for ${usd(cost)}. ${remaining > 0 ? `${fmtUnitsEn(r, remaining)} left.` : "Nothing left to claim."}`,
          params: { actor, item: r.item_name, ...unitParams(r, units), cost, remaining, changed: !!existing },
        });
        if (remaining === 0) {
          r.status = "fully_matched";
          notify(db, out, recipients, {
            type: "fully_matched",
            request_id: id,
            actor_id: null,
            title: "Fully matched! 🎉",
            body: `${r.item_name} is 100% claimed. Decide who buys it in the chat.`,
            params: { item: r.item_name },
          });
        }
        touch(r);
        return view(db, r);
      });
    },

    async leaveRequest(id) {
      return tx(["requests", "participants"], (db, out) => {
        const me = auth(db);
        const r = getReq(db, id, me.spaceId);
        const p = db.participants.find((x) => x.request_id === id && x.user_id === me.user.id);
        if (!p) fail("notParticipant");
        if (p.is_creator) fail("creatorCantLeave");
        if (r.status !== "open" && r.status !== "fully_matched") fail("cantLeaveNow", "conflict");
        db.participants = db.participants.filter((x) => x !== p);
        if (r.status === "fully_matched") r.status = "open";
        touch(r);
        const actor = firstName(me.user.full_name);
        notify(db, out, participantIds(db, id), {
          type: "left",
          request_id: id,
          actor_id: me.user.id,
          title: `${actor} left ${r.item_name}`,
          body: `${fmtUnitsEn(r, p.units)} is available again.`,
          params: { actor, item: r.item_name, ...unitParams(r, p.units) },
        });
        return view(db, r);
      });
    },

    async startPurchase(id) {
      return tx(["requests"], (db, out) => {
        const me = auth(db);
        const r = getReq(db, id, me.spaceId);
        if (!participantIds(db, id).includes(me.user.id)) fail("onlyParticipantsBuy", "forbidden");
        if (r.status !== "fully_matched") fail("notMatched", "conflict");
        r.status = "purchasing";
        r.purchaser_id = me.user.id;
        touch(r);
        const actor = firstName(me.user.full_name);
        notify(db, out, participantIds(db, id), {
          type: "purchasing",
          request_id: id,
          actor_id: me.user.id,
          title: "Purchase in progress",
          body: `${actor} is buying ${r.item_name}. Check the chat for pickup details.`,
          params: { actor, item: r.item_name },
        });
        return view(db, r);
      });
    },

    async completePurchase(id, actualTotalCents, note) {
      return tx(["requests", "purchases", "participants"], (db, out) => {
        const me = auth(db);
        const r = getReq(db, id, me.spaceId);
        if (r.status !== "purchasing") fail("notPurchasing", "conflict");
        if (me.user.id !== r.purchaser_id && me.user.id !== r.creator_id) fail("onlyBuyerConfirm", "forbidden");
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
            request_id: id,
            actor_id: me.user.id,
            title: "Purchase confirmed",
            body: `${r.item_name} was bought for ${usd(actualTotalCents)}. Your share: ${usd(p.cost_cents)} — settle up with ${buyerName}.`,
            params: { item: r.item_name, total: actualTotalCents, share: p.cost_cents, buyer: buyerName },
          });
        }
        return view(db, r);
      });
    },

    async cancelRequest(id) {
      return tx(["requests"], (db, out) => {
        const me = auth(db);
        const r = getReq(db, id, me.spaceId);
        if (r.creator_id !== me.user.id && me.role !== "admin") fail("onlyCreatorCancel", "forbidden");
        if (!["open", "fully_matched", "purchasing"].includes(r.status)) fail("alreadyClosed", "conflict");
        r.status = "cancelled";
        touch(r);
        const actor = firstName(me.user.full_name);
        notify(db, out, participantIds(db, id), {
          type: "cancelled",
          request_id: id,
          actor_id: me.user.id,
          title: "Request cancelled",
          body: `${actor} cancelled ${r.item_name}. No payment is needed.`,
          params: { actor, item: r.item_name },
        });
        return view(db, r);
      });
    },

    async setPaid(id, userId, paid) {
      return tx(["participants"], (db) => {
        const me = auth(db);
        const r = getReq(db, id, me.spaceId);
        // The participant themselves, or the buyer who received the money, can tick it.
        if (me.user.id !== userId && me.user.id !== r.purchaser_id) fail("onlyBuyerPaid", "forbidden");
        const p = db.participants.find((x) => x.request_id === id && x.user_id === userId);
        if (!p) fail("participantNotFound", "not_found");
        p.has_paid = paid;
        return view(db, r);
      });
    },

    async listMessages(requestId) {
      return read((db) => {
        const me = auth(db);
        getReq(db, requestId, me.spaceId);
        if (!participantIds(db, requestId).includes(me.user.id)) return [];
        return db.messages.filter((m) => m.request_id === requestId).sort((a, b) => a.created_at.localeCompare(b.created_at));
      });
    },

    async sendMessage(requestId, body) {
      return tx(["messages"], (db, out) => {
        const me = auth(db);
        const r = getReq(db, requestId, me.spaceId);
        if (!participantIds(db, requestId).includes(me.user.id)) fail("joinToChat", "forbidden");
        const text = body.trim();
        if (!text) fail("messageEmpty");
        if (text.length > 1000) fail("messageTooLong");
        const m = { id: uid(), request_id: requestId, user_id: me.user.id, body: text, created_at: new Date().toISOString() };
        db.messages.push(m);
        const actor = firstName(me.user.full_name);
        const preview = text.length > 120 ? text.slice(0, 117) + "…" : text;
        notify(db, out, participantIds(db, requestId), {
          type: "message",
          request_id: requestId,
          actor_id: me.user.id,
          title: `${actor} · ${r.item_name}`,
          body: preview,
          params: { actor, item: r.item_name, text: preview },
        });
        return m;
      });
    },

    async listNotifications() {
      return read((db) => {
        const { user } = auth(db);
        return db.notifications.filter((n) => n.user_id === user.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
      });
    },

    async markNotificationRead(id) {
      await tx(["notifications"], (db) => {
        const { user } = auth(db);
        const n = db.notifications.find((x) => x.id === id && x.user_id === user.id);
        if (n) n.read = true;
      });
    },

    async markAllNotificationsRead() {
      await tx(["notifications"], (db) => {
        const { user } = auth(db);
        for (const n of db.notifications) if (n.user_id === user.id) n.read = true;
      });
    },

    async runMaintenance() {
      const out: AppNotification[] = [];
      const changed = await transact((db) => {
        let changed = expireOverdue(db, out);
        const soon = Date.now() + 60 * 60000;
        for (const r of db.requests) {
          if (r.status === "open" && !r.deadline_reminder_sent && new Date(r.deadline).getTime() <= soon) {
            r.deadline_reminder_sent = true;
            changed = true;
            const remaining = r.total_units - claimedUnits(db.participants.filter((p) => p.request_id === r.id));
            notify(db, out, participantIds(db, r.id), {
              type: "deadline_soon",
              request_id: r.id,
              actor_id: null,
              title: "Deadline in under an hour ⏰",
              body: `${r.item_name} still has ${fmtUnitsEn(r, remaining)} unclaimed. Share it with your desk neighbours!`,
              params: { item: r.item_name, ...unitParams(r, remaining) },
            });
          }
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
