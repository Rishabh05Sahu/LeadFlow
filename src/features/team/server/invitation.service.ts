import {
  InvitationStatus,
  UserRole,
  UserStatus,
  type Prisma,
} from "@prisma/client";

import { hashPassword } from "@/lib/auth/password";
import { canAssignRole } from "@/lib/auth/permissions";
import {
  generateInvitationToken,
  hashToken,
  invitationExpiry,
} from "@/lib/auth/tokens";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import type { OrgContext } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";
import { recordAudit } from "@/server/services/audit.service";

import type {
  InviteMemberInput,
  AcceptInviteInput,
} from "@/features/team/schemas/team.schema";

const log = createLogger("invitation-service");

export interface PendingInvitation {
  id: string;
  email: string;
  role: UserRole;
  expiresAt: Date;
  createdAt: Date;
  invitedByName: string | null;
}

export interface CreatedInvitation {
  id: string;
  email: string;
  role: UserRole;
  /** Returned once, for the admin to copy. Never retrievable again. */
  token: string;
}

/**
 * Invites someone to the caller's organization.
 *
 * Re-inviting an address with an outstanding invitation replaces it and issues
 * a fresh token, which is what an admin means by "invite again" — the schema's
 * one-invitation-per-email constraint makes that the only coherent behaviour.
 *
 * @throws {ForbiddenError} when the caller outranks neither the requested role.
 * @throws {ConflictError} when the address already belongs to a member.
 */
export async function inviteMember(
  context: OrgContext,
  input: InviteMemberInput,
): Promise<CreatedInvitation> {
  // Rank check, not just a permission check: `user:invite` says the caller may
  // invite, this says they may not invite someone more senior than themselves.
  if (!canAssignRole(context.role, input.role)) {
    throw new ForbiddenError(
      "You cannot invite someone to a role more senior than your own.",
    );
  }

  const existingUser = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true, organizationId: true, deletedAt: true },
  });

  if (existingUser !== null && existingUser.deletedAt === null) {
    // Deliberately identical whether the address belongs to this organization
    // or another: revealing that a given email is registered elsewhere would
    // leak one tenant's membership to another.
    throw new ConflictError(
      "That email address is already associated with an account.",
    );
  }

  const { raw, hash } = generateInvitationToken();

  const invitation = await prisma.invitation.upsert({
    where: {
      organizationId_email: {
        organizationId: context.organizationId,
        email: input.email,
      },
    },
    update: {
      role: input.role,
      tokenHash: hash,
      status: InvitationStatus.PENDING,
      expiresAt: invitationExpiry(),
      invitedById: context.userId,
      acceptedAt: null,
    },
    create: {
      organizationId: context.organizationId,
      email: input.email,
      role: input.role,
      tokenHash: hash,
      expiresAt: invitationExpiry(),
      invitedById: context.userId,
    },
    select: { id: true, email: true, role: true },
  });

  log.info(
    { organizationId: context.organizationId, invitationId: invitation.id },
    "invitation issued",
  );

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "invitation.created",
    entityType: "Invitation",
    entityId: invitation.id,
    // The token is never audited — an audit reader could otherwise accept it.
    metadata: { email: invitation.email, role: invitation.role },
  });

  return { ...invitation, token: raw };
}

/** Lists invitations still awaiting acceptance. */
export async function listPendingInvitations(
  context: OrgContext,
): Promise<PendingInvitation[]> {
  const invitations = await prisma.invitation.findMany({
    where: {
      organizationId: context.organizationId,
      status: InvitationStatus.PENDING,
      // Expired rows stay for the audit trail but are not shown as actionable.
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      email: true,
      role: true,
      expiresAt: true,
      createdAt: true,
      invitedBy: { select: { name: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "asc" }],
  });

  return invitations.map(({ invitedBy, ...invitation }) => ({
    ...invitation,
    invitedByName: invitedBy.name,
  }));
}

/** Revokes an outstanding invitation, invalidating its link. */
export async function revokeInvitation(
  context: OrgContext,
  invitationId: string,
): Promise<void> {
  // Scoped by organization as well as id, so an id from another tenant simply
  // does not match rather than being revoked.
  const invitation = await prisma.invitation.findFirst({
    where: { id: invitationId, organizationId: context.organizationId },
    select: { id: true, email: true, role: true, status: true },
  });

  if (invitation === null) {
    throw new NotFoundError("Invitation");
  }

  if (invitation.status !== InvitationStatus.PENDING) {
    throw new ConflictError("That invitation is no longer pending.");
  }

  if (!canAssignRole(context.role, invitation.role)) {
    throw new ForbiddenError();
  }

  await prisma.invitation.update({
    where: { id: invitation.id },
    data: {
      status: InvitationStatus.REVOKED,
      // Clearing the hash to a fresh random value guarantees the outstanding
      // link cannot be accepted even if the status check were ever bypassed.
      tokenHash: generateInvitationToken().hash,
    },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "invitation.revoked",
    entityType: "Invitation",
    entityId: invitation.id,
    metadata: { email: invitation.email },
  });
}

/**
 * Issues a fresh token for an outstanding invitation.
 *
 * The previous link stops working — a resend is the right response to a link
 * having been sent to the wrong place.
 */
export async function resendInvitation(
  context: OrgContext,
  invitationId: string,
): Promise<CreatedInvitation> {
  const invitation = await prisma.invitation.findFirst({
    where: { id: invitationId, organizationId: context.organizationId },
    select: { id: true, email: true, role: true, status: true },
  });

  if (invitation === null) {
    throw new NotFoundError("Invitation");
  }

  if (invitation.status !== InvitationStatus.PENDING) {
    throw new ConflictError("That invitation is no longer pending.");
  }

  if (!canAssignRole(context.role, invitation.role)) {
    throw new ForbiddenError();
  }

  const { raw, hash } = generateInvitationToken();

  await prisma.invitation.update({
    where: { id: invitation.id },
    data: { tokenHash: hash, expiresAt: invitationExpiry() },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "invitation.resent",
    entityType: "Invitation",
    entityId: invitation.id,
    metadata: { email: invitation.email },
  });

  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    token: raw,
  };
}

