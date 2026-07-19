"use server";

import { revalidatePath } from "next/cache";

import { requirePermission } from "@/server/auth/context";
import type { ActionResult } from "@/server/actions/action-result";
import { withErrorHandling } from "@/server/actions/action-result";

import {
  changeTaskStatusSchema,
  createTaskSchema,
  deleteTaskSchema,
  updateTaskSchema,
} from "@/features/task/schemas/task.schema";
import {
  changeTaskStatus,
  createTask,
  deleteTask,
  updateTask,
} from "@/features/task/server/task.service";

/** Creates a follow-up task. Requires `task:create`. */
export async function createTaskAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  return withErrorHandling("task.create", async () => {
    const context = await requirePermission("task:create");
    const data = createTaskSchema.parse(input);

    const task = await createTask(context, data);

    revalidatePath("/tasks");
    revalidatePath("/dashboard");
    return task;
  });
}

/** Updates a task. Requires `task:update`. */
export async function updateTaskAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("task.update", async () => {
    const context = await requirePermission("task:update");
    const data = updateTaskSchema.parse(input);

    await updateTask(context, data);

    revalidatePath("/tasks");
    return null;
  });
}

/** Completes, cancels or reopens a task. Requires `task:update`. */
export async function changeTaskStatusAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("task.changeStatus", async () => {
    const context = await requirePermission("task:update");
    const data = changeTaskStatusSchema.parse(input);

    await changeTaskStatus(context, data.id, data.status);

    revalidatePath("/tasks");
    revalidatePath("/dashboard");
    return null;
  });
}

/** Soft-deletes a task. Requires `task:delete`. */
export async function deleteTaskAction(
  input: unknown,
): Promise<ActionResult<null>> {
  return withErrorHandling("task.delete", async () => {
    const context = await requirePermission("task:delete");
    const { id } = deleteTaskSchema.parse(input);

    await deleteTask(context, id);

    revalidatePath("/tasks");
    return null;
  });
}
