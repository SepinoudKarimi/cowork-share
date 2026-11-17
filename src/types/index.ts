export type ID = string;

/* ───────────────────────────── Spaces ───────────────────────────── */

export type SpaceType = "household" | "coworking" | "university" | "family" | "neighborhood" | "friends" | "office" | "community" | "other";

export type SpaceRole = "owner" | "admin" | "member";
/** private: invite-only and hidden. discoverable: listed in "Discover", members still need to join. */
export type SpaceVisibility = "private" | "discoverable";
/** open: a valid invite (or discovery) joins instantly. approval: an owner/admin must approve. */
export type JoinPolicy = "open" | "approval";

export interface Space {
  id: ID;
  name: string;
  description: string;
  type: SpaceType;
  /** Avatar: an emoji on a coloured tile (no upload needed); optional cover image as data/URL. */
  emoji: string;
  color: string;
  cover_url: string | null;
  /** Default language for the Space's shared content; members still choose their own UI language. */
  language: string;
  /** ISO 4217 code used for every request in the Space. */
  currency: string;
  location: string | null;
  visibility: SpaceVisibility;
  join_policy: JoinPolicy;
  archived_at: string | null;
  created_by: ID;
  created_at: string;
}

export interface Membership {
  space_id: ID;
  user_id: ID;
  role: SpaceRole;
  joined_at: string;
}

export interface SpaceInvite {
  id: ID;
  space_id: ID;
  code: string;
  created_by: ID;
  created_at: string;
  expires_at: string | null;
  max_uses: number | null;
  uses: number;
  revoked_at: string | null;
}

export type InviteStatus = "active" | "expired" | "revoked" | "exhausted";

export interface JoinRequest {
  id: ID;
  space_id: ID;
  user_id: ID;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  decided_by: ID | null;
  decided_at: string | null;
}

/** A Space as seen in "My Spaces". */
export interface SpaceSummary extends Space {
  role: SpaceRole;
  member_count: number;
  open_requests: number;
  my_active_requests: number;
  /** Join requests waiting for approval (only counted for owners/admins). */
  pending_join_requests: number;
}

/** Public preview shown before joining (invite or discovery) — never leaks requests or members. */
export interface SpacePreview {
  id: ID;
  name: string;
  description: string;
  type: SpaceType;
  emoji: string;
  color: string;
  location: string | null;
  member_count: number;
  join_policy: JoinPolicy;
  /** For invite previews. */
  invite_status?: InviteStatus;
  already_member: boolean;
  pending_request: boolean;
}

export interface MemberStats {
  completed_shares: number;
  active_shares: number;
  requests_created: number;
}

export interface MemberView extends Membership {
  profile: Profile;
  stats: MemberStats;
}

export interface SpaceDetail {
  space: Space;
  role: SpaceRole;
  members: MemberView[];
  /** Only for owners/admins. */
  invites: SpaceInvite[];
  join_requests: (JoinRequest & { profile: Profile })[];
}

export interface SpaceActivity {
  id: string;
  kind: "request_created" | "request_matched" | "request_completed" | "member_joined";
  space_id: ID;
  actor: Profile | null;
  request_id: ID | null;
  item_name: string | null;
  created_at: string;
}

export interface CreateSpaceInput {
  name: string;
  description: string;
  type: SpaceType;
  emoji: string;
  color: string;
  cover_url: string | null;
  language: string;
  currency: string;
  location: string | null;
  visibility: SpaceVisibility;
  join_policy: JoinPolicy;
}

/* ───────────────────────────── Requests ───────────────────────────── */

export type RequestStatus = "open" | "fully_matched" | "purchasing" | "completed" | "cancelled" | "expired";

export type Category = "food" | "beverages" | "groceries" | "office" | "household" | "snacks" | "other";

/**
 * How an item is divided. `total_units` is always an integer in the mode's base unit:
 *  percent → 100 parts · quantity → items · weight → grams · volume → millilitres · equal → portions.
 */
export type ShareMode = "percent" | "quantity" | "weight" | "volume" | "equal";

export interface Profile {
  id: ID;
  full_name: string;
  avatar_color: string;
  title: string;
  bio: string;
  /** Preferred UI language (en | fa | de); null = follow the device. */
  locale?: string | null;
  created_at: string;
}

