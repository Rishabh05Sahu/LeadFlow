import { UserRole } from "@prisma/client";
import type { NextAuthConfig } from "next-auth";

/**
 * Edge-safe portion of the Auth.js configuration.
 *
 * Middleware runs on the edge runtime, where Prisma and bcrypt are unavailable.
 * This module therefore contains only routing, cookie and callback logic — no
 * providers and no database access. The full configuration in `./index.ts`
 * spreads this object and adds the Node-only pieces.
 */

/** Claim keys this application stores on the session token. */
const CLAIM_ID = "id";
const CLAIM_ORGANIZATION_ID = "organizationId";
const CLAIM_ROLE = "role";

/**
 * Auth.js types `JWT` as `Record<string, unknown>`, so every claim arrives
 * untyped. These readers narrow them explicitly rather than asserting: the
 * token is decrypted server-side, but treating its contents as validated input
 * costs nothing and removes a class of trust assumption.
 */
function readString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function readRole(value: unknown): UserRole {
  return typeof value === "string" && value in UserRole
    ? (value as UserRole)
    : // An unrecognised or absent role degrades to the least privileged one,
      // so a malformed token can never widen access.
      UserRole.VIEWER;
}

export const authConfig = {
  /**
   * Auth.js refuses to infer its own origin from request headers unless the
   * host is trusted, because a forged `Host` could otherwise redirect a
   * callback to an attacker's domain. Vercel is detected automatically;
   * everywhere else — local production builds, Docker, any reverse proxy —
   * needs this set explicitly.
   *
   * This is safe only because the deployment terminates TLS and sets the
   * forwarded host itself. If this ever runs behind an untrusted proxy, pin
   * the origin with `AUTH_URL` instead.
   */
  trustHost: true,

  pages: {
    signIn: "/sign-in",
    error: "/sign-in",
  },

  session: {
    // JWT rather than database sessions: the Credentials provider is
    // incompatible with database sessions, and stateless tokens avoid a
    // session lookup on every request.
    strategy: "jwt",
    maxAge: 30 * 24 * 60 * 60, // 30 days
    updateAge: 24 * 60 * 60, // refresh the token at most once a day
  },

  callbacks: {
    /**
     * Copies tenant identity onto the token at sign-in, and refreshes it when a
     * session update is explicitly triggered (for example after a role change,
     * which must not wait for the token to expire).
     */
    jwt({ token, user, trigger, session }) {
      if (user) {
        token[CLAIM_ID] = user.id ?? token.sub;
        token[CLAIM_ORGANIZATION_ID] = user.organizationId;
        token[CLAIM_ROLE] = user.role;
      }

      if (
        trigger === "update" &&
        session !== null &&
        typeof session === "object"
      ) {
        const update = session as Record<string, unknown>;
        if (CLAIM_ORGANIZATION_ID in update) {
          token[CLAIM_ORGANIZATION_ID] = readString(
            update[CLAIM_ORGANIZATION_ID],
          );
        }
        if (CLAIM_ROLE in update) {
          token[CLAIM_ROLE] = readRole(update[CLAIM_ROLE]);
        }
      }

      return token;
    },

    session({ session, token }) {
      session.user.id = readString(token[CLAIM_ID]) ?? "";
      session.user.organizationId = readString(token[CLAIM_ORGANIZATION_ID]);
      session.user.role = readRole(token[CLAIM_ROLE]);
      return session;
    },
  },

  providers: [],
} satisfies NextAuthConfig;
