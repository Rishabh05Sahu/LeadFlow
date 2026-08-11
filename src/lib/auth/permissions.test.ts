import { UserRole } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  ASSIGNABLE_ROLES,
  hasAllPermissions,
  hasAnyPermission,
  hasPermission,
  PERMISSIONS,
  permissionsFor,
  ROLE_LABELS,
} from "@/lib/auth/permissions";

describe("permission matrix", () => {
  it("grants every permission to the platform owner", () => {
    expect(permissionsFor(UserRole.PLATFORM_OWNER)).toEqual(PERMISSIONS);
  });

  it("reserves platform administration for the platform owner", () => {
    for (const role of Object.values(UserRole)) {
      expect(hasPermission(role, "platform:manage")).toBe(
        role === UserRole.PLATFORM_OWNER,
      );
    }
  });

  it("defines permissions for every role", () => {
    for (const role of Object.values(UserRole)) {
      expect(permissionsFor(role).length).toBeGreaterThan(0);
      expect(ROLE_LABELS[role]).toBeTruthy();
    }
  });

  it("never grants a permission outside the declared set", () => {
    const declared = new Set<string>(PERMISSIONS);

    for (const role of Object.values(UserRole)) {
      for (const permission of permissionsFor(role)) {
        expect(declared.has(permission)).toBe(true);
      }
    }
  });
});

describe("least privilege", () => {
  it("limits a sales executive to their own leads", () => {
    expect(hasPermission(UserRole.SALES_EXECUTIVE, "lead:read")).toBe(true);
    // The distinction that keeps one executive out of another's pipeline.
    expect(hasPermission(UserRole.SALES_EXECUTIVE, "lead:read_all")).toBe(
      false,
    );
  });

  it("stops a sales executive from deleting or exporting leads", () => {
    expect(hasPermission(UserRole.SALES_EXECUTIVE, "lead:delete")).toBe(false);
    expect(hasPermission(UserRole.SALES_EXECUTIVE, "lead:export")).toBe(false);
    expect(hasPermission(UserRole.SALES_EXECUTIVE, "lead:assign")).toBe(false);
  });

  it("lets a receptionist create but never destroy", () => {
    expect(hasPermission(UserRole.RECEPTIONIST, "lead:create")).toBe(true);
    expect(hasPermission(UserRole.RECEPTIONIST, "appointment:create")).toBe(
      true,
    );

    for (const permission of [
      "lead:delete",
      "property:delete",
      "appointment:delete",
      "user:delete",
      "organization:delete",
    ] as const) {
      expect(hasPermission(UserRole.RECEPTIONIST, permission)).toBe(false);
    }
  });

  it("keeps a viewer strictly read-only", () => {
    const writeVerbs = ["create", "update", "delete", "invite", "assign"];

    for (const permission of permissionsFor(UserRole.VIEWER)) {
      const action = permission.split(":")[1] ?? "";
      expect(writeVerbs).not.toContain(action);
    }
  });

  it("denies settings changes to everyone below admin", () => {
    expect(hasPermission(UserRole.ORG_ADMIN, "settings:update")).toBe(true);

    for (const role of [
      UserRole.SALES_MANAGER,
      UserRole.SALES_EXECUTIVE,
      UserRole.RECEPTIONIST,
      UserRole.VIEWER,
    ]) {
      expect(hasPermission(role, "settings:update")).toBe(false);
    }
  });

  it("denies the audit log to everyone below admin", () => {
    for (const role of [
      UserRole.SALES_MANAGER,
      UserRole.SALES_EXECUTIVE,
      UserRole.RECEPTIONIST,
      UserRole.VIEWER,
    ]) {
      expect(hasPermission(role, "audit:read")).toBe(false);
    }
  });

  it("reserves bulk calling for roles that answer for the spend", () => {
    // One click dials a whole list and cannot be taken back, so it is a
    // supervisory decision — deliberately narrower than placing one call.
    for (const role of [
      UserRole.SALES_EXECUTIVE,
      UserRole.RECEPTIONIST,
      UserRole.VIEWER,
    ]) {
      expect(hasPermission(role, "call:bulk_place")).toBe(false);
    }

    for (const role of [
      UserRole.PLATFORM_OWNER,
      UserRole.ORG_ADMIN,
      UserRole.SALES_MANAGER,
    ]) {
      expect(hasPermission(role, "call:bulk_place")).toBe(true);
    }
  });

  it("never grants bulk calling without the single-call permission", () => {
    // Bulk dialling is an escalation of `call:place`, not a way around it.
    for (const role of Object.values(UserRole)) {
      if (hasPermission(role, "call:bulk_place")) {
        expect(hasPermission(role, "call:place")).toBe(true);
      }
    }
  });

  it("reserves permanent erasure for admins", () => {
    // Erasing a buyer destroys call recordings and cannot be undone by anyone,
    // so it is deliberately narrower than the delete that merely hides a row.
    for (const role of [
      UserRole.SALES_MANAGER,
      UserRole.SALES_EXECUTIVE,
      UserRole.RECEPTIONIST,
      UserRole.VIEWER,
    ]) {
      expect(hasPermission(role, "lead:purge")).toBe(false);
    }

    expect(hasPermission(UserRole.ORG_ADMIN, "lead:purge")).toBe(true);
    expect(hasPermission(UserRole.PLATFORM_OWNER, "lead:purge")).toBe(true);
  });

  it("never grants erasure without ordinary delete", () => {
    // Purging is an escalation of deleting, not a way around it.
    for (const role of Object.values(UserRole)) {
      if (hasPermission(role, "lead:purge")) {
        expect(hasPermission(role, "lead:delete")).toBe(true);
      }
    }
  });

  it("excludes the platform owner from invitable roles", () => {
    expect(ASSIGNABLE_ROLES).not.toContain(UserRole.PLATFORM_OWNER);
  });
});

describe("combinators", () => {
  it("hasAnyPermission requires at least one match", () => {
    expect(
      hasAnyPermission(UserRole.VIEWER, ["lead:delete", "lead:read"]),
    ).toBe(true);
    expect(
      hasAnyPermission(UserRole.VIEWER, ["lead:delete", "lead:create"]),
    ).toBe(false);
  });

  it("hasAllPermissions requires every match", () => {
    expect(
      hasAllPermissions(UserRole.ORG_ADMIN, ["lead:read", "lead:delete"]),
    ).toBe(true);
    expect(
      hasAllPermissions(UserRole.VIEWER, ["lead:read", "lead:delete"]),
    ).toBe(false);
  });

  it("treats an empty requirement set as satisfied", () => {
    expect(hasAllPermissions(UserRole.VIEWER, [])).toBe(true);
    expect(hasAnyPermission(UserRole.VIEWER, [])).toBe(false);
  });
});
