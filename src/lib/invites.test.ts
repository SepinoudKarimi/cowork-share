import { describe, expect, it } from "vitest";
import {
  CODE_ALPHABET,
  codePrefix,
  generateInviteCode,
  INVITE_ATTEMPT_LIMIT,
  INVITE_ATTEMPT_WINDOW_MS,
  inviteLink,
  inviteStatus,
  isRateLimited,
  isWellFormedInviteCode,
  normalizeInviteCode,
  parseInviteInput,
  randomSymbols,
} from "./invites";

describe("invite codes", () => {
  it("look like BERLIN-X7K9-M2QD and are well-formed", () => {
    const code = generateInviteCode("Berlin Apartment Friends");
    expect(code).toMatch(/^BERLIN-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(isWellFormedInviteCode(code)).toBe(true);
  });

  it("only use the unambiguous alphabet (no 0/O/1/I/L)", () => {
    const sample = randomSymbols(5000);
    expect(new Set(sample)).toEqual(new Set(CODE_ALPHABET));
    expect(sample).not.toMatch(/[01OIL]/);
  });

  it("are effectively unique", () => {
    const codes = new Set(Array.from({ length: 2000 }, () => generateInviteCode("Team")));
    expect(codes.size).toBe(2000);
  });

  it("are roughly uniformly distributed (no modulo bias)", () => {
    const sample = randomSymbols(31 * 2000);
    const counts = [...CODE_ALPHABET].map((c) => sample.split(c).length - 1);
    for (const n of counts) expect(n).toBeGreaterThan(1500);
    for (const n of counts) expect(n).toBeLessThan(2500);
  });

  it("build a readable prefix from the Space name", () => {
    expect(codePrefix("Berlin Apartment")).toBe("BERLIN");
    expect(codePrefix("Café Zürich")).toBe("CAFE");
    expect(codePrefix("👨‍👩‍👧 Family")).toBe("FAMILY");
    expect(codePrefix("خانواده")).toBe("SPACE");
    expect(codePrefix("A Weekend Hiking Group")).toBe("WEEKEND");
  });

  it("normalize pasted codes", () => {
    expect(normalizeInviteCode("  berlin x7k9 m2qd ")).toBe("BERLIN-X7K9-M2QD");
    expect(normalizeInviteCode("berlin--x7k9—m2qd")).toBe("BERLIN-X7K9-M2QD");
  });

  it("extract the code from invite links", () => {
    expect(parseInviteInput("https://app.example/join/BERLIN-X7K9-M2QD")).toBe("BERLIN-X7K9-M2QD");
    expect(parseInviteInput("https://app.example/join?code=berlin-x7k9-m2qd&x=1")).toBe("BERLIN-X7K9-M2QD");
    expect(parseInviteInput("berlin-x7k9-m2qd")).toBe("BERLIN-X7K9-M2QD");
    expect(inviteLink("BERLIN-X7K9-M2QD", "https://app.example")).toBe("https://app.example/join/BERLIN-X7K9-M2QD");
  });

  it("reject malformed codes", () => {
    for (const bad of ["", "BERLIN", "BERLIN-X7K9", "BERLIN-X7K0-M2QD", "BERLIN-X7K9-M2QDX", "TOOLONGPREFIX-X7K9-M2QD"]) {
      expect(isWellFormedInviteCode(bad)).toBe(false);
    }
  });
});

describe("invite status", () => {
  const now = Date.parse("2026-06-01T12:00:00Z");
  const base = { expires_at: null, max_uses: null, uses: 0, revoked_at: null };
  it("is active by default", () => expect(inviteStatus(base, now)).toBe("active"));
  it("expires", () => expect(inviteStatus({ ...base, expires_at: "2026-06-01T11:59:59Z" }, now)).toBe("expired"));
  it("can be revoked (takes precedence)", () =>
    expect(inviteStatus({ ...base, revoked_at: "2026-05-01T00:00:00Z", expires_at: "2020-01-01T00:00:00Z" }, now)).toBe("revoked"));
  it("runs out of uses", () => {
    expect(inviteStatus({ ...base, max_uses: 3, uses: 2 }, now)).toBe("active");
    expect(inviteStatus({ ...base, max_uses: 3, uses: 3 }, now)).toBe("exhausted");
  });
});

describe("brute-force protection", () => {
  const now = 10_000_000;
  it("allows attempts below the limit", () => {
    expect(isRateLimited(Array(INVITE_ATTEMPT_LIMIT - 1).fill(now - 1000), now)).toBe(false);
  });
  it("blocks at the limit within the window", () => {
    expect(isRateLimited(Array(INVITE_ATTEMPT_LIMIT).fill(now - 1000), now)).toBe(true);
  });
  it("forgets attempts outside the window", () => {
    expect(isRateLimited(Array(INVITE_ATTEMPT_LIMIT).fill(now - INVITE_ATTEMPT_WINDOW_MS - 1), now)).toBe(false);
  });
});
