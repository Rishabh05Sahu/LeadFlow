"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/server/auth/context";
import type { ActionResult } from "@/server/actions/action-result";
import { withErrorHandling } from "@/server/actions/action-result";

import {
  campaignIdSchema,
  createScheduleSchema,
  rerunCampaignSchema,
  scheduleIdSchema,
  setScheduleActiveSchema,
  startCampaignSchema,
} from "@/features/call/schemas/campaign.schema";
import {
  createSchedule,
  deleteSchedule,
  setScheduleActive,
  type ScheduleSummary,
} from "@/features/call/server/campaign-schedule.service";
import {
  cancelCampaign,
  deleteCampaign,
  pauseCampaign,
  rerunCampaign,
  resumeCampaign,
  startCampaign,
  type StartCampaignResult,
} from "@/features/call/server/campaign.service";

/**
 * Starts calling every lead matching the caller's current filters.
 * Requires `call:bulk_place`.
 *
 * Returns once the first calls are away. The rest of the list is dialled as
 * each conversation ends, so this does not — and must not — wait for the
 * campaign to finish.
 */
export async function startCampaignAction(
  input: unknown,
): Promise<ActionResult<StartCampaignResult>> {
  return withErrorHandling("campaign.start", async () => {
    const context = await requirePermission("call:bulk_place");
    const data = startCampaignSchema.parse(input);

    const result = await startCampaign(context, data);

    revalidatePath("/campaigns");
    revalidatePath("/calls");

    return result;
  });
}

export async function pauseCampaignAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("campaign.pause", async () => {
    const context = await requirePermission("call:bulk_place");
    const { campaignId } = campaignIdSchema.parse(input);

    await pauseCampaign(context, campaignId);

    revalidatePath("/campaigns");
    revalidatePath(`/campaigns/${campaignId}`);

    return null;
  });
}

export async function resumeCampaignAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("campaign.resume", async () => {
    const context = await requirePermission("call:bulk_place");
    const { campaignId } = campaignIdSchema.parse(input);

    await resumeCampaign(context, campaignId);

    revalidatePath("/campaigns");
    revalidatePath(`/campaigns/${campaignId}`);

    return null;
  });
}

/** Stops a campaign for good. Calls already ringing are left to finish. */
export async function cancelCampaignAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("campaign.cancel", async () => {
    const context = await requirePermission("call:bulk_place");
    const { campaignId } = campaignIdSchema.parse(input);

    await cancelCampaign(context, campaignId);

    revalidatePath("/campaigns");
    revalidatePath(`/campaigns/${campaignId}`);

    return null;
  });
}

/**
 * Runs an existing campaign's list again, as a new campaign.
 * Requires `call:bulk_place` — it places calls, so it is the same decision.
 */
export async function rerunCampaignAction(
  input: unknown,
): Promise<ActionResult<StartCampaignResult>> {
  return withErrorHandling("campaign.rerun", async () => {
    const context = await requirePermission("call:bulk_place");
    const { campaignId, ...rest } = rerunCampaignSchema.parse(input);

    const result = await rerunCampaign(context, campaignId, rest);

    revalidatePath("/campaigns");
    revalidatePath("/calls");

    return result;
  });
}

/** Removes a campaign from the list. Requires `call:bulk_place`. */
export async function deleteCampaignAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("campaign.delete", async () => {
    const context = await requirePermission("call:bulk_place");
    const { campaignId } = campaignIdSchema.parse(input);

    await deleteCampaign(context, campaignId);

    revalidatePath("/campaigns");
    revalidatePath("/leads");

    return null;
  });
}

/**
 * Creates a recurring campaign. Requires `call:bulk_place`.
 *
 * The same permission as running one once: a schedule is that decision, taken
 * every morning without anyone present to reconsider it.
 */
export async function createScheduleAction(
  input: unknown,
): Promise<ActionResult<ScheduleSummary>> {
  return withErrorHandling("campaignSchedule.create", async () => {
    const context = await requirePermission("call:bulk_place");
    const data = createScheduleSchema.parse(input);

    const schedule = await createSchedule(context, data);

    revalidatePath("/campaigns");
    return schedule;
  });
}

export async function setScheduleActiveAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("campaignSchedule.setActive", async () => {
    const context = await requirePermission("call:bulk_place");
    const { scheduleId, active } = setScheduleActiveSchema.parse(input);

    await setScheduleActive(context, scheduleId, active);

    revalidatePath("/campaigns");
    return null;
  });
}

export async function deleteScheduleAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("campaignSchedule.delete", async () => {
    const context = await requirePermission("call:bulk_place");
    const { scheduleId } = scheduleIdSchema.parse(input);

    await deleteSchedule(context, scheduleId);

    revalidatePath("/campaigns");
    return null;
  });
}
