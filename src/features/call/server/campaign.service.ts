import {
  CallDirection,
  CallStatus,
  type CallOutcome,
  CampaignEntryStatus,
  CampaignPauseReason,
  CampaignStatus,
  type Prisma,
} from "@prisma/client";

import { ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import type { OrgContext } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";
import { recordAudit } from "@/server/services/audit.service";
import { getTelephonyProvider } from "@/server/telephony/registry";
import type { TelephonyProvider } from "@/server/telephony/provider";

import {
  campaignProgress,
  defaultCampaignName,
  formatHour,
  isCampaignFinished,
  isDialingStale,
  MAX_CAMPAIGN_LEADS,
  slotsAvailable,
  STALE_DIALING_MINUTES,
} from "@/features/call/campaign-policy";
import { didConnect } from "@/features/call/follow-up-policy";
import { isWithinCallingHours } from "@/features/call/server/auto-call.service";
import { lastCallMemory } from "@/features/call/server/call-memory.service";
import { tenantVoice } from "@/features/call/server/tenant-voice.service";
import { firstName } from "@/features/lead/lead-name";
import type { StartCampaignInput } from "@/features/call/schemas/campaign.schema";
import { MAX_CAMPAIGN_LEADS_MESSAGE } from "@/features/call/schemas/campaign.schema";
import { leadFiltersSchema } from "@/features/lead/schemas/lead.schema";
import { leadFilterWhere } from "@/features/lead/server/lead.service";

const log = createLogger("campaign");

/**
 * Entry states that are over and done with, whichever way they ended. Used
 * both to measure progress and to decide when a campaign has nothing left.
 */
const SETTLED: readonly CampaignEntryStatus[] = [
  CampaignEntryStatus.DONE,
  CampaignEntryStatus.SKIPPED,
  CampaignEntryStatus.FAILED,
];

/**
 * Fields the assistant needs to open the conversation properly. Selected
 * rather than loaded whole so a campaign over 200 leads stays cheap.
 */
const DIAL_SELECT = {
  id: true,
  name: true,
  phone: true,
  budgetMin: true,
  budgetMax: true,
  preferredLocation: true,
  city: true,
  configuration: true,
  assignedUserId: true,
} satisfies Prisma.LeadSelect;

export interface StartCampaignResult {
  campaignId: string;
  /** Leads that will be dialled. */
  queued: number;
  /** Leads on the list that were left out, with the reasons why. */
  skipped: number;
  /**
   * What the campaign is actually doing now that it has been created.
   *
   * Reported rather than assumed. A campaign built outside calling hours does
   * not dial anybody, and telling the person who pressed the button that N
   * leads are being called — when the answer is none — is how they conclude the
   * feature is broken and stop trusting it.
   */
  status: CampaignStatus;
  /** Why it is not dialling, when it is not. */
  pauseReason: CampaignPauseReason | null;
  /** When it will begin, for a campaign scheduled for later. */
  scheduledFor: Date | null;
}

/**
 * Builds a campaign from the leads currently matching a caller's filters, and
 * starts dialling.
 *
 * The filters are re-resolved here under the caller's own scope rather than
 * trusting a list of ids from the browser, so a campaign can never reach a
 * lead its author could not open by hand.
 *
 * @throws {ConflictError} when no voice provider is configured.
 * @throws {ValidationError} when the filters match nothing, or more leads than
 *   one campaign may hold.
 */
export async function startCampaign(
  context: OrgContext,
  input: StartCampaignInput,
): Promise<StartCampaignResult> {
  const provider = getTelephonyProvider();

  if (provider === null) {
    throw new ConflictError(
      "No voice provider is connected. Add Vapi credentials to call from the app.",
    );
  }

  const parsedFilters = leadFiltersSchema.safeParse(input.filters);
  const filters = parsedFilters.success
    ? parsedFilters.data
    : leadFiltersSchema.parse({});

  const where = leadFilterWhere(context, filters);

  // One more than the cap, so a list that is over the limit can be reported as
  // over the limit rather than silently truncated.
  const leads = await prisma.lead.findMany({
    where,
    select: { id: true, phone: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MAX_CAMPAIGN_LEADS + 1,
  });

  if (leads.length === 0) {
    throw new ValidationError("No leads match those filters.");
  }

  if (leads.length > MAX_CAMPAIGN_LEADS) {
    throw new ValidationError(MAX_CAMPAIGN_LEADS_MESSAGE);
  }

  return createCampaignFrom(context, leads, input, {
    filters: filters as Prisma.InputJsonValue,
  });
}

/**
 * Builds and starts a campaign over an already-resolved list of leads.
 *
 * Shared by starting a campaign from filters and by re-running an existing
 * one. Kept as one path deliberately: the skip rules, the calling-hours gate
 * and the honest status read-back are the parts that took the longest to get
 * right, and a second copy of them would drift within a week.
 */
async function createCampaignFrom(
  context: OrgContext,
  leads: readonly { id: string; phone: string }[],
  input: {
    name?: string | undefined;
    concurrency: number;
    skipCalledWithinHours: number;
    scheduledFor?: Date | undefined;
  },
  auditMetadata: Record<string, Prisma.InputJsonValue>,
): Promise<StartCampaignResult> {
  const now = new Date();

  // Leads already rung inside the window are recorded as skipped rather than
  // dropped, so the campaign shows what it decided not to do.
  const recentlyCalled =
    input.skipCalledWithinHours === 0
      ? new Set<string>()
      : await leadsCalledSince(
          context.organizationId,
          leads.map((lead) => lead.id),
          new Date(now.getTime() - input.skipCalledWithinHours * 3_600_000),
        );

  const campaign = await prisma.$transaction(async (tx) => {
    const created = await tx.callCampaign.create({
      data: {
        organizationId: context.organizationId,
        startedById: context.userId,
        name: input.name ?? defaultCampaignName(now, leads.length),
        // A campaign with a start time waits for it; one without begins now.
        status:
          input.scheduledFor === undefined
            ? CampaignStatus.RUNNING
            : CampaignStatus.SCHEDULED,
        scheduledFor: input.scheduledFor ?? null,
        concurrency: input.concurrency,
      },
      select: { id: true },
    });

    await tx.callCampaignEntry.createMany({
      data: leads.map((lead) => ({
        organizationId: context.organizationId,
        campaignId: created.id,
        leadId: lead.id,
        ...entryPlan(lead.phone, recentlyCalled.has(lead.id)),
      })),
    });

    return created;
  });

  const skipped = leads.filter(
    (lead) => lead.phone.trim() === "" || recentlyCalled.has(lead.id),
  ).length;

  log.info(
    { campaignId: campaign.id, total: leads.length, skipped },
    "campaign started",
  );

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "campaign.started",
    entityType: "CallCampaign",
    entityId: campaign.id,
    metadata: {
      leads: leads.length,
      skipped,
      concurrency: input.concurrency,
      ...auditMetadata,
    },
  });

  // Places the first calls before returning, so the button press visibly does
  // something. Everything after this is driven by webhooks. A scheduled
  // campaign is left alone — the sweeper starts it when its time comes.
  if (input.scheduledFor === undefined) {
    await advanceCampaign(campaign.id);
  }

  // Read back rather than assume. `advanceCampaign` may have parked the
  // campaign — outside calling hours, no provider — and the caller has to be
  // told that instead of "calling now".
  const settled = await prisma.callCampaign.findUnique({
    where: { id: campaign.id },
    select: { status: true, pauseReason: true, scheduledFor: true },
  });

  return {
    campaignId: campaign.id,
    queued: leads.length - skipped,
    skipped,
    status: settled?.status ?? CampaignStatus.RUNNING,
    pauseReason: settled?.pauseReason ?? null,
    scheduledFor: settled?.scheduledFor ?? null,
  };
}

