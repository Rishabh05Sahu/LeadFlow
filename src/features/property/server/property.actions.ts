"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/server/auth/context";
import type { ActionResult } from "@/server/actions/action-result";
import { withErrorHandling } from "@/server/actions/action-result";

import {
  createProjectSchema,
  deleteProjectSchema,
  updateProjectSchema,
} from "@/features/property/schemas/project.schema";
import {
  createPropertySchema,
  deletePropertySchema,
  updatePropertySchema,
} from "@/features/property/schemas/property.schema";
import {
  createProject,
  deleteProject,
  updateProject,
} from "@/features/property/server/project.service";
import {
  createProperty,
  deleteProperty,
  updateProperty,
} from "@/features/property/server/property.service";

/** Adds a property to inventory. Requires `property:create`. */
export async function createPropertyAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  return withErrorHandling("property.create", async () => {
    const context = await requirePermission("property:create");
    const data = createPropertySchema.parse(input);

    const property = await createProperty(context, data);

    revalidatePath("/properties");
    return property;
  });
}

/** Updates a property. Requires `property:update`. */
export async function updatePropertyAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("property.update", async () => {
    const context = await requirePermission("property:update");
    const data = updatePropertySchema.parse(input);

    await updateProperty(context, data);

    revalidatePath("/properties");
    revalidatePath(`/properties/${data.id}`);
    return null;
  });
}

/** Soft-deletes a property. Requires `property:delete`. */
export async function deletePropertyAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("property.delete", async () => {
    const context = await requirePermission("property:delete");
    const { id } = deletePropertySchema.parse(input);

    await deleteProperty(context, id);

    revalidatePath("/properties");
    return null;
  });
}

/** Creates a project. Requires `property:create`. */
export async function createProjectAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  return withErrorHandling("project.create", async () => {
    const context = await requirePermission("property:create");
    const data = createProjectSchema.parse(input);

    const project = await createProject(context, data);

    revalidatePath("/projects");
    revalidatePath("/properties");
    return project;
  });
}

/** Updates a project. Requires `property:update`. */
export async function updateProjectAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("project.update", async () => {
    const context = await requirePermission("property:update");
    const data = updateProjectSchema.parse(input);

    await updateProject(context, data);

    revalidatePath("/projects");
    return null;
  });
}

/**
 * Soft-deletes a project. Requires `property:delete`.
 *
 * Its properties are detached rather than deleted — see `deleteProject`.
 */
export async function deleteProjectAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("project.delete", async () => {
    const context = await requirePermission("property:delete");
    const { id } = deleteProjectSchema.parse(input);

    await deleteProject(context, id);

    revalidatePath("/projects");
    revalidatePath("/properties");
    return null;
  });
}
