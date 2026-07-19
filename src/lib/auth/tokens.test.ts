import { describe, expect, it } from "vitest";

import {
  generateInvitationToken,
  hashToken,
  invitationExpiry,
  INVITATION_TTL_DAYS,
  tokensMatch,
} from "@/lib/auth/tokens";

describe("generateInvitationToken", () => {
  it("returns a token and a digest that is not the token", () => {
    const { raw, hash } = generateInvitationToken();

    expect(raw.length).toBeGreaterThan(0);
    // The whole point: what is stored cannot be replayed as the credential.
    expect(hash).not.toBe(raw);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it("is URL-safe, since the token travels in a path segment", () => {
    for (let i = 0; i < 20; i += 1) {
      expect(generateInvitationToken().raw).toMatch(/^[A-Za-z0-9_-]+$/);
    }
  });

  it("never repeats a token", () => {
    const seen = new Set<string>();

    for (let i = 0; i < 500; i += 1) {
      seen.add(generateInvitationToken().raw);
    }

    expect(seen.size).toBe(500);
  });

  it("produces a digest that matches hashToken", () => {
    const { raw, hash } = generateInvitationToken();
    expect(hashToken(raw)).toBe(hash);
  });
});

describe("hashToken", () => {
  it("is deterministic, so lookup by digest works", () => {
    expect(hashToken("abc")).toBe(hashToken("abc"));
  });

  it("differs for different inputs", () => {
    expect(hashToken("abc")).not.toBe(hashToken("abd"));
  });
});

describe("tokensMatch", () => {
  it("matches identical values", () => {
    expect(tokensMatch("abc123", "abc123")).toBe(true);
  });

  it("rejects different values of the same length", () => {
    expect(tokensMatch("abc123", "abc124")).toBe(false);
  });

  it("rejects different lengths without throwing", () => {
    // timingSafeEqual throws on length mismatch; this must not propagate.
    expect(() => tokensMatch("short", "much longer value")).not.toThrow();
    expect(tokensMatch("short", "much longer value")).toBe(false);
  });

  it("handles empty input", () => {
    expect(tokensMatch("", "")).toBe(true);
    expect(tokensMatch("", "x")).toBe(false);
  });
});

describe("invitationExpiry", () => {
  it("expires the configured number of days after issue", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    const expires = invitationExpiry(from);

    const days = (expires.getTime() - from.getTime()) / 86_400_000;
    expect(days).toBeCloseTo(INVITATION_TTL_DAYS, 5);
  });

  it("does not mutate the date it was given", () => {
    const from = new Date("2026-01-01T00:00:00.000Z");
    const before = from.getTime();

    invitationExpiry(from);

    expect(from.getTime()).toBe(before);
  });

  it("returns a future date by default", () => {
    expect(invitationExpiry().getTime()).toBeGreaterThan(Date.now());
  });
});