/** How an entry starts life: queued, or already settled with a reason. */
function entryPlan(
  phone: string,
  calledRecently: boolean,
): { status: CampaignEntryStatus; reason: string | null } {
  if (phone.trim() === "") {
    return {
      status: CampaignEntryStatus.SKIPPED,
      reason: "No phone number on the lead.",
    };
  }

  if (calledRecently) {
    return {
      status: CampaignEntryStatus.SKIPPED,
      reason: "Already called recently.",
    };
  }

  return { status: CampaignEntryStatus.QUEUED, reason: null };
}

/** Which of these leads have been called since `since`. */
async function leadsCalledSince(
  organizationId: string,
  leadIds: string[],
  since: Date,
): Promise<Set<string>> {
  const calls = await prisma.call.groupBy({
    by: ["leadId"],
    where: {
      organizationId,
      leadId: { in: leadIds },
      deletedAt: null,
      startedAt: { gte: since },
    },
  });

  return new Set(
    calls
      .map((call) => call.leadId)
      .filter((leadId): leadId is string => leadId !== null),
  );
}

/**
 * Places as many of a campaign's remaining calls as its concurrency allows.
 *
 * This is the whole engine. It is called when a campaign starts, again every
 * time one of its calls reports back, and by the sweeper for campaigns that
 * have gone quiet — so the queue keeps moving without anything holding a
 * request open while a conversation happens.
 *
 * Takes no {@link OrgContext}: a webhook has no signed-in user, and the
 * campaign row itself carries the tenant. Authorization happened when the
 * campaign was created.
 *
 * Never throws. A campaign that cannot dial pauses or marks the entry failed;
 * it must not turn a webhook into a 500 and a provider retry loop.
 */
