import { CallDirection, CallOutcome } from "@prisma/client";
import { z } from "zod";

import type { CallReport } from "@/server/telephony/provider";

/**
 * Vapi webhook payloads.
 *
 * Parsed with Zod rather than cast, because this is untrusted input arriving
 * over the public internet. Every field Vapi documents as optional is treated
 * as optional here — a report missing its recording is normal, not a failure,
 * and must not throw away the transcript that came with it.
 */

/** Reasons Vapi reports that mean nobody picked up. */
const NO_ANSWER_REASONS = new Set([
  "customer-did-not-answer",
  "customer-did-not-give-microphone-permission",
  "phone-call-provider-closed-websocket",
  "twilio-failed-to-connect-call",
  "no-answer",
]);

const BUSY_REASONS = new Set(["customer-busy", "busy"]);

const VOICEMAIL_REASONS = new Set([
  "voicemail",
  "assistant-said-message-and-hung-up",
]);

/**
 * Maps Vapi's hang-up reason onto the product's outcome vocabulary.
 *
 * Only mechanical outcomes are inferred. Whether a buyer was *interested* is a
 * judgement about the conversation, not about how the line closed, so it is
 * left null for the AI analysis or a human to decide.
 */
export function outcomeFromEndedReason(
  endedReason: string | null,
  durationSeconds: number,
): CallOutcome | null {
  if (endedReason === null) {
    return null;
  }

  const reason = endedReason.toLowerCase();

  if (BUSY_REASONS.has(reason)) {
    return CallOutcome.BUSY;
  }
  if (VOICEMAIL_REASONS.has(reason)) {
    return CallOutcome.VOICEMAIL;
  }
  if (NO_ANSWER_REASONS.has(reason)) {
    return CallOutcome.NO_ANSWER;
  }

  // A call that connected and ran for a few seconds reached somebody, whoever
  // ended it. Below that it is more likely a failed connection than a chat.
  if (durationSeconds >= 5) {
    return CallOutcome.CONNECTED;
  }

  return CallOutcome.NO_ANSWER;
}

/** Vapi sends ISO timestamps; anything unparseable falls back to the caller. */
const isoDate = z
  .string()
  .optional()
  .transform((value) => {
    if (value === undefined) {
      return null;
    }
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  });

const callSchema = z.object({
  id: z.string(),
  type: z.string().optional(),
  customer: z.object({ number: z.string().optional() }).optional(),
  /** Set by us when placing the call, so a report can be attributed. */
  metadata: z.record(z.string(), z.unknown()).optional(),
});

const endOfCallReportSchema = z.object({
  type: z.literal("end-of-call-report"),
  endedReason: z.string().optional(),
  call: callSchema,
  artifact: z
    .object({
      transcript: z.string().optional(),
      recordingUrl: z.string().optional(),
      stereoRecordingUrl: z.string().optional(),
    })
    .optional(),
  analysis: z
    .object({
      summary: z.string().optional(),
      structuredData: z.record(z.string(), z.unknown()).optional(),
      successEvaluation: z.unknown().optional(),
    })
    .optional(),
  startedAt: isoDate,
  endedAt: isoDate,
  durationSeconds: z.number().optional(),
  /** Vapi reports cost in US dollars as a float. */
  cost: z.number().optional(),
});

const statusUpdateSchema = z.object({
  type: z.literal("status-update"),
  status: z.string().optional(),
  /** Present once the call is over; how it ended, in the provider's words. */
  endedReason: z.string().optional(),
  /**
   * The underlying carrier's explanation, when there is one. This is where a
   * genuinely useful sentence lives — "the number is unverified", say — as
   * opposed to the machine-readable reason beside it.
   */
  endedMessage: z.string().optional(),
  call: callSchema,
});

/** The envelope every Vapi server message arrives in. */
const envelopeSchema = z.object({
  message: z.object({ type: z.string() }).passthrough(),
});

export interface ParsedVapiMessage {
  kind: "report" | "status" | "tool-calls" | "ignored";
  report?: CallReport;
  /** Organization the call belongs to, taken from metadata we set. */
  organizationId?: string;
  leadId?: string;
  agentId?: string;
  /**
   * Set only on calls a campaign placed. Its presence is what tells the
   * webhook to release the campaign's next call.
   */
  campaignEntryId?: string;
  status?: string;
  /** How the call ended, on a status update that reports one. */
  endedReason?: string;
  /** The carrier's own explanation of a failure, when it gives one. */
  endedMessage?: string;
  providerCallId?: string;
  /** The raw message, passed to the tool dispatcher. */
  raw?: unknown;
  /** Provider phone number id, used to attribute an inbound call. */
  phoneNumberId?: string;
  /** Caller's number on an inbound call. */
  callerNumber?: string;
}

