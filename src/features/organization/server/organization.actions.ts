"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/server/auth/context";
import type { ActionResult } from "@/server/actions/action-result";
import { withErrorHandling } from "@/server/actions/action-result";

import { updateOrganizationSchema } from "@/features/organization/schemas/organization.schema";
import { updateOrganization } from "@/features/organization/server/organization.service";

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
