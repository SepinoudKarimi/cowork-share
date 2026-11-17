import type {
  Category,
  NotificationPrefs,
  NotificationPriority,
  NotificationTopic,
  NotificationType,
  SpaceNotificationLevel,
} from "@/types";

export const DEFAULT_PREFS: NotificationPrefs = {
  new_requests: true,
  joins: true,
  matched: true,
  purchases: true,
  messages: true,
  deadlines: true,
  membership: true,
  followed_categories: [],
  important_only: false,
  frequency: "instant",
  digest_hour: 18,
  quiet_hours: { enabled: false, start: "22:00", end: "07:00" },
  browser_push: false,
};

export const TOPIC_OF: Record<NotificationType, NotificationTopic> = {
  new_request: "new_requests",
  digest: "new_requests",
  joined: "joins",
  left: "joins",
  fully_matched: "matched",
  purchasing: "purchases",
  purchase_confirmed: "purchases",
  cancelled: "purchases",
  expired: "purchases",
  message: "messages",
  deadline_soon: "deadlines",
  member_joined: "membership",
  join_request: "membership",
  join_approved: "membership",
  join_rejected: "membership",
  role_changed: "membership",
  member_removed: "membership",
};

/**
 * critical: affects a purchase you're part of (always distinguishable, never batched into a digest)
 * membership: about your access to a Space
 * discovery: optional new opportunities (new requests, digests)
 */
export function priorityOf(type: NotificationType): NotificationPriority {
  if (type === "new_request" || type === "digest") return "discovery";
  if (TOPIC_OF[type] === "membership") return "membership";
  return "critical";
}

/** Minutes since midnight for "HH:MM". */
function minutes(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

/** Quiet hours may wrap midnight (22:00 → 07:00). `now` is evaluated in the device's local time. */
export function isInQuietHours(q: NotificationPrefs["quiet_hours"], now: Date) {
  if (!q.enabled) return false;
  const start = minutes(q.start);
  const end = minutes(q.end);
  const cur = now.getHours() * 60 + now.getMinutes();
  if (start === end) return false;
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
}

export type DeliveryDecision =
  /** Drop it entirely. */
  | { deliver: false; reason: "topic_off" | "space_muted" | "important_only" | "category_not_followed" | "duplicate" }
  /** Put it in the inbox; `silent` = no toast/push (quiet hours). */
  | { deliver: true; mode: "inbox"; silent: boolean }
  /** Hold for the daily digest. */
  | { deliver: true; mode: "digest" };

export interface DeliveryContext {
  type: NotificationType;
  category?: Category | null;
  prefs: NotificationPrefs;
  spaceLevel: SpaceNotificationLevel;
  now: Date;
  /** dedupe key already delivered to this user (e.g. same reminder twice). */
  duplicate?: boolean;
}

/**
 * The single place that decides whether and how a notification reaches a member.
 * Applied server-side at fan-out time (demo backend; `notify_users` in SQL).
 */
export function decideDelivery(ctx: DeliveryContext): DeliveryDecision {
  const { type, prefs, spaceLevel, now } = ctx;
  const priority = priorityOf(type);
  if (ctx.duplicate) return { deliver: false, reason: "duplicate" };
  if (!prefs[TOPIC_OF[type]]) return { deliver: false, reason: "topic_off" };

  if (priority === "discovery") {
    if (spaceLevel !== "all") return { deliver: false, reason: "space_muted" };
    if (prefs.important_only) return { deliver: false, reason: "important_only" };
    if (type === "new_request" && prefs.followed_categories.length && (!ctx.category || !prefs.followed_categories.includes(ctx.category)))
      return { deliver: false, reason: "category_not_followed" };
    if (prefs.frequency === "digest" && type === "new_request") return { deliver: true, mode: "digest" };
  }
  // Muted Spaces still deliver critical updates about purchases you're part of.
  if (priority === "membership" && spaceLevel === "muted") return { deliver: false, reason: "space_muted" };

  return { deliver: true, mode: "inbox", silent: isInQuietHours(prefs.quiet_hours, now) };
}

/** Is it time to send today's digest? (once per day, at/after the chosen hour) */
export function digestDue(prefs: NotificationPrefs, lastDigestDay: string | null, now: Date) {
  if (prefs.frequency !== "digest") return false;
  const today = now.toISOString().slice(0, 10);
  return now.getHours() >= prefs.digest_hour && lastDigestDay !== today;
}
