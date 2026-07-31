import {
  CampaignEntryStatus,
  CampaignPauseReason,
  CampaignStatus,
  UserRole,
} from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import type { OrgContext } from "@/server/auth/context";

/**
 * The whole campaign flow, run against the real database.
 *
 * The one thing stubbed is the dialler. Everything else — the queue, the claim,
 * the calling-hours gate, the webhook settling a call and releasing the next —
 * is the real code against real rows, because the failure this suite exists to
 * catch was a state machine that behaved differently from how it read.
 *
 * Each test builds its own organization and removes it afterwards, so it can
 * run repeatedly without leaving anything behind or colliding with real data.
 */

/** Calls the fake provider was asked to place, newest last. */
const dialled: { toNumber: string; metadata: Record<string, unknown> }[] = [];

let providerAvailable = true;

vi.mock("@/server/telephony/registry", () => ({
  getTelephonyProvider: () =>
    providerAvailable
      ? {
          id: "VAPI",
          isConfigured: () => true,
          placeCall: (input: {
            toNumber: string;
            context?: Record<string, unknown>;
          }) => {
            dialled.push({
              toNumber: input.toNumber,
              metadata: input.context ?? {},
            });
            return Promise.resolve({
              providerCallId: `fake-${String(dialled.length)}-${String(Math.round(performance.now() * 1000))}`,
              connected: false,
            });
          },
          verifyWebhook: () => true,
          parseWebhook: () => null,
        }
      : null,
  canDialFromApp: () => providerAvailable,
}));

// Audit writes read request headers, which do not exist outside a request.
vi.mock("@/server/services/audit.service", () => ({
  recordAudit: vi.fn(),
}));

const { prisma } = await import("@/server/db/prisma");
const {
  startCampaign,
  advanceCampaign,
  finishCampaignEntry,
  sweepCampaigns,
  getCampaign,
  cancelCampaign,
  resumeCampaign,
  rerunCampaign,
  deleteCampaign,
  listCampaigns,
} = await import("@/features/call/server/campaign.service");
const {
  createSchedule,
  runDueSchedules,
  listSchedules,
  setScheduleActive,
} = await import("@/features/call/server/campaign-schedule.service");

const created: string[] = [];

/**
 * Builds an isolated organization with `leadCount` callable leads.
 *
 * `callingHours` is how each scenario controls the gate: a window covering the
 * whole day to test dialling, a window that excludes now to test the pause.
 */
async function seed(options: {
  leadCount: number;
  callingHours: { start: number; end: number };
}): Promise<{ context: OrgContext; orgId: string }> {
  const stamp = `${String(Date.now())}-${String(Math.round(performance.now() * 1000))}`;

  const org = await prisma.organization.create({
    data: {
      name: `Campaign Flow ${stamp}`,
      slug: `campaign-flow-${stamp}`,
      timezone: "Asia/Kolkata",
      callingHoursStart: options.callingHours.start,
      callingHoursEnd: options.callingHours.end,
      users: {
        create: {
          email: `flow-${stamp}@example.test`,
          name: "Flow Manager",
          role: UserRole.SALES_MANAGER,
          passwordHash: "not-a-real-hash",
        },
      },
    },
    select: { id: true, users: { select: { id: true } } },
  });

  created.push(org.id);

  await prisma.lead.createMany({
    data: Array.from({ length: options.leadCount }, (_, index) => ({
      organizationId: org.id,
      name: `Flow Lead ${String(index + 1)}`,
      // Never a real number: the provider is stubbed, but a copy-paste of this
      // file into a live console should still not be able to ring anyone.
      phone: `+1555000${String(index).padStart(4, "0")}`,
    })),
  });

  return {
    orgId: org.id,
    context: {
      userId: org.users[0]!.id,
      organizationId: org.id,
      role: UserRole.SALES_MANAGER,
    } as OrgContext,
  };
}

/** The window that contains right now, so a campaign is allowed to dial. */
const ALWAYS_OPEN = { start: 0, end: 24 };

