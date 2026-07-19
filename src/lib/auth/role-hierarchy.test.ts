import { UserRole } from "@prisma/client";
import { describe, expect, it } from "vitest";

import {
  assignableRolesFor,
  canAssignRole,
  canManageMember,
} from "@/lib/auth/permissions";

describe("canAssignRole", () => {
  it("never allows granting PLATFORM_OWNER, even to a platform owner", () => {
    // It is granted out of band, never through the organization UI.
    for (const role of Object.values(UserRole)) {
      expect(canAssignRole(role, UserRole.PLATFORM_OWNER)).toBe(false);
    }
  });

  it("stops a sales manager escalating to admin", () => {
    // The escalation this rule exists to prevent: `user:invite` alone would
    // otherwise let a manager mint an admin.
    expect(canAssignRole(UserRole.SALES_MANAGER, UserRole.ORG_ADMIN)).toBe(
      false,
    );
  });

  it("lets an admin appoint a peer admin", () => {
    // Equal rank is permitted, so an organization is never locked to one
    // person who cannot delegate.
    expect(canAssignRole(UserRole.ORG_ADMIN, UserRole.ORG_ADMIN)).toBe(true);
  });

  it("allows granting any role at or below the actor's own", () => {
    expect(canAssignRole(UserRole.SALES_MANAGER, UserRole.SALES_MANAGER)).toBe(
      true,
    );
    expect(
      canAssignRole(UserRole.SALES_MANAGER, UserRole.SALES_EXECUTIVE),
    ).toBe(true);
    expect(canAssignRole(UserRole.SALES_MANAGER, UserRole.VIEWER)).toBe(true);
  });

  it("stops the least privileged role granting anything above it", () => {
    for (const role of [
      UserRole.ORG_ADMIN,
      UserRole.SALES_MANAGER,
      UserRole.SALES_EXECUTIVE,
      UserRole.RECEPTIONIST,
    ]) {
      expect(canAssignRole(UserRole.VIEWER, role)).toBe(false);
    }
  });
});

describe("canManageMember", () => {
  it("requires strictly greater rank, so peers cannot remove each other", () => {
    // Prevents two admins racing to lock one another out.
    expect(canManageMember(UserRole.ORG_ADMIN, UserRole.ORG_ADMIN)).toBe(false);
    expect(
      canManageMember(UserRole.SALES_MANAGER, UserRole.SALES_MANAGER),
    ).toBe(false);
  });

  it("lets a senior role manage a junior one", () => {
    expect(canManageMember(UserRole.ORG_ADMIN, UserRole.SALES_MANAGER)).toBe(
      true,
    );
    expect(
      canManageMember(UserRole.SALES_MANAGER, UserRole.SALES_EXECUTIVE),
    ).toBe(true);
  });

  it("stops a junior role managing a senior one", () => {
    expect(canManageMember(UserRole.SALES_EXECUTIVE, UserRole.ORG_ADMIN)).toBe(
      false,
    );
    expect(canManageMember(UserRole.VIEWER, UserRole.ORG_ADMIN)).toBe(false);
  });
});

describe("assignableRolesFor", () => {
  it("offers an admin every organization role", () => {
    const roles = assignableRolesFor(UserRole.ORG_ADMIN);

    expect(roles).toContain(UserRole.ORG_ADMIN);
    expect(roles).toContain(UserRole.VIEWER);
    expect(roles).not.toContain(UserRole.PLATFORM_OWNER);
  });

  it("excludes admin from a sales manager's options", () => {
    const roles = assignableRolesFor(UserRole.SALES_MANAGER);

    expect(roles).not.toContain(UserRole.ORG_ADMIN);
    expect(roles).toContain(UserRole.SALES_MANAGER);
    expect(roles).toContain(UserRole.SALES_EXECUTIVE);
  });

  it("offers a viewer only their own level", () => {
    expect(assignableRolesFor(UserRole.VIEWER)).toEqual([UserRole.VIEWER]);
  });

  it("never offers a role the actor could not assign", () => {
    for (const actor of Object.values(UserRole)) {
      for (const role of assignableRolesFor(actor)) {
        expect(canAssignRole(actor, role)).toBe(true);
      }
    }
  });
});
