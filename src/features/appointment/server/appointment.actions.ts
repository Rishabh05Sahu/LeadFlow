"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/server/auth/context";
import type { ActionResult } from "@/server/actions/action-result";
import { withErrorHandling } from "@/server/actions/action-result";

import {
  changeAppointmentStatusSchema,
  createAppointmentSchema,
  deleteAppointmentSchema,
  updateAppointmentSchema,
} from "@/features/appointment/schemas/appointment.schema";
import {
  changeAppointmentStatus,
  createAppointment,
  deleteAppointment,
  updateAppointment,
} from "@/features/appointment/server/appointment.service";

/** Books an appointment. Requires `appointment:create`. */
export async function createAppointmentAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  return withErrorHandling("appointment.create", async () => {
    const context = await requirePermission("appointment:create");
    const data = createAppointmentSchema.parse(input);

    const appointment = await createAppointment(context, data);

    revalidatePath("/appointments");
    revalidatePath("/dashboard");
    return appointment;
  });
}

/** Updates an appointment. Requires `appointment:update`. */
export async function updateAppointmentAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("appointment.update", async () => {
    const context = await requirePermission("appointment:update");
    const data = updateAppointmentSchema.parse(input);

    await updateAppointment(context, data);

    revalidatePath("/appointments");
    return null;
  });
}

/**
 * Records the outcome of an appointment. Requires `appointment:update`.
 *
 * Completing a site visit also advances the linked lead's stage — see
 * `changeAppointmentStatus`.
 */
export async function changeAppointmentStatusAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("appointment.changeStatus", async () => {
    const context = await requirePermission("appointment:update");
    const data = changeAppointmentStatusSchema.parse(input);

    await changeAppointmentStatus(context, data.id, data.status);

    revalidatePath("/appointments");
    revalidatePath("/leads");
    return null;
  });
}

/** Soft-deletes an appointment. Requires `appointment:delete`. */
export async function deleteAppointmentAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("appointment.delete", async () => {
    const context = await requirePermission("appointment:delete");
    const { id } = deleteAppointmentSchema.parse(input);

    await deleteAppointment(context, id);

    revalidatePath("/appointments");
    return null;
  });
}
