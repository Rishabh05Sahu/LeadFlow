import {
  NotificationType,
  TaskStatus,
  UserStatus,
  type Prisma,
  type TaskPriority,
} from "@prisma/client";

import { ForbiddenError, NotFoundError } from "@/lib/errors";
import { createLogger } from "@/lib/logger";
import type { OrgContext } from "@/server/auth/context";
import { prisma } from "@/server/db/prisma";
import { canSeeAll, ownerScope } from "@/server/scope";
import { recordAudit } from "@/server/services/audit.service";
import { notify } from "@/server/services/notification.service";

import type {
  CreateTaskInput,
  TaskFilters,
  UpdateTaskInput,
} from "@/features/task/schemas/task.schema";

const log = createLogger("task-service");

export const TASKS_PER_PAGE = 25;

/** Tasks are owner-scoped exactly like leads. */
export function taskScope(context: OrgContext): Prisma.TaskWhereInput {
  return ownerScope(context, "task:read_all", "assignedUserId");
}

export function canSeeAllTasks(context: OrgContext): boolean {
  return canSeeAll(context, "task:read_all");
}

export interface TaskSummary {
  id: string;
  title: string;
  description: string | null;
  dueAt: Date | null;
  priority: TaskPriority;
  status: TaskStatus;
  completedAt: Date | null;
  assignedUserId: string | null;
  assignedUserName: string | null;
  leadId: string | null;
  leadName: string | null;
  /** True when the task is pending and its due date has passed. */
  isOverdue: boolean;
}

export interface TaskListResult {
  tasks: TaskSummary[];
  total: number;
  page: number;
  pageCount: number;
  /** Pending tasks past their due date, ignoring the current filters. */
  overdueCount: number;
}

/** Start of today in server time; the boundary for "due today". */
function startOfToday(): Date {
  const date = new Date();
  date.setHours(0, 0, 0, 0);
  return date;
}

function endOfToday(): Date {
  const date = new Date();
  date.setHours(23, 59, 59, 999);
  return date;
}

/** Translates a named due-window into a `where` fragment. */
function dueWindow(due: TaskFilters["due"]): Prisma.TaskWhereInput {
  switch (due) {
    case "overdue":
      return { dueAt: { lt: startOfToday() }, status: TaskStatus.PENDING };
    case "today":
      return { dueAt: { gte: startOfToday(), lte: endOfToday() } };
    case "week": {
      const weekOut = endOfToday();
      weekOut.setDate(weekOut.getDate() + 7);
      return { dueAt: { gte: startOfToday(), lte: weekOut } };
    }
    case "unscheduled":
      return { dueAt: null };
    case undefined:
      return {};
  }
}

export async function listTasks(
  context: OrgContext,
  filters: TaskFilters,
): Promise<TaskListResult> {
  const scope = taskScope(context);
  const where: Prisma.TaskWhereInput = { ...scope, ...dueWindow(filters.due) };

  if (filters.status !== undefined) {
    where.status = filters.status;
  }
  if (filters.priority !== undefined) {
    where.priority = filters.priority;
  }
  if (filters.assignedUserId !== undefined) {
    where.assignedUserId = filters.assignedUserId;
  }

  const page = Math.max(1, filters.page);

  const [total, tasks, overdueCount] = await Promise.all([
    prisma.task.count({ where }),
    prisma.task.findMany({
      where,
      select: {
        id: true,
        title: true,
        description: true,
        dueAt: true,
        priority: true,
        status: true,
        completedAt: true,
        assignedUserId: true,
        leadId: true,
        assignedUser: { select: { name: true, email: true } },
        lead: { select: { name: true } },
      },
      // Soonest first, with undated tasks last: an undated task is not urgent,
      // but it should not vanish either. Within the undated group, newest
      // first — ordering those by id buries a task the moment it is created,
      // which is the opposite of what adding one is for.
      orderBy: [
        { dueAt: { sort: "asc", nulls: "last" } },
        { createdAt: "desc" },
        { id: "asc" },
      ],
      skip: (page - 1) * TASKS_PER_PAGE,
      take: TASKS_PER_PAGE,
    }),
    prisma.task.count({
      where: {
        ...scope,
        status: TaskStatus.PENDING,
        dueAt: { lt: startOfToday() },
      },
    }),
  ]);

  const today = startOfToday();

  return {
    tasks: tasks.map(({ assignedUser, lead, ...task }) => ({
      ...task,
      assignedUserName: assignedUser?.name ?? assignedUser?.email ?? null,
      leadName: lead?.name ?? null,
      isOverdue:
        task.status === TaskStatus.PENDING &&
        task.dueAt !== null &&
        task.dueAt < today,
    })),
    total,
    page,
    pageCount: Math.max(1, Math.ceil(total / TASKS_PER_PAGE)),
    overdueCount,
  };
}

