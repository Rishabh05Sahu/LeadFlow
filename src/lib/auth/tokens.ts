import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Bytes of entropy per token. 32 bytes (256 bits) puts guessing far beyond
 * reach, which matters because an invitation token alone grants membership.
 */
const TOKEN_BYTES = 32;

/** How long an invitation stays valid. */
export const INVITATION_TTL_DAYS = 7;

export interface GeneratedToken {
  /** Shown to the caller exactly once. Never persisted. */
  raw: string;
  /** Stored in place of the token itself. */
  hash: string;
}

/**
 * Creates an invitation token and the digest to store for it.
 *
 * Only the hash is persisted, so a leaked database dump cannot be replayed to
 * accept invitations. SHA-256 without a salt is deliberate here: the input is
 * high-entropy random data, so there is nothing for a rainbow table to
 * precompute, and a fast digest keeps lookup a single indexed query.
 */
export function generateInvitationToken(): GeneratedToken {
  const raw = randomBytes(TOKEN_BYTES).toString("base64url");
  return { raw, hash: hashToken(raw) };
}

/** Digests a token for storage or lookup. */
export function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

/**
 * Constant-time comparison of two token digests.
 *
 * Lookup is by hash, so this is belt-and-braces rather than the primary
 * defence — but comparing secrets with `===` leaks their prefix through timing,
 * and there is no reason to write it that way.
 */
export function tokensMatch(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");

  // timingSafeEqual throws on length mismatch, which would itself be a leak;
  // unequal lengths mean unequal tokens regardless.
  if (left.length !== right.length) {
    return false;
  }

  return timingSafeEqual(left, right);
}

/** The expiry timestamp for an invitation created now. */
export function invitationExpiry(from: Date = new Date()): Date {
  const expires = new Date(from);
  expires.setDate(expires.getDate() + INVITATION_TTL_DAYS);
  return expires;
}