export interface InvitationPreview {
  email: string;
  role: UserRole;
  organizationName: string;
}

/**
 * Resolves an invitation token for display on the accept page.
 *
 * Returns null rather than throwing for any invalid, expired or already-used
 * token, so the accept page renders one indistinguishable "this link is no
 * longer valid" state instead of confirming which addresses were invited.
 */
export async function previewInvitation(
  rawToken: string,
): Promise<InvitationPreview | null> {
  const invitation = await findLiveInvitation(rawToken, {
    email: true,
    role: true,
    organization: { select: { name: true } },
  });

  if (invitation === null) {
    return null;
  }

  return {
    email: invitation.email,
    role: invitation.role,
    organizationName: invitation.organization.name,
  };
}

/**
 * Accepts an invitation, creating the member's account.
 *
 * The organization and role come from the stored invitation, never from the
 * request, so a tampered payload cannot place the new user in a different
 * tenant or grant them a role they were not offered.
 *
 * @throws {ValidationError} when the token is invalid, expired or spent.
 * @throws {ConflictError} when the address was registered in the meantime.
 */
export async function acceptInvitation(
  input: AcceptInviteInput,
): Promise<{ email: string; organizationId: string }> {
  const invitation = await findLiveInvitation(input.token, {
    id: true,
    email: true,
    role: true,
    organizationId: true,
  });

  if (invitation === null) {
    throw new ValidationError(
      "This invitation link is invalid or has expired. Ask your admin to send a new one.",
    );
  }

  const existing = await prisma.user.findUnique({
    where: { email: invitation.email },
    select: { id: true, deletedAt: true },
  });

  if (existing !== null && existing.deletedAt === null) {
    throw new ConflictError(
      "An account with this email already exists. Try signing in instead.",
    );
  }

  const passwordHash = await hashPassword(input.password);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.upsert({
      where: { email: invitation.email },
      // Reactivates a previously removed member rather than colliding with the
      // soft-deleted row that still holds their email.
      update: {
        name: input.name,
        passwordHash,
        role: invitation.role,
        organizationId: invitation.organizationId,
        status: UserStatus.ACTIVE,
        deletedAt: null,
      },
      create: {
        email: invitation.email,
        name: input.name,
        passwordHash,
        role: invitation.role,
        organizationId: invitation.organizationId,
        status: UserStatus.ACTIVE,
      },
      select: { id: true, email: true },
    });

    await tx.invitation.update({
      where: { id: invitation.id },
      data: {
        status: InvitationStatus.ACCEPTED,
        acceptedAt: new Date(),
        // Spend the token so the same link cannot enrol a second account.
        tokenHash: generateInvitationToken().hash,
      },
    });

    return created;
  });

  log.info(
    { userId: user.id, organizationId: invitation.organizationId },
    "invitation accepted",
  );

  await recordAudit({
    organizationId: invitation.organizationId,
    actorId: user.id,
    action: "invitation.accepted",
    entityType: "User",
    entityId: user.id,
    metadata: { email: user.email, role: invitation.role },
  });

  return { email: user.email, organizationId: invitation.organizationId };
}

/**
 * Looks up a pending, unexpired invitation by raw token.
 *
 * Lookup is by digest — the raw token is never stored, so this is the only way
 * to resolve one.
 */
async function findLiveInvitation<S extends Prisma.InvitationSelect>(
  rawToken: string,
  select: S,
) {
  if (rawToken.length === 0) {
    return null;
  }

  return prisma.invitation.findFirst({
    where: {
      tokenHash: hashToken(rawToken),
      status: InvitationStatus.PENDING,
      expiresAt: { gt: new Date() },
    },
    select,
  });
}
