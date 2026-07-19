import { CallDirection, CallOutcome } from "@prisma/client";
import { z } from "zod";

const optionalText = (max: number) => z.string().trim().max(max).optional();

/** Longest call accepted, in minutes. Guards against a mistyped duration. */
const MAX_DURATION_MINUTES = 8 * 60;

/**
 * Logging a call the agent made from their handset.
 *
 * Deliberately short: this is filled in immediately after hanging up, often on
 * a phone, and a long form is a form that does not get filled in. Outcome is
 * the only field that must be chosen, because it is what drives the follow-up.
 */
export const logCallSchema = z.object({
  leadId: z.string().uuid(),
  direction: z.nativeEnum(CallDirection),
  outcome: z.nativeEnum(CallOutcome),

  /** Minutes, converted to seconds on the way in. */
  durationMinutes: z
    .number()
    .int("Enter whole minutes.")
    .nonnegative("Duration cannot be negative.")
    .max(MAX_DURATION_MINUTES, "That duration looks too long — check it.")
    .optional(),

  notes: optionalText(2000),

  /**
   * When the buyer asked to be called back. Required for CALL_BACK_LATER,
   * since a callback with no time is not a commitment to anything.
   */
  callBackAt: z.date().optional(),

  /** Whether to raise a follow-up task. Defaulted per outcome by the UI. */
  createFollowUp: z.boolean(),
});

export type LogCallInput = z.infer<typeof logCallSchema>;

export const logCallRefined = logCallSchema.refine(
  (data) =>
    data.outcome !== CallOutcome.CALL_BACK_LATER ||
    data.callBackAt !== undefined,
  {
    message: "Say when they want to be called back.",
    path: ["callBackAt"],
  },
);

/** Filters for the call log. */
export const callFiltersSchema = z.object({
  outcome: z.nativeEnum(CallOutcome).optional(),
  direction: z.nativeEnum(CallDirection).optional(),
  agentId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
});

export type CallFilters = z.infer<typeof callFiltersSchema>;

export const placeCallSchema = z.object({ leadId: z.string().uuid() });
