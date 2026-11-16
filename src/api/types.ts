import type { AppNotification, CoworkingSpace, CreateRequestInput, Message, NotificationPrefs, Profile, RequestView } from "@/types";

/** Tables a realtime event can touch; the client maps these to query keys to refetch. */
export type Table = "requests" | "participants" | "messages" | "notifications" | "profiles" | "purchases" | "prefs";

export interface RealtimeEvent {
  tables: Table[];
  /** Notifications created by this change (already filtered per recipient by the server). */
  notifications: AppNotification[];
}

export interface Session {
  user: Profile;
  space: CoworkingSpace;
}

/**
 * The contract every backend implements. The UI only talks to this interface,
 * so the local demo backend and Supabase are interchangeable.
 * Every mutation is authorized on the server side (membership + role checks).
 */
export interface DataApi {
  readonly kind: "demo" | "supabase";

  getSession(): Promise<Session | null>;
  /** Demo only: the members you can sign in as. */
  listDemoMembers?(): Promise<Profile[]>;
  /** Demo only: sign in / act as another member (to try the multi-member flow). */
  switchUser?(userId: string): Promise<void>;
  /** Demo only: wipe local data and restore the sample data set. */
  resetDemo?(): Promise<void>;
  signOut(): Promise<void>;

  listMembers(spaceId: string): Promise<Profile[]>;
  updateProfile(patch: Partial<Pick<Profile, "full_name" | "title" | "bio" | "avatar_color" | "locale">>): Promise<Profile>;
  getPrefs(): Promise<NotificationPrefs>;
  updatePrefs(patch: Partial<NotificationPrefs>): Promise<NotificationPrefs>;

  listRequests(spaceId: string): Promise<RequestView[]>;
  getRequest(id: string): Promise<RequestView>;
  createRequest(spaceId: string, input: CreateRequestInput): Promise<RequestView>;
  /** Claim (or change) the caller's share. Atomic: fails if not enough remains. */
  joinRequest(id: string, units: number): Promise<RequestView>;
  leaveRequest(id: string): Promise<RequestView>;
  /** A participant volunteers to buy the item: fully_matched → purchasing. */
  startPurchase(id: string): Promise<RequestView>;
  /** The purchaser (or creator) confirms the purchase with the actual receipt total. */
  completePurchase(id: string, actualTotalCents: number, note: string | null): Promise<RequestView>;
  cancelRequest(id: string): Promise<RequestView>;
  setPaid(id: string, userId: string, paid: boolean): Promise<RequestView>;

  listMessages(requestId: string): Promise<Message[]>;
  sendMessage(requestId: string, body: string): Promise<Message>;

  listNotifications(): Promise<AppNotification[]>;
  markNotificationRead(id: string): Promise<void>;
  markAllNotificationsRead(): Promise<void>;

  /** Expire overdue requests and send deadline reminders. Idempotent. (pg_cron in Supabase.) */
  runMaintenance(): Promise<void>;

  subscribe(handler: (e: RealtimeEvent) => void): () => void;
}

export type ApiErrorCode = "unauthorized" | "forbidden" | "not_found" | "conflict" | "invalid";

/**
 * Errors carry a translation `key` (+ `params`) so every client shows them in its own language.
 * `message` is the English fallback for logs and for backends that only return text.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    public code: ApiErrorCode = "invalid",
    public key?: string,
    public params?: Record<string, string | number>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
