export type ID = string;

export type RequestStatus = "open" | "fully_matched" | "purchasing" | "completed" | "cancelled" | "expired";

export type Category = "food" | "beverages" | "groceries" | "office" | "household" | "snacks" | "other";

/** "percent": the item is split in % (total_units = 100). "quantity": split in discrete units (e.g. 12 eggs). */
export type ShareMode = "percent" | "quantity";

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

export interface CoworkingSpace {
  id: ID;
  name: string;
  city: string;
}

export interface Membership {
  user_id: ID;
  space_id: ID;
  role: "member" | "admin";
  joined_at: string;
}

export interface NotificationPrefs {
  new_requests: boolean;
  joins: boolean;
  matched: boolean;
  purchases: boolean;
  cancellations: boolean;
  deadlines: boolean;
  messages: boolean;
  browser_push: boolean;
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
  | "message";

export type NotificationParams = Record<string, string | number | boolean | null>;

export interface AppNotification {
  id: ID;
  user_id: ID;
  request_id: ID | null;
  actor_id: ID | null;
  type: NotificationType;
  /** English fallback text (always present). */
  title: string;
  body: string;
  /** Structured values so each client renders the notification in its own language. */
  params?: NotificationParams | null;
  read: boolean;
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

export type ParticipantView = Participant & { profile: Profile };

/** A request joined with everything the UI needs to render it. */
export interface RequestView extends SharingRequest {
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
