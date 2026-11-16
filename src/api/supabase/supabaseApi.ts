/**
 * Supabase backend. Reads go through RLS-protected tables; every request mutation calls a
 * SECURITY DEFINER function (supabase/migrations/0001_init.sql) that locks the row, so joins are atomic.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ApiError, type DataApi, type RealtimeEvent, type Table } from "@/api/types";
import { claimedUnits } from "@/lib/share-math";
import type { AppNotification, Profile, RequestView } from "@/types";

const REQUEST_SELECT =
  "*, creator:profiles!sharing_requests_creator_id_fkey(*), participants:request_participants(*, profile:profiles(*)), purchase:purchase_records(*)";

type Row = Omit<RequestView, "claimed_units" | "remaining_units" | "purchase"> & {
  purchase: RequestView["purchase"] | RequestView["purchase"][];
};

function toView(row: Row): RequestView {
  const participants = [...row.participants].sort(
    (a, b) => Number(b.is_creator) - Number(a.is_creator) || a.joined_at.localeCompare(b.joined_at),
  );
  const claimed = claimedUnits(participants);
  const purchase = Array.isArray(row.purchase) ? (row.purchase[0] ?? null) : row.purchase;
  return { ...row, participants, purchase, claimed_units: claimed, remaining_units: Math.max(0, row.total_units - claimed) };
}

function check<T>(res: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (res.error) {
    const code =
      res.error.code === "42501"
        ? "forbidden"
        : res.error.code === "P0002"
          ? "not_found"
          : res.error.code === "P0001"
            ? "conflict"
            : "invalid";
    throw new ApiError(res.error.message, code);
  }
  return res.data as T;
}

export function createSupabaseApi(url: string, anonKey: string): DataApi & { client: SupabaseClient } {
  const sb = createClient(url, anonKey);

  async function uidOrThrow() {
    const { data } = await sb.auth.getUser();
    if (!data.user) throw new ApiError("Please sign in.", "unauthorized");
    return data.user.id;
  }

  const api: DataApi & { client: SupabaseClient } = {
    kind: "supabase",
    client: sb,

    async getSession() {
      const { data } = await sb.auth.getUser();
      if (!data.user) return null;
      const user = check(await sb.from("profiles").select("*").eq("id", data.user.id).single()) as Profile;
      const m = check(
        await sb.from("coworking_memberships").select("space:coworking_spaces(*)").eq("user_id", data.user.id).limit(1).maybeSingle(),
      ) as { space: { id: string; name: string; city: string } } | null;
      if (!m) throw new ApiError("Your account isn't a member of a coworking space yet. Ask a space admin to add you.", "forbidden");
      return { user, space: m.space };
    },

    async signOut() {
      await sb.auth.signOut();
    },

    async listMembers(spaceId) {
      const rows = check(await sb.from("coworking_memberships").select("profile:profiles(*)").eq("space_id", spaceId)) as unknown as {
        profile: Profile;
      }[];
      return rows.map((r) => r.profile);
    },

    async updateProfile(patch) {
      const id = await uidOrThrow();
      return check(await sb.from("profiles").update(patch).eq("id", id).select().single()) as Profile;
    },

    async getPrefs() {
      const id = await uidOrThrow();
      return check(await sb.from("notification_prefs").select("*").eq("user_id", id).single());
    },

    async updatePrefs(patch) {
      const id = await uidOrThrow();
      return check(await sb.from("notification_prefs").update(patch).eq("user_id", id).select().single());
    },

    async listRequests(spaceId) {
      const rows = check(await sb.from("sharing_requests").select(REQUEST_SELECT).eq("space_id", spaceId)) as unknown as Row[];
      return rows.map(toView);
    },

    async getRequest(id) {
      const row = check(await sb.from("sharing_requests").select(REQUEST_SELECT).eq("id", id).maybeSingle()) as unknown as Row | null;
      if (!row) throw new ApiError("Request not found.", "not_found");
      return toView(row);
    },

    async createRequest(spaceId, i) {
      const id = check(
        await sb.rpc("create_request", {
          p_space: spaceId,
          p_item_name: i.item_name,
          p_description: i.description,
          p_category: i.category,
          p_image_url: i.image_url,
          p_total_price_cents: i.total_price_cents,
          p_share_mode: i.share_mode,
          p_total_units: i.total_units,
          p_unit_label: i.unit_label,
          p_creator_units: i.creator_units,
          p_deadline: i.deadline,
          p_store: i.store,
          p_notes: i.notes,
        }),
      ) as string;
      return api.getRequest(id);
    },

    async joinRequest(id, units) {
      check(await sb.rpc("join_request", { p_request: id, p_units: units }));
      return api.getRequest(id);
    },
    async leaveRequest(id) {
      check(await sb.rpc("leave_request", { p_request: id }));
      return api.getRequest(id);
    },
    async startPurchase(id) {
      check(await sb.rpc("start_purchase", { p_request: id }));
      return api.getRequest(id);
    },
    async completePurchase(id, cents, note) {
      check(await sb.rpc("complete_purchase", { p_request: id, p_actual_cents: cents, p_note: note }));
      return api.getRequest(id);
    },
    async cancelRequest(id) {
      check(await sb.rpc("cancel_request", { p_request: id }));
      return api.getRequest(id);
    },
    async setPaid(id, userId, paid) {
      check(await sb.rpc("set_paid", { p_request: id, p_user: userId, p_paid: paid }));
      return api.getRequest(id);
    },

    async listMessages(requestId) {
      return check(await sb.from("request_messages").select("*").eq("request_id", requestId).order("created_at"));
    },
    async sendMessage(requestId, body) {
      const user_id = await uidOrThrow();
      return check(await sb.from("request_messages").insert({ request_id: requestId, user_id, body: body.trim() }).select().single());
    },

    async listNotifications() {
      return check(await sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(100));
    },
    async markNotificationRead(id) {
      check(await sb.from("notifications").update({ read: true }).eq("id", id));
    },
    async markAllNotificationsRead() {
      const id = await uidOrThrow();
      check(await sb.from("notifications").update({ read: true }).eq("user_id", id).eq("read", false));
    },

    async runMaintenance() {
      // Normally scheduled with pg_cron; calling it from clients is harmless (idempotent).
      await sb.rpc("run_maintenance");
    },

    subscribe(handler) {
      const map: Record<string, Table> = {
        sharing_requests: "requests",
        request_participants: "participants",
        request_messages: "messages",
        notifications: "notifications",
        purchase_records: "purchases",
      };
      const channel = sb.channel("sharebite");
      for (const [table, key] of Object.entries(map)) {
        channel.on("postgres_changes", { event: "*", schema: "public", table }, (payload) => {
          const e: RealtimeEvent = {
            tables: [key],
            notifications: table === "notifications" && payload.eventType === "INSERT" ? [payload.new as AppNotification] : [],
          };
          handler(e);
        });
      }
      channel.subscribe();
      return () => void sb.removeChannel(channel);
    },
  };
  return api;
}