/** A window that cannot contain right now, whatever the clock says. */
function closedWindow(): { start: number; end: number } {
  const hour = new Date().toLocaleString("en-US", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    hour12: false,
  });
  const current = Number(hour) % 24;
  // A one-hour window an hour ahead of now: never open, never wrapping.
  const start = (current + 2) % 24;
  return { start, end: (start + 1) % 24 || 24 };
}

beforeEach(() => {
  dialled.length = 0;
  providerAvailable = true;
});

afterAll(async () => {
  for (const orgId of created) {
    await prisma.callCampaignEntry.deleteMany({ where: { organizationId: orgId } });
    await prisma.callCampaign.deleteMany({ where: { organizationId: orgId } });
    await prisma.campaignSchedule.deleteMany({ where: { organizationId: orgId } });
    await prisma.call.deleteMany({ where: { organizationId: orgId } });
    await prisma.leadActivity.deleteMany({ where: { organizationId: orgId } });
    await prisma.task.deleteMany({ where: { organizationId: orgId } });
    await prisma.lead.deleteMany({ where: { organizationId: orgId } });
    await prisma.user.deleteMany({ where: { organizationId: orgId } });
    await prisma.organization.delete({ where: { id: orgId } });
  }
  await prisma.$disconnect();
});

describe("campaign flow — start now, inside calling hours", () => {
  it("dials up to its concurrency and reports that it is running", async () => {
    const { context } = await seed({ leadCount: 5, callingHours: ALWAYS_OPEN });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 2,
      skipCalledWithinHours: 0,
    });

    expect(result.queued).toBe(5);
    expect(result.status).toBe(CampaignStatus.RUNNING);
    expect(result.pauseReason).toBeNull();

    // Two in flight, not five: the concurrency window is the whole point.
    expect(dialled).toHaveLength(2);

    const detail = await getCampaign(context, result.campaignId);
    expect(detail.dialing).toBe(2);
  });

  it("dials the next lead when a call reports back, until the list is done", async () => {
    const { context } = await seed({ leadCount: 4, callingHours: ALWAYS_OPEN });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 1,
      skipCalledWithinHours: 0,
    });

    expect(dialled).toHaveLength(1);

    // Walk the whole list the way the webhook does, one report at a time.
    for (let call = 1; call <= 4; call += 1) {
      const inFlight = await prisma.callCampaignEntry.findFirst({
        where: {
          campaignId: result.campaignId,
          status: CampaignEntryStatus.DIALING,
        },
        select: { id: true },
      });

      expect(inFlight).not.toBeNull();

      const settled = await finishCampaignEntry(inFlight!.id, null);
      expect(settled).not.toBeNull();
      await advanceCampaign(settled!.campaignId);
    }

    expect(dialled).toHaveLength(4);

    const detail = await getCampaign(context, result.campaignId);
    expect(detail.status).toBe(CampaignStatus.COMPLETED);
    expect(detail.settled).toBe(4);
    expect(detail.progress).toBe(100);
  });

  it("never releases two calls for one report", async () => {
    // A redelivered webhook must not dial an extra buyer.
    const { context } = await seed({ leadCount: 3, callingHours: ALWAYS_OPEN });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 1,
      skipCalledWithinHours: 0,
    });

    const entry = await prisma.callCampaignEntry.findFirstOrThrow({
      where: {
        campaignId: result.campaignId,
        status: CampaignEntryStatus.DIALING,
      },
      select: { id: true },
    });

    const first = await finishCampaignEntry(entry.id, null);
    const redelivered = await finishCampaignEntry(entry.id, null);

    expect(first).not.toBeNull();
    expect(redelivered).toBeNull();

    await advanceCampaign(result.campaignId);
    expect(dialled).toHaveLength(2);
  });
});

