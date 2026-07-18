import { UserRole, UserStatus } from "@prisma/client";

import { hashPassword } from "@/lib/auth/password";
import { ConflictError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import { uniqueSlug } from "@/lib/slug";
import { prisma } from "@/server/db/prisma";
import { recordAudit } from "@/server/services/audit.service";

import type { SignUpInput } from "@/features/auth/schemas/auth.schema";

const log = createLogger("auth-service");

export interface SignUpResult {
  userId: string;
  organizationId: string;
  organizationSlug: string;
}

/**
 * Registers a new consultancy and its first administrator.
 *
 * The organization and its owner are created in one transaction: an
 * organization with no admin is unreachable, and a user with no organization
 * cannot use the product, so neither may exist without the other.
 *
 * @throws {ConflictError} when the email is already registered.
 */
export async function signUpOrganization(
  input: SignUpInput,
): Promise<SignUpResult> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing !== null) {
    throw new ConflictError("An account with this email already exists.");
  }

  const slug = await uniqueSlug(input.organizationName, async (candidate) => {
    const hit = await prisma.organization.findUnique({
      where: { slug: candidate },
      select: { id: true },
    });
    return hit !== null;
  });

  const passwordHash = await hashPassword(input.password);

  const result = await prisma.$transaction(async (tx) => {
    const organization = await tx.organization.create({
      data: {
        name: input.organizationName,
        slug,
        email: input.email,
      },
      select: { id: true, slug: true },
    });

    const user = await tx.user.create({
      data: {
        email: input.email,
        name: input.name,
        passwordHash,
        organizationId: organization.id,
        // The first member of a tenant necessarily administers it.
        role: UserRole.ORG_ADMIN,
        status: UserStatus.ACTIVE,
      },
      select: { id: true },
    });

    return {
      userId: user.id,
      organizationId: organization.id,
      organizationSlug: organization.slug,
    };
  });

  log.info(
    { organizationId: result.organizationId, userId: result.userId },
    "organization registered",
  );

  await recordAudit({
    organizationId: result.organizationId,
    actorId: result.userId,
    action: "organization.created",
    entityType: "Organization",
    entityId: result.organizationId,
    metadata: { name: input.organizationName, slug: result.organizationSlug },
  });

  return result;
}
