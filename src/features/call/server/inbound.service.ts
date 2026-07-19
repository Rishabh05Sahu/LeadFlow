import { CallDirection, LeadSource, LeadStatus } from "@prisma/client";

import { createLogger } from "@/lib/logger";
import { prisma } from "@/server/db/prisma";

const log = createLogger("inbound");

/**
 * Finds the organization that owns a provider phone number.
 *
 * Inbound calls carry no metadata, so this mapping is the only safe way to
 * attribute them. The number a buyer dialled belongs to exactly one
 * consultancy; the number they dialled *from* could match leads in several,
 * which is why the caller's own number is never used to pick a tenant.
 */
export async function resolveOrganizationByPhoneNumber(
  voicePhoneNumberId: string,
): Promise<string | null> {
  const organization = await prisma.organization.findFirst({
    where: { voicePhoneNumberId, deletedAt: null },
    select: { id: true },
  });

  if (organization === null) {
    log.warn(
      { voicePhoneNumberId },
      "inbound call on a number mapped to no organization",
    );
    return null;
  }

  return organization.id;
}

/** Reduces a number to digits, so formatting differences do not split a lead. */
function digitsOf(phone: string): string {
  return phone.replace(/\D/g, "");
}

/**
 * Identifies the caller on an inbound call, creating a lead if they are new.
 *
 * A buyer who rang and was never recorded is precisely the loss this product
 * exists to prevent, so an unrecognised number becomes a lead rather than an
 * orphaned call record.
 *
 * Matching is on the last ten digits: consultancies store numbers with and
 * without country codes and spacing, and treating `+91 98765 43210` and
 * `9876543210` as different people would create a duplicate on every call.
 */
export async function resolveInboundCaller(
  organizationId: string,
  direction: CallDirection,
  callerNumber: string | null,
): Promise<string | null> {
  if (direction !== CallDirection.INBOUND || callerNumber === null) {
    return null;
  }

  const digits = digitsOf(callerNumber);

  if (digits.length < 7) {
    return null;
  }

  // Postgres has no cheap normalised-phone index here, so the last ten digits
  // are matched with a suffix search across the tenant's own leads only.
  const tail = digits.slice(-10);

  const existing = await prisma.lead.findFirst({
    where: {
      organizationId,
      deletedAt: null,
      phone: { endsWith: tail },
    },
    select: { id: true },
    orderBy: { createdAt: "desc" },
  });

  if (existing !== null) {
    return existing.id;
  }

  const lead = await prisma.lead.create({
    data: {
      organizationId,
      name: `Caller ${tail.slice(-4)}`,
      phone: callerNumber,
      source: LeadSource.PHONE,
      status: LeadStatus.NEW,
      // Deliberately unassigned: an inbound call belongs to whoever picks it
      // up, and guessing an owner would hide it from everyone else.
      notes: "Created automatically from an inbound call.",
    },
    select: { id: true },
  });

  log.info(
    { leadId: lead.id, organizationId },
    "lead created from inbound call",
  );

  return lead.id;
}
