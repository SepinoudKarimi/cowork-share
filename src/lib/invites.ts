import type { InviteStatus, SpaceInvite } from "@/types";

/** Unambiguous alphabet: no 0/O, 1/I/L — easy to read aloud and type. 31 symbols. */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
/** 8 random symbols ≈ 31^8 ≈ 8.5 × 10^11 combinations (~40 bits) — combined with rate limiting, not guessable. */
export const CODE_RANDOM_LENGTH = 8;

/** Uniform random symbols via rejection sampling on crypto.getRandomValues (no modulo bias). */
export function randomSymbols(length: number, alphabet = CODE_ALPHABET): string {
  const out: string[] = [];
  const max = 256 - (256 % alphabet.length);
  const buf = new Uint8Array(Math.min(length * 2, 65_536)); // getRandomValues caps at 64 KiB per call
  while (out.length < length) {
    crypto.getRandomValues(buf);
    for (const b of buf) {
      if (b < max) out.push(alphabet[b % alphabet.length]!);
      if (out.length === length) break;
    }
  }
  return out.join("");
}

/** A readable prefix from the Space name: "Berlin Apartment Friends" → "BERLIN". */
export function codePrefix(spaceName: string): string {
  const ascii = spaceName
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .trim();
  const first = ascii.split(/\s+/).find((w) => w.length >= 2) ?? "";
  return first.slice(0, 8) || "SPACE";
}

/** "BERLIN-X7K9-M2QD": human prefix (not secret) + 8 secret random symbols. */
export function generateInviteCode(spaceName: string): string {
  const r = randomSymbols(CODE_RANDOM_LENGTH);
  return `${codePrefix(spaceName)}-${r.slice(0, 4)}-${r.slice(4)}`;
}

/** Normalize what people paste or type: case, spaces, dashes, and look-alike characters. */
export function normalizeInviteCode(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .replace(/[\s_–—]+/g, "-")
    .replace(/[^A-Z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Extract a code from either a raw code or a full invite link (…/join/CODE or ?code=CODE). */
export function parseInviteInput(input: string): string {
  const trimmed = input.trim();
  const fromPath = trimmed.match(/\/join\/([^/?#\s]+)/i)?.[1];
  const fromQuery = trimmed.match(/[?&]code=([^&#\s]+)/i)?.[1];
  return normalizeInviteCode(decodeURIComponent(fromPath ?? fromQuery ?? trimmed));
}

export function isWellFormedInviteCode(code: string): boolean {
  return /^[A-Z0-9]{2,8}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/.test(code);
}

export function inviteStatus(invite: Pick<SpaceInvite, "expires_at" | "max_uses" | "uses" | "revoked_at">, now = Date.now()): InviteStatus {
  if (invite.revoked_at) return "revoked";
  if (invite.expires_at && new Date(invite.expires_at).getTime() <= now) return "expired";
  if (invite.max_uses != null && invite.uses >= invite.max_uses) return "exhausted";
  return "active";
}

export function inviteLink(code: string, origin = typeof window !== "undefined" ? window.location.origin : "") {
  return `${origin}/join/${encodeURIComponent(code)}`;
}

/** Brute-force protection: at most `limit` failed lookups per user per sliding window. */
export const INVITE_ATTEMPT_LIMIT = 8;
export const INVITE_ATTEMPT_WINDOW_MS = 15 * 60_000;

export function isRateLimited(
  failedAttemptTimes: number[],
  now = Date.now(),
  limit = INVITE_ATTEMPT_LIMIT,
  windowMs = INVITE_ATTEMPT_WINDOW_MS,
) {
  return failedAttemptTimes.filter((t) => now - t < windowMs).length >= limit;
}
