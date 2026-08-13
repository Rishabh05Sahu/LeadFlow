import {
  CallDirection,
  CallOutcome,
  CallProvider,
  CallStatus,
  LeadActivityType,
  TaskStatus,
  type Prisma,
} from "@prisma/client";

import { ConflictError, NotFoundError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import type { OrgContext } from "@/server/auth/context";
import { env } from "@/config/env";
import { prisma } from "@/server/db/prisma";
import { canSeeAll, ownerScope } from "@/server/scope";
import { lastCallMemory } from "@/features/call/server/call-memory.service";
import { tenantVoice } from "@/features/call/server/tenant-voice.service";
import { firstName } from "@/features/lead/lead-name";
import { recordAudit } from "@/server/services/audit.service";
import { getTelephonyProvider } from "@/server/telephony/registry";

import {
  didConnect,
  followUpDueAt,
  followUpPolicyFor,
} from "@/features/call/follow-up-policy";
import type {
  CallFilters,
  LogCallInput,
} from "@/features/call/schemas/call.schema";
import { leadScope } from "@/features/lead/server/lead-scope";

const log = createLogger("call-service");

export const CALLS_PER_PAGE = 25;

/** Calls are owner-scoped: an agent sees the calls they made. */
export function callScope(context: OrgContext): Prisma.CallWhereInput {
  return ownerScope(context, "call:read_all", "agentId");
}

export function canSeeAllCalls(context: OrgContext): boolean {
  return canSeeAll(context, "call:read_all");
}

export interface CallSummary {
  id: string;
  direction: CallDirection;
  status: CallStatus;
  outcome: CallOutcome | null;
  durationSeconds: number;
  notes: string | null;
  summary: string | null;
  recordingUrl: string | null;
  transcript: string | null;
  provider: CallProvider;
  startedAt: Date;
  leadId: string | null;
  leadName: string | null;
  leadPhone: string | null;
  agentId: string | null;
  agentName: string | null;
}

const SUMMARY_SELECT = {
  id: true,
  direction: true,
  status: true,
  outcome: true,
  durationSeconds: true,
  notes: true,
  summary: true,
  recordingUrl: true,
  transcript: true,
  provider: true,
  startedAt: true,
  leadId: true,
  agentId: true,
  lead: { select: { name: true, phone: true } },
  agent: { select: { name: true, email: true } },
} satisfies Prisma.CallSelect;

type CallRow = Prisma.CallGetPayload<{ select: typeof SUMMARY_SELECT }>;

function toSummary(row: CallRow): CallSummary {
  const { lead, agent, ...rest } = row;

  return {
    ...rest,
    leadName: lead?.name ?? null,
    leadPhone: lead?.phone ?? null,
    agentName: agent?.name ?? agent?.email ?? null,
  };
}

export interface CallListResult {
  calls: CallSummary[];
  total: number;
  page: number;
  pageCount: number;
}

export async function listCalls(
  context: OrgContext,
  filters: CallFilters,
): Promise<CallListResult> {
  const where: Prisma.CallWhereInput = { ...callScope(context) };

  if (filters.outcome !== undefined) {
    where.outcome = filters.outcome;
  }
  if (filters.direction !== undefined) {
    where.direction = filters.direction;
  }
  if (filters.agentId !== undefined) {
    where.agentId = filters.agentId;
  }
  if (filters.leadId !== undefined) {
    where.leadId = filters.leadId;
  }

  const page = Math.max(1, filters.page);

  const [total, calls] = await Promise.all([
    prisma.call.count({ where }),
    prisma.call.findMany({
      where,
      select: SUMMARY_SELECT,
      orderBy: [{ startedAt: "desc" }, { id: "desc" }],
      skip: (page - 1) * CALLS_PER_PAGE,
      take: CALLS_PER_PAGE,
    }),
  ]);

  return {
    calls: calls.map(toSummary),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / CALLS_PER_PAGE)),
  };
}

/** Every call on one lead, for its detail page. */
export async function listCallsForLead(
  context: OrgContext,
  leadId: string,
): Promise<CallSummary[]> {
  const calls = await prisma.call.findMany({
    where: { ...callScope(context), leadId },
    select: SUMMARY_SELECT,
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    take: 50,
  });

  return calls.map(toSummary);
}

export interface LogCallResult {
  callId: string;
  /** Set when a follow-up task was raised, so the UI can say so. */
  followUpTaskId: string | null;
  followUpDueAt: Date | null;
}

/**
 * Records a call an agent made, and acts on its outcome.
 *
 * This is the product's core loop, so it does more than store a row:
 *
 *  - stamps `lastContactedAt` when the agent actually spoke to the buyer
 *  - raises the follow-up the outcome calls for, at the time the outcome
 *    implies — a promised callback time always beating the default
 *  - writes the call onto the lead's timeline
 *
 * All of it commits together. A logged call that failed to produce its
 * follow-up would be precisely the silent gap this product exists to close.
 *
 * @throws {NotFoundError} when the lead is not visible to the caller.
 */
