import type { AppNotification, Category, Profile, RequestStatus, RequestView, ShareMode } from "@/types";

export function makeProfile(id: string, full_name = id): Profile {
  return { id, full_name, avatar_color: "#10b981", title: "", bio: "", created_at: "2026-01-01T00:00:00.000Z" };
}

interface RequestOpts {
  id?: string;
  item_name?: string;
  status?: RequestStatus;
  category?: Category;
  total_price_cents?: number;
  share_mode?: ShareMode;
  total_units?: number;
  unit_label?: string;
  deadline?: string;
  created_at?: string;
  updated_at?: string;
  creator?: string;
  purchaser?: string | null;
  actual_total_cents?: number | null;
  /** [userId, units, hasPaid?] — first entry is the creator unless `creator` is given. */
  shares?: [string, number, boolean?][];
  description?: string;
  store?: string | null;
}

/** Build a fully-joined RequestView for pure-logic tests. */
export function makeRequest(o: RequestOpts = {}): RequestView {
  const shares = o.shares ?? [["u-a", 50]];
  const creatorId = o.creator ?? shares[0]![0];
  const total = o.share_mode === "quantity" ? (o.total_units ?? 12) : 100;
  const participants = shares.map(([user_id, units, paid], i) => ({
    request_id: o.id ?? "r1",
    user_id,
    units,
    is_creator: user_id === creatorId,
    has_paid: paid ?? false,
    joined_at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
    profile: makeProfile(user_id),
    is_member: true,
  }));
  const claimed = participants.reduce((s, p) => s + p.units, 0);
  return {
    id: o.id ?? "r1",
    space_id: "s1",
    space: { id: "s1", name: "Test Space", emoji: "🏠", color: "#10b981" },
    currency: "USD",
    creator_id: creatorId,
    item_name: o.item_name ?? "Bread",
    description: o.description ?? "",
    category: o.category ?? "food",
    image_url: null,
    total_price_cents: o.total_price_cents ?? 600,
    share_mode: o.share_mode ?? "percent",
    total_units: total,
    unit_label: o.unit_label ?? (o.share_mode === "quantity" ? "eggs" : "%"),
    deadline: o.deadline ?? new Date(Date.now() + 3 * 3600e3).toISOString(),
    store: o.store ?? null,
    notes: null,
    status: o.status ?? "open",
    purchaser_id: o.purchaser ?? null,
    deadline_reminder_sent: false,
    created_at: o.created_at ?? "2026-01-01T00:00:00.000Z",
    updated_at: o.updated_at ?? o.created_at ?? "2026-01-01T00:00:00.000Z",
    creator: makeProfile(creatorId),
    participants,
    claimed_units: claimed,
    remaining_units: Math.max(0, total - claimed),
    purchase:
      o.actual_total_cents != null
        ? {
            id: "p1",
            request_id: o.id ?? "r1",
            purchaser_id: o.purchaser ?? creatorId,
            actual_total_cents: o.actual_total_cents,
            purchased_at: "2026-01-02T00:00:00.000Z",
            note: null,
          }
        : null,
  };
}

export function makeNotification(o: Partial<AppNotification> = {}): AppNotification {
  return {
    id: o.id ?? "n1",
    user_id: o.user_id ?? "u-a",
    space_id: o.space_id ?? "s1",
    request_id: o.request_id ?? "r1",
    actor_id: o.actor_id ?? null,
    type: o.type ?? "new_request",
    title: o.title ?? "Fallback title",
    body: o.body ?? "Fallback body",
    priority: o.priority ?? "critical",
    params: o.params ?? null,
    silent: o.silent ?? false,
    read: o.read ?? false,
    created_at: o.created_at ?? new Date().toISOString(),
  };
}
