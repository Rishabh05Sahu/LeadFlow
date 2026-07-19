import type { Prisma } from "@prisma/client";

import type { OrgContext } from "@/server/auth/context";
import { canSeeAll, ownerScope } from "@/server/scope";

/**
 * The `where` clause every lead query must start from.
 *
 * Delegates to the shared {@link ownerScope}, so leads, tasks and appointments
 * all enforce ownership the same way rather than each reimplementing it. A role
 * without `lead:read_all` — a sales executive — sees only leads assigned to
 * them.
 *
 * Every read path composes this rather than writing its own filter, so there is
 * one place to get the rule right and one place to audit it.
 */
export function leadScope(context: OrgContext): Prisma.LeadWhereInput {
  return ownerScope(context, "lead:read_all", "assignedUserId");
}

/**
 * Whether the caller may see every lead in the organization, as opposed to
 * only their own. Drives UI affordances such as the "Assigned to" column,
 * which is meaningless when you can only see your own leads.
 */
export function canSeeAllLeads(context: OrgContext): boolean {
  return canSeeAll(context, "lead:read_all");
}
