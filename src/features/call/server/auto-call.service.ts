import { createLogger } from "@/lib/logger";
import { prisma } from "@/server/db/prisma";
import { lastCallMemory } from "@/features/call/server/call-memory.service";
import { tenantVoice } from "@/features/call/server/tenant-voice.service";
import { firstName } from "@/features/lead/lead-name";
import { getTelephonyProvider } from "@/server/telephony/registry";

const log = createLogger("auto-call");

/**
 * Whether the current local time falls inside an organization's calling hours.
 *
 * A lead arriving at 2am waits until morning. Ringing a buyer in the night
 * loses the deal the call was meant to win, and an automated system will do it
 * every single time unless told not to.
 *
 * Evaluated in the organization's own timezone, not the server's.
 */
export function isWithinCallingHours(
  timezone: string,
  startHour: number,
  endHour: number,
  now: Date = new Date(),
): boolean {
  let localHour: number;

  try {
    localHour = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: timezone,
        hour: "numeric",
        hour12: false,
      }).format(now),
    );
  } catch {
    // An unrecognised timezone must not silently license calls at any hour.
    return false;
  }

  if (Number.isNaN(localHour)) {
    return false;
  }

  // A window that wraps midnight (22 → 6) is unusual but representable.
  return startHour <= endHour
    ? localHour >= startHour && localHour < endHour
    : localHour >= startHour || localHour < endHour;
}

export type AutoCallSkipReason =
  "disabled" | "no-provider" | "outside-hours" | "no-phone" | "failed";

export type AutoCallResult =
  | { placed: true; providerCallId: string }
  | { placed: false; reason: AutoCallSkipReason };

/**
 * Calls a newly created lead, if the organization has asked for it.
 *
 * This is the product's headline claim — every lead gets an immediate
 * response — so it runs on lead creation rather than waiting for somebody to
 * notice the lead exists.
 *
 * Never throws. A failure to place the call must not roll back the lead that
 * was successfully created; the lead being saved matters far more than the
 * call being attempted, and a human can always dial it.
 */
export async function autoCallNewLead(
  organizationId: string,
  leadId: string,
): Promise<AutoCallResult> {
  try {
    const organization = await prisma.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: {
        autoCallNewLeads: true,
        callingHoursStart: true,
        callingHoursEnd: true,
        timezone: true,
      },
    });

    if (organization === null || !organization.autoCallNewLeads) {
      return { placed: false, reason: "disabled" };
    }

    const provider = getTelephonyProvider();

    if (provider === null) {
      return { placed: false, reason: "no-provider" };
    }

    if (
      !isWithinCallingHours(
        organization.timezone,
        organization.callingHoursStart,
        organization.callingHoursEnd,
      )
    ) {
      log.info({ leadId }, "auto-call deferred: outside calling hours");
      return { placed: false, reason: "outside-hours" };
    }

    const lead = await prisma.lead.findFirst({
      where: { id: leadId, organizationId, deletedAt: null },
      select: {
        id: true,
        name: true,
        phone: true,
        budgetMin: true,
        budgetMax: true,
        preferredLocation: true,
        city: true,
        configuration: true,
        assignedUserId: true,
      },
    });

    if (lead === null || lead.phone.trim() === "") {
      return { placed: false, reason: "no-phone" };
    }

    const voice = await tenantVoice(organizationId);

    const result = await provider.placeCall({
      toNumber: lead.phone,
      tenant: voice.tenant,
      leadId: lead.id,
      ...(lead.assignedUserId === null ? {} : { agentId: lead.assignedUserId }),
      context: {
        organizationId,
        leadId: lead.id,
        companyName: voice.companyName,
        companyPitch: voice.pitch,
      languageRule: voice.languageRule,
        agentName: voice.agentName,
        leadName: lead.name,
        leadFirstName: firstName(lead.name),
        budgetMin: lead.budgetMin === null ? "" : String(lead.budgetMin),
        budgetMax: lead.budgetMax === null ? "" : String(lead.budgetMax),
        preferredLocation: lead.preferredLocation ?? "",
        city: lead.city ?? "",
        configuration: lead.configuration ?? "",
        lastCall: await lastCallMemory(lead.id),
      },
    });

    await prisma.call.create({
      data: {
        organizationId,
        leadId: lead.id,
        provider: provider.id,
        providerCallId: result.providerCallId,
        direction: "OUTBOUND",
        status: "QUEUED",
        toNumber: lead.phone,
        startedAt: new Date(),
        notes: "Placed automatically when the lead arrived.",
      },
    });

    log.info(
      { leadId: lead.id, providerCallId: result.providerCallId },
      "auto-called new lead",
    );

    return { placed: true, providerCallId: result.providerCallId };
  } catch (error) {
    // Deliberately swallowed. There is no retry queue yet, so a failed
    // auto-call leaves the lead for a human — which is the pre-existing
    // behaviour, not a regression.
    log.error({ err: error, leadId }, "auto-call failed");
    return { placed: false, reason: "failed" };
  }
}
