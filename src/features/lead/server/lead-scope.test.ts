import { UserRole } from "@prisma/client";
import { describe, expect, it } from "vitest";

import type { OrgContext } from "@/server/auth/context";
import { canSeeAllLeads, leadScope } from "@/features/lead/server/lead-scope";

function contextFor(role: UserRole): OrgContext {
  return {
    userId: "d1252be7-3ea9-46f2-a76e-81dc2e9a8fd9",
    email: "user@example.com",
    name: "Test User",
    role,
    organizationId: "7654b3e6-d182-4e6a-9ef2-ea419411b1a1",
  };
}

describe("leadScope", () => {
  it("always constrains to the caller's organization", () => {
    for (const role of Object.values(UserRole)) {
      const scope = leadScope(contextFor(role));
      expect(scope.organizationId).toBe("7654b3e6-d182-4e6a-9ef2-ea419411b1a1");
    }
  });

  it("always excludes soft-deleted leads", () => {
    for (const role of Object.values(UserRole)) {
      expect(leadScope(contextFor(role)).deletedAt).toBeNull();
    }
  });

  it("restricts a sales executive to their own leads", () => {
    // The rule that keeps one agent out of another's pipeline.
    const scope = leadScope(contextFor(UserRole.SALES_EXECUTIVE));

    expect(scope.assignedUserId).toBe("d1252be7-3ea9-46f2-a76e-81dc2e9a8fd9");
  });

  it("does not restrict by owner for roles that may see everything", () => {
    for (const role of [
      UserRole.ORG_ADMIN,
      UserRole.SALES_MANAGER,
      UserRole.RECEPTIONIST,
      UserRole.VIEWER,
    ]) {
      expect(leadScope(contextFor(role)).assignedUserId).toBeUndefined();
    }
  });

  it("derives the ownership restriction from lead:read_all alone", () => {
    // Any role lacking `lead:read_all` must be owner-restricted, so adding a
    // role cannot accidentally grant it the whole pipeline.
    for (const role of Object.values(UserRole)) {
      const scope = leadScope(contextFor(role));
      const isRestricted = scope.assignedUserId !== undefined;

      expect(isRestricted).toBe(!canSeeAllLeads(contextFor(role)));
    }
  });
});

describe("canSeeAllLeads", () => {
  it("is false for a sales executive and true for a manager", () => {
    expect(canSeeAllLeads(contextFor(UserRole.SALES_EXECUTIVE))).toBe(false);
    expect(canSeeAllLeads(contextFor(UserRole.SALES_MANAGER))).toBe(true);
  });
});
