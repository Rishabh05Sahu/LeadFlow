import {
  AppointmentStatus,
  AppointmentType,
  LeadActivityType,
  LeadStatus,
  PropertyStatus,
  type Prisma,
} from "@prisma/client";

import { createLogger } from "@/lib/logger";
import { formatBudgetRange, formatRupees } from "@/lib/format";
import { prisma } from "@/server/db/prisma";

const log = createLogger("ai-tools");

/**
 * Tools the voice assistant can invoke mid-conversation.
 *
 * This is what separates an assistant that *says* it will book a site visit
 * from one that actually books it. Each tool runs against live data and the
 * result is spoken back to the buyer, so a wrong answer here is a wrong answer
 * said out loud to a customer.
 *
 * Every tool returns a single-line string: the provider requires it, and a
 * line break breaks their parser.
 */

export interface ToolContext {
  organizationId: string;
  /** The lead being spoken to, when the call is attributed to one. */
  leadId: string | null;
}

/** How far out a caller may book. Beyond this is almost always a mis-heard date. */
const MAX_BOOKING_DAYS = 60;

/** Default site visit length. */
const VISIT_MINUTES = 60;

/**
 * Finds inventory matching what the buyer just described.
 *
 * Only available stock is offered — describing a sold flat to a buyer on the
 * phone is worse than saying nothing.
 */
export async function searchProperties(
  context: ToolContext,
  args: {
    budgetMax?: number;
    location?: string;
    configuration?: string;
  },
): Promise<string> {
  const where: Prisma.PropertyWhereInput = {
    organizationId: context.organizationId,
    deletedAt: null,
    status: PropertyStatus.AVAILABLE,
  };

  if (typeof args.budgetMax === "number" && args.budgetMax > 0) {
    where.price = { lte: BigInt(Math.round(args.budgetMax)) };
  }

  if (typeof args.location === "string" && args.location.trim() !== "") {
    const term = args.location.trim();
    where.OR = [
      { location: { contains: term, mode: "insensitive" } },
      { city: { contains: term, mode: "insensitive" } },
    ];
  }

  if (
    typeof args.configuration === "string" &&
    args.configuration.trim() !== ""
  ) {
    where.configuration = {
      contains: args.configuration.trim(),
      mode: "insensitive",
    };
  }

  const properties = await prisma.property.findMany({
    where,
    select: {
      title: true,
      price: true,
      location: true,
      configuration: true,
      areaSqft: true,
    },
    orderBy: { price: "asc" },
    // Three is as many as anyone can hold in their head on a phone call.
    take: 3,
  });

  if (properties.length === 0) {
    return "No matching properties are available right now. Offer to have a colleague send options by message instead.";
  }

  return properties
    .map((p) => {
      const price =
        p.price === null ? "price on request" : formatRupees(Number(p.price));
      const parts = [
        p.title,
        p.configuration,
        p.location,
        p.areaSqft === null ? null : `${String(p.areaSqft)} square feet`,
        price,
      ].filter((part) => part !== null && part !== "");
      return parts.join(", ");
    })
    .join(" | ");
}

/**
 * Writes qualification details back to the lead as they are learned.
 *
 * Called mid-conversation rather than at the end, so a call that drops halfway
 * still leaves behind what the buyer said. Only fields the buyer actually
 * confirmed are written — an absent argument never overwrites a known value
 * with a blank.
 */
export async function saveLeadDetails(
  context: ToolContext,
  args: {
    budgetMin?: number;
    budgetMax?: number;
    preferredLocation?: string;
    configuration?: string;
    timeline?: string;
    loanRequired?: boolean;
  },
): Promise<string> {
  if (context.leadId === null) {
    return "Noted.";
  }

  const data: Prisma.LeadUpdateInput = {};

  if (typeof args.budgetMin === "number" && args.budgetMin > 0) {
    data.budgetMin = BigInt(Math.round(args.budgetMin));
  }
  if (typeof args.budgetMax === "number" && args.budgetMax > 0) {
    data.budgetMax = BigInt(Math.round(args.budgetMax));
  }
  if (
    typeof args.preferredLocation === "string" &&
    args.preferredLocation.trim() !== ""
  ) {
    data.preferredLocation = args.preferredLocation.trim();
  }
  if (
    typeof args.configuration === "string" &&
    args.configuration.trim() !== ""
  ) {
    data.configuration = args.configuration.trim();
  }
  if (typeof args.loanRequired === "boolean") {
    data.loanRequired = args.loanRequired;
  }

  if (Object.keys(data).length === 0) {
    return "Noted.";
  }

  await prisma.lead.update({ where: { id: context.leadId }, data });

  await prisma.leadActivity.create({
    data: {
      organizationId: context.organizationId,
      leadId: context.leadId,
      type: LeadActivityType.UPDATED,
      summary: "Requirements captured during the AI call",
      metadata: { automated: true, ...args },
    },
  });

  log.info({ leadId: context.leadId }, "lead qualified by assistant");

  return "Saved.";
}