export async function advanceCampaign(campaignId: string): Promise<void> {
  try {
    const campaign = await prisma.callCampaign.findFirst({
      where: { id: campaignId, deletedAt: null },
      select: {
        id: true,
        organizationId: true,
        status: true,
        concurrency: true,
        startedById: true,
        organization: {
          select: {
            timezone: true,
            callingHoursStart: true,
            callingHoursEnd: true,
          },
        },
      },
    });

    if (campaign === null || campaign.status !== CampaignStatus.RUNNING) {
      return;
    }

    const provider = getTelephonyProvider();

    if (provider === null) {
      await pause(campaign.id, CampaignPauseReason.NO_PROVIDER);
      return;
    }

    if (
      !isWithinCallingHours(
        campaign.organization.timezone,
        campaign.organization.callingHoursStart,
        campaign.organization.callingHoursEnd,
      )
    ) {
      // Paused rather than skipped: the leads keep their place in the queue and
      // the sweeper resumes the campaign when the window reopens. Dropping them
      // instead — which is what the single-lead auto-call does — would leave a
      // list half-called with nothing to say so.
      await pause(campaign.id, CampaignPauseReason.OUTSIDE_HOURS);
      log.info({ campaignId }, "campaign paused until calling hours");
      return;
    }

    const inFlight = await prisma.callCampaignEntry.count({
      where: { campaignId, status: CampaignEntryStatus.DIALING },
    });

    let slots = slotsAvailable(campaign.concurrency, inFlight);

    while (slots > 0) {
      const entry = await claimNextEntry(campaignId);

      if (entry === null) {
        break;
      }

      await dialEntry(provider, {
        campaignId,
        entryId: entry.id,
        organizationId: campaign.organizationId,
        agentId: campaign.startedById,
      });

      slots -= 1;
    }

    await completeIfFinished(campaignId);
  } catch (error) {
    log.error({ err: error, campaignId }, "failed to advance campaign");
  }
}

/**
 * Takes the next queued entry, or null when there are none left.
 *
 * The claim is a conditional update rather than a read followed by a write:
 * two calls can report back at the same instant, and both would otherwise pick
 * the same lead and dial the buyer twice.
 */
async function claimNextEntry(
  campaignId: string,
): Promise<{ id: string } | null> {
  // Bounded so a row that keeps losing the race cannot spin forever.
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = await prisma.callCampaignEntry.findFirst({
      where: { campaignId, status: CampaignEntryStatus.QUEUED },
      select: { id: true },
      orderBy: { createdAt: "asc" },
    });

    if (candidate === null) {
      return null;
    }

    const claimed = await prisma.callCampaignEntry.updateMany({
      where: { id: candidate.id, status: CampaignEntryStatus.QUEUED },
      data: { status: CampaignEntryStatus.DIALING, dialedAt: new Date() },
    });

    if (claimed.count === 1) {
      return candidate;
    }
  }

  return null;
}

/**
 * Dials one claimed entry.
 *
 * A failure here settles the entry as failed rather than propagating: one
 * unreachable number must not stop the other forty-nine from being called.
 */
