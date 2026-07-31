import { z } from "zod";

import {
  DEFAULT_CONCURRENCY,
  MAX_CAMPAIGN_LEADS,
  MAX_CONCURRENCY,
  MAX_SCHEDULE_AHEAD_DAYS,
  MAX_SCHEDULE_AHEAD_MS,
} from "@/features/call/campaign-policy";

/**
 * Starting a campaign from the leads currently on screen.
 *
 * The caller sends the filters, not the lead ids: the server resolves them
 * again under the caller's own scope, so a hand-edited request cannot reach a
 * lead the user is not allowed to see, and cannot dial more than the cap.
 */
export const startCampaignSchema = z.object({
  filters: z.record(z.string(), z.unknown()).default({}),

  name: z.string().trim().min(1).max(120).optional(),

  concurrency: z
    .number()
    .int()
    .min(1, "At least one call at a time.")
    .max(MAX_CONCURRENCY, `At most ${String(MAX_CONCURRENCY)} at a time.`)
    .default(DEFAULT_CONCURRENCY),

  /**
   * Leave out anyone already rung in this window. Cold lists overlap, and
   * calling the same buyer twice in an afternoon is how a consultancy earns a
   * reputation it cannot undo.
   */
  skipCalledWithinHours: z.number().int().min(0).max(24 * 30).default(24),

  /**
   * When to begin dialling. Omitted means now.
   *
   * A campaign built at ten at night cannot ring anyone, so the alternative to
   * scheduling is telling someone to come back in the morning and press the
   * button again — which is the moment the list gets forgotten.
   */
  scheduledFor: z.coerce
    .date()
    .refine(
      (value) => value.getTime() > Date.now() - 60_000,
      "Pick a time in the future.",
    )
    .refine(
      (value) => value.getTime() < Date.now() + MAX_SCHEDULE_AHEAD_MS,
      `Schedule it within the next ${String(MAX_SCHEDULE_AHEAD_DAYS)} days.`,
    )
    .optional(),
});

export type StartCampaignInput = z.infer<typeof startCampaignSchema>;

export const campaignIdSchema = z.object({ campaignId: z.string().uuid() });

export const MAX_CAMPAIGN_LEADS_MESSAGE = `A campaign can hold at most ${String(
  MAX_CAMPAIGN_LEADS,
)} leads. Narrow the filters and run it in batches.`;

/**
 * Running an existing campaign's list again.
 *
 * `unreached` is the default because it is almost always what is meant: the
 * point of a second pass is the buyers who never picked up, not the ones
 * already spoken to.
 */
export const rerunCampaignSchema = z.object({
  campaignId: z.string().uuid(),

  mode: z.enum(["all", "unreached"]).default("unreached"),

  concurrency: z
    .number()
    .int()
    .min(1)
    .max(MAX_CONCURRENCY)
    .optional(),

  skipCalledWithinHours: z.number().int().min(0).max(24 * 30).default(0),

  scheduledFor: z.coerce
    .date()
    .refine(
      (value) => value.getTime() > Date.now() - 60_000,
      "Pick a time in the future.",
    )
    .refine(
      (value) => value.getTime() < Date.now() + MAX_SCHEDULE_AHEAD_MS,
      `Schedule it within the next ${String(MAX_SCHEDULE_AHEAD_DAYS)} days.`,
    )
    .optional(),
});

export type RerunCampaignInput = z.infer<typeof rerunCampaignSchema>;

/**
 * A recurring campaign.
 *
 * Holds filters rather than lead ids for the same reason the one-off campaign
 * does: the server re-resolves them under the caller's scope at every run, so
 * a schedule can never reach a lead its author could not open by hand.
 */
export const createScheduleSchema = z.object({
  name: z.string().trim().min(1, "Give it a name.").max(120),

  filters: z.record(z.string(), z.unknown()).default({}),

  concurrency: z
    .number()
    .int()
    .min(1)
    .max(MAX_CONCURRENCY)
    .default(DEFAULT_CONCURRENCY),

  skipCalledWithinHours: z.number().int().min(0).max(24 * 30).default(12),

  hour: z.coerce.number().int().min(0).max(23),
  minute: z.coerce.number().int().min(0).max(59).default(0),

  /** Sunday is 0. Empty means every day. */
  daysOfWeek: z
    .array(z.number().int().min(0).max(6))
    .max(7)
    .default([]),
});

export type CreateScheduleInput = z.infer<typeof createScheduleSchema>;

export const scheduleIdSchema = z.object({ scheduleId: z.string().uuid() });

export const setScheduleActiveSchema = z.object({
  scheduleId: z.string().uuid(),
  active: z.boolean(),
});
