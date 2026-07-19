import { TaskPriority, TaskStatus } from "@prisma/client";

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  [TaskPriority.LOW]: "Low",
  [TaskPriority.MEDIUM]: "Medium",
  [TaskPriority.HIGH]: "High",
  [TaskPriority.URGENT]: "Urgent",
};

/** Only the top two priorities carry colour, so they stand out at a glance. */
export const TASK_PRIORITY_CLASSES: Record<TaskPriority, string> = {
  [TaskPriority.LOW]: "text-muted-foreground",
  [TaskPriority.MEDIUM]: "text-foreground",
  [TaskPriority.HIGH]: "text-amber-600 dark:text-amber-400",
  [TaskPriority.URGENT]: "text-red-600 dark:text-red-400 font-medium",
};

export const TASK_STATUS_LABELS: Record<TaskStatus, string> = {
  [TaskStatus.PENDING]: "Pending",
  [TaskStatus.COMPLETED]: "Completed",
  [TaskStatus.CANCELLED]: "Cancelled",
};

/** Named due-date windows offered in the filter bar. */
export const DUE_FILTER_LABELS: Record<string, string> = {
  overdue: "Overdue",
  today: "Due today",
  week: "Next 7 days",
  unscheduled: "No due date",
};
