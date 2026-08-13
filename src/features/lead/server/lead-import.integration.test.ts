import { UserRole } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { OrgContext } from "@/server/auth/context";

/**
 * Importing a spreadsheet, against the real database.
 *
 * The property this suite protects above all others is that importing does not
 * ring anybody. A consultancy uploading two hundred contacts with auto-calling
 * enabled must not phone two hundred strangers within the minute, and no unit
 * test can prove that — it depends on which code path a real insert takes.
 */

const dialled: string[] = [];

vi.mock("@/server/telephony/registry", () => ({
  getTelephonyProvider: () => ({
    id: "VAPI",
    isConfigured: () => true,
    placeCall: (input: { toNumber: string }) => {
      dialled.push(input.toNumber);
      return Promise.resolve({ providerCallId: "x", connected: false });
    },
    verifyWebhook: () => true,
    parseWebhook: () => null,
  }),
  canDialFromApp: () => true,
}));

const { prisma } = await import("@/server/db/prisma");
const { importLeads, previewImport } = await import(
  "@/features/lead/server/lead-import.service"
);

const orgIds: string[] = [];

async function seed(options?: { autoCall?: boolean }): Promise<OrgContext> {
  const stamp = `${String(Date.now())}-${String(Math.round(performance.now() * 1000))}`;

  const org = await prisma.organization.create({
    data: {
      name: `Import ${stamp}`,
      slug: `import-${stamp}`,
      // Wide open, so nothing but the import logic decides whether a call
      // happens.
      callingHoursStart: 0,
      callingHoursEnd: 24,
      autoCallNewLeads: options?.autoCall ?? false,
      users: {
        create: {
          email: `import-${stamp}@example.test`,
          name: "Import Admin",
          role: UserRole.ORG_ADMIN,
          passwordHash: "not-a-real-hash",
        },
      },
    },
    select: { id: true, users: { select: { id: true } } },
  });

  orgIds.push(org.id);

  return {
    userId: org.users[0]!.id,
    organizationId: org.id,
    role: UserRole.ORG_ADMIN,
  } as OrgContext;
}

const SHEET = `Name,Mobile No,Email,City,Locality,BHK,Budget,Remarks
Rishabh Sahu,9876500001,rishabh@example.test,Indore,Vijay Nagar,2BHK,85 lakh,"Wants a corner flat, west facing"
Priya Nair,+91 98765 00002,,Indore,Nyay Nagar,3BHK,1.2 Cr,
Suraj Verma,9876500003,,Pune,Baner,2BHK,60,`;

beforeEach(() => {
  dialled.length = 0;
});

afterAll(async () => {
  const where = { organizationId: { in: orgIds } };
  await prisma.call.deleteMany({ where });
  await prisma.leadActivity.deleteMany({ where });
  await prisma.task.deleteMany({ where });
  await prisma.lead.deleteMany({ where });
  await prisma.auditLog.deleteMany({ where });
  await prisma.user.deleteMany({ where });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.$disconnect();
});

