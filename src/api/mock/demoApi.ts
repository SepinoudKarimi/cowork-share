/**
 * Local demo backend. It behaves like the Supabase backend so the app is fully usable offline:
 *  - All data lives in localStorage and is shared by every tab of this browser.
 *  - Each tab has its own signed-in member (sessionStorage), so two tabs = two members.
 *  - Every mutation runs inside an exclusive cross-tab Web Lock and re-reads state inside the lock,
 *    which gives the same guarantee as the `join_request` SQL function's row lock:
 *    two members can never claim the same remaining share.
 *  - Authorization mirrors the Postgres RLS policies: you only see/act on your space's requests.
 *  - Notifications are created "server-side" here, like the SQL triggers do.
 *  - Changes are broadcast to other tabs via BroadcastChannel (stand-in for Supabase Realtime).
 */
import { ApiError, type DataApi, type RealtimeEvent, type Session, type Table } from "@/api/types";
import { buildSeed, DB_VERSION, DEFAULT_PREFS, DEFAULT_USER_ID, type DemoDb } from "@/data/seed";
import { claimedUnits, formatUnits, shareCost, splitCosts } from "@/lib/share-math";
import { firstName, formatMoney, uid } from "@/lib/utils";
import type { AppNotification, NotificationPrefs, NotificationType, RequestView, SharingRequest } from "@/types";

const DB_KEY = "sharebite:db";
const SESSION_KEY = "sharebite:session-user";
const CHANNEL = "sharebite:realtime";
const LOCK = "sharebite:db-lock";

const latency = () => new Promise((r) => setTimeout(r, 120 + Math.random() * 180));

function load(): DemoDb {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const db = JSON.parse(raw) as DemoDb;
      if (db.version === DB_VERSION) return db;
    }
  } catch {
    /* fall through to reseed */
  }
  const db = buildSeed();
  save(db);
  return db;
}

function save(db: DemoDb) {
  localStorage.setItem(DB_KEY, JSON.stringify(db));
}

function withLock<T>(fn: () => Promise<T>): Promise<T> {
  if (typeof navigator !== "undefined" && navigator.locks) {
    return navigator.locks.request(LOCK, { mode: "exclusive" }, fn) as Promise<T>;
  }
  return fn();
}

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

