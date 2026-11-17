import type { SpaceRole } from "@/types";

/**
 * Space permission matrix — the single source of truth.
 * The demo backend enforces it on every call (like the SQL functions do), and the UI only uses it
 * to decide what to show. Never rely on the UI check alone.
 */
export const PERMISSIONS = {
  "space.view": ["owner", "admin", "member"],
  "space.update": ["owner", "admin"],
  "space.archive": ["owner"],
  "space.delete": ["owner"],
  "space.leave": ["admin", "member"], // owners must transfer ownership first
  "invites.manage": ["owner", "admin"],
  "members.approve": ["owner", "admin"],
  "members.remove": ["owner", "admin"],
  "members.setRole": ["owner"],
  "ownership.transfer": ["owner"],
  "request.create": ["owner", "admin", "member"],
  "request.join": ["owner", "admin", "member"],
  "request.moderate": ["owner", "admin"], // cancel any request in the Space
  "chat.post": ["owner", "admin", "member"],
} as const satisfies Record<string, readonly SpaceRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export const ROLE_RANK: Record<SpaceRole, number> = { member: 1, admin: 2, owner: 3 };

export function can(role: SpaceRole | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly SpaceRole[]).includes(role);
}

/** Owners can remove anyone but themselves; admins can remove plain members only. */
export function canRemoveMember(actor: SpaceRole | null | undefined, target: SpaceRole, isSelf: boolean): boolean {
  if (!actor || isSelf || !can(actor, "members.remove")) return false;
  return ROLE_RANK[actor] > ROLE_RANK[target];
}

/** Only the owner changes roles, and never to/from "owner" (that is a transfer). */
export function canChangeRole(actor: SpaceRole | null | undefined, target: SpaceRole, next: SpaceRole, isSelf: boolean): boolean {
  if (!can(actor, "members.setRole") || isSelf) return false;
  return target !== "owner" && next !== "owner";
}
