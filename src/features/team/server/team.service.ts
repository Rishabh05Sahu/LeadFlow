import { UserRole, UserStatus } from "@prisma/client";

import { canAssignRole, canManageMember } from "@/lib/auth/permissions";
import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import { prisma } from "@/server/db/prisma";
import type { OrgContext } from "@/server/auth/context";
import { recordAudit } from "@/server/services/audit.service";

const log = createLogger("team-service");

export interface TeamMember {
  id: string;
  name: string | null;
  email: string;
  role: UserRole;
  status: UserStatus;
  lastLoginAt: Date | null;
  createdAt: Date;
}

/**
 * Lists the members of the caller's organization.
 *
 * Scoping comes from {@link OrgContext}, so this can only ever return members
 * of the caller's own tenant. Soft-deleted users are excluded.
 */
export async function listTeamMembers(
  context: OrgContext,
): Promise<TeamMember[]> {
  return prisma.user.findMany({
    where: {
      organizationId: context.organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
    },
    // Longest-standing members first; a stable secondary key keeps the order
    // deterministic when several were created in the same transaction.
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
}

/**
 * Loads a member of the caller's organization, or throws.
 *
 * Scoped by organization as well as id, so an id belonging to another tenant
 * is indistinguishable from one that does not exist.
 */
async function requireMember(context: OrgContext, userId: string) {
  const member = await prisma.user.findFirst({
    where: {
      id: userId,
      organizationId: context.organizationId,
      deletedAt: null,
    },
    select: { id: true, email: true, name: true, role: true, status: true },
  });

  if (member === null) {
    throw new NotFoundError("Member");
  }

  return member;
}

/**
 * Counts active admins, used to keep an organization from stranding itself.
 *
 * An organization with no admin has nobody who can invite, change roles or
 * edit settings — an unrecoverable state from inside the product.
 */
async function countActiveAdmins(organizationId: string): Promise<number> {
  return prisma.user.count({
    where: {
      organizationId,
      role: UserRole.ORG_ADMIN,
      status: UserStatus.ACTIVE,
      deletedAt: null,
    },
  });
}

/**
 * Changes a member's role.
 *
 * @throws {ForbiddenError} when the caller does not outrank the member, or
 *   would be granting authority beyond their own.
 * @throws {ConflictError} when the change would remove the last admin.
 */
export async function changeMemberRole(
  context: OrgContext,
  userId: string,
  role: UserRole,
): Promise<void> {
  // Self-service role changes are always an escalation risk and never a
  // legitimate need — another admin can do it.
  if (userId === context.userId) {
    throw new ForbiddenError("You cannot change your own role.");
  }

  const member = await requireMember(context, userId);

  if (!canManageMember(context.role, member.role)) {
    throw new ForbiddenError(
      "You cannot change the role of someone at or above your own level.",
    );
  }

  if (!canAssignRole(context.role, role)) {
    throw new ForbiddenError(
      "You cannot grant a role more senior than your own.",
    );
  }

  if (member.role === role) {
    return;
  }

  if (
    member.role === UserRole.ORG_ADMIN &&
    (await countActiveAdmins(context.organizationId)) <= 1
  ) {
    throw new ConflictError(
      "This is the only admin. Promote someone else before changing this role.",
    );
  }

  await prisma.user.update({ where: { id: member.id }, data: { role } });

  log.info({ userId: member.id, from: member.role, to: role }, "role changed");

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "user.role_changed",
    entityType: "User",
    entityId: member.id,
    metadata: { email: member.email, before: member.role, after: role },
  });
}

/**
 * Removes a member from the organization.
 *
 * A soft delete: the row is retained so audit entries and, later, the leads
 * they touched keep a resolvable owner. `deletedAt` excludes them from every
 * query and from authentication.
 *
 * @throws {ConflictError} when removing the last admin.
 */
export async function removeMember(
  context: OrgContext,
  userId: string,
): Promise<void> {
  if (userId === context.userId) {
    throw new ForbiddenError("You cannot remove yourself.");
  }

  const member = await requireMember(context, userId);

  if (!canManageMember(context.role, member.role)) {
    throw new ForbiddenError(
      "You cannot remove someone at or above your own level.",
    );
  }

  if (
    member.role === UserRole.ORG_ADMIN &&
    (await countActiveAdmins(context.organizationId)) <= 1
  ) {
    throw new ConflictError(
      "This is the only admin. Promote someone else before removing them.",
    );
  }

  // Their access ends on their very next request, even though they still hold
  // a valid session token: `getAuthContext()` re-reads the user row every
  // request and rejects a soft-deleted one. That is what makes revocation
  // immediate under a stateless JWT session.
  await prisma.user.update({
    where: { id: member.id },
    data: { deletedAt: new Date(), status: UserStatus.SUSPENDED },
  });

  log.info({ userId: member.id }, "member removed");

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "user.removed",
    entityType: "User",
    entityId: member.id,
    metadata: { email: member.email, role: member.role },
  });
}