/** Reads a string from the metadata bag we attached when placing the call. */
function metaString(
  metadata: Record<string, unknown> | undefined,
  key: string,
): string | undefined {
  const value = metadata?.[key];
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Interprets a Vapi server message.
 *
 * Returns `ignored` for the many message types that are not call outcomes —
 * transcripts, speech updates, tool calls — because Vapi delivers them all to
 * the same endpoint and treating an unknown type as an error would turn normal
 * traffic into noise.
 */
export function parseVapiMessage(payload: unknown): ParsedVapiMessage {
  const envelope = envelopeSchema.safeParse(payload);

  if (!envelope.success) {
    return { kind: "ignored" };
  }

  const { message } = envelope.data;

  if (message.type === "status-update") {
    const parsed = statusUpdateSchema.safeParse(message);
    if (!parsed.success) {
      return { kind: "ignored" };
    }

    const { call } = parsed.data;

    return {
      kind: "status",
      status: parsed.data.status,
      endedReason: parsed.data.endedReason,
      endedMessage: parsed.data.endedMessage,
      providerCallId: call.id,
      organizationId: metaString(call.metadata, "organizationId"),
      leadId: metaString(call.metadata, "leadId"),
      agentId: metaString(call.metadata, "agentId"),
      // Carried so a call that dies before it rings can release the campaign
      // slot it is holding, instead of waiting on the stale-entry sweeper.
      campaignEntryId: metaString(call.metadata, "campaignEntryId"),
    };
  }

  if (message.type === "tool-calls") {
    const call = (message as { call?: { metadata?: Record<string, unknown> } })
      .call;

    return {
      kind: "tool-calls",
      raw: message,
      organizationId: metaString(call?.metadata, "organizationId"),
      leadId: metaString(call?.metadata, "leadId"),
      phoneNumberId: readPhoneNumberId(message),
    };
  }

  if (message.type !== "end-of-call-report") {
    return { kind: "ignored" };
  }

  const parsed = endOfCallReportSchema.safeParse(message);

  if (!parsed.success) {
    return { kind: "ignored" };
  }

  const data = parsed.data;
  const durationSeconds = Math.max(0, Math.round(data.durationSeconds ?? 0));
  const endedReason = data.endedReason ?? null;

  return {
    kind: "report",
    phoneNumberId: readPhoneNumberId(message),
    callerNumber: data.call.customer?.number,
    organizationId: metaString(data.call.metadata, "organizationId"),
    leadId: metaString(data.call.metadata, "leadId"),
    agentId: metaString(data.call.metadata, "agentId"),
    campaignEntryId: metaString(data.call.metadata, "campaignEntryId"),
    report: {
      providerCallId: data.call.id,
      // `outboundPhoneCall` is Vapi's type for a call we placed.
      direction: data.call.type?.toLowerCase().includes("outbound")
        ? CallDirection.OUTBOUND
        : CallDirection.INBOUND,
      fromNumber: null,
      toNumber: data.call.customer?.number ?? null,
      durationSeconds,
      // Prefer the mono recording; the stereo one is for analysis tooling.
      recordingUrl:
        data.artifact?.recordingUrl ??
        data.artifact?.stereoRecordingUrl ??
        null,
      transcript: data.artifact?.transcript ?? null,
      summary: data.analysis?.summary ?? null,
      endedReason,
      extractedData: data.analysis?.structuredData ?? null,
      // Vapi bills in US dollars; kept in cents, in USD, and converted only
      // when displayed.
      costMinorUnits:
        data.cost === undefined ? null : Math.round(data.cost * 100),
      costCurrency: data.cost === undefined ? null : "USD",
      startedAt: data.startedAt ?? new Date(),
      endedAt: data.endedAt,
      outcome: outcomeFromEndedReason(endedReason, durationSeconds),
    },
  };
}

/**
 * Reads the provider's phone number id from a message.
 *
 * This is how an inbound call is attributed: the caller supplies no metadata,
 * but the number they dialled belongs to exactly one organization.
 */
function readPhoneNumberId(message: unknown): string | undefined {
  if (typeof message !== "object" || message === null) {
    return undefined;
  }

  const record = message as {
    phoneNumber?: { id?: unknown };
    call?: { phoneNumberId?: unknown };
  };

  if (typeof record.phoneNumber?.id === "string") {
    return record.phoneNumber.id;
  }

  return typeof record.call?.phoneNumberId === "string"
    ? record.call.phoneNumberId
    : undefined;
}