describe("campaign flow — outside calling hours", () => {
  it("dials nobody and says so, instead of claiming it is calling", async () => {
    // The exact failure that made bulk calling look broken: a campaign started
    // at night reported "calling N leads" and rang nobody.
    const { context } = await seed({
      leadCount: 3,
      callingHours: closedWindow(),
    });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 3,
      skipCalledWithinHours: 0,
    });

    expect(dialled).toHaveLength(0);
    expect(result.status).toBe(CampaignStatus.PAUSED);
    expect(result.pauseReason).toBe(CampaignPauseReason.OUTSIDE_HOURS);
    // The leads keep their place rather than being thrown away.
    expect(result.queued).toBe(3);
  });

  it("keeps every lead queued so the sweeper can pick them up later", async () => {
    const { context } = await seed({
      leadCount: 3,
      callingHours: closedWindow(),
    });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 3,
      skipCalledWithinHours: 0,
    });

    const queued = await prisma.callCampaignEntry.count({
      where: {
        campaignId: result.campaignId,
        status: CampaignEntryStatus.QUEUED,
      },
    });

    expect(queued).toBe(3);
  });
});

describe("campaign flow — resuming a paused campaign", () => {
  it("refuses to resume outside calling hours, and says why", async () => {
    // The button used to flip the campaign to running, dial nobody, and have
    // `advanceCampaign` park it again before the page reloaded — so pressing
    // Resume looked like it did nothing at all.
    const { context } = await seed({
      leadCount: 2,
      callingHours: closedWindow(),
    });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 1,
      skipCalledWithinHours: 0,
    });

    expect(result.status).toBe(CampaignStatus.PAUSED);

    await expect(
      resumeCampaign(context, result.campaignId),
    ).rejects.toThrow(/calling hours/i);

    // And it is left paused rather than flickering through running.
    const detail = await getCampaign(context, result.campaignId);
    expect(detail.status).toBe(CampaignStatus.PAUSED);
    expect(detail.pauseReason).toBe(CampaignPauseReason.OUTSIDE_HOURS);
    expect(dialled).toHaveLength(0);
  });

  it("resumes and dials once the window is open", async () => {
    const { context, orgId } = await seed({
      leadCount: 2,
      callingHours: closedWindow(),
    });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 1,
      skipCalledWithinHours: 0,
    });

    expect(dialled).toHaveLength(0);

    // The window opens — exactly what the sweeper waits for each morning.
    await prisma.organization.update({
      where: { id: orgId },
      data: { callingHoursStart: 0, callingHoursEnd: 24 },
    });

    await resumeCampaign(context, result.campaignId);

    const detail = await getCampaign(context, result.campaignId);
    expect(detail.status).toBe(CampaignStatus.RUNNING);
    expect(dialled).toHaveLength(1);
  });

  it("wakes itself on a sweep once the window opens", async () => {
    const { context, orgId } = await seed({
      leadCount: 2,
      callingHours: closedWindow(),
    });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 1,
      skipCalledWithinHours: 0,
    });

    expect(dialled).toHaveLength(0);

    await prisma.organization.update({
      where: { id: orgId },
      data: { callingHoursStart: 0, callingHoursEnd: 24 },
    });

    const sweep = await sweepCampaigns();
    expect(sweep.resumedCampaigns).toBeGreaterThanOrEqual(1);

    const detail = await getCampaign(context, result.campaignId);
    expect(detail.status).toBe(CampaignStatus.RUNNING);
    expect(dialled.length).toBeGreaterThanOrEqual(1);
  });
});