export interface SharingRequest {
  id: ID;
  space_id: ID;
  creator_id: ID;
  item_name: string;
  description: string;
  category: Category;
  image_url: string | null;
  total_price_cents: number;
  currency: string;
  share_mode: ShareMode;
  total_units: number;
  unit_label: string;
  deadline: string;
  store: string | null;
  notes: string | null;
  status: RequestStatus;
  purchaser_id: ID | null;
  deadline_reminder_sent: boolean;
  created_at: string;
  updated_at: string;
}

export interface Participant {
  request_id: ID;
  user_id: ID;
  units: number;
  is_creator: boolean;
  has_paid: boolean;
  joined_at: string;
}

export interface Message {
  id: ID;
  request_id: ID;
  user_id: ID;
  body: string;
  created_at: string;
}

export interface PurchaseRecord {
  id: ID;
  request_id: ID;
  purchaser_id: ID;
  actual_total_cents: number;
  purchased_at: string;
  note: string | null;
}

export type ParticipantView = Participant & { profile: Profile; is_member: boolean };

/** A request joined with everything the UI needs to render it. */
export interface RequestView extends SharingRequest {
  space: Pick<Space, "id" | "name" | "emoji" | "color">;
  creator: Profile;
  participants: ParticipantView[];
  claimed_units: number;
  remaining_units: number;
  purchase: PurchaseRecord | null;
}

export interface CreateRequestInput {
  item_name: string;
  description: string;
  category: Category;
  image_url: string | null;
  total_price_cents: number;
  share_mode: ShareMode;
  total_units: number;
  unit_label: string;
  creator_units: number;
  deadline: string;
  store: string | null;
  notes: string | null;
}

export interface RequestFilters {
  search?: string;
  category?: Category | "all";
  status?: RequestStatus | "active" | "all";
  minAvailablePct?: number;
  maxPriceCents?: number | null;
  deadline?: "any" | "today" | "24h" | "week";
  sort?: "deadline" | "newest" | "price_asc" | "available";
}

/** A saved item template for one-tap re-creation (favorites & recurring purchases). */
export interface FavoriteItem {
  id: ID;
  user_id: ID;
  item_name: string;
  category: Category;
  share_mode: ShareMode;
  total_units: number;
  unit_label: string;
  total_price_cents: number;
  store: string | null;
  created_at: string;
}

/* ───────────────────────────── Notifications ───────────────────────────── */

export type NotificationType =
  | "new_request"
  | "joined"
  | "left"
  | "fully_matched"
  | "purchasing"
  | "purchase_confirmed"
  | "cancelled"
  | "expired"
  | "deadline_soon"
  | "message"
  | "member_joined"
  | "join_request"
  | "join_approved"
  | "join_rejected"
  | "role_changed"
  | "member_removed"
  | "digest";

export type NotificationParams = Record<string, string | number | boolean | null>;

/** critical: about a purchase you're part of · membership: about your Spaces · discovery: optional new opportunities. */
export type NotificationPriority = "critical" | "membership" | "discovery";

export interface AppNotification {
  id: ID;
  user_id: ID;
  space_id: ID | null;
  request_id: ID | null;
  actor_id: ID | null;
  type: NotificationType;
  priority: NotificationPriority;
  /** English fallback text (always present). */
  title: string;
  body: string;
  /** Structured values so each client renders the notification in its own language. */
  params?: NotificationParams | null;
  /** Delivered during quiet hours: kept in the inbox, but no toast or push. */
  silent: boolean;
  read: boolean;
  created_at: string;
}

export type NotificationTopic = "new_requests" | "joins" | "matched" | "purchases" | "messages" | "deadlines" | "membership";

export interface NotificationPrefs {
  /** Per-topic switches. */
  new_requests: boolean;
  joins: boolean;
  matched: boolean;
  purchases: boolean;
  messages: boolean;
  deadlines: boolean;
  membership: boolean;
  /** Only announce new requests in these categories (empty = all categories). */
  followed_categories: Category[];
  /** Only critical updates about my own purchases (plus membership). */
  important_only: boolean;
  /** instant: as they happen · digest: discovery notifications bundled once a day. */
  frequency: "instant" | "digest";
  digest_hour: number;
  quiet_hours: { enabled: boolean; start: string; end: string };
  browser_push: boolean;
}

/** all · important (critical + membership only) · muted (critical only). */
export type SpaceNotificationLevel = "all" | "important" | "muted";
