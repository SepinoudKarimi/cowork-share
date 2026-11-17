import { describe, expect, it } from "vitest";
import { can, canChangeRole, canRemoveMember, PERMISSIONS, type Permission } from "./permissions";

describe("permission matrix", () => {
  it.each<[Permission, boolean, boolean, boolean]>([
    // permission            owner  admin  member
    ["space.view", true, true, true],
    ["space.update", true, true, false],
    ["space.archive", true, false, false],
    ["space.delete", true, false, false],
    ["space.leave", false, true, true],
    ["invites.manage", true, true, false],
    ["members.approve", true, true, false],
    ["members.remove", true, true, false],
    ["members.setRole", true, false, false],
    ["ownership.transfer", true, false, false],
    ["request.create", true, true, true],
    ["request.join", true, true, true],
    ["request.moderate", true, true, false],
    ["chat.post", true, true, true],
  ])("%s → owner %s, admin %s, member %s", (permission, owner, admin, member) => {
    expect(can("owner", permission)).toBe(owner);
    expect(can("admin", permission)).toBe(admin);
    expect(can("member", permission)).toBe(member);
  });

  it("covers every permission in the table above", () => {
    expect(Object.keys(PERMISSIONS)).toHaveLength(14);
  });

  it("denies everything to non-members", () => {
    for (const p of Object.keys(PERMISSIONS) as Permission[]) {
      expect(can(null, p)).toBe(false);
      expect(can(undefined, p)).toBe(false);
    }
  });
});

describe("removing members", () => {
  it("owners remove admins and members, never themselves", () => {
    expect(canRemoveMember("owner", "admin", false)).toBe(true);
    expect(canRemoveMember("owner", "member", false)).toBe(true);
    expect(canRemoveMember("owner", "owner", true)).toBe(false);
  });

  it("admins remove plain members only", () => {
    expect(canRemoveMember("admin", "member", false)).toBe(true);
    expect(canRemoveMember("admin", "admin", false)).toBe(false);
    expect(canRemoveMember("admin", "owner", false)).toBe(false);
  });

  it("members can't remove anyone", () => {
    expect(canRemoveMember("member", "member", false)).toBe(false);
    expect(canRemoveMember(null, "member", false)).toBe(false);
  });
});

describe("changing roles", () => {
  it("only the owner promotes and demotes", () => {
    expect(canChangeRole("owner", "member", "admin", false)).toBe(true);
    expect(canChangeRole("owner", "admin", "member", false)).toBe(true);
    expect(canChangeRole("admin", "member", "admin", false)).toBe(false);
  });

  it("ownership moves only through a transfer", () => {
    expect(canChangeRole("owner", "member", "owner", false)).toBe(false);
    expect(canChangeRole("owner", "owner", "member", true)).toBe(false);
  });
});