async function dialEntry(
  provider: TelephonyProvider,
  target: {
    campaignId: string;
    entryId: string;
    organizationId: string;
    agentId: string | null;
  },
): Promise<void> {
  const entry = await prisma.callCampaignEntry.findUnique({
    where: { id: target.entryId },
    select: { lead: { select: DIAL_SELECT } },
  });

  const lead = entry?.lead;

  if (lead === undefined || lead.phone.trim() === "") {
    await settleEntry(
      target.entryId,
      CampaignEntryStatus.SKIPPED,
      "No phone number on the lead.",
    );
    return;
  }

  // The lead's own agent owns the call where there is one, so it lands in the
  // right person's call log rather than the campaign author's.
  const agentId = lead.assignedUserId ?? target.agentId;

  const voice = await tenantVoice(target.organizationId);

  try {
    const result = await provider.placeCall({
      toNumber: lead.phone,
      leadId: lead.id,
      tenant: voice.tenant,
      ...(agentId === null ? {} : { agentId }),
      context: {
        organizationId: target.organizationId,
        leadId: lead.id,
        ...(agentId === null ? {} : { agentId }),
        // Round-trips through the provider on the end-of-call report, and is
        // what lets the webhook advance this campaign rather than guessing
        // which one the call belonged to.
        campaignId: target.campaignId,
        campaignEntryId: target.entryId,
        companyName: voice.companyName,
        agentName: voice.agentName,
        companyPitch: voice.pitch,
        languageRule: voice.languageRule,
        leadName: lead.name,
        // Derived here rather than left to the model, which reads whatever the
        // portal captured — titles, capitals and all.
        leadFirstName: firstName(lead.name),
        lastCall: await lastCallMemory(lead.id),
        budgetMin: lead.budgetMin === null ? "" : String(lead.budgetMin),
        budgetMax: lead.budgetMax === null ? "" : String(lead.budgetMax),
        preferredLocation: lead.preferredLocation ?? "",
        city: lead.city ?? "",
        configuration: lead.configuration ?? "",
      },
    });

    const call = await prisma.call.create({
      data: {
        organizationId: target.organizationId,
        leadId: lead.id,
        agentId,
        provider: provider.id,
        providerCallId: result.providerCallId,
        direction: CallDirection.OUTBOUND,
        status: CallStatus.QUEUED,
        toNumber: lead.phone,
        startedAt: new Date(),
        notes: "Placed as part of a calling campaign.",
      },
      select: { id: true },
    });

    await prisma.callCampaignEntry.update({
      where: { id: target.entryId },
      data: { callId: call.id },
    });

    log.info(
      {
        campaignId: target.campaignId,
        leadId: lead.id,
        providerCallId: result.providerCallId,
      },
      "campaign call placed",
    );
  } catch (error) {
    log.error(
      { err: error, campaignId: target.campaignId, leadId: lead.id },
      "campaign call could not be placed",
    );

    await settleEntry(
      target.entryId,
      CampaignEntryStatus.FAILED,
      "The voice provider would not accept the call.",
    );
  }
}

async function settleEntry(
  entryId: string,
  status: CampaignEntryStatus,
  reason: string | null,
): Promise<void> {
  await prisma.callCampaignEntry.update({
    where: { id: entryId },
    data: { status, reason, finishedAt: new Date() },
  });
}

/**
 * Marks a campaign entry finished once its call has reported back, and returns
 * the campaign so the caller can advance it.
 *
 * Returns null for an entry that is not part of a campaign, or one already
 * settled — providers redeliver reports, and a redelivery must not release a
 * second slot.
 */
export async function finishCampaignEntry(
  entryId: string,
  callId: string | null,
  /**
   * Set when the call never connected. The entry is recorded as failed rather
   * than done, so a campaign that dialled fifty numbers and reached none of
   * them does not read as fifty successful calls.
   */
  failure?: { reason: string },
): Promise<{ campaignId: string } | null> {
  const settled = await prisma.callCampaignEntry.updateMany({
    where: { id: entryId, status: CampaignEntryStatus.DIALING },
    data: {
      status:
        failure === undefined
          ? CampaignEntryStatus.DONE
          : CampaignEntryStatus.FAILED,
      ...(failure === undefined ? {} : { reason: failure.reason }),
      finishedAt: new Date(),
      ...(callId === null ? {} : { callId }),
    },
  });

  if (settled.count === 0) {
    return null;
  }

  const entry = await prisma.callCampaignEntry.findUnique({
    where: { id: entryId },
    select: { campaignId: true },
  });

  return entry === null ? null : { campaignId: entry.campaignId };
}

/** Pauses a campaign, recording why so the sweeper knows whether to resume it. */
async function pause(
  campaignId: string,
  reason: CampaignPauseReason,
): Promise<void> {
  await prisma.callCampaign.updateMany({
    where: { id: campaignId, status: CampaignStatus.RUNNING },
    data: { status: CampaignStatus.PAUSED, pauseReason: reason },
  });
}