export async function logCall(
  context: OrgContext,
  input: LogCallInput,
): Promise<LogCallResult> {
  const lead = await prisma.lead.findFirst({
    where: { ...leadScope(context), id: input.leadId },
    select: { id: true, name: true, phone: true },
  });

  if (lead === null) {
    throw new NotFoundError("Lead");
  }

  const now = new Date();
  const policy = followUpPolicyFor(input.outcome);
  const dueAt = followUpDueAt(input.outcome, now, input.callBackAt);
  const connected = didConnect(input.outcome);

  const durationSeconds =
    input.durationMinutes === undefined ? 0 : input.durationMinutes * 60;

  const result = await prisma.$transaction(async (tx) => {
    const call = await tx.call.create({
      data: {
        organizationId: context.organizationId,
        leadId: lead.id,
        agentId: context.userId,
        provider: CallProvider.MANUAL,
        direction: input.direction,
        // A logged call has already happened; only its outcome varies.
        status: connected ? CallStatus.COMPLETED : CallStatus.MISSED,
        outcome: input.outcome,
        toNumber:
          input.direction === CallDirection.OUTBOUND ? lead.phone : null,
        fromNumber:
          input.direction === CallDirection.INBOUND ? lead.phone : null,
        durationSeconds,
        notes: input.notes?.trim() ?? null,
        startedAt: now,
        endedAt: now,
      },
      select: { id: true },
    });

    await tx.lead.update({
      where: { id: lead.id },
      data: {
        // Only a real conversation counts as contact. Counting a missed call
        // would make a stale lead look freshly worked.
        ...(connected ? { lastContactedAt: now } : {}),
        ...(dueAt === null ? {} : { nextFollowUpAt: dueAt }),
      },
    });

    await tx.leadActivity.create({
      data: {
        organizationId: context.organizationId,
        leadId: lead.id,
        actorId: context.userId,
        type: LeadActivityType.CONTACTED,
        summary: summarise(input.direction, input.outcome, durationSeconds),
        metadata: { callId: call.id, outcome: input.outcome },
      },
    });

    if (!input.createFollowUp || dueAt === null) {
      return { callId: call.id, followUpTaskId: null };
    }

    const task = await tx.task.create({
      data: {
        organizationId: context.organizationId,
        leadId: lead.id,
        assignedUserId: context.userId,
        createdById: context.userId,
        title: policy.taskTitle,
        description:
          input.notes?.trim() === undefined || input.notes.trim() === ""
            ? null
            : `From the last call: ${input.notes.trim()}`,
        dueAt,
        priority: policy.priority,
        status: TaskStatus.PENDING,
      },
      select: { id: true },
    });

    return { callId: call.id, followUpTaskId: task.id };
  });

  log.info(
    { callId: result.callId, outcome: input.outcome, leadId: lead.id },
    "call logged",
  );

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "call.logged",
    entityType: "Call",
    entityId: result.callId,
    metadata: { leadId: lead.id, outcome: input.outcome },
  });

  return { ...result, followUpDueAt: dueAt };
}

/** One-line description of a call, written for the lead's timeline. */
function summarise(
  direction: CallDirection,
  outcome: CallOutcome,
  durationSeconds: number,
): string {
  const way = direction === CallDirection.OUTBOUND ? "Outgoing" : "Incoming";

  const labels: Record<CallOutcome, string> = {
    [CallOutcome.CONNECTED]: "spoke with the buyer",
    [CallOutcome.NO_ANSWER]: "no answer",
    [CallOutcome.BUSY]: "line busy",
    [CallOutcome.VOICEMAIL]: "left a voicemail",
    [CallOutcome.WRONG_NUMBER]: "wrong number",
    [CallOutcome.NOT_INTERESTED]: "buyer not interested",
    [CallOutcome.CALL_BACK_LATER]: "buyer asked for a callback",
  };

  const minutes = Math.round(durationSeconds / 60);
  const length = minutes > 0 ? ` (${minutes} min)` : "";

  return `${way} call — ${labels[outcome]}${length}`;
}

export interface CallStats {
  today: number;
  connectedToday: number;
  /** Share of today's calls that reached the buyer, 0–100. */
  connectRate: number;
  awaitingCallback: number;
}

/** Headline calling figures, scoped like every other call query. */
export async function getCallStats(context: OrgContext): Promise<CallStats> {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const scope = callScope(context);

  const [today, connectedToday, awaitingCallback] = await Promise.all([
    prisma.call.count({ where: { ...scope, startedAt: { gte: startOfDay } } }),
    prisma.call.count({
      where: {
        ...scope,
        startedAt: { gte: startOfDay },
        outcome: {
          in: [
            CallOutcome.CONNECTED,
            CallOutcome.CALL_BACK_LATER,
            CallOutcome.NOT_INTERESTED,
          ],
        },
      },
    }),
    prisma.call.count({
      where: { ...scope, outcome: CallOutcome.CALL_BACK_LATER },
    }),
  ]);

  return {
    today,
    connectedToday,
    connectRate: today === 0 ? 0 : Math.round((connectedToday / today) * 100),
    awaitingCallback,
  };
}