/**
 * Books a site visit during the call.
 *
 * The moment that justifies the whole feature: a buyer agrees to a viewing and
 * it exists before they hang up, rather than depending on somebody remembering
 * to write it down afterwards.
 *
 * Refuses politely rather than throwing — the result is read aloud, so an
 * error has to be something the assistant can say.
 */
export async function bookSiteVisit(
  context: ToolContext,
  args: { startAt?: string; propertyTitle?: string },
): Promise<string> {
  if (context.leadId === null) {
    return "I could not find your enquiry on file. A colleague will call to confirm the visit.";
  }

  if (typeof args.startAt !== "string") {
    return "I did not catch the date and time. Please ask the caller to repeat it.";
  }

  const startAt = new Date(args.startAt);

  if (Number.isNaN(startAt.getTime())) {
    return "That date was not clear. Please ask the caller to repeat it.";
  }

  const now = new Date();

  if (startAt.getTime() <= now.getTime()) {
    return "That time is in the past. Please offer the caller a future slot.";
  }

  const horizon = new Date(now);
  horizon.setDate(horizon.getDate() + MAX_BOOKING_DAYS);

  if (startAt.getTime() > horizon.getTime()) {
    return `That is more than ${String(MAX_BOOKING_DAYS)} days away. Please offer a nearer date.`;
  }

  const endAt = new Date(startAt.getTime() + VISIT_MINUTES * 60_000);

  const lead = await prisma.lead.findFirst({
    where: {
      id: context.leadId,
      organizationId: context.organizationId,
      deletedAt: null,
    },
    select: { id: true, name: true, assignedUserId: true, status: true },
  });

  if (lead === null) {
    return "I could not find your enquiry on file. A colleague will call to confirm.";
  }

  // Match a property by what the buyer called it, if they named one.
  const property =
    typeof args.propertyTitle === "string" && args.propertyTitle.trim() !== ""
      ? await prisma.property.findFirst({
          where: {
            organizationId: context.organizationId,
            deletedAt: null,
            title: { contains: args.propertyTitle.trim(), mode: "insensitive" },
          },
          select: { id: true, title: true },
        })
      : null;

  // Only guard against a clash when an agent is actually assigned; an
  // unassigned visit belongs to whoever picks it up.
  if (lead.assignedUserId !== null) {
    const clash = await prisma.appointment.findFirst({
      where: {
        organizationId: context.organizationId,
        assignedUserId: lead.assignedUserId,
        deletedAt: null,
        status: { not: AppointmentStatus.CANCELLED },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
      select: { id: true },
    });

    if (clash !== null) {
      return "That slot is already taken. Please offer the caller a different time.";
    }
  }

  await prisma.$transaction(async (tx) => {
    const appointment = await tx.appointment.create({
      data: {
        organizationId: context.organizationId,
        leadId: lead.id,
        propertyId: property?.id ?? null,
        assignedUserId: lead.assignedUserId,
        type: AppointmentType.SITE_VISIT,
        status: AppointmentStatus.SCHEDULED,
        title:
          property === null
            ? `Site visit — ${lead.name}`
            : `Site visit — ${property.title}`,
        startAt,
        endAt,
        notes: "Booked by the AI assistant during a call.",
      },
      select: { id: true },
    });

    await tx.leadActivity.create({
      data: {
        organizationId: context.organizationId,
        leadId: lead.id,
        type: LeadActivityType.CONTACTED,
        summary: `Site visit booked by the assistant for ${startAt.toISOString()}`,
        metadata: { appointmentId: appointment.id, automated: true },
      },
    });

    // Agreeing to a viewing is the clearest buying signal there is, so the
    // lead advances — but only forwards.
    if (
      lead.status === LeadStatus.NEW ||
      lead.status === LeadStatus.QUALIFIED ||
      lead.status === LeadStatus.PROPERTY_SHARED
    ) {
      await tx.lead.update({
        where: { id: lead.id },
        data: { status: LeadStatus.SITE_VISIT_SCHEDULED },
      });
    }
  });

  log.info({ leadId: lead.id, startAt }, "site visit booked by assistant");

  return "Booked. Confirm the appointment to the caller and say a colleague will message the details.";
}

/** Human-readable budget, for reading a lead's own range back to them. */
export function describeBudget(min: bigint | null, max: bigint | null): string {
  return formatBudgetRange(
    min === null ? null : Number(min),
    max === null ? null : Number(max),
  );
}
