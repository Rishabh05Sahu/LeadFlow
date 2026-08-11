"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/server/auth/context";
import type { ActionResult } from "@/server/actions/action-result";
import { withErrorHandling } from "@/server/actions/action-result";

import {
  assignLeadSchema,
  changeLeadStatusSchema,
  createLeadSchema,
  deleteLeadSchema,
  deleteLeadsSchema,
  updateLeadSchema,
} from "@/features/lead/schemas/lead.schema";
import {
  assignLead,
  changeLeadStatus,
  createLead,
  deleteLead,
  deleteLeads,
  updateLead,
  type DeleteLeadsResult,
} from "@/features/lead/server/lead.service";

/** Creates a lead. Requires `lead:create`. */
export async function createLeadAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  return withErrorHandling("lead.create", async () => {
    const context = await requirePermission("lead:create");
    const data = createLeadSchema.parse(input);

    const lead = await createLead(context, data);

    revalidatePath("/leads");
    return lead;
  });
}

/** Updates a lead's details. Requires `lead:update`. */
export async function updateLeadAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("lead.update", async () => {
    const context = await requirePermission("lead:update");
    const data = updateLeadSchema.parse(input);

    await updateLead(context, data);

    revalidatePath("/leads");
    revalidatePath(`/leads/${data.id}`);
    return null;
  });
}

/** Moves a lead to a different pipeline stage. Requires `lead:update`. */
export async function changeLeadStatusAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("lead.changeStatus", async () => {
    const context = await requirePermission("lead:update");
    const data = changeLeadStatusSchema.parse(input);

    await changeLeadStatus(context, data.id, data.status, data.lostReason);

    revalidatePath("/leads");
    revalidatePath(`/leads/${data.id}`);
    return null;
  });
}

/** Assigns or unassigns a lead. Requires `lead:assign`. */
export async function assignLeadAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("lead.assign", async () => {
    const context = await requirePermission("lead:assign");
    const data = assignLeadSchema.parse(input);

    await assignLead(
      context,
      data.id,
      data.assignedUserId === "" ? null : data.assignedUserId,
    );

    revalidatePath("/leads");
    revalidatePath(`/leads/${data.id}`);
    return null;
  });
}

/** Soft-deletes a lead. Requires `lead:delete`. */
export async function deleteLeadAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("lead.delete", async () => {
    const context = await requirePermission("lead:delete");
    const { id } = deleteLeadSchema.parse(input);

    await deleteLead(context, id);

    revalidatePath("/leads");
    return null;
  });
}

/**
 * Soft-deletes several leads at once. Requires `lead:delete`.
 *
 * The same permission as deleting one: this is the same decision taken in
 * bulk, and the service resolves every id under the caller's own scope.
 */
export async function deleteLeadsAction(
  input: unknown,
): Promise<ActionResult<DeleteLeadsResult>> {
  return withErrorHandling("lead.deleteMany", async () => {
    const { ids, mode } = deleteLeadsSchema.parse(input);

    // Erasing a buyer outright is a different decision from tidying the
    // pipeline, so it needs the permission that says so — held by admins only.
    const context = await requirePermission(
      mode === "permanent" ? "lead:purge" : "lead:delete",
    );

    const result = await deleteLeads(context, ids, mode);

    revalidatePath("/leads");
    revalidatePath("/pipeline");
    // A cancelled campaign call changes what the campaign pages show.
    if (result.callsCancelled > 0) {
      revalidatePath("/campaigns");
    }

    return result;
  });
}
