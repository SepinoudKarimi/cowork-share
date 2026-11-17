import type {
  AppNotification,
  CreateRequestInput,
  CreateSpaceInput,
  FavoriteItem,
  Message,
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

/** Tables a realtime event can touch; the client maps these to query keys to refetch. */
export type Table =
  | "spaces"
  | "memberships"
  | "invites"
  | "requests"
  | "participants"
  | "messages"
  | "notifications"
  | "profiles"
  | "purchases"
  | "prefs"
  | "favorites";

export interface RealtimeEvent {
  tables: Table[];
  /** Notifications created by this change (already filtered per recipient by the server). */
  notifications: AppNotification[];
}

export interface Session {
  user: Profile;
}

export type JoinResult =
  | { status: "joined"; space_id: string }
  | { status: "pending"; space_id: string }
  | { status: "member"; space_id: string };

export interface CreateInviteInput {
  expiresInDays: number | null;
  maxUses: number | null;
}

export type FavoriteInput = Omit<FavoriteItem, "id" | "user_id" | "created_at">;

/**
 * The contract every backend implements. The UI only talks to this interface,
 * so the local demo backend and Supabase are interchangeable.
 * Every call is authorized server-side: Space membership and role are checked on each read and write.
 */
export interface DataApi {
  readonly kind: "demo" | "supabase";

  /* Session */
  getSession(): Promise<Session | null>;
  /** Demo only: the people you can sign in as. */
  listDemoMembers?(): Promise<Profile[]>;
  /** Demo only: sign in / act as another member. */
  switchUser?(userId: string): Promise<void>;
  /** Demo only: wipe local data and restore the sample data set. */
  resetDemo?(): Promise<void>;
  signOut(): Promise<void>;

  /* Profile & preferences */
  updateProfile(patch: Partial<Pick<Profile, "full_name" | "title" | "bio" | "avatar_color" | "locale">>): Promise<Profile>;
  getPrefs(): Promise<NotificationPrefs>;
  updatePrefs(patch: Partial<NotificationPrefs>): Promise<NotificationPrefs>;
  listSpaceLevels(): Promise<Record<string, SpaceNotificationLevel>>;
  setSpaceLevel(spaceId: string, level: SpaceNotificationLevel): Promise<void>;
  listFavorites(): Promise<FavoriteItem[]>;
  saveFavorite(input: FavoriteInput): Promise<FavoriteItem>;
  deleteFavorite(id: string): Promise<void>;

  /* Spaces */
  listMySpaces(): Promise<SpaceSummary[]>;
  getSpace(spaceId: string): Promise<SpaceDetail>;
  createSpace(input: CreateSpaceInput): Promise<Space>;
  updateSpace(spaceId: string, patch: Partial<CreateSpaceInput>): Promise<Space>;
  setSpaceArchived(spaceId: string, archived: boolean): Promise<Space>;
  deleteSpace(spaceId: string): Promise<void>;
  leaveSpace(spaceId: string): Promise<void>;
  listDiscoverableSpaces(): Promise<SpacePreview[]>;
  listSpaceActivity(spaceId: string): Promise<SpaceActivity[]>;

  /* Invitations & membership */
  previewInvite(code: string): Promise<SpacePreview>;
  joinWithCode(code: string): Promise<JoinResult>;
  requestToJoin(spaceId: string): Promise<JoinResult>;
  createInvite(spaceId: string, input: CreateInviteInput): Promise<SpaceInvite>;
  revokeInvite(inviteId: string): Promise<void>;
  decideJoinRequest(requestId: string, approve: boolean): Promise<void>;
  setMemberRole(spaceId: string, userId: string, role: Exclude<SpaceRole, "owner">): Promise<void>;
  removeMember(spaceId: string, userId: string): Promise<void>;
  transferOwnership(spaceId: string, userId: string): Promise<void>;

  /* Requests (every request belongs to exactly one Space) */
  listRequests(spaceId: string): Promise<RequestView[]>;
  /** Requests across all my (non-archived) Spaces — for the global dashboard and activity. */
  listAllRequests(): Promise<RequestView[]>;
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
  markAllNotificationsRead(spaceId?: string): Promise<void>;

  /** Expire overdue requests, send deadline reminders and digests. Idempotent. (pg_cron in Supabase.) */
  runMaintenance(): Promise<void>;

  subscribe(handler: (e: RealtimeEvent) => void): () => void;
}

export type ApiErrorCode = "unauthorized" | "forbidden" | "not_found" | "conflict" | "invalid" | "rate_limited";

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