describe("campaign flow — scheduled", () => {
  it("waits for its time instead of dialling", async () => {
    const { context } = await seed({ leadCount: 2, callingHours: ALWAYS_OPEN });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 2,
      skipCalledWithinHours: 0,
      scheduledFor: new Date(Date.now() + 60 * 60 * 1000),
    });

    expect(result.status).toBe(CampaignStatus.SCHEDULED);
    expect(result.scheduledFor).not.toBeNull();
    expect(dialled).toHaveLength(0);
  });

  it("starts itself once the time has passed", async () => {
    const { context } = await seed({ leadCount: 2, callingHours: ALWAYS_OPEN });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 2,
      skipCalledWithinHours: 0,
      scheduledFor: new Date(Date.now() + 30_000),
    });

    expect(dialled).toHaveLength(0);

    // Move its start time into the past rather than waiting out the clock.
    await prisma.callCampaign.update({
      where: { id: result.campaignId },
      data: { scheduledFor: new Date(Date.now() - 1000) },
    });

    const sweep = await sweepCampaigns();

    expect(sweep.launchedCampaigns).toBeGreaterThanOrEqual(1);

    const detail = await getCampaign(context, result.campaignId);
    expect(detail.status).toBe(CampaignStatus.RUNNING);
    expect(dialled.length).toBeGreaterThanOrEqual(2);
  });

  it("can be stopped before it ever starts", async () => {
    const { context } = await seed({ leadCount: 2, callingHours: ALWAYS_OPEN });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 1,
      skipCalledWithinHours: 0,
      scheduledFor: new Date(Date.now() + 60 * 60 * 1000),
    });

    await cancelCampaign(context, result.campaignId);

    const detail = await getCampaign(context, result.campaignId);
    expect(detail.status).toBe(CampaignStatus.CANCELLED);
    expect(dialled).toHaveLength(0);

    // And a sweep afterwards must not resurrect it.
    await sweepCampaigns();
    const after = await getCampaign(context, result.campaignId);
    expect(after.status).toBe(CampaignStatus.CANCELLED);
  });
});

describe("campaign flow — no provider", () => {
  it("refuses to build a campaign it cannot dial", async () => {
    const { context } = await seed({ leadCount: 2, callingHours: ALWAYS_OPEN });

    providerAvailable = false;

    await expect(
      startCampaign(context, {
        filters: {},
        concurrency: 1,
        skipCalledWithinHours: 0,
      }),
    ).rejects.toThrow();
  });
});

