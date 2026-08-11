"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/server/auth/context";
import type { ActionResult } from "@/server/actions/action-result";
import { withErrorHandling } from "@/server/actions/action-result";

import {
  updateCallingSettingsSchema,
  updateOrganizationSchema,
  updateVoiceIdentitySchema,
} from "@/features/organization/schemas/organization.schema";
import {
  updateCallingSettings,
  updateOrganization,
  updateVoiceIdentity,
} from "@/features/organization/server/organization.service";

/** Updates the current organization's profile. Requires `settings:update`. */
export async function updateOrganizationAction(
  input: unknown,
): Promise<ActionResult<{ name: string }>> {
  return withErrorHandling("organization.update", async () => {
    // Authorization first: never parse or act on input from a caller who is
    // not allowed to perform the operation.
    const context = await requirePermission("settings:update");
    const data = updateOrganizationSchema.parse(input);

    const organization = await updateOrganization(context, data);

    revalidatePath("/settings");
    revalidatePath("/dashboard");

    return { name: organization.name };
  });
}

/**
 * Updates when the AI is allowed to call. Requires `settings:update`.
 *
 * Revalidates the leads and campaign pages too: the calling window decides
 * whether a campaign started right now would dial or wait, and both pages say
 * so before the button is pressed.
 */
export async function updateCallingSettingsAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("organization.updateCallingSettings", async () => {
    const context = await requirePermission("settings:update");
    const data = updateCallingSettingsSchema.parse(input);

    await updateCallingSettings(context, data);

    revalidatePath("/settings");
    revalidatePath("/leads");
    revalidatePath("/campaigns");

    return null;
  });
}

/**
 * Updates how the assistant introduces this consultancy. Requires
 * `settings:update`.
 *
 * Revalidates the calling pages too — the agent name and number appear on
 * every call those pages describe.
 */
export async function updateVoiceIdentityAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("organization.updateVoiceIdentity", async () => {
    const context = await requirePermission("settings:update");
    const data = updateVoiceIdentitySchema.parse(input);

    await updateVoiceIdentity(context, data);

    revalidatePath("/settings");
    revalidatePath("/campaigns");
    return null;
  });
}