/** Closes a campaign once nothing is queued and nothing is still ringing. */
async function completeIfFinished(campaignId: string): Promise<void> {
  const [queued, inFlight] = await Promise.all([
    prisma.callCampaignEntry.count({
      where: { campaignId, status: CampaignEntryStatus.QUEUED },
    }),
    prisma.callCampaignEntry.count({
      where: { campaignId, status: CampaignEntryStatus.DIALING },
    }),
  ]);

  if (!isCampaignFinished(queued, inFlight)) {
    return;
  }

  const closed = await prisma.callCampaign.updateMany({
    where: { id: campaignId, status: CampaignStatus.RUNNING },
    data: {
      status: CampaignStatus.COMPLETED,
      completedAt: new Date(),
      pauseReason: null,
    },
  });

  if (closed.count > 0) {
    log.info({ campaignId }, "campaign completed");
  }
}

export interface SweepResult {
  releasedEntries: number;
  resumedCampaigns: number;
  advancedCampaigns: number;
  /** Campaigns whose scheduled start time had arrived. */
  launchedCampaigns: number;
}

/**
 * Keeps campaigns moving when nothing else will.
 *
 * Two things stall a campaign, and neither can fix itself: a call whose report
 * never arrives holds its slot forever, and a campaign paused overnight has
 * nobody to wake it when the calling window reopens. This is the job that
 * handles both, and it is why the feature does not need a person watching it.
 *
 * Runs across every tenant, so it takes no organization scope — it is called
 * from the cron route, which authenticates with a deployment secret rather
 * than a user session.
 */
export async function sweepCampaigns(): Promise<SweepResult> {
  const now = new Date();

  const stale = await prisma.callCampaignEntry.findMany({
    where: {
      status: CampaignEntryStatus.DIALING,
      OR: [
        { dialedAt: null },
        {
          dialedAt: {
            lt: new Date(now.getTime() - STALE_DIALING_MINUTES * 60_000),
          },
        },
      ],
    },
    select: { id: true, dialedAt: true, campaignId: true },
    take: 500,
  });

  const touched = new Set<string>();

  for (const entry of stale) {
    if (!isDialingStale(entry.dialedAt, now)) {
      continue;
    }

    await settleEntry(
      entry.id,
      CampaignEntryStatus.FAILED,
      "The provider never reported back on this call.",
    );
    touched.add(entry.campaignId);
  }

  // Campaigns whose scheduled time has arrived. Started here rather than by a
  // timer in the request that created them: nothing holds a process open for
  // hours, and a campaign set for tomorrow morning has to survive a deploy.
  const due = await prisma.callCampaign.findMany({
    where: {
      status: CampaignStatus.SCHEDULED,
      deletedAt: null,
      scheduledFor: { lte: now },
    },
    select: { id: true },
    take: 200,
  });

  let launched = 0;

  for (const campaign of due) {
    // Conditional so two overlapping sweeps cannot both launch the same one.
    const started = await prisma.callCampaign.updateMany({
      where: { id: campaign.id, status: CampaignStatus.SCHEDULED },
      data: { status: CampaignStatus.RUNNING },
    });

    if (started.count > 0) {
      launched += 1;
      touched.add(campaign.id);
      log.info({ campaignId: campaign.id }, "scheduled campaign started");
    }
  }

  // Campaigns the system paused may resume themselves; one a person paused
  // stays paused until that person says otherwise.
  const paused = await prisma.callCampaign.findMany({
    where: {
      status: CampaignStatus.PAUSED,
      deletedAt: null,
      pauseReason: {
        in: [CampaignPauseReason.OUTSIDE_HOURS, CampaignPauseReason.NO_PROVIDER],
      },
    },
    select: {
      id: true,
      organization: {
        select: {
          timezone: true,
          callingHoursStart: true,
          callingHoursEnd: true,
        },
      },
    },
    take: 200,
  });

  let resumed = 0;

  for (const campaign of paused) {
    if (
      !isWithinCallingHours(
        campaign.organization.timezone,
        campaign.organization.callingHoursStart,
        campaign.organization.callingHoursEnd,
        now,
      )
    ) {
      continue;
    }

    const woken = await prisma.callCampaign.updateMany({
      where: { id: campaign.id, status: CampaignStatus.PAUSED },
      data: { status: CampaignStatus.RUNNING, pauseReason: null },
    });

    if (woken.count > 0) {
      resumed += 1;
      touched.add(campaign.id);
    }
  }

  const running = await prisma.callCampaign.findMany({
    where: { status: CampaignStatus.RUNNING, deletedAt: null },
    select: { id: true },
    take: 200,
  });

  for (const campaign of running) {
    touched.add(campaign.id);
  }

  for (const campaignId of touched) {
    await advanceCampaign(campaignId);
  }

  return {
    releasedEntries: stale.length,
    resumedCampaigns: resumed,
    advancedCampaigns: touched.size,
    launchedCampaigns: launched,
  };
}

