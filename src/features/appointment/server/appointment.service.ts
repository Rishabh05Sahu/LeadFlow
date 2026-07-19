import {
  AppointmentStatus,
  AppointmentType,
  LeadActivityType,
  LeadStatus,
  NotificationType,
  UserStatus,
  type Prisma,
} from "@prisma/client";

import { ConflictError, ForbiddenError, NotFoundError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import type { OrgContext } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";
import { canSeeAll, ownerScope } from "@/server/scope";
import { recordAudit } from "@/server/services/audit.service";
import { notify } from "@/server/services/notification.service";

import { LEAD_STATUS_ORDER as LEAD_STAGE_ORDER } from "@/features/lead/constants";
import { leadScope } from "@/features/lead/server/lead-scope";
import type {
  AppointmentFilters,
  CreateAppointmentInput,
  UpdateAppointmentInput,
} from "@/features/appointment/schemas/appointment.schema";

const log = createLogger("appointment-service");

/** Appointments are owner-scoped like leads and tasks. */
export function appointmentScope(
  context: OrgContext,
): Prisma.AppointmentWhereInput {
  return ownerScope(context, "appointment:read_all", "assignedUserId");
}

export function canSeeAllAppointments(context: OrgContext): boolean {
  return canSeeAll(context, "appointment:read_all");
}

export interface AppointmentSummary {
  id: string;
  title: string;
  type: AppointmentType;
  status: AppointmentStatus;
  startAt: Date;
  endAt: Date;
  location: string | null;
  meetingUrl: string | null;
  notes: string | null;
  leadId: string | null;
  leadName: string | null;
  leadPhone: string | null;
  propertyId: string | null;
  propertyTitle: string | null;
  assignedUserId: string | null;
  assignedUserName: string | null;
}

const SUMMARY_SELECT = {
  id: true,
  title: true,
  type: true,
  status: true,
  startAt: true,
  endAt: true,
  location: true,
  meetingUrl: true,
  notes: true,
  leadId: true,
  propertyId: true,
  assignedUserId: true,
  lead: { select: { name: true, phone: true } },
  property: { select: { title: true } },
  assignedUser: { select: { name: true, email: true } },
} satisfies Prisma.AppointmentSelect;

type AppointmentRow = Prisma.AppointmentGetPayload<{
  select: typeof SUMMARY_SELECT;
}>;

function toSummary(row: AppointmentRow): AppointmentSummary {
  const { lead, property, assignedUser, ...rest } = row;

  return {
    ...rest,
    leadName: lead?.name ?? null,
    leadPhone: lead?.phone ?? null,
    propertyTitle: property?.title ?? null,
    assignedUserName: assignedUser?.name ?? assignedUser?.email ?? null,
  };
}

/**
 * Lists appointments within a time window.
 *
 * The window is inclusive of anything overlapping it, not merely starting
 * inside it — a site visit running from 4pm to 6pm belongs on the calendar for
 * a window beginning at 5pm.
 */
export async function listAppointments(
  context: OrgContext,
  filters: AppointmentFilters,
): Promise<AppointmentSummary[]> {
  const where: Prisma.AppointmentWhereInput = { ...appointmentScope(context) };

  if (filters.from !== undefined) {
    where.endAt = { gte: filters.from };
  }
  if (filters.to !== undefined) {
    where.startAt = { lte: filters.to };
  }
  if (filters.type !== undefined) {
    where.type = filters.type;
  }
  if (filters.status !== undefined) {
    where.status = filters.status;
  }
  if (filters.assignedUserId !== undefined) {
    where.assignedUserId = filters.assignedUserId;
  }

  const rows = await prisma.appointment.findMany({
    where,
    select: SUMMARY_SELECT,
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
    take: 500,
  });

  return rows.map(toSummary);
}

/** The caller's next few appointments, for the dashboard. */
export async function listUpcomingAppointments(
  context: OrgContext,
  limit = 5,
): Promise<AppointmentSummary[]> {
  const rows = await prisma.appointment.findMany({
    where: {
      ...appointmentScope(context),
      startAt: { gte: new Date() },
      status: {
        notIn: [AppointmentStatus.CANCELLED, AppointmentStatus.COMPLETED],
      },
    },
    select: SUMMARY_SELECT,
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
    take: limit,
  });

  return rows.map(toSummary);
}

async function assertAssignable(
  context: OrgContext,
  userId: string,
): Promise<void> {
  const member = await prisma.user.findFirst({
    where: {
      id: userId,
      organizationId: context.organizationId,
      status: UserStatus.ACTIVE,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (member === null) {
    throw new ForbiddenError("That person is not a member of your workspace.");
  }
}

/** A lead may only be attached if the caller is allowed to see it. */
async function assertLeadVisible(
  context: OrgContext,
  leadId: string,
): Promise<void> {
  const lead = await prisma.lead.findFirst({
    where: { ...leadScope(context), id: leadId },
    select: { id: true },
  });

  if (lead === null) {
    throw new NotFoundError("Lead");
  }
}

async function assertPropertyInOrg(
  context: OrgContext,
  propertyId: string,
): Promise<void> {
  const property = await prisma.property.findFirst({
    where: {
      id: propertyId,
      organizationId: context.organizationId,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (property === null) {
    throw new NotFoundError("Property");
  }
}

/**
 * Rejects a booking that collides with one the same agent already has.
 *
 * Double-booking an agent is the kind of mistake that costs a site visit, and
 * it is far cheaper to refuse than to discover on the day. Cancelled
 * appointments do not count, and an appointment never conflicts with itself.
 *
 * @throws {ConflictError} when the agent is already booked in that window.
 */
async function assertNoClash(
  context: OrgContext,
  assignedUserId: string,
  startAt: Date,
  endAt: Date,
  excludeAppointmentId?: string,
): Promise<void> {
  const clash = await prisma.appointment.findFirst({
    where: {
      organizationId: context.organizationId,
      assignedUserId,
      deletedAt: null,
      status: { not: AppointmentStatus.CANCELLED },
      ...(excludeAppointmentId === undefined
        ? {}
        : { id: { not: excludeAppointmentId } }),
      // Two windows overlap when each starts before the other ends.
      startAt: { lt: endAt },
      endAt: { gt: startAt },
    },
    select: { id: true, title: true, startAt: true },
  });

  if (clash !== null) {
    throw new ConflictError(
      `That clashes with "${clash.title}". Pick another time or a different agent.`,
    );
  }
}

function blank(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? null : trimmed;
}

export async function createAppointment(
  context: OrgContext,
  input: CreateAppointmentInput,
): Promise<{ id: string }> {
  const leadId = blank(input.leadId);
  const propertyId = blank(input.propertyId);
  const assignedUserId = blank(input.assignedUserId) ?? context.userId;

  if (leadId !== null) {
    await assertLeadVisible(context, leadId);
  }
  if (propertyId !== null) {
    await assertPropertyInOrg(context, propertyId);
  }
  await assertAssignable(context, assignedUserId);
  await assertNoClash(context, assignedUserId, input.startAt, input.endAt);

  const appointment = await prisma.$transaction(async (tx) => {
    const created = await tx.appointment.create({
      data: {
        organizationId: context.organizationId,
        leadId,
        propertyId,
        assignedUserId,
        createdById: context.userId,
        type: input.type,
        title: input.title.trim(),
        startAt: input.startAt,
        endAt: input.endAt,
        location: blank(input.location),
        meetingUrl: blank(input.meetingUrl),
        notes: blank(input.notes),
      },
      select: { id: true, title: true },
    });

    // A booking is part of the lead's story, so it belongs on its timeline.
    if (leadId !== null) {
      await tx.leadActivity.create({
        data: {
          organizationId: context.organizationId,
          leadId,
          actorId: context.userId,
          type: LeadActivityType.CONTACTED,
          summary: `${labelFor(input.type)} scheduled: ${created.title}`,
          metadata: { appointmentId: created.id },
        },
      });
    }

    return created;
  });

  log.info({ appointmentId: appointment.id }, "appointment created");

  if (assignedUserId !== context.userId) {
    await notify({
      organizationId: context.organizationId,
      userId: assignedUserId,
      type: NotificationType.APPOINTMENT_SCHEDULED,
      title: "An appointment was booked for you",
      body: appointment.title,
      actionUrl: "/appointments",
    });
  }

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "appointment.created",
    entityType: "Appointment",
    entityId: appointment.id,
    metadata: { title: appointment.title, type: input.type },
  });

  return { id: appointment.id };
}

export async function updateAppointment(
  context: OrgContext,
  input: UpdateAppointmentInput,
): Promise<void> {
  const existing = await prisma.appointment.findFirst({
    where: { ...appointmentScope(context), id: input.id },
    select: { id: true, assignedUserId: true },
  });

  if (existing === null) {
    throw new NotFoundError("Appointment");
  }

  const leadId = blank(input.leadId);
  const propertyId = blank(input.propertyId);
  const assignedUserId = blank(input.assignedUserId) ?? context.userId;

  if (leadId !== null) {
    await assertLeadVisible(context, leadId);
  }
  if (propertyId !== null) {
    await assertPropertyInOrg(context, propertyId);
  }
  await assertAssignable(context, assignedUserId);
  await assertNoClash(
    context,
    assignedUserId,
    input.startAt,
    input.endAt,
    existing.id,
  );

  await prisma.appointment.update({
    where: { id: existing.id },
    data: {
      leadId,
      propertyId,
      assignedUserId,
      type: input.type,
      title: input.title.trim(),
      startAt: input.startAt,
      endAt: input.endAt,
      location: blank(input.location),
      meetingUrl: blank(input.meetingUrl),
      notes: blank(input.notes),
    },
  });

  if (assignedUserId !== existing.assignedUserId) {
    await notify({
      organizationId: context.organizationId,
      userId: assignedUserId,
      type: NotificationType.APPOINTMENT_SCHEDULED,
      title: "An appointment was assigned to you",
      body: input.title,
      actionUrl: "/appointments",
    });
  }

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "appointment.updated",
    entityType: "Appointment",
    entityId: existing.id,
    metadata: { title: input.title },
  });
}

/**
 * Records the outcome of an appointment.
 *
 * A completed site visit moves the lead to `SITE_VISIT_COMPLETED` — the stage
 * change is the whole point of recording the outcome, and making the user do
 * it separately is how pipelines go stale.
 */
export async function changeAppointmentStatus(
  context: OrgContext,
  id: string,
  status: AppointmentStatus,
): Promise<void> {
  const existing = await prisma.appointment.findFirst({
    where: { ...appointmentScope(context), id },
    select: { id: true, status: true, title: true, leadId: true, type: true },
  });

  if (existing === null) {
    throw new NotFoundError("Appointment");
  }

  if (existing.status === status) {
    return;
  }

  await prisma.$transaction(async (tx) => {
    await tx.appointment.update({
      where: { id: existing.id },
      data: { status },
    });

    if (existing.leadId === null) {
      return;
    }

    await tx.leadActivity.create({
      data: {
        organizationId: context.organizationId,
        leadId: existing.leadId,
        actorId: context.userId,
        type: LeadActivityType.CONTACTED,
        summary: `${labelFor(existing.type)} marked ${status.toLowerCase().replace(/_/g, " ")}: ${existing.title}`,
      },
    });

    if (
      status !== AppointmentStatus.COMPLETED ||
      existing.type !== AppointmentType.SITE_VISIT
    ) {
      return;
    }

    const lead = await tx.lead.findUnique({
      where: { id: existing.leadId },
      select: { status: true },
    });

    if (lead === null) {
      return;
    }

    // Only ever advance. A lead already in negotiation must not be dragged
    // backwards by someone tidying up an old site visit.
    if (
      LEAD_STAGE_ORDER.indexOf(lead.status) >=
      LEAD_STAGE_ORDER.indexOf(LeadStatus.SITE_VISIT_COMPLETED)
    ) {
      return;
    }

    await tx.lead.update({
      where: { id: existing.leadId },
      data: { status: LeadStatus.SITE_VISIT_COMPLETED },
    });

    await tx.leadActivity.create({
      data: {
        organizationId: context.organizationId,
        leadId: existing.leadId,
        actorId: context.userId,
        type: LeadActivityType.STATUS_CHANGED,
        summary: `Moved to Site Visit Completed after the visit`,
        metadata: {
          from: lead.status,
          to: LeadStatus.SITE_VISIT_COMPLETED,
          reason: "site_visit_completed",
        },
      },
    });
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "appointment.status_changed",
    entityType: "Appointment",
    entityId: existing.id,
    metadata: { from: existing.status, to: status },
  });
}

export async function deleteAppointment(
  context: OrgContext,
  id: string,
): Promise<void> {
  const existing = await prisma.appointment.findFirst({
    where: { ...appointmentScope(context), id },
    select: { id: true, title: true },
  });

  if (existing === null) {
    throw new NotFoundError("Appointment");
  }

  await prisma.appointment.update({
    where: { id: existing.id },
    data: { deletedAt: new Date() },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "appointment.deleted",
    entityType: "Appointment",
    entityId: existing.id,
    metadata: { title: existing.title },
  });
}

/** Readable label for an appointment type, used in activity summaries. */
function labelFor(type: AppointmentType): string {
  switch (type) {
    case AppointmentType.SITE_VISIT:
      return "Site visit";
    case AppointmentType.OFFICE_MEETING:
      return "Office meeting";
    case AppointmentType.ONLINE_MEETING:
      return "Online meeting";
    case AppointmentType.CALL:
      return "Call";
  }
}
