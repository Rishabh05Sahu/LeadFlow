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

  "property:read",
  "property:create",
  "property:update",
  "property:delete",

  "appointment:read",
  "appointment:create",
  "appointment:update",
  "appointment:delete",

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
    "lead:assign",
    "lead:export",
    "property:read",
    "property:create",
    "property:update",
    "property:delete",
    "appointment:read",
    "appointment:create",
    "appointment:update",
    "appointment:delete",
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
    "appointment:create",
    "appointment:update",
    "appointment:delete",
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
    "appointment:create",
    "appointment:update",
  ],

  [UserRole.VIEWER]: [
    "organization:read",
    "user:read",
    "lead:read",
    "lead:read_all",
    "property:read",
    "appointment:read",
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

/** Roles an existing member may hand out when inviting someone. */
export const ASSIGNABLE_ROLES: readonly UserRole[] = [
  UserRole.ORG_ADMIN,
  UserRole.SALES_MANAGER,
  UserRole.SALES_EXECUTIVE,
  UserRole.RECEPTIONIST,
  UserRole.VIEWER,
];