describe("campaign flow — re-run", () => {
  it("only calls the buyers who were never reached", async () => {
    const { context } = await seed({ leadCount: 3, callingHours: ALWAYS_OPEN });

    const first = await startCampaign(context, {
      filters: {},
      concurrency: 3,
      skipCalledWithinHours: 0,
    });

    // One buyer is spoken to; the other two are not.
    const entries = await prisma.callCampaignEntry.findMany({
      where: { campaignId: first.campaignId },
      select: { id: true, leadId: true },
      orderBy: { createdAt: "asc" },
    });

    const call = await prisma.call.create({
      data: {
        organizationId: context.organizationId,
        leadId: entries[0]!.leadId,
        provider: "VAPI",
        direction: "OUTBOUND",
        status: "COMPLETED",
        outcome: "CONNECTED",
        durationSeconds: 60,
        startedAt: new Date(),
      },
      select: { id: true },
    });

    await prisma.callCampaignEntry.update({
      where: { id: entries[0]!.id },
      data: { status: CampaignEntryStatus.DONE, callId: call.id },
    });
    await prisma.callCampaignEntry.updateMany({
      where: { id: { in: [entries[1]!.id, entries[2]!.id] } },
      data: { status: CampaignEntryStatus.FAILED, reason: "no answer" },
    });

    dialled.length = 0;

    const again = await rerunCampaign(context, first.campaignId, {
      mode: "unreached",
      skipCalledWithinHours: 0,
    });

    expect(again.queued).toBe(2);
    expect(again.campaignId).not.toBe(first.campaignId);

    // The buyer already spoken to must not be rung a second time.
    const rerunEntries = await prisma.callCampaignEntry.findMany({
      where: { campaignId: again.campaignId },
      select: { leadId: true },
    });
    expect(rerunEntries.map((e) => e.leadId)).not.toContain(entries[0]!.leadId);
  });

  it("can call the whole list again when asked", async () => {
    const { context } = await seed({ leadCount: 3, callingHours: ALWAYS_OPEN });

    const first = await startCampaign(context, {
      filters: {},
      concurrency: 3,
      skipCalledWithinHours: 0,
    });

    const again = await rerunCampaign(context, first.campaignId, {
      mode: "all",
      skipCalledWithinHours: 0,
    });

    expect(again.queued).toBe(3);
  });

  it("leaves the original campaign and its record untouched", async () => {
    const { context } = await seed({ leadCount: 2, callingHours: ALWAYS_OPEN });

    const first = await startCampaign(context, {
      filters: {},
      concurrency: 2,
      skipCalledWithinHours: 0,
    });

    await rerunCampaign(context, first.campaignId, {
      mode: "all",
      skipCalledWithinHours: 0,
    });

    // A re-run is a new campaign, never a reset — the first run's transcripts
    // are the only record of what those buyers were told.
    const original = await getCampaign(context, first.campaignId);
    expect(original.total).toBe(2);
    expect(original.status).not.toBe(CampaignStatus.CANCELLED);
  });

  it("refuses when everyone was already reached", async () => {
    const { context } = await seed({ leadCount: 1, callingHours: ALWAYS_OPEN });

    const first = await startCampaign(context, {
      filters: {},
      concurrency: 1,
      skipCalledWithinHours: 0,
    });

    const entry = await prisma.callCampaignEntry.findFirstOrThrow({
      where: { campaignId: first.campaignId },
      select: { id: true, leadId: true },
    });

    const call = await prisma.call.create({
      data: {
        organizationId: context.organizationId,
        leadId: entry.leadId,
        provider: "VAPI",
        direction: "OUTBOUND",
        status: "COMPLETED",
        outcome: "CONNECTED",
        durationSeconds: 45,
        startedAt: new Date(),
      },
      select: { id: true },
    });

    await prisma.callCampaignEntry.update({
      where: { id: entry.id },
      data: { status: CampaignEntryStatus.DONE, callId: call.id },
    });

    await expect(
      rerunCampaign(context, first.campaignId, {
        mode: "unreached",
        skipCalledWithinHours: 0,
      }),
    ).rejects.toThrow(/nobody left/i);
  });
});

describe("campaign flow — delete", () => {
  it("refuses to delete a campaign that is still dialling", async () => {
    // Deleting mid-dial would leave calls in flight for something the user
    // believes is gone.
    const { context } = await seed({ leadCount: 2, callingHours: ALWAYS_OPEN });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 1,
      skipCalledWithinHours: 0,
    });

    await expect(
      deleteCampaign(context, result.campaignId),
    ).rejects.toThrow(/stop the campaign/i);
  });

  it("removes a stopped campaign from the list", async () => {
    const { context } = await seed({ leadCount: 2, callingHours: ALWAYS_OPEN });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 1,
      skipCalledWithinHours: 0,
    });

    await cancelCampaign(context, result.campaignId);
    await deleteCampaign(context, result.campaignId);

    const listed = await listCampaigns(context);
    expect(listed.map((c) => c.id)).not.toContain(result.campaignId);

    // And it is gone from the caller's reach entirely.
    await expect(getCampaign(context, result.campaignId)).rejects.toThrow();
  });

  it("keeps the calls the campaign placed", async () => {
    // Soft delete: a transcript is the record of what a buyer was told, and
    // hiding a campaign must not unsay it.
    const { context, orgId } = await seed({
      leadCount: 1,
      callingHours: ALWAYS_OPEN,
    });

    const result = await startCampaign(context, {
      filters: {},
      concurrency: 1,
      skipCalledWithinHours: 0,
    });

    const before = await prisma.call.count({ where: { organizationId: orgId } });

    await cancelCampaign(context, result.campaignId);
    await deleteCampaign(context, result.campaignId);

    const after = await prisma.call.count({ where: { organizationId: orgId } });
    expect(after).toBe(before);
  });
});

