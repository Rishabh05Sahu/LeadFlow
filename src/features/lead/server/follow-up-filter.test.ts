import { UserRole } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";

import type { OrgContext } from "@/server/auth/context";

vi.mock("@/server/db/prisma", () => ({ prisma: {} }));

const { leadFilterWhere } = await import("@/features/lead/server/lead.service");
const { leadFiltersSchema } = await import(
  "@/features/lead/schemas/lead.schema"
);

const MANAGER: OrgContext = {
  userId: "user-1",
  organizationId: "org-1",
  role: UserRole.SALES_MANAGER,
} as OrgContext;

const EXECUTIVE: OrgContext = {
  userId: "user-2",
  organizationId: "org-1",
  role: UserRole.SALES_EXECUTIVE,
} as OrgContext;

/** The `nextFollowUpAt` bound a window resolves to. */
function bound(followUp: string): { lt?: Date; lte?: Date } {
  const filters = leadFiltersSchema.parse({ followUp });
  return leadFilterWhere(MANAGER, filters).nextFollowUpAt as {
    lt?: Date;
    lte?: Date;
  };
}

describe("follow-up filter", () => {
  it("adds no follow-up condition when the filter is off", () => {
    const where = leadFilterWhere(MANAGER, leadFiltersSchema.parse({}));
    expect(where.nextFollowUpAt).toBeUndefined();
  });

  it("treats overdue as strictly in the past", () => {
    const result = bound("overdue");
    expect(result.lt).toBeInstanceOf(Date);
    expect(result.lt!.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it("looks a day ahead for today", () => {
    const result = bound("today");
    const hoursAhead = (result.lte!.getTime() - Date.now()) / 3_600_000;
    expect(hoursAhead).toBeGreaterThan(23);
    expect(hoursAhead).toBeLessThan(25);
  });

  it("looks a week ahead for the week", () => {
    const result = bound("week");
    const daysAhead = (result.lte!.getTime() - Date.now()) / 86_400_000;
    expect(daysAhead).toBeGreaterThan(6.9);
    expect(daysAhead).toBeLessThan(7.1);
  });

  it("keeps the windows nested, so narrowing never hides someone urgent", () => {
    // An overdue callback must still appear under "this week". A filter that
    // dropped the most urgent leads as you widened it would be a trap.
    const today = bound("today").lte!.getTime();
    const week = bound("week").lte!.getTime();

    expect(today).toBeLessThan(week);
    expect(bound("overdue").lt!.getTime()).toBeLessThan(today);
  });

  it("still enforces the caller's scope", () => {
    // The filter narrows within what the caller may see — a sales executive
    // filtering by follow-up must not reach another agent's leads.
    const where = leadFilterWhere(
      EXECUTIVE,
      leadFiltersSchema.parse({ followUp: "overdue" }),
    );

    expect(where).toMatchObject({
      organizationId: "org-1",
      assignedUserId: "user-2",
      deletedAt: null,
    });
    expect(where.nextFollowUpAt).toBeDefined();
  });

  it("combines with the other filters rather than replacing them", () => {
    // This is what makes it a calling list: overdue follow-ups, one agent,
    // one stage — then hand exactly that to a campaign.
    const where = leadFilterWhere(
      MANAGER,
      leadFiltersSchema.parse({
        followUp: "overdue",
        status: "NEGOTIATION",
        priority: "HIGH",
      }),
    );

    expect(where.status).toBe("NEGOTIATION");
    expect(where.priority).toBe("HIGH");
    expect(where.nextFollowUpAt).toBeDefined();
  });

  it("rejects a window it does not know", () => {
    expect(leadFiltersSchema.safeParse({ followUp: "someday" }).success).toBe(
      false,
    );
  });
});