// ---------------------------------------------------------------------------
// Controls
// ---------------------------------------------------------------------------

/** Loads a campaign the caller is allowed to touch, or throws. */
async function requireCampaign(
  context: OrgContext,
  campaignId: string,
): Promise<{ id: string; status: CampaignStatus }> {
  const campaign = await prisma.callCampaign.findFirst({
    where: {
      id: campaignId,
      organizationId: context.organizationId,
      deletedAt: null,
    },
    select: { id: true, status: true },
  });

  if (campaign === null) {
    throw new NotFoundError("Campaign");
  }

  return campaign;
}

/** Stops a campaign dialling. Calls already in flight still report back. */
export async function pauseCampaign(
  context: OrgContext,
  campaignId: string,
): Promise<void> {
  const campaign = await requireCampaign(context, campaignId);

  if (campaign.status !== CampaignStatus.RUNNING) {
    throw new ConflictError("That campaign is not running.");
  }

  await prisma.callCampaign.update({
    where: { id: campaign.id },
    data: {
      status: CampaignStatus.PAUSED,
      pauseReason: CampaignPauseReason.MANUAL,
    },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "campaign.paused",
    entityType: "CallCampaign",
    entityId: campaign.id,
  });
}

export async function resumeCampaign(
  context: OrgContext,
  campaignId: string,
): Promise<void> {
  const campaign = await requireCampaign(context, campaignId);

  if (campaign.status !== CampaignStatus.PAUSED) {
    throw new ConflictError("That campaign is not paused.");
  }

  // Refuse rather than pretend. Resuming outside the calling window used to
  // flip the campaign to running, dial nobody, and have `advanceCampaign` park
  // it again before the page even reloaded — so the button looked broken. If
  // the answer is "not yet", say so, and say when.
  const organization = await prisma.organization.findUnique({
    where: { id: context.organizationId },
    select: {
      timezone: true,
      callingHoursStart: true,
      callingHoursEnd: true,
    },
  });

  if (
    organization !== null &&
    !isWithinCallingHours(
      organization.timezone,
      organization.callingHoursStart,
      organization.callingHoursEnd,
    )
  ) {
    throw new ConflictError(
      `It is outside your calling hours (${formatHour(organization.callingHoursStart)}–${formatHour(organization.callingHoursEnd)}). The campaign starts itself when the window opens — or widen the hours in Settings to call now.`,
    );
  }

  await prisma.callCampaign.update({
    where: { id: campaign.id },
    data: { status: CampaignStatus.RUNNING, pauseReason: null },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "campaign.resumed",
    entityType: "CallCampaign",
    entityId: campaign.id,
  });

  await advanceCampaign(campaign.id);
}

/**
 * Ends a campaign for good.
 *
 * Everything still queued is marked skipped rather than left dangling, so the
 * record afterwards says plainly which buyers were called and which were not.
 * Calls already in flight are allowed to finish — the buyer is mid-sentence.
 */
export async function cancelCampaign(
  context: OrgContext,
  campaignId: string,
): Promise<void> {
  const campaign = await requireCampaign(context, campaignId);

  if (
    campaign.status === CampaignStatus.COMPLETED ||
    campaign.status === CampaignStatus.CANCELLED
  ) {
    throw new ConflictError("That campaign has already finished.");
  }

  await prisma.$transaction([
    prisma.callCampaignEntry.updateMany({
      where: { campaignId: campaign.id, status: CampaignEntryStatus.QUEUED },
      data: {
        status: CampaignEntryStatus.SKIPPED,
        reason: "The campaign was stopped before this lead was called.",
        finishedAt: new Date(),
      },
    }),
    prisma.callCampaign.update({
      where: { id: campaign.id },
      data: {
        status: CampaignStatus.CANCELLED,
        pauseReason: null,
        completedAt: new Date(),
      },
    }),
  ]);

  log.info({ campaignId: campaign.id }, "campaign cancelled");

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "campaign.cancelled",
    entityType: "CallCampaign",
    entityId: campaign.id,
  });
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export interface CampaignSummary {
  id: string;
  name: string;
  status: CampaignStatus;
  pauseReason: CampaignPauseReason | null;
  /** When a scheduled campaign begins. Null once it is under way. */
  scheduledFor: Date | null;
  concurrency: number;
  total: number;
  settled: number;
  dialing: number;
  progress: number;
  startedByName: string | null;
  createdAt: Date;
  completedAt: Date | null;
}

