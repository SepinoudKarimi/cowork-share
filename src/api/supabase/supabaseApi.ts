/**
 * Supabase backend. Reads go through RLS-protected tables (members only see their Spaces); every
 * write calls a SECURITY DEFINER function (supabase/migrations) that checks membership + role and
 * locks the rows it changes, so joins are atomic and cross-Space access is impossible.
 * SQL functions raise errors whose message is an i18n key (e.g. "onlyAvailable"), mapped to ApiError.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ApiError, type ApiErrorCode, type DataApi, type JoinResult, type RealtimeEvent, type Table } from "@/api/types";
import { DEFAULT_PREFS } from "@/lib/notification-policy";
import { claimedUnits } from "@/lib/share-math";
import type {
  AppNotification,
  FavoriteItem,
  MemberView,
  NotificationPrefs,
  Profile,
  RequestView,
  Space,
  SpaceActivity,
  SpaceDetail,
  SpaceInvite,
  SpaceNotificationLevel,
  SpacePreview,
  SpaceRole,
  SpaceSummary,
} from "@/types";

const REQUEST_SELECT =
  "*, space:spaces(id, name, emoji, color), creator:profiles!sharing_requests_creator_id_fkey(*), participants:request_participants(*, profile:profiles(*)), purchase:purchase_records(*)";

type Row = Omit<RequestView, "claimed_units" | "remaining_units" | "purchase" | "participants"> & {
  participants: Omit<RequestView["participants"][number], "is_member">[];
  purchase: RequestView["purchase"] | RequestView["purchase"][];
};

function toView(row: Row, memberIds?: Set<string>): RequestView {
  const participants = [...row.participants]
    .sort((a, b) => Number(b.is_creator) - Number(a.is_creator) || a.joined_at.localeCompare(b.joined_at))
    .map((p) => ({ ...p, is_member: memberIds ? memberIds.has(p.user_id) : true }));
  const claimed = claimedUnits(participants);
  const purchase = Array.isArray(row.purchase) ? (row.purchase[0] ?? null) : row.purchase;
  return { ...row, participants, purchase, claimed_units: claimed, remaining_units: Math.max(0, row.total_units - claimed) };
}

const KEY_RE = /^[a-z][A-Za-z]+$/;

function codeFor(pgCode?: string): ApiErrorCode {
  if (pgCode === "42501") return "forbidden";
  if (pgCode === "P0002") return "not_found";
  if (pgCode === "P0001") return "conflict";
  if (pgCode === "P0429") return "rate_limited";
  return "invalid";
}

function check<T>(res: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (res.error) {
    const key = KEY_RE.test(res.error.message) ? res.error.message : undefined;
    throw new ApiError(res.error.message, codeFor(res.error.code), key);
  }
  return res.data as T;
}

/** RPCs that must commit even on failure (invite lookups) return { error } instead of raising. */
function checkJson<T>(value: T | { error: string }): T {
  if (value && typeof value === "object" && "error" in value) {
    const key = (value as { error: string }).error;
    throw new ApiError(key, key === "inviteInvalid" ? "not_found" : "conflict", key);
  }
  return value as T;
}

interface PrefsRow extends Omit<NotificationPrefs, "quiet_hours"> {
  quiet_enabled: boolean;
  quiet_start: string;
  quiet_end: string;
}

const fromPrefsRow = (r: PrefsRow): NotificationPrefs => ({
  ...DEFAULT_PREFS,
  ...r,
  quiet_hours: { enabled: r.quiet_enabled, start: r.quiet_start.slice(0, 5), end: r.quiet_end.slice(0, 5) },
});

function toPrefsRow(p: Partial<NotificationPrefs>) {
  const { quiet_hours, ...rest } = p;
  return {
    ...rest,
    ...(quiet_hours ? { quiet_enabled: quiet_hours.enabled, quiet_start: quiet_hours.start, quiet_end: quiet_hours.end } : {}),
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  };
}

