import { hasPermission, type Permission } from "@/lib/auth/permissions";
import type { OrgContext } from "@/server/auth/context";

/**
 * The two-part scope shared by every owner-assignable record.
 *
 * Leads, tasks and appointments all answer the same question — "which of these
 * may this caller see?" — with the same two rules:
 *
 *  1. Tenant scope: only the caller's organization.
 *  2. Ownership scope: a role without the matching `*:read_all` permission
 *     sees only records assigned to them.
 *
 * Expressing it once means the rule cannot drift between modules, and there is
 * a single place to audit. Both inputs come from the server-resolved
 * {@link OrgContext}, never from request input.
 *
 * @param context - The authenticated caller.
 * @param readAllPermission - The permission that lifts the ownership
 *   restriction, e.g. `"lead:read_all"`.
 * @param ownerField - Column holding the assignee, e.g. `"assignedUserId"`.
 */
export function ownerScope<TField extends string>(
  context: OrgContext,
  readAllPermission: Permission,
  ownerField: TField,
): { organizationId: string; deletedAt: null } & Partial<
  Record<TField, string>
> {
  const scope = {
    organizationId: context.organizationId,
    deletedAt: null,
  } as { organizationId: string; deletedAt: null } & Partial<
    Record<TField, string>
  >;

  if (hasPermission(context.role, readAllPermission)) {
    return scope;
  }

  scope[ownerField] = context.userId as (typeof scope)[TField];
  return scope;
}

/** Whether the caller may see every record of a kind, not only their own. */
export function canSeeAll(
  context: OrgContext,
  readAllPermission: Permission,
): boolean {
  return hasPermission(context.role, readAllPermission);
}
