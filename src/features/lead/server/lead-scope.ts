import type { Prisma } from "@prisma/client";

import { hasPermission } from "@/lib/auth/permissions";
import type { OrgContext } from "@/server/auth/context";

/**
 * The `where` clause every lead query must start from.
 *
 * Two independent restrictions, both derived from the server-resolved
 * {@link OrgContext} and never from request input:
 *
 *  1. Tenant scope — only the caller's organization.
 *  2. Ownership scope — a role without `lead:read_all` sees only the leads
 *     assigned to them. This is what keeps one sales executive out of
 *     another's pipeline.
 *
 * Every read path composes this rather than writing its own filter, so there
 * is one place to get the rule right and one place to audit it.
 */
export function leadScope(context: OrgContext): Prisma.LeadWhereInput {
  const scope: Prisma.LeadWhereInput = {
    organizationId: context.organizationId,
    deletedAt: null,
  };

  if (hasPermission(context.role, "lead:read_all")) {
    return scope;
  }

  return { ...scope, assignedUserId: context.userId };
}

/**
 * Whether the caller may see every lead in the organization, as opposed to
 * only their own. Drives UI affordances such as the "Assigned to" filter,
 * which is meaningless when you can only see your own leads.
 */
export function canSeeAllLeads(context: OrgContext): boolean {
  return hasPermission(context.role, "lead:read_all");
}
