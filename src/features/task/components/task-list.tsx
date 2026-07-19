"use client";

import { TaskStatus } from "@prisma/client";
import { format, isToday, isTomorrow } from "date-fns";
import { Loader2, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

import {
  TASK_PRIORITY_CLASSES,
  TASK_PRIORITY_LABELS,
} from "@/features/task/constants";
import type { TaskSummary } from "@/features/task/server/task.service";
import {
  changeTaskStatusAction,
  deleteTaskAction,
} from "@/features/task/server/task.actions";

interface TaskListProps {
  tasks: readonly TaskSummary[];
  canUpdate: boolean;
  canDelete: boolean;
  showOwner: boolean;
}

/** Renders a due date the way someone glancing at a list wants to read it. */
function formatDue(dueAt: Date | null): string {
  if (dueAt === null) {
    return "No due date";
  }
  if (isToday(dueAt)) {
    return `Today, ${format(dueAt, "h:mm a")}`;
  }
  if (isTomorrow(dueAt)) {
    return `Tomorrow, ${format(dueAt, "h:mm a")}`;
  }
  return format(dueAt, "d MMM, h:mm a");
}

export function TaskList({
  tasks,
  canUpdate,
  canDelete,
  showOwner,
}: TaskListProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  /**
   * The checkbox reflects the click immediately rather than waiting for the
   * server. Without this it is bound purely to server state, so it visibly
   * snaps back until the round-trip finishes — on a slow connection that reads
   * as "nothing happened" and invites a second click.
   *
   * React discards the optimistic value once the transition settles, so a
   * failed action reverts on its own.
   */
  const [optimisticTasks, applyOptimisticStatus] = useOptimistic(
    tasks,
    (current, update: { id: string; status: TaskStatus }) =>
      current.map((task) =>
        task.id === update.id ? { ...task, status: update.status } : task,
      ),
  );

  function setStatus(id: string, status: TaskStatus, message: string): void {
    startTransition(async () => {
      applyOptimisticStatus({ id, status });

      const result = await changeTaskStatusAction({ id, status });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      toast.success(message);
      router.refresh();
    });
  }

  function remove(id: string): void {
    startTransition(async () => {
      const result = await deleteTaskAction({ id });

      if (!result.success) {
        toast.error(result.error);
        return;
      }

      toast.success("Task deleted.");
      router.refresh();
    });
  }

  return (
    <ul className="divide-y">
      {optimisticTasks.map((task) => {
        const isDone = task.status === TaskStatus.COMPLETED;

        return (
          <li
            key={task.id}
            className="flex items-start gap-3 px-6 py-4 first:pt-5 last:pb-5"
          >
            <input
              type="checkbox"
              checked={isDone}
              disabled={!canUpdate || isPending}
              aria-label={
                isDone ? `Reopen ${task.title}` : `Complete ${task.title}`
              }
              onChange={() =>
                setStatus(
                  task.id,
                  isDone ? TaskStatus.PENDING : TaskStatus.COMPLETED,
                  isDone ? "Task reopened." : "Task completed.",
                )
              }
              className="border-input accent-primary mt-1 size-4 shrink-0 rounded"
            />

            <div className="min-w-0 flex-1">
              <p
                className={cn(
                  "text-sm font-medium",
                  isDone && "text-muted-foreground line-through",
                )}
              >
                {task.title}
              </p>

              {task.description !== null && (
                <p className="text-muted-foreground mt-0.5 text-xs">
                  {task.description}
                </p>
              )}

              <div className="text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                <span
                  className={cn(
                    // Overdue is the one state worth shouting about.
                    task.isOverdue && "text-red-600 dark:text-red-400",
                  )}
                >
                  {formatDue(task.dueAt)}
                  {task.isOverdue && " · Overdue"}
                </span>

                <span className={TASK_PRIORITY_CLASSES[task.priority]}>
                  {TASK_PRIORITY_LABELS[task.priority]}
                </span>

                {task.leadId !== null && task.leadName !== null && (
                  <Link
                    href={`/leads/${task.leadId}`}
                    className="hover:text-foreground underline-offset-4 hover:underline"
                  >
                    {task.leadName}
                  </Link>
                )}

                {showOwner && task.assignedUserName !== null && (
                  <span>{task.assignedUserName}</span>
                )}
              </div>
            </div>

            {(canUpdate || canDelete) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    disabled={isPending}
                    aria-label={`Actions for ${task.title}`}
                  >
                    {isPending ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden />
                    ) : (
                      <MoreHorizontal className="size-4" aria-hidden />
                    )}
                  </Button>
                </DropdownMenuTrigger>

                <DropdownMenuContent align="end">
                  {canUpdate && task.status !== TaskStatus.CANCELLED && (
                    <DropdownMenuItem
                      onSelect={() =>
                        setStatus(
                          task.id,
                          TaskStatus.CANCELLED,
                          "Task cancelled.",
                        )
                      }
                    >
                      Cancel task
                    </DropdownMenuItem>
                  )}
                  {canDelete && (
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => remove(task.id)}
                    >
                      Delete
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </li>
        );
      })}
    </ul>
  );
}
