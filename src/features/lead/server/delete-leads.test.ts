import { CampaignEntryStatus, UserRole } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { OrgContext } from "@/server/auth/context";

// The database and the audit writer are the two collaborators; this suite is
// about the rules `deleteLeads` applies before and around them.
vi.mock("@/server/db/prisma", () => {
  const tx = {
    lead: { updateMany: vi.fn() },
    callCampaignEntry: { updateMany: vi.fn() },
  };

  return {
    prisma: {
      lead: { findMany: vi.fn() },
      $transaction: vi.fn(),
      __tx: tx,
    },
  };
});

vi.mock("@/server/services/audit.service", () => ({
  recordAudit: vi.fn(),
}));

const { prisma } = await import("@/server/db/prisma");
const { recordAudit } = await import("@/server/services/audit.service");
const { deleteLeads } = await import("@/features/lead/server/lead.service");

/** The transaction client the mocked `$transaction` hands to the callback. */
const tx = (prisma as unknown as { __tx: {
  lead: { updateMany: ReturnType<typeof vi.fn> };
  callCampaignEntry: { updateMany: ReturnType<typeof vi.fn> };
} }).__tx;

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

beforeEach(() => {
  vi.clearAllMocks();

  vi.mocked(prisma.$transaction).mockImplementation(
    async (callback: unknown) =>
      (callback as (client: unknown) => Promise<unknown>)(tx),
  );

  tx.lead.updateMany.mockResolvedValue({ count: 0 });
  tx.callCampaignEntry.updateMany.mockResolvedValue({ count: 0 });
});

describe("deleteLeads", () => {
  it("deletes only the leads the caller can actually see", async () => {
    // The security property: three ids asked for, two resolved under scope, so
    // the third is reported as missed rather than deleted. A hand-edited
    // request must not reach a lead its author could not open by hand.
    vi.mocked(prisma.lead.findMany).mockResolvedValue([
      { id: "lead-1", name: "Asha" },
      { id: "lead-2", name: "Ravi" },
    ] as never);

    const result = await deleteLeads(MANAGER, [
      "lead-1",
      "lead-2",
      "someone-elses-lead",
    ]);

    expect(result.deleted).toBe(2);
    expect(result.missed).toBe(1);

    expect(tx.lead.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: { in: ["lead-1", "lead-2"] } },
      }),
    );
  });

  it("scopes the lookup to the caller's organization", async () => {
    vi.mocked(prisma.lead.findMany).mockResolvedValue([
      { id: "lead-1", name: "Asha" },
    ] as never);

    await deleteLeads(MANAGER, ["lead-1"]);

    const where = vi.mocked(prisma.lead.findMany).mock.calls[0]?.[0]?.where;

    expect(where).toMatchObject({
      organizationId: "org-1",
      deletedAt: null,
    });
  });

  it("narrows an executive to leads assigned to them", async () => {
    // A sales executive has no `lead:read_all`, so the scope must pin the
    // query to their own book — otherwise bulk delete becomes the one place
    // ownership does not apply.
    vi.mocked(prisma.lead.findMany).mockResolvedValue([
      { id: "lead-9", name: "Priya" },
    ] as never);

    await deleteLeads(EXECUTIVE, ["lead-9"]);

    const where = vi.mocked(prisma.lead.findMany).mock.calls[0]?.[0]?.where;

    expect(where).toMatchObject({ assignedUserId: "user-2" });
  });

  it("cancels queued campaign calls for the deleted leads", async () => {
    // The dialler reads campaign entries, not leads. Without this a deleted
    // buyer still gets rung by the AI.
    vi.mocked(prisma.lead.findMany).mockResolvedValue([
      { id: "lead-1", name: "Asha" },
    ] as never);
    tx.callCampaignEntry.updateMany.mockResolvedValue({ count: 3 });

    const result = await deleteLeads(MANAGER, ["lead-1"]);

    expect(result.callsCancelled).toBe(3);
    expect(tx.callCampaignEntry.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          leadId: { in: ["lead-1"] },
          status: CampaignEntryStatus.QUEUED,
        }),
      }),
    );
  });

  it("leaves calls already on the phone alone", async () => {
    // A conversation in progress settles through its own end-of-call report;
    // cancelling it here would strand the entry and lose the transcript.
    vi.mocked(prisma.lead.findMany).mockResolvedValue([
      { id: "lead-1", name: "Asha" },
    ] as never);

    await deleteLeads(MANAGER, ["lead-1"]);

    const where = tx.callCampaignEntry.updateMany.mock.calls[0]?.[0]?.where;

    expect(where.status).toBe(CampaignEntryStatus.QUEUED);
    expect(where.status).not.toBe(CampaignEntryStatus.DIALING);
  });

  it("counts a duplicated id once", async () => {
    vi.mocked(prisma.lead.findMany).mockResolvedValue([
      { id: "lead-1", name: "Asha" },
    ] as never);

    const result = await deleteLeads(MANAGER, ["lead-1", "lead-1", "lead-1"]);

    expect(result.deleted).toBe(1);
    // Deduplicated before the comparison, so repeats are not counted as misses.
    expect(result.missed).toBe(0);
  });

  it("writes one audit entry per lead, not one per request", async () => {
    // The audit log answers "what happened to this buyer"; a single
    // "deleted 40 leads" row cannot answer it for any of them.
    vi.mocked(prisma.lead.findMany).mockResolvedValue([
      { id: "lead-1", name: "Asha" },
      { id: "lead-2", name: "Ravi" },
    ] as never);

    await deleteLeads(MANAGER, ["lead-1", "lead-2"]);

    expect(recordAudit).toHaveBeenCalledTimes(2);
    expect(recordAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "lead.deleted",
        entityId: "lead-1",
        actorId: "user-1",
      }),
    );
  });

  it("refuses when none of the ids resolve", async () => {
    // Answering "deleted 0" would let the caller probe for ids that exist in
    // another tenant by watching which requests succeed.
    vi.mocked(prisma.lead.findMany).mockResolvedValue([] as never);

    await expect(deleteLeads(MANAGER, ["not-mine"])).rejects.toThrow();
    expect(tx.lead.updateMany).not.toHaveBeenCalled();
  });

  it("soft-deletes rather than destroying", async () => {
    // A deleted lead still has to appear in historical reporting.
    vi.mocked(prisma.lead.findMany).mockResolvedValue([
      { id: "lead-1", name: "Asha" },
    ] as never);

    await deleteLeads(MANAGER, ["lead-1"]);

    const data = tx.lead.updateMany.mock.calls[0]?.[0]?.data;

    expect(data.deletedAt).toBeInstanceOf(Date);
  });
});