describe("campaign flow — recurring schedules", () => {
  /** A schedule due right now, whatever the clock says. */
  async function dueNow(context: OrgContext, name: string) {
    const schedule = await createSchedule(context, {
      name,
      filters: {},
      concurrency: 2,
      skipCalledWithinHours: 0,
      hour: 10,
      minute: 0,
      daysOfWeek: [],
    });

    await prisma.campaignSchedule.update({
      where: { id: schedule.id },
      data: { nextRunAt: new Date(Date.now() - 60_000) },
    });

    return schedule;
  }

  it("builds a campaign when its time comes", async () => {
    const { context } = await seed({ leadCount: 3, callingHours: ALWAYS_OPEN });
    await dueNow(context, "Daily follow-ups");

    const result = await runDueSchedules();

    expect(result.started).toBeGreaterThanOrEqual(1);
    const campaigns = await listCampaigns(context);
    expect(campaigns.length).toBe(1);
    expect(campaigns[0]!.total).toBe(3);
    expect(dialled.length).toBeGreaterThanOrEqual(2);
  });

  it("moves its next run forward instead of firing again", async () => {
    // The failure that would matter most: a schedule that leaves its due time
    // in the past dials the list on every sweep, forever.
    const { context } = await seed({ leadCount: 2, callingHours: ALWAYS_OPEN });
    await dueNow(context, "Repeat guard");

    await runDueSchedules();
    const after = await listSchedules(context);
    expect(after[0]!.nextRunAt!.getTime()).toBeGreaterThan(Date.now());

    dialled.length = 0;
    const second = await runDueSchedules();

    expect(second.started).toBe(0);
    expect(dialled).toHaveLength(0);
  });

  it("stays on when a run finds nobody due", async () => {
    // A quiet morning is normal for a follow-up routine, not a fault.
    const { context } = await seed({ leadCount: 1, callingHours: ALWAYS_OPEN });
    await prisma.lead.deleteMany({
      where: { organizationId: context.organizationId },
    });
    await dueNow(context, "Nobody due");

    const result = await runDueSchedules();

    expect(result.empty).toBeGreaterThanOrEqual(1);
    const after = await listSchedules(context);
    expect(after[0]!.active).toBe(true);
  });

  it("does not run a paused schedule", async () => {
    const { context } = await seed({ leadCount: 2, callingHours: ALWAYS_OPEN });
    const schedule = await dueNow(context, "Paused one");

    await setScheduleActive(context, schedule.id, false);
    dialled.length = 0;

    const result = await runDueSchedules();

    expect(result.started).toBe(0);
    expect(dialled).toHaveLength(0);
  });

  it("recomputes the next run on resume rather than firing immediately", async () => {
    // A schedule paused for a week has a stale due time in the past; waking it
    // must not dial the moment it is switched back on.
    const { context } = await seed({ leadCount: 2, callingHours: ALWAYS_OPEN });
    const schedule = await dueNow(context, "Resumed");

    await setScheduleActive(context, schedule.id, false);
    await setScheduleActive(context, schedule.id, true);

    const after = await listSchedules(context);
    expect(after[0]!.nextRunAt!.getTime()).toBeGreaterThan(Date.now());
  });

  it("stops itself when its author no longer has access", async () => {
    // A schedule runs under its creator's scope. If that person is gone, it
    // must stop rather than quietly run as somebody broader.
    const { context, orgId } = await seed({
      leadCount: 2,
      callingHours: ALWAYS_OPEN,
    });
    await dueNow(context, "Orphaned");

    await prisma.user.updateMany({
      where: { organizationId: orgId },
      data: { deletedAt: new Date() },
    });

    dialled.length = 0;
    const result = await runDueSchedules();

    expect(result.paused).toBeGreaterThanOrEqual(1);
    expect(dialled).toHaveLength(0);

    const still = await prisma.campaignSchedule.findFirstOrThrow({
      where: { organizationId: orgId },
      select: { active: true, pausedReason: true },
    });
    expect(still.active).toBe(false);
    expect(still.pausedReason).toContain("no longer has access");
  });
});
