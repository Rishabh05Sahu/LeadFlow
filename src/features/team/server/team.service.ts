import type { UserRole, UserStatus } from "@prisma/client";

import { prisma } from "@/server/db/prisma";
import type { OrgContext } from "@/server/auth/context";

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