/**
 * Campaigns for the organization, newest first.
 *
 * Org-wide rather than owner-scoped: only roles that can start a campaign can
 * see this page at all, and both of them already see every call in the
 * organization.
 */
export async function listCampaigns(
  context: OrgContext,
  limit = 25,
): Promise<CampaignSummary[]> {
  const campaigns = await prisma.callCampaign.findMany({
    where: { organizationId: context.organizationId, deletedAt: null },
    select: {
      id: true,
      name: true,
      status: true,
      pauseReason: true,
      scheduledFor: true,
      concurrency: true,
      createdAt: true,
      completedAt: true,
      startedBy: { select: { name: true, email: true } },
      _count: { select: { entries: true } },
      entries: { select: { status: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });

  return campaigns.map((campaign) => {
    const settled = campaign.entries.filter((entry) =>
      SETTLED.includes(entry.status),
    ).length;
    const dialing = campaign.entries.filter(
      (entry) => entry.status === CampaignEntryStatus.DIALING,
    ).length;
    const total = campaign._count.entries;

    return {
      id: campaign.id,
      name: campaign.name,
      status: campaign.status,
      pauseReason: campaign.pauseReason,
      scheduledFor: campaign.scheduledFor,
      concurrency: campaign.concurrency,
      total,
      settled,
      dialing,
      progress: campaignProgress(total, settled),
      startedByName:
        campaign.startedBy?.name ?? campaign.startedBy?.email ?? null,
      createdAt: campaign.createdAt,
      completedAt: campaign.completedAt,
    };
  });
}

export interface CampaignEntryRow {
  id: string;
  status: CampaignEntryStatus;
  reason: string | null;
  dialedAt: Date | null;
  leadId: string;
  leadName: string;
  leadPhone: string;
  callOutcome: string | null;
  callSummary: string | null;
  durationSeconds: number | null;
}

export interface CampaignDetail extends CampaignSummary {
  entries: CampaignEntryRow[];
}

/**
 * One campaign with every lead on its list.
 *
 * @throws {NotFoundError} when the campaign belongs to another tenant — the
 *   same answer as one that does not exist, so the page cannot be used to
 *   probe for other organizations' campaigns.
 */
export async function getCampaign(
  context: OrgContext,
  campaignId: string,
): Promise<CampaignDetail> {
  const campaign = await prisma.callCampaign.findFirst({
    where: {
      id: campaignId,
      organizationId: context.organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      status: true,
      pauseReason: true,
      scheduledFor: true,
      concurrency: true,
      createdAt: true,
      completedAt: true,
      startedBy: { select: { name: true, email: true } },
      entries: {
        select: {
          id: true,
          status: true,
          reason: true,
          dialedAt: true,
          leadId: true,
          lead: { select: { name: true, phone: true } },
          call: {
            select: {
              outcome: true,
              summary: true,
              durationSeconds: true,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (campaign === null) {
    throw new NotFoundError("Campaign");
  }

  const settled = campaign.entries.filter((entry) =>
    SETTLED.includes(entry.status),
  ).length;
  const dialing = campaign.entries.filter(
    (entry) => entry.status === CampaignEntryStatus.DIALING,
  ).length;
  const total = campaign.entries.length;

  return {
    id: campaign.id,
    name: campaign.name,
    status: campaign.status,
    pauseReason: campaign.pauseReason,
    scheduledFor: campaign.scheduledFor,
    concurrency: campaign.concurrency,
    total,
    settled,
    dialing,
    progress: campaignProgress(total, settled),
    startedByName:
      campaign.startedBy?.name ?? campaign.startedBy?.email ?? null,
    createdAt: campaign.createdAt,
    completedAt: campaign.completedAt,
    entries: campaign.entries.map((entry) => ({
      id: entry.id,
      status: entry.status,
      reason: entry.reason,
      dialedAt: entry.dialedAt,
      leadId: entry.leadId,
      leadName: entry.lead.name,
      leadPhone: entry.lead.phone,
      callOutcome: entry.call?.outcome ?? null,
      callSummary: entry.call?.summary ?? null,
      durationSeconds: entry.call?.durationSeconds ?? null,
    })),
  };
}

/** Whether a campaign is still running, for the leads page banner. */
export async function countActiveCampaigns(
  context: OrgContext,
): Promise<number> {
  return prisma.callCampaign.count({
    where: {
      organizationId: context.organizationId,
      deletedAt: null,
      status: {
        in: [
          CampaignStatus.SCHEDULED,
          CampaignStatus.RUNNING,
          CampaignStatus.PAUSED,
        ],
      },
    },
  });
}

/**
 * Whether a campaign entry ended with the buyer actually spoken to.
 *
 * A campaign that dialled fifty numbers and reached four has forty-six people
 * still worth calling; re-running the whole list instead would ring those four
 * a second time for nothing.
 */
function wasReached(entry: {
  status: CampaignEntryStatus;
  call: { outcome: CallOutcome | null } | null;
}): boolean {
  if (entry.status !== CampaignEntryStatus.DONE) {
    return false;
  }

  return entry.call?.outcome != null && didConnect(entry.call.outcome);
}

export type RerunMode = "all" | "unreached";

/**
 * Builds a fresh campaign from an existing one's leads.
 *
 * A new campaign rather than a reset of the old one: the first run's outcomes
 * and transcripts are the record of what was said to those buyers, and
 * overwriting them to save a row would destroy the only history there is.
 *
 * @throws {NotFoundError} when the campaign belongs to another tenant.
 * @throws {ValidationError} when nothing is left to call.
 */
export async function rerunCampaign(
  context: OrgContext,
  campaignId: string,
  input: {
    mode: RerunMode;
    concurrency?: number | undefined;
    skipCalledWithinHours: number;
    scheduledFor?: Date | undefined;
  },
): Promise<StartCampaignResult> {
  const provider = getTelephonyProvider();

  if (provider === null) {
    throw new ConflictError(
      "No voice provider is connected. Add Vapi credentials to call from the app.",
    );
  }

  const original = await prisma.callCampaign.findFirst({
    where: {
      id: campaignId,
      organizationId: context.organizationId,
      deletedAt: null,
    },
    select: {
      id: true,
      name: true,
      concurrency: true,
      entries: {
        select: {
          status: true,
          lead: { select: { id: true, phone: true, deletedAt: true } },
          call: { select: { outcome: true } },
        },
      },
    },
  });

  if (original === null) {
    throw new NotFoundError("Campaign");
  }

  const candidates = original.entries.filter((entry) => {
    // A lead deleted since the first run is not a buyer any more.
    if (entry.lead.deletedAt !== null) {
      return false;
    }

    return input.mode === "all" || !wasReached(entry);
  });

  if (candidates.length === 0) {
    throw new ValidationError(
      input.mode === "unreached"
        ? "Everyone on that campaign was reached — there is nobody left to call."
        : "None of those leads still exist.",
    );
  }

  return createCampaignFrom(
    context,
    candidates.map((entry) => ({
      id: entry.lead.id,
      phone: entry.lead.phone,
    })),
    {
      name: `${original.name} (again)`,
      concurrency: input.concurrency ?? original.concurrency,
      skipCalledWithinHours: input.skipCalledWithinHours,
      scheduledFor: input.scheduledFor,
    },
    { rerunOf: original.id, mode: input.mode },
  );
}

/**
 * Removes a campaign from the list.
 *
 * Soft, like every other delete here: the calls it placed remain, and their
 * transcripts are still the record of what a buyer was told. This hides the
 * campaign, it does not unsay anything.
 *
 * Refuses while the campaign can still place calls. Deleting something
 * mid-dial would leave calls in flight belonging to a campaign the user
 * believes is gone.
 *
 * @throws {NotFoundError} when the campaign belongs to another tenant.
 * @throws {ConflictError} when it is still running or waiting to run.
 */
export async function deleteCampaign(
  context: OrgContext,
  campaignId: string,
): Promise<void> {
  const campaign = await requireCampaign(context, campaignId);

  if (
    campaign.status === CampaignStatus.RUNNING ||
    campaign.status === CampaignStatus.SCHEDULED
  ) {
    throw new ConflictError(
      "Stop the campaign before deleting it, so no calls are left in flight.",
    );
  }

  await prisma.callCampaign.update({
    where: { id: campaign.id },
    data: { deletedAt: new Date() },
  });

  log.info({ campaignId: campaign.id }, "campaign deleted");

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "campaign.deleted",
    entityType: "CallCampaign",
    entityId: campaign.id,
  });
}
