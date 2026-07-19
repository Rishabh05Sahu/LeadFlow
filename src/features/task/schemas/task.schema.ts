import { TaskPriority, TaskStatus } from "@prisma/client";
import { z } from "zod";

const optionalText = (max: number) => z.string().trim().max(max).optional();

export const taskBaseSchema = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Describe what needs doing.")
    .max(200, "Title must be at most 200 characters."),
  description: optionalText(2000),

  /** Empty string means unassigned; a uuid assigns to that member. */
  assignedUserId: z.union([z.literal(""), z.string().uuid()]).optional(),
  /** Empty string means the task is not tied to a lead. */
  leadId: z.union([z.literal(""), z.string().uuid()]).optional(),

  dueAt: z.date().optional(),
  priority: z.nativeEnum(TaskPriority),
});

export const createTaskSchema = taskBaseSchema;
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const updateTaskSchema = taskBaseSchema.extend({
  id: z.string().uuid(),
});
export type UpdateTaskInput = z.infer<typeof updateTaskSchema>;

export const changeTaskStatusSchema = z.object({
  id: z.string().uuid(),
  status: z.nativeEnum(TaskStatus),
});

export const deleteTaskSchema = z.object({ id: z.string().uuid() });

/**
 * List filters.
 *
 * `due` is a named window rather than a date range because that is how the
 * work is actually thought about — "what's overdue" and "what's today" are the
 * questions, not "between the 3rd and the 5th".
 */
export const taskFiltersSchema = z.object({
  status: z.nativeEnum(TaskStatus).optional(),
  priority: z.nativeEnum(TaskPriority).optional(),
  assignedUserId: z.string().uuid().optional(),
  due: z.enum(["overdue", "today", "week", "unscheduled"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

export type TaskFilters = z.infer<typeof taskFiltersSchema>;
