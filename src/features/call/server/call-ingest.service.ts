import {
  CallProvider,
  CallStatus,
  LeadActivityType,
  TaskStatus,
  type CallOutcome,
} from "@prisma/client";

import type { Prisma } from "@prisma/client";

import { createLogger } from "@/lib/logger";
import { prisma } from "@/server/db/prisma";
import type { CallReport } from "@/server/telephony/provider";

import {
  didConnect,
  followUpDueAt,
  followUpPolicyFor,
} from "@/features/call/follow-up-policy";
import {
  mayFillFromExtraction,
  parseTimeline,
  readBudget,
  readText,
} from "@/features/call/lead-capture-policy";
import {
  NON_TERMINAL_STATUSES,
  failureNote,
  hasEnded,
  isStartFailure,
  liveStatusFor,
} from "@/features/call/call-status-policy";

const log = createLogger("call-ingest");

export interface IngestContext {
  organizationId: string;
  leadId?: string | undefined;
  agentId?: string | undefined;
}

/**
 * Records a completed provider call.
 *
 * Deliberately separate from the session-scoped services: a webhook has no
 * signed-in user, so there is no {@link OrgContext} to scope by. The tenant
 * comes from metadata attached when the call was placed, and the caller is
 * responsible for having verified the webhook before reaching here.
 *
 * Idempotent. Providers retry deliveries, and a retried report must update the
 * existing call rather than create a second one — hence the upsert on
 * `providerCallId`, which is unique.
 */
export async function ingestCallReport(
  context: IngestContext,
  provider: CallProvider,
  report: CallReport,
): Promise<{ callId: string; created: boolean } | null> {
  // An unknown tenant is permanent, not transient. Letting it surface as a
  // database error would make the route answer 500, and a provider retries a
  // 500 — forever, for a report that can never be stored.
  const organization = await prisma.organization.findFirst({
    where: { id: context.organizationId, deletedAt: null },
    select: { id: true },
  });

  if (organization === null) {
    log.error(
      {
        organizationId: context.organizationId,
        providerCallId: report.providerCallId,
      },
      "dropping call report for an unknown organization",
    );
    return null;
  }

  // Verify the lead belongs to the tenant the metadata claims. Metadata is
  // echoed back by the provider, so it is only as trustworthy as the round
  // trip — a mismatch means the call is attached to the organization but not
  // to a lead, rather than to another tenant's lead.
  const lead =
    context.leadId === undefined
      ? null
      : await prisma.lead.findFirst({
          where: {
            id: context.leadId,
            organizationId: context.organizationId,
            deletedAt: null,
          },
          select: { id: true },
        });

  const agent =
    context.agentId === undefined
      ? null
      : await prisma.user.findFirst({
          where: {
            id: context.agentId,
            organizationId: context.organizationId,
            deletedAt: null,
          },
          select: { id: true },
        });

  const existing = await prisma.call.findUnique({
    where: { providerCallId: report.providerCallId },
    select: { id: true },
  });

  const data = {
    organizationId: context.organizationId,
    leadId: lead?.id ?? null,
    agentId: agent?.id ?? null,
    provider,
    direction: report.direction,
    status:
      report.durationSeconds > 0 ? CallStatus.COMPLETED : CallStatus.MISSED,
    outcome: report.outcome,
    fromNumber: report.fromNumber,
    toNumber: report.toNumber,
    durationSeconds: report.durationSeconds,
    recordingUrl: report.recordingUrl,
    transcript: report.transcript,
    summary: report.summary,
    endedReason: report.endedReason,
    // Cast rather than widen: Prisma's InputJsonValue does not accept an
    // arbitrary Record, and the assistant's structured output is by definition
    // shaped by the organization's own prompt.
    extractedData:
      report.extractedData === null
        ? undefined
        : (report.extractedData as Prisma.InputJsonValue),
    costMinorUnits: report.costMinorUnits,
    costCurrency: report.costCurrency,
    startedAt: report.startedAt,
    endedAt: report.endedAt,
  };

  const call = await prisma.call.upsert({
    where: { providerCallId: report.providerCallId },
    update: data,
    create: { ...data, providerCallId: report.providerCallId },
    select: { id: true },
  });

  const created = existing === null;

  // Side effects run once, on first delivery. A retried webhook must not
  // raise a second follow-up task for the same call.
  if (created && lead !== null && report.outcome !== null) {
    await applyOutcome(context.organizationId, lead.id, call.id, report);
  }

  if (created && lead !== null && report.extractedData !== null) {
    await applyExtractedDetails(
      context.organizationId,
      lead.id,
      report.extractedData,
    );
  }

  log.info(
    { callId: call.id, providerCallId: report.providerCallId, created },
    "provider call ingested",
  );

  return { callId: call.id, created };
}

