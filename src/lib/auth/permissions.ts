import { UserRole } from "@prisma/client";

/**
 * Every capability the product exposes, named `<resource>:<action>`.
 *
 * Permissions — not roles — are what call sites check. Adding a role becomes a
 * matrix edit rather than a hunt through conditionals across the codebase.
 */
export const PERMISSIONS = [
  // Platform administration. Reserved for PLATFORM_OWNER.
  "platform:manage",

  "organization:read",
  "organization:update",
  "organization:delete",

  "user:read",
  "user:invite",
  "user:update",
  "user:delete",

  "lead:read",
  "lead:read_all",
  "lead:create",
  "lead:update",
  "lead:delete",
  "lead:assign",
  "lead:export",
  /**
   * Erasing a lead outright — the record, its calls, its transcripts and the
   * recordings of the buyer's voice. Separate from `lead:delete` because that
   * one hides a row and this one destroys evidence: it is the only action in
   * the product with no undo, and the one a person asking to be forgotten is
   * entitled to.
   */
  "lead:purge",

  "property:read",
  "property:create",
  "property:update",
  "property:delete",

  "appointment:read",
  "appointment:read_all",
  "appointment:create",
  "appointment:update",
  "appointment:delete",

  "call:read",
  "call:read_all",
  "call:log",
  "call:place",
  /**
   * Dialling a whole list at once. Separate from `call:place` because it is a
   * different kind of decision: one click spends real money on many buyers and
   * cannot be taken back once the calls are out.
   */
  "call:bulk_place",

  "task:read",
  "task:read_all",
  "task:create",
  "task:update",
  "task:delete",

  "analytics:read",
  "settings:read",
  "settings:update",
  "audit:read",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/**
 * Role → permission matrix. The single source of truth for authorization.
 *
 * `lead:read` grants access to leads assigned to the current user;
 * `lead:read_all` widens that to every lead in the organization. Sales
 * executives deliberately hold only the former.
 */
const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  [UserRole.PLATFORM_OWNER]: PERMISSIONS,

  [UserRole.ORG_ADMIN]: [
    "organization:read",
    "organization:update",
    "organization:delete",
    "user:read",
    "user:invite",
    "user:update",
    "user:delete",
    "lead:read",
    "lead:read_all",
    "lead:create",
    "lead:update",
    "lead:delete",
    "lead:purge",
    "lead:assign",
    "lead:export",
    "property:read",
    "property:create",
    "property:update",
    "property:delete",
    "appointment:read",
    "appointment:read_all",
    "appointment:create",
    "appointment:update",
    "appointment:delete",
    "call:read",
    "call:read_all",
    "call:log",
    "call:place",
    "call:bulk_place",
    "task:read",
    "task:read_all",
    "task:create",
    "task:update",
    "task:delete",
    "analytics:read",
    "settings:read",
    "settings:update",
    "audit:read",
  ],

  [UserRole.SALES_MANAGER]: [
    "organization:read",
    "user:read",
    "user:invite",
    "lead:read",
    "lead:read_all",
    "lead:create",
    "lead:update",
    "lead:delete",
    "lead:assign",
    "lead:export",
    "property:read",
    "property:create",
    "property:update",
    "appointment:read",
    "appointment:read_all",
    "appointment:create",
    "appointment:update",
    "appointment:delete",
    "call:read",
    "call:read_all",
    "call:log",
    "call:place",
    "call:bulk_place",
    "task:read",
    "task:read_all",
    "task:create",
    "task:update",
    "task:delete",
    "analytics:read",
    "settings:read",
  ],

  [UserRole.SALES_EXECUTIVE]: [
    "organization:read",
    "user:read",
    "lead:read",
    "lead:create",
    "lead:update",
    "property:read",
    "appointment:read",
    "appointment:create",
    "appointment:update",
    "call:read",
    "call:log",
    "call:place",
    "task:read",
    "task:create",
    "task:update",
  ],

  // Front desk: can bring leads and bookings in, but never destroys data.
  [UserRole.RECEPTIONIST]: [
    "organization:read",
    "user:read",
    "lead:read",
    "lead:read_all",
    "lead:create",
    "property:read",
    "appointment:read",
    "appointment:read_all",
    "appointment:create",
    "appointment:update",
    "call:read",
    "call:read_all",
    "call:log",
    "task:read",
    "task:read_all",
    "task:create",
  ],

  [UserRole.VIEWER]: [
    "organization:read",
    "user:read",
    "lead:read",
    "lead:read_all",
    "property:read",
    "appointment:read",
    "appointment:read_all",
    "call:read",
    "call:read_all",
    "task:read",
    "task:read_all",
    "analytics:read",
  ],
};

