import { UserRole } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";

import type { OrgContext } from "@/server/auth/context";

/**
 * Permanent erasure, run against the real database.
 *
 * Worth an integration test rather than a mocked one because the thing that
 * can go wrong is a foreign key: `Call` and `Appointment` point at a lead with
 * `SetNull`, so deleting the lead alone would leave the transcript, the
 * recording and the dialled number behind with only the name detached. That
 * failure is invisible to a unit test and total to a buyer asking to be
 * forgotten.
 */

const { prisma } = await import("@/server/db/prisma");
const { purgeLeads, deleteLeads } = await import(
  "@/features/lead/server/lead.service"
);

const created: string[] = [];

async function seed(): Promise<{ context: OrgContext; orgId: string; leadId: string }> {
  const stamp = `${String(Date.now())}-${String(Math.round(performance.now() * 1000))}`;

  const org = await prisma.organization.create({
    data: {
      name: `Purge ${stamp}`,
      slug: `purge-${stamp}`,
      users: {
        create: {
          email: `purge-${stamp}@example.test`,
          name: "Purge Admin",
          role: UserRole.ORG_ADMIN,
          passwordHash: "not-a-real-hash",
        },
      },
    },
    select: { id: true, users: { select: { id: true } } },
  });

  created.push(org.id);

  const lead = await prisma.lead.create({
    data: {
      organizationId: org.id,
      name: "Erase Me",
      phone: "+15550001111",
      email: "erase@example.test",
    },
    select: { id: true },
  });

  // The sensitive trail: a call carrying a transcript, a recording and the
  // number that was dialled.
  await prisma.call.create({
    data: {
      organizationId: org.id,
      leadId: lead.id,
      provider: "VAPI",
      direction: "OUTBOUND",
      status: "COMPLETED",
      outcome: "CONNECTED",
      durationSeconds: 90,
      toNumber: "+15550001111",
      transcript: "Buyer said they want a 2BHK in Jayanagar.",
      recordingUrl: "https://example.test/recording.wav",
      startedAt: new Date(),
    },
  });

  await prisma.leadActivity.create({
    data: {
      organizationId: org.id,
      leadId: lead.id,
      type: "CONTACTED",
      summary: "Spoke to the buyer",
    },
  });

  return {
    orgId: org.id,
    leadId: lead.id,
    context: {
      userId: org.users[0]!.id,
      organizationId: org.id,
      role: UserRole.ORG_ADMIN,
    } as OrgContext,
  };
}

afterAll(async () => {
  // By set, not per organization — see the note in the multi-tenant suite.
  const where = { organizationId: { in: created } };

  await prisma.call.deleteMany({ where });
  await prisma.leadActivity.deleteMany({ where });
  await prisma.task.deleteMany({ where });
  await prisma.appointment.deleteMany({ where });
  await prisma.lead.deleteMany({ where });
  await prisma.auditLog.deleteMany({ where });
  await prisma.user.deleteMany({ where });
  await prisma.organization.deleteMany({ where: { id: { in: created } } });

  await prisma.$disconnect();
});

describe("permanent erasure", () => {
  it("removes the lead row entirely, not just hides it", async () => {
    const { context, leadId } = await seed();

    const result = await purgeLeads(context, [leadId]);

    expect(result.deleted).toBe(1);
    // Not findFirst with a deletedAt filter — the row itself must be gone.
    expect(await prisma.lead.findUnique({ where: { id: leadId } })).toBeNull();
  });

  it("destroys the transcript, recording and dialled number", async () => {
    // The failure the SetNull foreign key would have caused: a call row
    // surviving with everything sensitive intact and only the lead detached.
    const { context, leadId, orgId } = await seed();

    const result = await purgeLeads(context, [leadId]);

    expect(result.callsDestroyed).toBe(1);

    const orphaned = await prisma.call.findMany({
      where: { organizationId: orgId },
      select: { transcript: true, recordingUrl: true, toNumber: true },
    });

    expect(orphaned).toHaveLength(0);
  });

  it("takes the activity trail with it", async () => {
    const { context, leadId, orgId } = await seed();

    await purgeLeads(context, [leadId]);

    expect(
      await prisma.leadActivity.count({ where: { organizationId: orgId } }),
    ).toBe(0);
  });

  it("erases a lead that was already soft-deleted", async () => {
    // The usual case: someone tidied up months ago, and now the buyer asks to
    // be forgotten for real.
    const { context, leadId } = await seed();

    await deleteLeads(context, [leadId]);
    const result = await purgeLeads(context, [leadId]);

    expect(result.deleted).toBe(1);
    expect(await prisma.lead.findUnique({ where: { id: leadId } })).toBeNull();
  });

  it("cannot reach another organization's leads", async () => {
    const mine = await seed();
    const theirs = await seed();

    await expect(
      purgeLeads(mine.context, [theirs.leadId]),
    ).rejects.toThrow();

    // Still there, untouched.
    expect(
      await prisma.lead.findUnique({ where: { id: theirs.leadId } }),
    ).not.toBeNull();
  });

  it("records the erasure without preserving what was erased", async () => {
    // An audit trail that kept the name and number would defeat the request it
    // is evidence of.
    const { context, leadId, orgId } = await seed();

    await purgeLeads(context, [leadId]);

    const entry = await prisma.auditLog.findFirst({
      where: { organizationId: orgId, action: "lead.purged" },
      select: { metadata: true },
    });

    expect(entry).not.toBeNull();
    const json = JSON.stringify(entry?.metadata ?? {});
    expect(json).not.toContain("Erase Me");
    expect(json).not.toContain("+15550001111");
    expect(json).toContain(leadId);
  });
});