export function createDemoApi(): DataApi {
  const channel = typeof BroadcastChannel !== "undefined" ? new BroadcastChannel(CHANNEL) : null;
  const listeners = new Set<(e: RealtimeEvent) => void>();
  const emit = (e: RealtimeEvent) => {
    listeners.forEach((l) => l(e));
    channel?.postMessage(e);
  };
  channel?.addEventListener("message", (msg) => listeners.forEach((l) => l(msg.data as RealtimeEvent)));
  // Another tab may reset the demo data; refetch everything.
  window.addEventListener("storage", (e) => {
    if (e.key === DB_KEY && e.newValue === null) listeners.forEach((l) => l({ tables: ["requests", "notifications", "profiles", "messages"], notifications: [] }));
  });

  const currentUserId = () => sessionStorage.getItem(SESSION_KEY) ?? DEFAULT_USER_ID;
  /** The caller is captured when the call is made (like a JWT on the request), not when it is processed. */
  let activeCaller: string | null = null;

  /** Resolve the caller and their space, like `auth.uid()` + membership lookup in SQL. */
  function auth(db: DemoDb) {
    const userId = activeCaller ?? currentUserId();
    const user = db.profiles.find((p) => p.id === userId);
    const membership = db.memberships.find((m) => m.user_id === userId);
    if (!user || !membership) throw new ApiError("Please sign in.", "unauthorized");
    return { user, spaceId: membership.space_id, role: membership.role };
  }

  function getReq(db: DemoDb, id: string, spaceId: string) {
    const r = db.requests.find((x) => x.id === id);
    // Same response for "doesn't exist" and "other space" so nothing leaks across spaces.
    if (!r || r.space_id !== spaceId) throw new ApiError("Request not found.", "not_found");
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
    n: { type: NotificationType; request_id: string | null; actor_id: string | null; title: string; body: string },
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

  const participantIds = (db: DemoDb, requestId: string) =>
    db.participants.filter((p) => p.request_id === requestId).map((p) => p.user_id);

  /** Run a mutation transactionally: lock → fresh read → mutate → write → broadcast. */
  async function tx<T>(tables: Table[], fn: (db: DemoDb, out: AppNotification[]) => T): Promise<T> {
    const caller = currentUserId();
    await latency();
    return withLock(async () => {
      const db = load();
      const out: AppNotification[] = [];
      activeCaller = caller;
      try {
        const result = fn(db, out); // throws → nothing is saved (rollback)
        save(db);
        emit({ tables: out.length ? [...tables, "notifications"] : tables, notifications: out });
        return result;
      } finally {
        activeCaller = null;
      }
    });
  }

  async function read<T>(fn: (db: DemoDb) => T): Promise<T> {
    const caller = currentUserId();
    await latency();
    activeCaller = caller;
    try {
      return fn(load());
    } finally {
      activeCaller = null;
    }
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
        });
      }
    }
    return changed;
  }

  const api: DataApi = {
    kind: "demo",

    async getSession(): Promise<Session | null> {
      return read((db) => {
        const { user, spaceId } = auth(db);
        return { user, space: db.spaces.find((s) => s.id === spaceId)! };
      });
    },

    async switchUser(userId) {
      sessionStorage.setItem(SESSION_KEY, userId);
    },

    async signOut() {
      sessionStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(DB_KEY); // demo: "sign out" resets the sample data
    },

    async listMembers(spaceId) {
      return read((db) => {
        const me = auth(db);
        if (me.spaceId !== spaceId) throw new ApiError("Not a member of this space.", "forbidden");
        const ids = new Set(db.memberships.filter((m) => m.space_id === spaceId).map((m) => m.user_id));
        return db.profiles.filter((p) => ids.has(p.id));
      });
    },

    async updateProfile(patch) {
      return tx(["profiles"], (db) => {
        const { user } = auth(db);
        const p = db.profiles.find((x) => x.id === user.id)!;
        if (patch.full_name !== undefined && !patch.full_name.trim()) throw new ApiError("Name can't be empty.");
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
        if (me.spaceId !== spaceId) throw new ApiError("Not a member of this space.", "forbidden");
        return db.requests.filter((r) => r.space_id === spaceId).map((r) => view(db, r));
      });
    },

    async getRequest(id) {
      return read((db) => view(db, getReq(db, id, auth(db).spaceId)));
    },

    async createRequest(spaceId, input) {
      return tx(["requests", "participants"], (db, out) => {
        const me = auth(db);
        if (me.spaceId !== spaceId) throw new ApiError("Not a member of this space.", "forbidden");
        const name = input.item_name.trim();
        if (!name) throw new ApiError("Give the item a name.");
        if (input.total_price_cents <= 0) throw new ApiError("Price must be greater than zero.");
        if (!Number.isInteger(input.total_units) || input.total_units < 2) throw new ApiError("The item must be splittable into at least 2 parts.");
        if (input.creator_units < 1 || input.creator_units >= input.total_units) throw new ApiError("Keep some of the item available for others.");
        if (new Date(input.deadline).getTime() <= Date.now()) throw new ApiError("The deadline must be in the future.");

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
          total_units: input.share_mode === "percent" ? 100 : input.total_units,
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
        db.participants.push({ request_id: r.id, user_id: me.user.id, units: input.creator_units, is_creator: true, has_paid: false, joined_at: now });

        const remaining = r.total_units - input.creator_units;
        const remainingCost = shareCost(r.total_price_cents, remaining, r.total_units);
        const members = db.memberships.filter((m) => m.space_id === spaceId).map((m) => m.user_id);
        notify(db, out, members, {
          type: "new_request",
          request_id: r.id,
          actor_id: me.user.id,
          title: "New sharing request",
          body: `${firstName(me.user.full_name)} wants to buy ${r.item_name} and is looking for someone to share the remaining ${formatUnits(remaining, r.share_mode, r.unit_label)}. Join and pay only ${formatMoney(remainingCost)}!`,
        });
        return view(db, r);
      });
    },

    async joinRequest(id, units) {
      return tx(["requests", "participants"], (db, out) => {
        const me = auth(db);
        const r = getReq(db, id, me.spaceId);
        if (r.status !== "open") throw new ApiError("This request is no longer accepting members.", "conflict");
        if (new Date(r.deadline).getTime() <= Date.now()) throw new ApiError("The deadline has passed.", "conflict");
        if (!Number.isInteger(units) || units < 1) throw new ApiError("Choose at least 1 unit.");

        const existing = db.participants.find((p) => p.request_id === id && p.user_id === me.user.id);
        const others = claimedUnits(db.participants.filter((p) => p.request_id === id && p.user_id !== me.user.id));
        const available = r.total_units - others;
        if (existing?.is_creator && units >= r.total_units) throw new ApiError("Leave some for others — or just buy it yourself!");
        if (units > available) {
          // Someone else claimed it first: the lock + fresh read catches the race.
          throw new ApiError(
            available > 0
              ? `Only ${formatUnits(available, r.share_mode, r.unit_label)} is still available — someone may have just joined. Try a smaller share.`
              : "Someone just claimed the rest of this item.",
            "conflict",
          );
        }

        if (existing) existing.units = units;
        else db.participants.push({ request_id: id, user_id: me.user.id, units, is_creator: false, has_paid: false, joined_at: new Date().toISOString() });

        const total = others + units;
        const remaining = r.total_units - total;
        const cost = shareCost(r.total_price_cents, units, r.total_units);
        const recipients = participantIds(db, id);
        notify(db, out, recipients, {
          type: "joined",
          request_id: id,
          actor_id: me.user.id,
          title: existing ? `${firstName(me.user.full_name)} changed their share` : `${firstName(me.user.full_name)} joined ${r.item_name}`,
          body: `${firstName(me.user.full_name)} claimed ${formatUnits(units, r.share_mode, r.unit_label)} for ${formatMoney(cost)}. ${remaining > 0 ? `${formatUnits(remaining, r.share_mode, r.unit_label)} left.` : "Nothing left to claim."}`,
        });
        if (remaining === 0) {
          r.status = "fully_matched";
          notify(db, out, recipients, {
            type: "fully_matched",
            request_id: id,
            actor_id: null,
            title: "Fully matched! 🎉",
            body: `${r.item_name} is 100% claimed. Decide who buys it in the chat.`,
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
        if (!p) throw new ApiError("You're not part of this request.");
        if (p.is_creator) throw new ApiError("Creators can cancel the request instead.");
        if (r.status !== "open" && r.status !== "fully_matched") throw new ApiError("You can't leave once the purchase has started.", "conflict");
        db.participants = db.participants.filter((x) => x !== p);
        if (r.status === "fully_matched") r.status = "open";
        touch(r);
        notify(db, out, participantIds(db, id), {
          type: "left",
          request_id: id,
          actor_id: me.user.id,
          title: `${firstName(me.user.full_name)} left ${r.item_name}`,
          body: `${formatUnits(p.units, r.share_mode, r.unit_label)} is available again.`,
        });
        return view(db, r);
      });
    },

    async startPurchase(id) {
      return tx(["requests"], (db, out) => {
        const me = auth(db);
        const r = getReq(db, id, me.spaceId);
        if (!participantIds(db, id).includes(me.user.id)) throw new ApiError("Only participants can buy this item.", "forbidden");
        if (r.status !== "fully_matched") throw new ApiError("The item needs to be fully matched first.", "conflict");
        r.status = "purchasing";
        r.purchaser_id = me.user.id;
        touch(r);
        notify(db, out, participantIds(db, id), {
          type: "purchasing",
          request_id: id,
          actor_id: me.user.id,
          title: "Purchase in progress",
          body: `${firstName(me.user.full_name)} is buying ${r.item_name}. Check the chat for pickup details.`,
        });
        return view(db, r);
      });
    },

    async completePurchase(id, actualTotalCents, note) {
      return tx(["requests", "purchases", "participants"], (db, out) => {
        const me = auth(db);
        const r = getReq(db, id, me.spaceId);
        if (r.status !== "purchasing") throw new ApiError("This request isn't being purchased.", "conflict");
        if (me.user.id !== r.purchaser_id && me.user.id !== r.creator_id) throw new ApiError("Only the buyer or creator can confirm the purchase.", "forbidden");
        if (!Number.isInteger(actualTotalCents) || actualTotalCents <= 0) throw new ApiError("Enter the amount you paid.");
        db.purchases.push({ id: uid(), request_id: id, purchaser_id: r.purchaser_id!, actual_total_cents: actualTotalCents, purchased_at: new Date().toISOString(), note: note?.trim() || null });
        r.status = "completed";
        touch(r);
        // The buyer has obviously paid their own part.
        const buyer = db.participants.find((p) => p.request_id === id && p.user_id === r.purchaser_id);
        if (buyer) buyer.has_paid = true;
        const parts = splitCosts(actualTotalCents, r.total_units, db.participants.filter((p) => p.request_id === id));
        const buyerName = firstName(db.profiles.find((p) => p.id === r.purchaser_id)!.full_name);
        for (const p of parts) {
          notify(db, out, [p.user_id], {
            type: "purchase_confirmed",
            request_id: id,
            actor_id: me.user.id,
            title: "Purchase confirmed",
            body: `${r.item_name} was bought for ${formatMoney(actualTotalCents)}. Your share: ${formatMoney(p.cost_cents)} — settle up with ${buyerName}.`,
          });
        }
        return view(db, r);
      });
    },

    async cancelRequest(id) {
      return tx(["requests"], (db, out) => {
        const me = auth(db);
        const r = getReq(db, id, me.spaceId);
        if (r.creator_id !== me.user.id && me.role !== "admin") throw new ApiError("Only the creator can cancel this request.", "forbidden");
        if (!["open", "fully_matched", "purchasing"].includes(r.status)) throw new ApiError("This request is already closed.", "conflict");
        r.status = "cancelled";
        touch(r);
        notify(db, out, participantIds(db, id), {
          type: "cancelled",
          request_id: id,
          actor_id: me.user.id,
          title: "Request cancelled",
          body: `${firstName(me.user.full_name)} cancelled ${r.item_name}. No payment is needed.`,
        });
        return view(db, r);
      });
    },

    async setPaid(id, userId, paid) {
      return tx(["participants"], (db) => {
        const me = auth(db);
        const r = getReq(db, id, me.spaceId);
        // The participant themselves, or the buyer who received the money, can tick it.
        if (me.user.id !== userId && me.user.id !== r.purchaser_id) throw new ApiError("Only the buyer or that member can update payment.", "forbidden");
        const p = db.participants.find((x) => x.request_id === id && x.user_id === userId);
        if (!p) throw new ApiError("Participant not found.", "not_found");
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
        if (!participantIds(db, requestId).includes(me.user.id)) throw new ApiError("Join the request to chat with its members.", "forbidden");
        const text = body.trim();
        if (!text) throw new ApiError("Message is empty.");
        if (text.length > 1000) throw new ApiError("Message is too long.");
        const m = { id: uid(), request_id: requestId, user_id: me.user.id, body: text, created_at: new Date().toISOString() };
        db.messages.push(m);
        notify(db, out, participantIds(db, requestId), {
          type: "message",
          request_id: requestId,
          actor_id: me.user.id,
          title: `${firstName(me.user.full_name)} · ${r.item_name}`,
          body: text.length > 120 ? text.slice(0, 117) + "…" : text,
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
        db.notifications.forEach((n) => n.user_id === user.id && (n.read = true));
      });
    },

    async runMaintenance() {
      await withLock(async () => {
        const db = load();
        const out: AppNotification[] = [];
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
              body: `${r.item_name} still has ${formatUnits(remaining, r.share_mode, r.unit_label)} unclaimed. Share it with your desk neighbours!`,
            });
          }
        }
        if (changed) {
          save(db);
          emit({ tables: ["requests", "notifications"], notifications: out });
        }
      });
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