/** Returns every permission granted to `role`. */
export function permissionsFor(role: UserRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

/** Whether `role` grants `permission`. */
export function hasPermission(role: UserRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/** Whether `role` grants at least one of `permissions`. */
export function hasAnyPermission(
  role: UserRole,
  permissions: readonly Permission[],
): boolean {
  return permissions.some((permission) => hasPermission(role, permission));
}

/** Whether `role` grants all of `permissions`. */
export function hasAllPermissions(
  role: UserRole,
  permissions: readonly Permission[],
): boolean {
  return permissions.every((permission) => hasPermission(role, permission));
}

/** Human-readable role labels for UI surfaces. */
export const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.PLATFORM_OWNER]: "Platform Owner",
  [UserRole.ORG_ADMIN]: "Admin",
  [UserRole.SALES_MANAGER]: "Sales Manager",
  [UserRole.SALES_EXECUTIVE]: "Sales Executive",
  [UserRole.RECEPTIONIST]: "Receptionist",
  [UserRole.VIEWER]: "Viewer",
};

/** Roles that can exist inside an organization, most privileged first. */
export const ASSIGNABLE_ROLES: readonly UserRole[] = [
  UserRole.ORG_ADMIN,
  UserRole.SALES_MANAGER,
  UserRole.SALES_EXECUTIVE,
  UserRole.RECEPTIONIST,
  UserRole.VIEWER,
];

/**
 * Seniority ranking. Higher is more privileged.
 *
 * Permissions answer "may this role do X"; rank answers "may this role do X
 * *to that person*". Both are needed: `user:invite` alone would let a sales
 * manager invite an admin and inherit more authority than they hold.
 */
const ROLE_RANK: Record<UserRole, number> = {
  [UserRole.PLATFORM_OWNER]: 100,
  [UserRole.ORG_ADMIN]: 50,
  [UserRole.SALES_MANAGER]: 40,
  [UserRole.SALES_EXECUTIVE]: 30,
  [UserRole.RECEPTIONIST]: 20,
  [UserRole.VIEWER]: 10,
};

/**
 * Whether `actor` may grant `target` to somebody.
 *
 * A role may only hand out authority it already holds — never more. Equal rank
 * is allowed so an admin can appoint a second admin, which is what keeps an
 * organization from being locked to one person.
 */
export function canAssignRole(actor: UserRole, target: UserRole): boolean {
  // Platform owner is never assignable through the organization UI; it exists
  // above the tenant and is granted out of band.
  if (target === UserRole.PLATFORM_OWNER) {
    return false;
  }

  return ROLE_RANK[actor] >= ROLE_RANK[target];
}

/**
 * Whether `actor` may modify or remove a member holding `target`.
 *
 * Strictly greater than: peers cannot demote or remove each other, so two
 * admins cannot race to lock one another out.
 */
export function canManageMember(actor: UserRole, target: UserRole): boolean {
  return ROLE_RANK[actor] > ROLE_RANK[target];
}

/** Roles `actor` is permitted to choose from when inviting. */
export function assignableRolesFor(actor: UserRole): readonly UserRole[] {
  return ASSIGNABLE_ROLES.filter((role) => canAssignRole(actor, role));
}
