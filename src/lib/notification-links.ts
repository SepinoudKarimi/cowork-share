import type { AppNotification } from "@/types";

/** Where a notification leads: the request, the Space's members page (join requests), or the Space. */
export function notificationTarget(n: Pick<AppNotification, "type" | "space_id" | "request_id">) {
  if (!n.space_id) return null;
  if (n.type === "member_removed" || n.type === "join_rejected") return { to: "/spaces" as const };
  if (n.request_id)
    return { to: "/spaces/$spaceId/requests/$requestId" as const, params: { spaceId: n.space_id, requestId: n.request_id } };
  if (n.type === "join_request" || n.type === "member_joined")
    return { to: "/spaces/$spaceId/members" as const, params: { spaceId: n.space_id } };
  if (n.type === "digest") return { to: "/spaces/$spaceId/requests" as const, params: { spaceId: n.space_id } };
  return { to: "/spaces/$spaceId/dashboard" as const, params: { spaceId: n.space_id } };
}