describe("importing a spreadsheet", () => {
  it("creates a lead per row, with the columns mapped", async () => {
    const context = await seed();

    const result = await importLeads(context, SHEET);

    expect(result.imported).toBe(3);

    const lead = await prisma.lead.findFirstOrThrow({
      where: { organizationId: context.organizationId, name: "Rishabh Sahu" },
      select: {
        phone: true,
        email: true,
        city: true,
        preferredLocation: true,
        configuration: true,
        budgetMax: true,
        notes: true,
        source: true,
      },
    });

    expect(lead.phone).toBe("9876500001");
    expect(lead.email).toBe("rishabh@example.test");
    expect(lead.city).toBe("Indore");
    expect(lead.preferredLocation).toBe("Vijay Nagar");
    expect(lead.configuration).toBe("2BHK");
    expect(lead.budgetMax).toBe(8_500_000n);
    // The comma inside the quoted note survived the parser.
    expect(lead.notes).toContain("corner flat, west facing");
    expect(lead.source).toBe("IMPORT");
  });

  it("never calls anybody, even with auto-calling switched on", async () => {
    // The whole point. Importing is filing, not dialling — a consultancy
    // uploading two hundred contacts must not ring two hundred strangers.
    const context = await seed({ autoCall: true });

    await importLeads(context, SHEET);

    expect(dialled).toHaveLength(0);
  });

  it("reads Indian budget shorthand", async () => {
    const context = await seed();

    await importLeads(context, SHEET);

    const priya = await prisma.lead.findFirstOrThrow({
      where: { organizationId: context.organizationId, name: "Priya Nair" },
      select: { budgetMax: true },
    });
    const suraj = await prisma.lead.findFirstOrThrow({
      where: { organizationId: context.organizationId, name: "Suraj Verma" },
      select: { budgetMax: true },
    });

    expect(priya.budgetMax).toBe(12_000_000n);
    // A bare "60" in a budget column means sixty lakh, not sixty rupees.
    expect(suraj.budgetMax).toBe(6_000_000n);
  });

  it("does not import somebody already in the pipeline", async () => {
    const context = await seed();
    await importLeads(context, SHEET);

    // The same file again, plus one genuinely new row.
    const again = `${SHEET}\nNew Person,9876500009,,Indore,Vijay Nagar,2BHK,50 lakh,`;
    const result = await importLeads(context, again);

    expect(result.imported).toBe(1);
    expect(result.duplicates).toBe(3);
    expect(
      await prisma.lead.count({ where: { organizationId: context.organizationId } }),
    ).toBe(4);
  });

  it("matches a duplicate however the number was written", async () => {
    // "+91 98765 00002" and "9876500002" are the same person; importing both
    // would create two leads and ring them twice.
    const context = await seed();
    await importLeads(context, SHEET);

    const result = await importLeads(
      context,
      "Name,Phone\nPriya Again,9876500002",
    );

    expect(result.imported).toBe(0);
    expect(result.duplicates).toBe(1);
  });

  it("counts a number repeated inside the file only once", async () => {
    const context = await seed();

    const result = await importLeads(
      context,
      "Name,Phone\nA,9876511111\nB,9876511111\nC,9876522222",
    );

    expect(result.imported).toBe(2);
    expect(result.repeatedInFile).toBe(1);
  });

  it("skips rows nobody could call, and says which", async () => {
    const context = await seed();

    const result = await importLeads(
      context,
      "Name,Phone\nGood,9876533333\nNo Number,\nBad Number,123\n,9876544444",
    );

    expect(result.imported).toBe(1);
    expect(result.rejected).toHaveLength(3);
    // Row numbers are the spreadsheet's own, so the person can go and fix them.
    expect(result.rejected.map((r) => r.row)).toEqual([3, 4, 5]);
    expect(result.rejected[0]?.error).toBe("No phone number");
  });

  it("assigns every imported lead when asked", async () => {
    const context = await seed();

    await importLeads(context, SHEET, { assignedUserId: context.userId });

    const mine = await prisma.lead.count({
      where: {
        organizationId: context.organizationId,
        assignedUserId: context.userId,
      },
    });

    expect(mine).toBe(3);
  });

  it("ignores an assignee from another organization", async () => {
    const mine = await seed();
    const theirs = await seed();

    await importLeads(mine, SHEET, { assignedUserId: theirs.userId });

    const leaked = await prisma.lead.count({
      where: {
        organizationId: mine.organizationId,
        assignedUserId: theirs.userId,
      },
    });

    expect(leaked).toBe(0);
  });

  it("keeps one organization's import out of another's pipeline", async () => {
    const mine = await seed();
    const theirs = await seed();

    await importLeads(mine, SHEET);

    expect(
      await prisma.lead.count({ where: { organizationId: theirs.organizationId } }),
    ).toBe(0);
  });

  it("refuses a file with no phone column", async () => {
    const context = await seed();

    await expect(
      importLeads(context, "Name,City\nRishabh,Indore"),
    ).rejects.toThrow(/phone column/i);
  });

  it("refuses a file with no rows", async () => {
    const context = await seed();

    await expect(importLeads(context, "Name,Phone")).rejects.toThrow(
      /no rows/i,
    );
  });
});

describe("previewing an import", () => {
  it("says what would happen without writing anything", async () => {
    const context = await seed();

    const preview = await previewImport(context, SHEET);

    expect(preview.ready).toBe(3);
    expect(preview.totalRows).toBe(3);
    expect(preview.sample).toHaveLength(3);

    // Nothing was created.
    expect(
      await prisma.lead.count({ where: { organizationId: context.organizationId } }),
    ).toBe(0);
  });

  it("shows which columns it understood and which it ignored", async () => {
    const context = await seed();

    const preview = await previewImport(
      context,
      "Full Name,Contact No,Referred By\nRishabh,9876500001,Ajay",
    );

    expect(preview.columns.name).toBe("Full Name");
    expect(preview.columns.phone).toBe("Contact No");
    expect(preview.unmappedHeaders).toContain("Referred By");
  });

  it("counts duplicates before anything is written", async () => {
    const context = await seed();
    await importLeads(context, SHEET);

    const preview = await previewImport(context, SHEET);

    expect(preview.ready).toBe(0);
    expect(preview.duplicates).toBe(3);
  });
});
