"use client";

import { TaskPriority, TaskStatus } from "@prisma/client";
import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

import {
  DUE_FILTER_LABELS,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
} from "@/features/task/constants";

const ALL = "__all__";

/**
 * Task filters.
 *
 * Kept in the URL so "/tasks?due=overdue" is a link a manager can send, and so
 * the filtering happens in the database rather than the browser.
 */
export function TaskFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  function apply(key: string, value: string): void {
    const params = new URLSearchParams(searchParams.toString());

    if (value === ALL) {
      params.delete(key);
    } else {
      params.set(key, value);
    }

    params.delete("page");
    router.push(`${pathname}?${params.toString()}`);
  }

  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
      <Select
        value={searchParams.get("due") ?? ALL}
        onValueChange={(value) => apply("due", value)}
      >
        <SelectTrigger className="sm:w-44" aria-label="Filter by due date">
          <SelectValue placeholder="Any time" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Any time</SelectItem>
          {Object.entries(DUE_FILTER_LABELS).map(([value, label]) => (
            <SelectItem key={value} value={value}>
              {label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={searchParams.get("status") ?? ALL}
        onValueChange={(value) => apply("status", value)}
      >
        <SelectTrigger className="sm:w-40" aria-label="Filter by status">
          <SelectValue placeholder="Any status" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Any status</SelectItem>
          {Object.values(TaskStatus).map((value) => (
            <SelectItem key={value} value={value}>
              {TASK_STATUS_LABELS[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={searchParams.get("priority") ?? ALL}
        onValueChange={(value) => apply("priority", value)}
      >
        <SelectTrigger className="sm:w-40" aria-label="Filter by priority">
          <SelectValue placeholder="Any priority" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Any priority</SelectItem>
          {Object.values(TaskPriority).map((value) => (
            <SelectItem key={value} value={value}>
              {TASK_PRIORITY_LABELS[value]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {searchParams.toString() !== "" && (
        <Button variant="ghost" onClick={() => router.push(pathname)}>
          <X className="size-4" aria-hidden />
          Clear
        </Button>
      )}
    </div>
  );
}