/**
 * Places an AI call to a lead through the configured provider.
 *
 * A queued call row is written straight away so the attempt is visible even if
 * the buyer never picks up and the report never carries an outcome worth
 * keeping. The webhook later upserts onto this same `providerCallId`.
 *
 * @throws {NotFoundError} when the lead is not visible to the caller.
 * @throws {ConflictError} when no provider is configured.
 */
export async function placeAiCall(
  context: OrgContext,
  leadId: string,
): Promise<{ providerCallId: string }> {
  const provider = getTelephonyProvider();

  if (provider === null) {
    throw new ConflictError(
      "No voice provider is connected. Add Vapi credentials to call from the app.",
    );
  }

  const lead = await prisma.lead.findFirst({
    where: { ...leadScope(context), id: leadId },
    select: {
      id: true,
      name: true,
      phone: true,
      budgetMin: true,
      budgetMax: true,
      preferredLocation: true,
      city: true,
      configuration: true,
    },
  });

  if (lead === null) {
    throw new NotFoundError("Lead");
  }

  const [lastCall, voice] = await Promise.all([
    lastCallMemory(lead.id),
    tenantVoice(context.organizationId),
  ]);

  const result = await provider.placeCall({
    toNumber: lead.phone,
    leadId: lead.id,
    agentId: context.userId,
    tenant: voice.tenant,
    // Handed to the assistant's prompt, so it can greet the buyer by name and
    // talk about what they actually asked for rather than starting cold.
    context: {
      organizationId: context.organizationId,
      leadId: lead.id,
      agentId: context.userId,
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
      lastCall,
    },
  });

  await prisma.call.create({
    data: {
      organizationId: context.organizationId,
      leadId: lead.id,
      agentId: context.userId,
      provider: provider.id,
      providerCallId: result.providerCallId,
      direction: CallDirection.OUTBOUND,
      status: CallStatus.QUEUED,
      toNumber: lead.phone,
      startedAt: new Date(),
    },
  });

  log.info(
    { leadId: lead.id, providerCallId: result.providerCallId },
    "ai call placed",
  );

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "call.placed",
    entityType: "Call",
    metadata: { leadId: lead.id, provider: provider.id },
  });

  return { providerCallId: result.providerCallId };
}

/**
 * A URL that will actually play a call's recording, fetched fresh.
 *
 * The provider stores recordings in a private bucket. The URL it puts on the
 * end-of-call report is the raw object path, which returns "Authorization"
 * rather than audio — so what is in the database can never be played directly.
 * The playable form is a signed URL, and a signed URL expires, which is why it
 * is fetched on demand here instead of being stored once and rotting.
 *
 * Scoped like every other read: a call belonging to another tenant — or, for a
 * sales executive, to another agent — is NotFound rather than forbidden.
 *
 * @throws {NotFoundError} when the call is not the caller's, or has no recording.
 */
export async function getRecordingUrl(
  context: OrgContext,
  callId: string,
): Promise<string> {
  const call = await prisma.call.findFirst({
    where: { ...callScope(context), id: callId },
    select: { id: true, providerCallId: true, recordingUrl: true },
  });

  if (call === null || call.providerCallId === null) {
    throw new NotFoundError("Recording");
  }

  const apiKey = env.VAPI_API_KEY;

  if (apiKey === undefined) {
    throw new NotFoundError("Recording");
  }

  const response = await fetch(
    `https://api.vapi.ai/call/${call.providerCallId}`,
    {
      headers: { Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(10_000),
    },
  );

  if (!response.ok) {
    log.error(
      { callId, status: response.status },
      "could not fetch a recording url from the provider",
    );
    throw new NotFoundError("Recording");
  }

  const body: unknown = await response.json();
  const artifact = (body as { artifact?: Record<string, unknown> }).artifact;

  // Mono is the combined track — both sides of the conversation in one file,
  // which is what someone reviewing a call wants. Stereo splits the speakers
  // and is for analysis tooling.
  const signed =
    pickUrl(artifact, "presignedMonoUrl") ??
    pickUrl(artifact, "presignedStereoUrl");

  if (signed === null) {
    throw new NotFoundError("Recording");
  }

  return signed;
}

/** Reads a URL-shaped string from the provider's artifact bag. */
function pickUrl(
  artifact: Record<string, unknown> | undefined,
  key: string,
): string | null {
  const value = artifact?.[key];
  return typeof value === "string" && value.startsWith("http") ? value : null;
}