/**
 * Applies an AI call's outcome to the lead, using the same policy a manually
 * logged call uses.
 *
 * An AI answering the phone at midnight has to leave the same trail a human
 * would — contact stamped, follow-up scheduled, timeline written — or the
 * automation quietly creates the gap the product exists to close.
 */
async function applyOutcome(
  organizationId: string,
  leadId: string,
  callId: string,
  report: CallReport,
): Promise<void> {
  const outcome = report.outcome as CallOutcome;
  const policy = followUpPolicyFor(outcome);
  const dueAt = followUpDueAt(outcome, report.startedAt);
  const connected = didConnect(outcome);

  await prisma.$transaction(async (tx) => {
    await tx.lead.update({
      where: { id: leadId },
      data: {
        ...(connected ? { lastContactedAt: report.startedAt } : {}),
        ...(dueAt === null ? {} : { nextFollowUpAt: dueAt }),
      },
    });

    await tx.leadActivity.create({
      data: {
        organizationId,
        leadId,
        // No actorId: an assistant handled this, not a person.
        type: LeadActivityType.CONTACTED,
        summary:
          report.summary ??
          `AI call — ${outcome.toLowerCase().replace(/_/g, " ")}`,
        metadata: { callId, outcome, automated: true },
      },
    });

    if (!policy.followUpByDefault || dueAt === null) {
      return;
    }

    await tx.task.create({
      data: {
        organizationId,
        leadId,
        // Unassigned: the AI has no inbox, so a human picks this up. The task
        // list shows unassigned work to everyone who can see all tasks.
        title: policy.taskTitle,
        description:
          report.summary === null
            ? null
            : `From the AI call: ${report.summary}`,
        dueAt,
        priority: policy.priority,
        status: TaskStatus.PENDING,
      },
    });
  });
}

export interface CallStatusUpdate {
  providerCallId: string;
  /** The provider's own status word — "ringing", "in-progress", "ended". */
  status: string;
  endedReason: string | null;
  endedMessage: string | null;
}

export interface ReconciledStatus {
  /** True when the call was settled as having failed to start. */
  failed: boolean;
}

/**
 * Applies a provider status update to a call already on record.
 *
 * Exists for the calls that never produce an end-of-call report. A number the
 * carrier refuses — unverified, barred, plain wrong — ends before it rings, and
 * the only word we get is a status update. Without this the call sits at
 * "queued" forever, and any campaign that placed it holds the slot until the
 * sweeper times it out half an hour later.
 *
 * Deliberately narrow. A call that merely *ended* is left alone: its report is
 * on its way and that report is the authoritative record, carrying the
 * transcript, the outcome and the follow-up this cannot know about. Only an
 * ending that will never be reported is settled here.
 *
 * Never throws — a webhook that cannot reconcile a status must still answer
 * 200, or the provider retries a message that can never succeed.
 */
