import { UserRole, UserStatus } from "@prisma/client";
import { cache } from "react";

import { auth } from "@/lib/auth";
import type { Permission } from "@/lib/auth/permissions";
import { hasPermission } from "@/lib/auth/permissions";
import { ForbiddenError, UnauthorizedError } from "@/lib/errors";
import { prisma } from "@/server/db/prisma";

/**
 * The authenticated caller, resolved from the database rather than from the
 * session token.
 */
export interface AuthContext {
  userId: string;
  email: string;
  name: string | null;
  role: UserRole;
  /** Null only for a platform owner, who is not bound to one tenant. */
  organizationId: string | null;
}

/** An {@link AuthContext} guaranteed to be scoped to a single organization. */
export interface OrgContext extends AuthContext {
  organizationId: string;
}

/**
 * Resolves the current caller, or null when nobody is signed in.
 *
 * The session token carries `organizationId` and `role`, but those are claims
 * held by the client between refreshes. This deliberately re-reads the user row
 * so that a revoked role, a suspended account or a deleted user takes effect on
 * the very next request instead of whenever the token happens to expire. It is
 * a single primary-key lookup, and `cache` collapses repeat calls within one
 * request to one query.
 */
export const getAuthContext = cache(async (): Promise<AuthContext | null> => {
  const session = await auth();
  const userId = session?.user.id;

  if (typeof userId !== "string" || userId.length === 0) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      organizationId: true,
      deletedAt: true,
    },
  });

  if (
    user === null ||
    user.deletedAt !== null ||
    user.status !== UserStatus.ACTIVE
  ) {
    return null;
  }

  return {
    userId: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    organizationId: user.organizationId,
  };
});

/**
 * Returns the current caller, throwing if there is none.
 *
 * @throws {UnauthorizedError} when no active user is signed in.
 */
export async function requireAuth(): Promise<AuthContext> {
  const context = await getAuthContext();
  if (context === null) {
    throw new UnauthorizedError();
  }
  return context;
}

/**
 * Returns the current caller together with the organization every query must
 * be scoped to.
 *
 * This is the entry point services use. Because the organization comes from
 * here and never from request input, a caller cannot reach another tenant's
 * data by supplying a different id.
 *
 * @throws {UnauthorizedError} when no active user is signed in.
 * @throws {ForbiddenError} when the user belongs to no organization.
 */
export async function requireOrgContext(): Promise<OrgContext> {
  const context = await requireAuth();

  if (context.organizationId === null) {
    throw new ForbiddenError(
      "This account is not attached to an organization.",
    );
  }

  return { ...context, organizationId: context.organizationId };
}

/**
 * Returns the org-scoped caller, asserting they hold `permission`.
 *
 * @throws {ForbiddenError} when the caller's role does not grant `permission`.
 */
export async function requirePermission(
  permission: Permission,
): Promise<OrgContext> {
  const context = await requireOrgContext();

  if (!hasPermission(context.role, permission)) {
    throw new ForbiddenError();
  }

  return context;
}

/**
 * Asserts the caller is a platform owner. Platform owners are the only callers
 * permitted to operate across tenant boundaries.
 *
 * @throws {ForbiddenError} when the caller is not a platform owner.
 */
export async function requirePlatformOwner(): Promise<AuthContext> {
  const context = await requireAuth();

  if (context.role !== UserRole.PLATFORM_OWNER) {
    throw new ForbiddenError();
  }

  return context;
}
