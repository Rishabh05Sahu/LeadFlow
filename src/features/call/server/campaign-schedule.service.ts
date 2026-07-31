import { UserStatus, type Prisma } from "@prisma/client";

import { NotFoundError, ValidationError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import type { OrgContext } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";
import { recordAudit } from "@/server/services/audit.service";

import { describeCadence, nextRunAt } from "@/features/call/schedule-policy";
import { startCampaign } from "@/features/call/server/campaign.service";
import type { CreateScheduleInput } from "@/features/call/schemas/campaign.schema";

const log = createLogger("campaign-schedule");

/** Schedules examined per sweep. Far above any real tenant's count. */
const SWEEP_LIMIT = 100;

export interface ScheduleSummary {
  id: string;
  name: string;
  cadence: string;
  hour: number;
  minute: number;
  daysOfWeek: number[];
  concurrency: number;
  active: boolean;
  pausedReason: string | null;
  lastRunAt: Date | null;
  nextRunAt: Date | null;
  createdByName: string | null;
}

function toSummary(row: {
  id: string;
  name: string;
  hour: number;
  minute: number;
  daysOfWeek: number[];
  concurrency: number;
  active: boolean;
  pausedReason: string | null;
  lastRunAt: Date | null;
  nextRunAt: Date | null;
  createdBy: { name: string | null; email: string } | null;
}): ScheduleSummary {
  return {
    id: row.id,
    name: row.name,
    cadence: describeCadence(row.daysOfWeek, row.hour, row.minute),
    hour: row.hour,
    minute: row.minute,
    daysOfWeek: row.daysOfWeek,
    concurrency: row.concurrency,
    active: row.active,
    pausedReason: row.pausedReason,
    lastRunAt: row.lastRunAt,
    nextRunAt: row.nextRunAt,
    createdByName: row.createdBy?.name ?? row.createdBy?.email ?? null,
  };
}

const SUMMARY_SELECT = {
  id: true,
  name: true,
  hour: true,
  minute: true,
  daysOfWeek: true,
  concurrency: true,
  active: true,
  pausedReason: true,
  lastRunAt: true,
  nextRunAt: true,
  createdBy: { select: { name: true, email: true } },
} satisfies Prisma.CampaignScheduleSelect;

/**
 * Creates a standing instruction to run a campaign on a recurring basis.
 *
 * Stores the filters rather than the leads they currently match, so each run
 * picks up whoever is due that morning. A schedule that froze its list on the
 * day it was made would chase the same people forever and miss everyone new —
 * which for a follow-up routine is the entire point.
 */
export async function createSchedule(
  context: OrgContext,
  input: CreateScheduleInput,
): Promise<ScheduleSummary> {
  const organization = await prisma.organization.findFirst({
    where: { id: context.organizationId, deletedAt: null },
    select: { timezone: true },
  });

  if (organization === null) {
    throw new NotFoundError("Organization");
  }

  const due = nextRunAt({
    timeZone: organization.timezone,
    hour: input.hour,
    minute: input.minute,
    daysOfWeek: input.daysOfWeek,
  });

  if (due === null) {
    throw new ValidationError("That schedule never comes round — pick a day.");
  }

  const schedule = await prisma.campaignSchedule.create({
    data: {
      organizationId: context.organizationId,
      createdById: context.userId,
      name: input.name,
      filters: input.filters as Prisma.InputJsonValue,
      concurrency: input.concurrency,
      skipCalledWithinHours: input.skipCalledWithinHours,
      hour: input.hour,
      minute: input.minute,
      daysOfWeek: [...input.daysOfWeek],
      nextRunAt: due,
    },
    select: SUMMARY_SELECT,
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "campaign_schedule.created",
    entityType: "CampaignSchedule",
    entityId: schedule.id,
    metadata: {
      hour: input.hour,
      minute: input.minute,
      daysOfWeek: [...input.daysOfWeek],
      filters: input.filters as Prisma.InputJsonValue,
    },
  });

  log.info({ scheduleId: schedule.id, nextRunAt: due }, "schedule created");

  return toSummary(schedule);
}

export async function listSchedules(
  context: OrgContext,
): Promise<ScheduleSummary[]> {
  const rows = await prisma.campaignSchedule.findMany({
    where: { organizationId: context.organizationId, deletedAt: null },
    select: SUMMARY_SELECT,
    orderBy: [{ createdAt: "desc" }],
    take: 50,
  });

  return rows.map(toSummary);
}

/** Loads a schedule the caller is allowed to touch, or throws. */
async function requireSchedule(
  context: OrgContext,
  scheduleId: string,
): Promise<{ id: string; hour: number; minute: number; daysOfWeek: number[] }> {
  const schedule = await prisma.campaignSchedule.findFirst({
    where: {
      id: scheduleId,
      organizationId: context.organizationId,
      deletedAt: null,
    },
    select: { id: true, hour: true, minute: true, daysOfWeek: true },
  });

  if (schedule === null) {
    throw new NotFoundError("Schedule");
  }

  return schedule;
}

export async function setScheduleActive(
  context: OrgContext,
  scheduleId: string,
  active: boolean,
): Promise<void> {
  const schedule = await requireSchedule(context, scheduleId);

  const organization = await prisma.organization.findFirst({
    where: { id: context.organizationId, deletedAt: null },
    select: { timezone: true },
  });

  // Recomputed on resume rather than reused: a schedule paused for a week has
  // a stale next run in the past, which would fire immediately on waking.
  const due = active
    ? nextRunAt({
        timeZone: organization?.timezone ?? "Asia/Kolkata",
        hour: schedule.hour,
        minute: schedule.minute,
        daysOfWeek: schedule.daysOfWeek,
      })
    : null;

  await prisma.campaignSchedule.update({
    where: { id: schedule.id },
    data: { active, pausedReason: null, nextRunAt: due },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: active ? "campaign_schedule.resumed" : "campaign_schedule.paused",
    entityType: "CampaignSchedule",
    entityId: schedule.id,
  });
}

export async function deleteSchedule(
  context: OrgContext,
  scheduleId: string,
): Promise<void> {
  const schedule = await requireSchedule(context, scheduleId);

  await prisma.campaignSchedule.update({
    where: { id: schedule.id },
    data: { deletedAt: new Date(), active: false, nextRunAt: null },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "campaign_schedule.deleted",
    entityType: "CampaignSchedule",
    entityId: schedule.id,
  });
}

export interface ScheduleRunResult {
  /** Schedules whose time had come. */
  due: number;
  /** Runs that produced a campaign. */
  started: number;
  /** Runs that found nobody to call, which is a normal quiet morning. */
  empty: number;
  /** Schedules switched off because they could no longer run safely. */
  paused: number;
}

/**
 * Runs every schedule whose time has come, across all tenants.
 *
 * Called from the cron sweeper, so there is no signed-in user. Each schedule
 * runs under *its author's* scope, rebuilt from the database at run time —
 * never a borrowed admin context. That means a schedule made by a sales
 * executive keeps calling only their own leads, and one whose author has been
 * removed or suspended stops rather than quietly widening.
 */
export async function runDueSchedules(
  now: Date = new Date(),
): Promise<ScheduleRunResult> {
  const result: ScheduleRunResult = { due: 0, started: 0, empty: 0, paused: 0 };

  const schedules = await prisma.campaignSchedule.findMany({
    where: { active: true, deletedAt: null, nextRunAt: { lte: now } },
    select: {
      id: true,
      organizationId: true,
      createdById: true,
      name: true,
      filters: true,
      concurrency: true,
      skipCalledWithinHours: true,
      hour: true,
      minute: true,
      daysOfWeek: true,
      organization: { select: { timezone: true } },
    },
    take: SWEEP_LIMIT,
  });

  for (const schedule of schedules) {
    result.due += 1;

    // Claim it first. Two overlapping sweeps must not both dial the list.
    const advanceTo = nextRunAt(
      {
        timeZone: schedule.organization.timezone,
        hour: schedule.hour,
        minute: schedule.minute,
        daysOfWeek: schedule.daysOfWeek,
      },
      now,
    );

    const claimed = await prisma.campaignSchedule.updateMany({
      where: { id: schedule.id, active: true, nextRunAt: { lte: now } },
      data: { nextRunAt: advanceTo, lastRunAt: now },
    });

    if (claimed.count === 0) {
      continue;
    }

    const owner =
      schedule.createdById === null
        ? null
        : await prisma.user.findFirst({
            where: {
              id: schedule.createdById,
              organizationId: schedule.organizationId,
              deletedAt: null,
              status: UserStatus.ACTIVE,
            },
            select: { id: true, role: true },
          });

    if (owner === null) {
      await pauseSchedule(
        schedule.id,
        "The person who created this schedule no longer has access.",
      );
      result.paused += 1;
      continue;
    }

    const context = {
      userId: owner.id,
      organizationId: schedule.organizationId,
      role: owner.role,
    } as OrgContext;

    try {
      const campaign = await startCampaign(context, {
        filters: (schedule.filters ?? {}) as Record<string, unknown>,
        name: `${schedule.name} — ${formatRunDate(now, schedule.organization.timezone)}`,
        concurrency: schedule.concurrency,
        skipCalledWithinHours: schedule.skipCalledWithinHours,
      });

      result.started += 1;
      log.info(
        { scheduleId: schedule.id, campaignId: campaign.campaignId },
        "schedule started a campaign",
      );
    } catch (error) {
      // Nobody matching the filters is the normal case for a follow-up
      // routine on a quiet morning, not a fault. The schedule stays on.
      if (error instanceof ValidationError) {
        result.empty += 1;
        continue;
      }

      // Anything else — no provider, for instance — would repeat every day
      // until someone noticed, so it stops and says why.
      await pauseSchedule(
        schedule.id,
        error instanceof Error ? error.message : "The run failed.",
      );
      result.paused += 1;
      log.error({ err: error, scheduleId: schedule.id }, "schedule run failed");
    }
  }

  return result;
}

async function pauseSchedule(id: string, reason: string): Promise<void> {
  await prisma.campaignSchedule.update({
    where: { id },
    data: { active: false, pausedReason: reason, nextRunAt: null },
  });
}

/** A short date for the campaign name, so a day's run is identifiable. */
function formatRunDate(now: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone,
    day: "numeric",
    month: "short",
  }).format(now);
}