/** Verifies an assignee is an active member of the caller's organization. */
async function assertAssignable(
  context: OrgContext,
  userId: string,
): Promise<void> {
  const member = await prisma.user.findFirst({
    where: {
      id: userId,
      organizationId: context.organizationId,
      status: UserStatus.ACTIVE,
      deletedAt: null,
    },
    select: { id: true },
  });

  if (member === null) {
    throw new ForbiddenError("That person is not a member of your workspace.");
  }
}

/** Verifies a lead is visible to the caller before attaching a task to it. */
async function assertLeadVisible(
  context: OrgContext,
  leadId: string,
): Promise<void> {
  const lead = await prisma.lead.findFirst({
    // Uses the lead's own scope, so a task cannot be attached to a lead the
    // caller is not allowed to see — which would leak its name back to them.
    where: {
      ...ownerScope(context, "lead:read_all", "assignedUserId"),
      id: leadId,
    },
    select: { id: true },
  });

  if (lead === null) {
    throw new NotFoundError("Lead");
  }
}

function blank(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? null : trimmed;
}

export async function createTask(
  context: OrgContext,
  input: CreateTaskInput,
): Promise<{ id: string }> {
  const leadId = blank(input.leadId);
  const requestedAssignee = blank(input.assignedUserId);

  if (leadId !== null) {
    await assertLeadVisible(context, leadId);
  }
  if (requestedAssignee !== null) {
    await assertAssignable(context, requestedAssignee);
  }

  // An unassigned task belongs to whoever created it — a task with no owner is
  // exactly the forgotten follow-up this product exists to prevent.
  const assignedUserId = requestedAssignee ?? context.userId;

  const task = await prisma.task.create({
    data: {
      organizationId: context.organizationId,
      leadId,
      assignedUserId,
      createdById: context.userId,
      title: input.title.trim(),
      description: blank(input.description),
      dueAt: input.dueAt ?? null,
      priority: input.priority,
    },
    select: { id: true, title: true },
  });

  log.info({ taskId: task.id }, "task created");

  // Only notify when handing work to somebody else.
  if (assignedUserId !== context.userId) {
    await notify({
      organizationId: context.organizationId,
      userId: assignedUserId,
      type: NotificationType.TASK_ASSIGNED,
      title: "New task assigned to you",
      body: task.title,
      actionUrl: "/tasks",
    });
  }

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "task.created",
    entityType: "Task",
    entityId: task.id,
    metadata: { title: task.title },
  });

  return { id: task.id };
}

export async function updateTask(
  context: OrgContext,
  input: UpdateTaskInput,
): Promise<void> {
  const existing = await prisma.task.findFirst({
    where: { ...taskScope(context), id: input.id },
    select: { id: true, assignedUserId: true },
  });

  if (existing === null) {
    throw new NotFoundError("Task");
  }

  const leadId = blank(input.leadId);
  const assignedUserId = blank(input.assignedUserId);

  if (leadId !== null) {
    await assertLeadVisible(context, leadId);
  }
  if (assignedUserId !== null) {
    await assertAssignable(context, assignedUserId);
  }

  await prisma.task.update({
    where: { id: existing.id },
    data: {
      leadId,
      assignedUserId,
      title: input.title.trim(),
      description: blank(input.description),
      dueAt: input.dueAt ?? null,
      priority: input.priority,
    },
  });

  if (assignedUserId !== null && assignedUserId !== existing.assignedUserId) {
    await notify({
      organizationId: context.organizationId,
      userId: assignedUserId,
      type: NotificationType.TASK_ASSIGNED,
      title: "A task was assigned to you",
      body: input.title,
      actionUrl: "/tasks",
    });
  }

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "task.updated",
    entityType: "Task",
    entityId: existing.id,
    metadata: { title: input.title },
  });
}

/**
 * Marks a task completed, cancelled, or back to pending.
 *
 * `completedAt` is stamped on completion and cleared when reopened, so
 * "how long did this sit" stays answerable.
 */
export async function changeTaskStatus(
  context: OrgContext,
  id: string,
  status: TaskStatus,
): Promise<void> {
  const existing = await prisma.task.findFirst({
    where: { ...taskScope(context), id },
    select: { id: true, status: true },
  });

  if (existing === null) {
    throw new NotFoundError("Task");
  }

  if (existing.status === status) {
    return;
  }

  await prisma.task.update({
    where: { id: existing.id },
    data: {
      status,
      completedAt: status === TaskStatus.COMPLETED ? new Date() : null,
    },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "task.status_changed",
    entityType: "Task",
    entityId: existing.id,
    metadata: { from: existing.status, to: status },
  });
}

export async function deleteTask(
  context: OrgContext,
  id: string,
): Promise<void> {
  const existing = await prisma.task.findFirst({
    where: { ...taskScope(context), id },
    select: { id: true, title: true },
  });

  if (existing === null) {
    throw new NotFoundError("Task");
  }

  await prisma.task.update({
    where: { id: existing.id },
    data: { deletedAt: new Date() },
  });

  await recordAudit({
    organizationId: context.organizationId,
    actorId: context.userId,
    action: "task.deleted",
    entityType: "Task",
    entityId: existing.id,
    metadata: { title: existing.title },
  });
}