export async function reconcileCallStatus(
  update: CallStatusUpdate,
): Promise<ReconciledStatus> {
  try {
    const ended = hasEnded(update.status);

    // An ending that is going to be reported properly is not ours to record.
    if (ended && !isStartFailure(update.endedReason)) {
      return { failed: false };
    }

    if (!ended) {
      const live = liveStatusFor(update.status);

      if (live === null) {
        return { failed: false };
      }

      // Guarded on the current status so a status update that arrives late —
      // after the report has already landed — cannot drag a finished call back
      // to "ringing".
      await prisma.call.updateMany({
        where: {
          providerCallId: update.providerCallId,
          status: { in: [...NON_TERMINAL_STATUSES] },
        },
        data: { status: live },
      });

      return { failed: false };
    }

    const settled = await prisma.call.updateMany({
      where: {
        providerCallId: update.providerCallId,
        status: { in: [...NON_TERMINAL_STATUSES] },
      },
      data: {
        status: CallStatus.FAILED,
        endedReason: update.endedReason,
        // The carrier's sentence, kept where a person will actually read it.
        notes: failureNote(update.endedReason, update.endedMessage),
        endedAt: new Date(),
      },
    });

    if (settled.count === 0) {
      // Already settled by its report, or a redelivery. Either way, done.
      return { failed: false };
    }

    log.warn(
      {
        providerCallId: update.providerCallId,
        endedReason: update.endedReason,
        endedMessage: update.endedMessage,
      },
      "call failed before it connected",
    );

    return { failed: true };
  } catch (error) {
    log.error(
      { err: error, providerCallId: update.providerCallId },
      "failed to reconcile a call status update",
    );
    return { failed: false };
  }
}

/**
 * Writes what the assistant worked out after the call onto the lead.
 *
 * The provider runs its own extraction over the finished transcript, and until
 * now that result was stored against the call and never looked at again. It is
 * the safety net for the ordinary case where the assistant held a good
 * conversation but never got round to calling `save_lead_details`.
 *
 * Fills gaps only. A value a person typed in, or one the buyer stated during
 * the call, is never replaced by an inference drawn from the recording
 * afterwards — the mid-call tool quotes the buyer, this one summarises them,
 * and only one of those deserves to overwrite.
 *
 * Never throws: a call that is correctly recorded must not be lost because an
 * extracted field was malformed.
 */
async function applyExtractedDetails(
  organizationId: string,
  leadId: string,
  extracted: Record<string, unknown>,
): Promise<void> {
  try {
    const lead = await prisma.lead.findFirst({
      where: { id: leadId, organizationId, deletedAt: null },
      select: {
        budgetMin: true,
        budgetMax: true,
        preferredLocation: true,
        city: true,
        configuration: true,
        timeline: true,
        loanRequired: true,
      },
    });

    if (lead === null) {
      return;
    }

    const data: Prisma.LeadUpdateInput = {};

    const budgetMin = readBudget(extracted.budgetMin);
    if (budgetMin !== null && mayFillFromExtraction(lead.budgetMin)) {
      data.budgetMin = budgetMin;
    }

    const budgetMax = readBudget(extracted.budgetMax);
    if (budgetMax !== null && mayFillFromExtraction(lead.budgetMax)) {
      data.budgetMax = budgetMax;
    }

    const location = readText(extracted.preferredLocation, 200);
    if (location !== null && mayFillFromExtraction(lead.preferredLocation)) {
      data.preferredLocation = location;
    }

    const city = readText(extracted.city, 100);
    if (city !== null && mayFillFromExtraction(lead.city)) {
      data.city = city;
    }

    const configuration = readText(extracted.configuration, 50);
    if (configuration !== null && mayFillFromExtraction(lead.configuration)) {
      data.configuration = configuration;
    }

    const timeline = parseTimeline(
      typeof extracted.timeline === "string" ? extracted.timeline : undefined,
    );
    if (timeline !== null && mayFillFromExtraction(lead.timeline)) {
      data.timeline = timeline;
    }

    if (
      typeof extracted.loanRequired === "boolean" &&
      mayFillFromExtraction(lead.loanRequired)
    ) {
      data.loanRequired = extracted.loanRequired;
    }

    if (Object.keys(data).length === 0) {
      return;
    }

    await prisma.lead.update({ where: { id: leadId }, data });

    await prisma.leadActivity.create({
      data: {
        organizationId,
        leadId,
        type: LeadActivityType.UPDATED,
        summary: "Details picked up from the call",
        metadata: { automated: true, source: "call-analysis", ...data } as Prisma.InputJsonValue,
      },
    });

    log.info(
      { leadId, fields: Object.keys(data) },
      "lead details filled from call analysis",
    );
  } catch (error) {
    log.error({ err: error, leadId }, "could not apply extracted lead details");
  }
}
