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