export function createSupabaseApi(url: string, anonKey: string): DataApi & { client: SupabaseClient } {
  const sb = createClient(url, anonKey);

  async function uid() {
    const { data } = await sb.auth.getUser();
    if (!data.user) throw new ApiError("Please sign in.", "unauthorized", "unauthorized");
    return data.user.id;
  }

  async function rpc<T = void>(fn: string, args?: Record<string, unknown>): Promise<T> {
    return check(await sb.rpc(fn, args)) as T;
  }

  async function memberIdsOf(spaceId: string) {
    const rows = check(await sb.from("space_memberships").select("user_id").eq("space_id", spaceId)) as { user_id: string }[];
    return new Set(rows.map((r) => r.user_id));
  }

  const api: DataApi & { client: SupabaseClient } = {
    kind: "supabase",
    client: sb,

    async getSession() {
      const { data } = await sb.auth.getUser();
      if (!data.user) return null;
      const user = check(await sb.from("profiles").select("*").eq("id", data.user.id).single()) as Profile;
      return { user };
    },

    async signOut() {
      await sb.auth.signOut();
    },

    async updateProfile(patch) {
      const id = await uid();
      return check(await sb.from("profiles").update(patch).eq("id", id).select().single()) as Profile;
    },

    async getPrefs() {
      const id = await uid();
      return fromPrefsRow(check(await sb.from("notification_prefs").select("*").eq("user_id", id).single()) as PrefsRow);
    },

    async updatePrefs(patch) {
      const id = await uid();
      return fromPrefsRow(
        check(await sb.from("notification_prefs").update(toPrefsRow(patch)).eq("user_id", id).select().single()) as PrefsRow,
      );
    },

    async listSpaceLevels() {
      const rows = check(await sb.from("space_notification_prefs").select("space_id, level")) as {
        space_id: string;
        level: SpaceNotificationLevel;
      }[];
      return Object.fromEntries(rows.map((r) => [r.space_id, r.level]));
    },

    async setSpaceLevel(spaceId, level) {
      await rpc("set_space_level", { p_space: spaceId, p_level: level });
    },

    async listFavorites() {
      return check(await sb.from("favorite_items").select("*").order("created_at", { ascending: false })) as FavoriteItem[];
    },

    async saveFavorite(input) {
      const user_id = await uid();
      return check(
        await sb
          .from("favorite_items")
          .upsert({ ...input, user_id }, { onConflict: "user_id,item_name" })
          .select()
          .single(),
      ) as FavoriteItem;
    },

    async deleteFavorite(id) {
      check(await sb.from("favorite_items").delete().eq("id", id));
    },

    async listMySpaces() {
      const me = await uid();
      const rows = check(
        await sb
          .from("space_memberships")
          .select("role, space:spaces(*, members:space_memberships(count), requests:sharing_requests(id, status))")
          .eq("user_id", me),
      ) as unknown as { role: SpaceRole; space: Space & { members: { count: number }[]; requests: { id: string; status: string }[] } }[];
      return rows
        .map(
          ({ role, space: { members, requests, ...s } }): SpaceSummary => ({
            ...s,
            role,
            member_count: members[0]?.count ?? 0,
            open_requests: requests.filter((r) => r.status === "open").length,
            my_active_requests: 0,
            pending_join_requests: 0,
          }),
        )
        .sort((a, b) => Number(!!a.archived_at) - Number(!!b.archived_at) || a.name.localeCompare(b.name));
    },

    async getSpace(spaceId) {
      const me = await uid();
      const space = check(await sb.from("spaces").select("*").eq("id", spaceId).maybeSingle()) as Space | null;
      const memberships = check(
        await sb.from("space_memberships").select("*, profile:profiles(*)").eq("space_id", spaceId),
      ) as (MemberView & {
        profile: Profile;
      })[];
      const mine = memberships.find((m) => m.user_id === me);
      if (!space || !mine) throw new ApiError("Space not found.", "not_found", "spaceNotFound");
      const invites = (check(
        await sb.from("space_invites").select("*").eq("space_id", spaceId).order("created_at", { ascending: false }),
      ) ?? []) as SpaceInvite[];
      const joinRequests = check(
        await sb.from("space_join_requests").select("*, profile:profiles(*)").eq("space_id", spaceId).eq("status", "pending"),
      ) as SpaceDetail["join_requests"];
      return {
        space,
        role: mine.role,
        members: memberships.map((m) => ({ ...m, stats: { completed_shares: 0, active_shares: 0, requests_created: 0 } })),
        invites,
        join_requests: mine.role === "member" ? [] : joinRequests,
      };
    },

    async createSpace(input) {
      const id = await rpc<string>("create_space", {
        p_name: input.name,
        p_description: input.description,
        p_type: input.type,
        p_emoji: input.emoji,
        p_color: input.color,
        p_cover_url: input.cover_url,
        p_language: input.language,
        p_currency: input.currency,
        p_location: input.location,
        p_visibility: input.visibility,
        p_join_policy: input.join_policy,
      });
      return check(await sb.from("spaces").select("*").eq("id", id).single()) as Space;
    },

    async updateSpace(spaceId, patch) {
      await rpc("update_space", { p_space: spaceId, p_patch: patch });
      return check(await sb.from("spaces").select("*").eq("id", spaceId).single()) as Space;
    },

    async setSpaceArchived(spaceId, archived) {
      await rpc("set_space_archived", { p_space: spaceId, p_archived: archived });
      return check(await sb.from("spaces").select("*").eq("id", spaceId).single()) as Space;
    },

    async deleteSpace(spaceId) {
      await rpc("delete_space", { p_space: spaceId });
    },

    async leaveSpace(spaceId) {
      await rpc("leave_space", { p_space: spaceId });
    },

    async listDiscoverableSpaces() {
      const me = await uid();
      const rows = check(
        await sb.from("spaces").select("*, members:space_memberships(user_id)").eq("visibility", "discoverable").is("archived_at", null),
      ) as (Space & { members: { user_id: string }[] })[];
      return rows
        .filter((s) => !s.members.some((m) => m.user_id === me))
        .map(
          ({ members, ...s }): SpacePreview => ({
            id: s.id,
            name: s.name,
            description: s.description,
            type: s.type,
            emoji: s.emoji,
            color: s.color,
            location: s.location,
            member_count: members.length,
            join_policy: s.join_policy,
            already_member: false,
            pending_request: false,
          }),
        );
    },

    async listSpaceActivity(spaceId) {
      const reqs = await api.listRequests(spaceId);
      const items: SpaceActivity[] = reqs.map((r) => ({
        id: `c-${r.id}`,
        kind: "request_created",
        space_id: spaceId,
        actor: r.creator,
        request_id: r.id,
        item_name: r.item_name,
        created_at: r.created_at,
      }));
      return items.sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 25);
    },

    async previewInvite(code) {
      return checkJson(await rpc<SpacePreview | { error: string }>("preview_invite", { p_code: code }));
    },

    async joinWithCode(code) {
      return checkJson(await rpc<JoinResult | { error: string }>("join_with_code", { p_code: code }));
    },

    async requestToJoin(spaceId) {
      return rpc<JoinResult>("request_to_join", { p_space: spaceId });
    },

    async createInvite(spaceId, input) {
      return rpc<SpaceInvite>("create_invite", { p_space: spaceId, p_expires_in_days: input.expiresInDays, p_max_uses: input.maxUses });
    },

    async revokeInvite(inviteId) {
      await rpc("revoke_invite", { p_invite: inviteId });
    },

    async decideJoinRequest(requestId, approve) {
      await rpc("decide_join_request", { p_request: requestId, p_approve: approve });
    },

    async setMemberRole(spaceId, userId, role) {
      await rpc("set_member_role", { p_space: spaceId, p_user: userId, p_role: role });
    },

    async removeMember(spaceId, userId) {
      await rpc("remove_member", { p_space: spaceId, p_user: userId });
    },

    async transferOwnership(spaceId, userId) {
      await rpc("transfer_ownership", { p_space: spaceId, p_user: userId });
    },

    async listRequests(spaceId) {
      const rows = check(await sb.from("sharing_requests").select(REQUEST_SELECT).eq("space_id", spaceId)) as unknown as Row[];
      const members = await memberIdsOf(spaceId);
      return rows.map((r) => toView(r, members));
    },

    async listAllRequests() {
      const rows = check(await sb.from("sharing_requests").select(REQUEST_SELECT)) as unknown as Row[];
      return rows.map((r) => toView(r));
    },

    async getRequest(id) {
      const row = check(await sb.from("sharing_requests").select(REQUEST_SELECT).eq("id", id).maybeSingle()) as unknown as Row | null;
      if (!row) throw new ApiError("Request not found.", "not_found", "notFound");
      return toView(row, await memberIdsOf(row.space_id));
    },

    async createRequest(spaceId, i) {
      const id = await rpc<string>("create_request", {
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
      });
      return api.getRequest(id);
    },

    async joinRequest(id, units) {
      await rpc("join_request", { p_request: id, p_units: units });
      return api.getRequest(id);
    },
    async leaveRequest(id) {
      await rpc("leave_request", { p_request: id });
      return api.getRequest(id);
    },
    async startPurchase(id) {
      await rpc("start_purchase", { p_request: id });
      return api.getRequest(id);
    },
    async completePurchase(id, cents, note) {
      await rpc("complete_purchase", { p_request: id, p_actual_cents: cents, p_note: note });
      return api.getRequest(id);
    },
    async cancelRequest(id) {
      await rpc("cancel_request", { p_request: id });
      return api.getRequest(id);
    },
    async setPaid(id, userId, paid) {
      await rpc("set_paid", { p_request: id, p_user: userId, p_paid: paid });
      return api.getRequest(id);
    },

    async listMessages(requestId) {
      return check(await sb.from("request_messages").select("*").eq("request_id", requestId).order("created_at"));
    },
    async sendMessage(requestId, body) {
      const user_id = await uid();
      return check(await sb.from("request_messages").insert({ request_id: requestId, user_id, body: body.trim() }).select().single());
    },

    async listNotifications() {
      return check(await sb.from("notifications").select("*").order("created_at", { ascending: false }).limit(200)) as AppNotification[];
    },
    async markNotificationRead(id) {
      check(await sb.from("notifications").update({ read: true }).eq("id", id));
    },
    async markAllNotificationsRead(spaceId) {
      const id = await uid();
      let q = sb.from("notifications").update({ read: true }).eq("user_id", id).eq("read", false);
      if (spaceId) q = q.eq("space_id", spaceId);
      check(await q);
    },

    async runMaintenance() {
      // Normally scheduled with pg_cron; calling it from clients is harmless (idempotent).
      await sb.rpc("run_maintenance");
    },

    subscribe(handler) {
      const map: Record<string, Table> = {
        spaces: "spaces",
        space_memberships: "memberships",
        space_invites: "invites",
        sharing_requests: "requests",
        request_participants: "participants",
        request_messages: "messages",
        notifications: "notifications",
        purchase_records: "purchases",
        favorite_items: "favorites",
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
